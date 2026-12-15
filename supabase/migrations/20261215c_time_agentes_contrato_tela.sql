-- =====================================================================
-- Time de agentes, fase 1: lacunas de contrato apontadas pela especificação
-- da tela da gestão (painel-gestao-tela-spec.md, seção 9).
--
-- Depois de 20261215a e 20261215b (já aplicadas no projeto labdame). Só
-- funções: nenhuma tabela, nenhum dado muda. Aplicável por cima das duas.
--   1. adm_projetos()   nova: cadastro completo de cada projeto, só para
--                       administrador do painel (alterar sem redigitar tudo;
--                       distinguir projeto inativo).
--   2. backlog()        passa a trazer o caminho do arquivo do projeto.
--   3. meus_projetos()  para administrador do painel, o alerta de recusa por
--                       autenticador (gate OWASP, B10), sem as duas chamadas
--                       extras a adm_membros/adm_acessos (e sem as duas linhas
--                       extras em acessos que elas gravariam).
--   4. _porta()         a porta de _gate com recusa depois da identidade:
--                       recusa da função (nao_e_membro, nao_permitido...) fica
--                       em acessos como negado_parametro, não como ok.
--   5. adm_membro_ativar()  sem o limite de 15 minutos (decisão de 15/12/2026);
--                       exige que a pessoa tenha tentado entrar no painel nos
--                       últimos 30 minutos (gate da página, M1); trava a linha
--                       do membro antes de ler os fatores.
--   6. adm_membro_resetar_autenticador()  nova: celular perdido; só membro
--                       já ativado alguma vez; trava a linha do membro.
--   7. adm_membro_incluir() e adm_membro_desativar()  alvo e recusa no registro.
-- Mexe em dados só quando chamada (item 5 apaga fatores e sessões do Auth
-- de um membro); a migration em si não muda dado nenhum.
-- Mesmo padrão das anteriores: SECURITY DEFINER, search_path vazio, porta
-- time_agentes._gate (que registra a consulta), _fechar() no fim e liberações
-- repetidas uma a uma.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. Cadastro completo dos projetos (só administrador do painel)
-- ---------------------------------------------------------------------
create or replace function time_agentes_api.adm_projetos()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if time_agentes._gate('adm_projetos', '{}'::jsonb, null, true) is null then
    return '{"erro":"acesso_negado"}'::jsonb;
  end if;
  return jsonb_build_object('projetos', coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'repositorio_nome', p.repositorio_nome,
             'repositorio_id', p.repositorio_id, 'repositorio_dono_id', p.repositorio_dono_id,
             'ramo', p.ramo, 'caminho', p.caminho, 'ativo', p.ativo, 'vitrine_publica', p.vitrine_publica)
             order by p.nome, p.id)
      from time_agentes.projetos p), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------
-- 2. backlog(): igual à 20261215b, mais 'caminho' em 'projeto'
-- ---------------------------------------------------------------------
create or replace function time_agentes_api.backlog(p_projeto text, p_exportacao boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid; v_seg boolean;
begin
  v_uid := time_agentes._gate('backlog', jsonb_build_object('projeto', left(p_projeto, 40)), coalesce(p_projeto, ''),
                              false, p_exportacao);
  if v_uid is null then return '{"erro":"acesso_negado"}'::jsonb; end if;
  v_seg := time_agentes._ve_seguranca(v_uid, p_projeto);
  return (
    select jsonb_build_object(
      'projeto', jsonb_build_object('id', p.id, 'nome', p.nome, 'criterios', p.criterios,
                                    'atualizado_no_arquivo', p.atualizado_no_arquivo, 'caminho', p.caminho),
      've_seguranca', v_seg,
      'copia', time_agentes._situacao_copia(p.id, v_seg),
      'itens', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', i.item_id, 'grupo', i.grupo, 'titulo', i.titulo, 'descricao', i.descricao,
                  'origem', i.origem, 'depende_de', i.depende_de, 'prioridade', i.prioridade,
                  'prioridade_motivo', i.prioridade_motivo, 'prazo', i.prazo, 'situacao_texto', i.situacao_texto,
                  'situacao', i.situacao, 'concluido_em', i.concluido_em, 'referencia', i.referencia,
                  'classe', i.classe, 'sumiu', i.sumiu) order by i.ordem)
                 from time_agentes.backlog_itens i
                where i.projeto_id = p.id and (i.classe = 'normal' or v_seg)), '[]'::jsonb),
      'passos', coalesce((select jsonb_agg(jsonb_build_object('ordem', s.ordem, 'texto', s.texto, 'classe', s.classe,
                                                              'item_ref', s.item_ref) order by s.ordem)
                 from time_agentes.backlog_passos s
                where s.projeto_id = p.id and (s.classe = 'normal' or v_seg)), '[]'::jsonb))
      from time_agentes.projetos p where p.id = p_projeto);
end $$;

-- ---------------------------------------------------------------------
-- 3. Alerta de autenticador (B10). Só números e a data da última recusa:
-- nenhum identificador nem e-mail (quem é fica em adm_membros/adm_acessos,
-- que a tela abre se o administrador pedir). Janela fixa de 7 dias (B10).
--   recusas_7_dias     linhas negado_fator em acessos nos últimos 7 dias
--   ultima_recusa_em   a mais recente delas (nulo se nenhuma)
--   membros_suspensos  membros hoje suspensos por fator (qualquer data:
--                      continuam pendentes até nova ativação presencial)
--   ativacoes_7_dias   ativações aceitas nos últimos 7 dias (gate da página, M1)
--   resets_autenticador_7_dias  "apagar autenticador" aceitos nos últimos 7 dias
--                      (gate da página, M1): outro administrador vê na entrada
-- Lê direto das tabelas: não passa por _gate de novo (nenhuma linha extra).
-- ---------------------------------------------------------------------
create or replace function time_agentes._alerta_autenticador()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'recusas_7_dias', (select count(*) from time_agentes.acessos a
                        where a.resultado = 'negado_fator' and a.em >= now() - interval '7 days'),
    'ultima_recusa_em', (select max(a.em) from time_agentes.acessos a
                          where a.resultado = 'negado_fator' and a.em >= now() - interval '7 days'),
    'membros_suspensos', (select count(*) from time_agentes.membros m
                           where not m.ativo and m.motivo_suspensao = 'fator'),
    'ativacoes_7_dias', (select count(*) from time_agentes.acessos a
                          where a.visao = 'adm_membro_ativar' and a.resultado = 'ok'
                            and a.em >= now() - interval '7 days'),
    'resets_autenticador_7_dias', (select count(*) from time_agentes.acessos a
                                    where a.visao = 'adm_membro_resetar_autenticador' and a.resultado = 'ok'
                                      and a.em >= now() - interval '7 days'))
$$;

-- meus_projetos(): igual à 20261215b, mais 'alerta_autenticador' só para
-- administrador do painel (para os demais a chave nem aparece).
create or replace function time_agentes_api.meus_projetos()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid; v_admin boolean; v_res jsonb;
begin
  perform time_agentes._limpar();
  v_uid := time_agentes._gate('meus_projetos');
  if v_uid is null then return '{"erro":"acesso_negado"}'::jsonb; end if;
  select m.admin_painel into v_admin from time_agentes.membros m where m.user_id = v_uid;
  v_res := jsonb_build_object(
    'admin_painel', v_admin,
    'projetos', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'vitrine_publica', p.vitrine_publica,
                                          've_seguranca', time_agentes._ve_seguranca(v_uid, p.id),
                                          'copia', time_agentes._situacao_copia(p.id, time_agentes._ve_seguranca(v_uid, p.id)))
                         order by p.nome)
        from time_agentes.projetos p
       where (v_admin or (p.ativo and exists (select 1 from time_agentes.membro_projeto mp
                                               where mp.user_id = v_uid and mp.projeto_id = p.id)))), '[]'::jsonb));
  if v_admin then
    v_res := v_res || jsonb_build_object('alerta_autenticador', time_agentes._alerta_autenticador());
  end if;
  return v_res;
end $$;

-- ---------------------------------------------------------------------
-- 4. Porta com recusa depois da identidade (revisão do QA da c). Mesma
-- conferência de _gate (b), com um parâmetro a mais: p_recusa. A função de
-- administração confere o alvo ANTES da porta e passa o motivo; se a
-- identidade passar e houver motivo, o registro em acessos sai como
-- negado_parametro (com o motivo nos filtros), não como ok.
-- Devolve o user_id quando a IDENTIDADE passou (com ou sem p_recusa): quem
-- chama decide entre acesso_negado (nulo) e o erro do motivo.
-- _gate continua com a mesma assinatura e o mesmo efeito, chamando esta.
-- ---------------------------------------------------------------------
create or replace function time_agentes._porta(p_visao text, p_filtros jsonb, p_projeto text, p_admin boolean,
  p_exportou boolean, p_recusa text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_jwt jsonb := coalesce(auth.jwt(), '{}'::jsonb);
  v_sid text := v_jwt->>'session_id';
  v_filtros jsonb := coalesce(p_filtros, '{}'::jsonb);
  m time_agentes.membros%rowtype;
  v_res text;
  v_qtd int;
  v_fator uuid;
  v_totp boolean;
  v_sessao_fator uuid;
  v_sessao_achada boolean := false;
begin
  if v_uid is null then
    v_res := 'negado_sem_login';
  else
    select * into m from time_agentes.membros where user_id = v_uid;
    if not found then
      v_res := 'negado_membro';
    elsif coalesce(v_jwt->>'aal', '') <> 'aal2' then
      v_res := 'negado_aal';
    elsif not m.ativo or not exists (select 1 from auth.users u where u.id = v_uid and u.deleted_at is null
                                         and (u.banned_until is null or u.banned_until <= now())) then
      -- negado_inativo só com sessão aal2 viva: é a prova de presença que a
      -- ativação exige (M1). Token de sessão já encerrada (por exemplo, depois
      -- de "apagar autenticador") fica como negado_aal e não serve de prova.
      if v_sid ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         and exists (select 1 from auth.sessions s
                      where s.id = v_sid::uuid and s.user_id = v_uid and s.aal::text = 'aal2'
                        and (s.not_after is null or s.not_after > now())) then
        v_res := 'negado_inativo';
      else
        v_res := 'negado_aal';
      end if;
    else
      select count(*), (array_agg(f.id))[1], coalesce(bool_and(f.factor_type::text = 'totp'), false)
        into v_qtd, v_fator, v_totp
        from auth.mfa_factors f
       where f.user_id = v_uid and f.status::text = 'verified';
      if v_sid ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        select true, s.factor_id into v_sessao_achada, v_sessao_fator
          from auth.sessions s
         where s.id = v_sid::uuid and s.user_id = v_uid and s.aal::text = 'aal2'
           and (s.not_after is null or s.not_after > now());
      end if;
      if v_qtd <> 1 or not v_totp or v_fator is distinct from m.fator_id
         or (coalesce(v_sessao_achada, false) and v_sessao_fator is distinct from m.fator_id) then
        update time_agentes.membros
           set ativo = false, suspenso_em = now(), motivo_suspensao = 'fator'
         where user_id = v_uid;
        v_res := 'negado_fator';
      elsif not coalesce(v_sessao_achada, false) then
        -- sessão encerrada ou que não passou pelo segundo fator: nega sem suspender
        v_res := 'negado_aal';
      elsif p_admin and not m.admin_painel then
        v_res := 'negado_admin';
      elsif p_projeto is not null and not (
              (m.admin_painel and exists (select 1 from time_agentes.projetos p where p.id = p_projeto))
           or exists (select 1 from time_agentes.membro_projeto mp join time_agentes.projetos p on p.id = mp.projeto_id
                       where mp.user_id = v_uid and mp.projeto_id = p_projeto and p.ativo)) then
        v_res := 'negado_projeto';
      elsif p_recusa is not null then
        -- identidade ok, pedido recusado pela própria função
        v_res := 'negado_parametro';
        v_filtros := v_filtros || jsonb_build_object('motivo',
                       case when p_recusa ~ '^[a-z_]{1,60}$' then p_recusa else 'outro' end);
      else
        v_res := 'ok';
      end if;
    end if;
  end if;
  -- Quem não é membro (ou não tem login) soma numa linha por login a cada 10
  -- minutos: chamadas repetidas não enchem a tabela (gate, M1).
  if v_res in ('negado_membro', 'negado_sem_login') then
    update time_agentes.acessos a set quantidade = a.quantidade + 1, ultima_em = now()
     where a.id = (select x.id from time_agentes.acessos x
                    where x.user_id is not distinct from v_uid and x.resultado = v_res
                      and x.em > now() - interval '10 minutes'
                    order by x.em desc limit 1);
    if found then return null; end if;
  end if;
  insert into time_agentes.acessos(user_id, visao, filtros, exportou, resultado)
  values (v_uid, p_visao,
          case when length(v_filtros::text) <= 500 then v_filtros else '{"truncado":true}'::jsonb end,
          coalesce(p_exportou, false), v_res);
  return case when v_res in ('ok', 'negado_parametro') then v_uid end;
end $$;

-- _gate (b): mesma assinatura e mesmo efeito; agora só chama a porta.
create or replace function time_agentes._gate(p_visao text, p_filtros jsonb default '{}'::jsonb,
  p_projeto text default null, p_admin boolean default false, p_exportou boolean default false)
returns uuid language sql volatile security definer set search_path = '' as $$
  select time_agentes._porta(p_visao, p_filtros, p_projeto, p_admin, p_exportou, null)
$$;

-- ---------------------------------------------------------------------
-- 5. Ativação sem o limite de 15 minutos (decisão do dono do painel em
-- 15/12/2026: o autenticador basta). A resposta traz o nome do autenticador
-- e quando foi cadastrado, para o administrador conferir com a pessoa.
-- Corrida com o reset (QA): a linha do membro é travada (for update) antes
-- de ler os fatores; um reset em andamento termina antes, e a leitura
-- seguinte já não vê o fator apagado.
-- Prova de presença (gate da página, M1): sem a janela de 15 minutos, um
-- login do Lab Dame ou do My Notes com autenticador podia ser incluído,
-- ativado sem nunca ter entrado no painel e em seguida "resetado". Agora a
-- ativação exige que a PRÓPRIA pessoa tenha tentado entrar no painel nos
-- últimos 30 minutos, depois da última suspensão: linha dela em acessos com
-- negado_inativo (a porta grava isso quando ela entra com senha e código e
-- ainda não está ativa). Senão: pessoa_nao_entrou_no_painel.
-- ---------------------------------------------------------------------
create or replace function time_agentes._entrou_ha_pouco(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from time_agentes.acessos a join time_agentes.membros m on m.user_id = a.user_id
                  where a.user_id = p_user and a.resultado = 'negado_inativo'
                    and a.em >= now() - interval '30 minutes'
                    and a.em >= coalesce(m.suspenso_em, '-infinity'::timestamptz))
$$;

create or replace function time_agentes_api.adm_membro_ativar(p_user uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_eu uuid := auth.uid(); v_adm uuid; v_recusa text;
        v_qtd int; v_fator uuid; v_totp boolean; v_criado timestamptz; v_nome text;
begin
  -- conferência do alvo antes da porta, só para o registro (decisão vem depois da trava)
  if p_user is null or p_user = v_eu then
    v_recusa := 'nao_permitido';
  elsif not exists (select 1 from time_agentes.membros where user_id = p_user) then
    v_recusa := 'nao_e_membro';
  elsif (select count(*) <> 1 or not coalesce(bool_and(f.factor_type::text = 'totp'), false)
           from auth.mfa_factors f where f.user_id = p_user and f.status::text = 'verified') then
    v_recusa := 'precisa_de_exatamente_um_autenticador';
  elsif not time_agentes._entrou_ha_pouco(p_user) then
    v_recusa := 'pessoa_nao_entrou_no_painel';
  end if;
  v_adm := time_agentes._porta('adm_membro_ativar', jsonb_build_object('alvo', p_user), null, true, false, v_recusa);
  if v_adm is null then return '{"erro":"acesso_negado"}'::jsonb; end if;
  if v_recusa is not null then return jsonb_build_object('erro', v_recusa); end if;
  perform 1 from time_agentes.membros where user_id = p_user for update;
  if not found then return '{"erro":"nao_e_membro"}'::jsonb; end if;
  if not time_agentes._entrou_ha_pouco(p_user) then
    return '{"erro":"pessoa_nao_entrou_no_painel"}'::jsonb;
  end if;
  select count(*), (array_agg(f.id))[1], coalesce(bool_and(f.factor_type::text = 'totp'), false),
         (array_agg(f.created_at))[1], (array_agg(f.friendly_name))[1]
    into v_qtd, v_fator, v_totp, v_criado, v_nome
    from auth.mfa_factors f where f.user_id = p_user and f.status::text = 'verified';
  if v_qtd <> 1 or not v_totp then
    -- só numa corrida (o fator mudou entre a conferência e a trava)
    return '{"erro":"precisa_de_exatamente_um_autenticador"}'::jsonb;
  end if;
  update time_agentes.membros
     set fator_id = v_fator, ativo = true, ativado_em = now(), ativado_por = v_adm,
         suspenso_em = null, motivo_suspensao = null
   where user_id = p_user;
  return jsonb_build_object('ok', true, 'autenticador', v_nome, 'cadastrado_em', v_criado);
end $$;

-- ---------------------------------------------------------------------
-- 6. Celular perdido: o administrador do painel apaga os autenticadores de
-- um membro JÁ ATIVADO ALGUMA VEZ (ativado_em preenchido): nunca o dele
-- mesmo, nunca de login que não é membro nem de quem só foi incluído (o
-- cadastro de logins é do projeto inteiro; sem esta regra, incluir + resetar
-- apagaria o autenticador de qualquer login do Lab Dame). Esta regra só
-- protege junto com a prova de presença da ativação (item 5): ser "já
-- ativado" exige que a pessoa tenha entrado no painel. Encerra as sessões
-- e deixa o membro suspenso até nova ativação presencial. Trava a linha do
-- membro antes de mexer (corrida com a ativação).
-- ---------------------------------------------------------------------
create or replace function time_agentes_api.adm_membro_resetar_autenticador(p_user uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_eu uuid := auth.uid(); v_adm uuid; v_recusa text; v_fatores int; v_sessoes int;
begin
  if p_user is null or p_user = v_eu then
    v_recusa := 'nao_permitido';
  elsif not exists (select 1 from time_agentes.membros where user_id = p_user) then
    v_recusa := 'nao_e_membro';
  elsif not exists (select 1 from time_agentes.membros where user_id = p_user and ativado_em is not null) then
    v_recusa := 'membro_nunca_ativado';
  end if;
  v_adm := time_agentes._porta('adm_membro_resetar_autenticador', jsonb_build_object('alvo', p_user), null, true,
                               false, v_recusa);
  if v_adm is null then return '{"erro":"acesso_negado"}'::jsonb; end if;
  if v_recusa is not null then return jsonb_build_object('erro', v_recusa); end if;
  perform 1 from time_agentes.membros where user_id = p_user and ativado_em is not null for update;
  if not found then return '{"erro":"nao_e_membro"}'::jsonb; end if;
  -- suspende antes de apagar: se algo abaixo falhar, a função inteira desfaz
  update time_agentes.membros
     set ativo = false, fator_id = null, suspenso_em = now(), motivo_suspensao = 'manual'
   where user_id = p_user;
  delete from auth.mfa_factors f where f.user_id = p_user;
  get diagnostics v_fatores = row_count;
  -- refresh tokens sem sessão (antigos) também saem; os da sessão caem junto
  delete from auth.refresh_tokens t where t.user_id = p_user::text;
  delete from auth.sessions s where s.user_id = p_user;
  get diagnostics v_sessoes = row_count;
  return jsonb_build_object('ok', true, 'autenticadores_apagados', v_fatores, 'sessoes_encerradas', v_sessoes);
end $$;

-- ---------------------------------------------------------------------
-- 7. Inclusão e desativação (b) com o alvo no registro e a recusa
-- registrada como recusa. Inclusão: o alvo vai pelo user_id, nunca pelo
-- e-mail; e-mail sem login fica como negado_parametro sem alvo.
-- ---------------------------------------------------------------------
create or replace function time_agentes_api.adm_membro_incluir(p_email text, p_ve_atividade boolean default false,
  p_admin_painel boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_adm uuid; v_alvo uuid; v_recusa text;
begin
  select u.id into v_alvo from auth.users u where lower(u.email) = lower(btrim(p_email)) and u.deleted_at is null;
  if v_alvo is null then v_recusa := 'login_nao_encontrado'; end if;
  v_adm := time_agentes._porta('adm_membro_incluir', jsonb_build_object('alvo', v_alvo), null, true, false, v_recusa);
  if v_adm is null then return '{"erro":"acesso_negado"}'::jsonb; end if;
  if v_recusa is not null then return jsonb_build_object('erro', v_recusa); end if;
  insert into time_agentes.membros(user_id, ve_atividade, admin_painel, ativo, incluido_por)
  values (v_alvo, coalesce(p_ve_atividade, false), coalesce(p_admin_painel, false), false, v_adm)
  on conflict (user_id) do update set ve_atividade = excluded.ve_atividade, admin_painel = excluded.admin_painel;
  return jsonb_build_object('ok', true, 'user_id', v_alvo);
end $$;

create or replace function time_agentes_api.adm_membro_desativar(p_user uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_adm uuid; v_recusa text;
begin
  if p_user is null or p_user = auth.uid() then v_recusa := 'nao_permitido'; end if;
  v_adm := time_agentes._porta('adm_membro_desativar', jsonb_build_object('alvo', p_user), null, true, false, v_recusa);
  if v_adm is null then return '{"erro":"acesso_negado"}'::jsonb; end if;
  if v_recusa is not null then return jsonb_build_object('erro', v_recusa); end if;
  update time_agentes.membros set ativo = false, suspenso_em = now(), motivo_suspensao = 'manual' where user_id = p_user;
  return jsonb_build_object('ok', found);
end $$;

-- ---------------------------------------------------------------------
-- Fecha tudo e libera uma a uma (N2). A lista é a da 20261215b mais
-- adm_projetos() e adm_membro_resetar_autenticador(); _fechar() tira
-- também as liberações anteriores.
-- ---------------------------------------------------------------------
select time_agentes._fechar();

grant execute on function time_agentes_api.vitrine() to anon, authenticated;

grant execute on function
  time_agentes_api.meus_projetos(),
  time_agentes_api.backlog(text, boolean),
  time_agentes_api.historico_item(text, text),
  time_agentes_api.sincronizacoes(text),
  time_agentes_api.adm_projetos(),
  time_agentes_api.adm_projeto_salvar(text, text, text, bigint, bigint, text, text, boolean),
  time_agentes_api.adm_vitrine(text, boolean),
  time_agentes_api.adm_membro_incluir(text, boolean, boolean),
  time_agentes_api.adm_membro_ativar(uuid),
  time_agentes_api.adm_membro_desativar(uuid),
  time_agentes_api.adm_membro_resetar_autenticador(uuid),
  time_agentes_api.adm_membro_projeto(uuid, text, boolean, boolean),
  time_agentes_api.adm_membros(),
  time_agentes_api.adm_acessos(int)
to authenticated;

grant execute on function time_agentes_api.receber_backlog(jsonb, jsonb) to service_role;

commit;
