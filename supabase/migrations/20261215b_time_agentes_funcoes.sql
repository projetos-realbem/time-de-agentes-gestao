-- =====================================================================
-- Time de agentes, fase 1 (backlog central): funções.
--
-- Depois de 20261215a_time_agentes_estrutura.sql.
-- Tudo o que a internet alcança está em time_agentes_api, e cada função é
-- liberada uma a uma no fim deste arquivo (N2):
--   anon e authenticated  vitrine()                       (público)
--   authenticated         meus_projetos, backlog, historico_item,
--                         sincronizacoes e adm_*          (gestão, com N1 dentro)
--   service_role          receber_backlog                 (só a função ta-backlog)
-- Todas SECURITY DEFINER com search_path vazio; nomes sempre qualificados.
-- Gestão responde {"erro":"acesso_negado"} sem dizer o motivo; o motivo fica
-- em time_agentes.acessos.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- Limpeza por data (recupera atraso: compara datas, não "o dia de ontem")
-- ---------------------------------------------------------------------
create or replace function time_agentes._limpar()
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  -- retenção decidida em 15/12/2026: acessos 180 dias; diário e histórico 12 meses
  delete from time_agentes.acessos where em < now() - interval '180 days';
  delete from time_agentes.jti_usados where expira_em < now();
  delete from time_agentes.backlog_historico where em < now() - interval '12 months';
  delete from time_agentes.backlog_sincronizacoes s
   where s.recebida_em < now() - interval '12 months'
     and not exists (select 1 from time_agentes.backlog_historico h where h.sinc_id = s.id);
end $$;

-- ---------------------------------------------------------------------
-- Porta da gestão (C1, N1, N2). Devolve o user_id se pode, ou nulo. Sempre
-- grava uma linha em acessos (também a recusa).
--   1. há login;  2. o login está em membros;  3. o token é aal2;
--   4. o membro está ativo e o login não está bloqueado nem apagado;
--   5. N1: exatamente UM fator verificado, do tipo TOTP, e é o guardado em
--      membros; e a sessão do token subiu a aal2 com esse fator.
--      Fator a mais, diferente ou ausente: negado E membro suspenso até nova
--      ativação presencial por um administrador do painel;
--   6. se pedido: é administrador do painel;
--   7. se há projeto: é leitor do projeto (ou administrador do painel).
-- ---------------------------------------------------------------------
create or replace function time_agentes._gate(p_visao text, p_filtros jsonb default '{}'::jsonb,
  p_projeto text default null, p_admin boolean default false, p_exportou boolean default false)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_jwt jsonb := coalesce(auth.jwt(), '{}'::jsonb);
  v_sid text := v_jwt->>'session_id';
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
      v_res := 'negado_inativo';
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
          case when length(coalesce(p_filtros, '{}'::jsonb)::text) <= 500 then coalesce(p_filtros, '{}'::jsonb)
               else '{"truncado":true}'::jsonb end,
          coalesce(p_exportou, false), v_res);
  return case when v_res = 'ok' then v_uid end;
end $$;

-- Lê segurança naquele projeto? (administrador do painel lê todos)
create or replace function time_agentes._ve_seguranca(p_uid uuid, p_projeto text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from time_agentes.membros m where m.user_id = p_uid and m.ativo and m.admin_painel)
      or exists (select 1 from time_agentes.membro_projeto mp
                  where mp.user_id = p_uid and mp.projeto_id = p_projeto and mp.ve_seguranca)
$$;

-- Motivo de recusa como o leitor vê: quem não lê segurança não recebe o
-- número do item (pode ser de segurança) nem o motivo que revela que existe
-- item de segurança.
create or replace function time_agentes._motivo_visivel(p_motivo text, p_seg boolean)
returns text language sql immutable set search_path = '' as $$
  select case when p_seg or p_motivo is null then p_motivo
              when p_motivo = 'repositorio_publico_com_item_de_seguranca' then 'conteudo_recusado'
              else regexp_replace(p_motivo, ' (item|passo) [0-9]+$', '') end
$$;

-- Avisos de um projeto para a gestão: última tentativa recusada, nunca
-- copiado, itens que sumiram do arquivo e dias desde a última cópia aceita.
-- p_seg falso: nada que conte ou aponte item de segurança.
create or replace function time_agentes._situacao_copia(p_projeto text, p_seg boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ultima_tentativa', (select jsonb_build_object('em', s.recebida_em, 'resultado', s.resultado,
                                                   'motivo', time_agentes._motivo_visivel(s.motivo, p_seg),
                                                   'commit', s.commit_sha)
                           from time_agentes.backlog_sincronizacoes s where s.projeto_id = p_projeto
                          order by s.id desc limit 1),
    'ultima_copia', (select jsonb_build_object('em', s.recebida_em, 'commit', s.commit_sha)
                       from time_agentes.backlog_sincronizacoes s
                      where s.projeto_id = p_projeto and s.resultado in ('aceita', 'sem_mudanca')
                      order by s.id desc limit 1),
    'dias_desde_ultima_copia', (select extract(day from now() - max(s.recebida_em))::int
                                  from time_agentes.backlog_sincronizacoes s
                                 where s.projeto_id = p_projeto and s.resultado in ('aceita', 'sem_mudanca')),
    'alertas', to_jsonb(array_remove(array[
        case when (select s.resultado from time_agentes.backlog_sincronizacoes s where s.projeto_id = p_projeto
                    order by s.id desc limit 1) = 'recusada' then 'ultima_copia_recusada' end,
        case when not exists (select 1 from time_agentes.backlog_sincronizacoes s
                               where s.projeto_id = p_projeto and s.resultado = 'aceita') then 'sem_copia' end,
        case when exists (select 1 from time_agentes.backlog_itens i where i.projeto_id = p_projeto and i.sumiu
                            and (p_seg or i.classe = 'normal'))
             then 'itens_sumidos' end], null)))
$$;

-- ---------------------------------------------------------------------
-- Público: vitrine (sem login). Só projetos com vitrine ligada; só itens
-- normais; nada de segurança, nem contagem (decisão de 15/12/2026).
-- ---------------------------------------------------------------------
create or replace function time_agentes_api.vitrine()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('projetos', coalesce(jsonb_agg(x.j order by x.nome), '[]'::jsonb))
    from (
      select p.nome, jsonb_build_object(
        'id', p.id, 'nome', p.nome,
        'copia_em', (select max(s.recebida_em) from time_agentes.backlog_sincronizacoes s
                      where s.projeto_id = p.id and s.resultado in ('aceita', 'sem_mudanca')),
        'numeros', (select jsonb_build_object(
                       'abertos', count(*) filter (where i.situacao not in ('concluido', 'vigiar')),
                       'prioridade_1', count(*) filter (where i.situacao not in ('concluido', 'vigiar') and i.prioridade = 1),
                       'prioridade_2', count(*) filter (where i.situacao not in ('concluido', 'vigiar') and i.prioridade = 2),
                       'prioridade_3', count(*) filter (where i.situacao not in ('concluido', 'vigiar') and i.prioridade = 3),
                       'com_prazo', count(*) filter (where i.situacao not in ('concluido', 'vigiar') and i.prazo is not null),
                       'concluidos', count(*) filter (where i.situacao = 'concluido'))
                      from time_agentes.backlog_itens i
                     where i.projeto_id = p.id and i.classe = 'normal' and not i.sumiu),
        -- sem o identificador: os buracos na numeração contariam os itens de segurança
        'itens', (select coalesce(jsonb_agg(jsonb_build_object(
                           'grupo', i.grupo, 'titulo', i.titulo, 'prioridade', i.prioridade,
                           'prazo', time_agentes._prazo_reduzido(i.prazo), 'situacao', i.situacao) order by i.ordem), '[]'::jsonb)
                    from time_agentes.backlog_itens i
                   where i.projeto_id = p.id and i.classe = 'normal' and not i.sumiu)) as j
        from time_agentes.projetos p
       where p.vitrine_publica and p.ativo) x
$$;

-- ---------------------------------------------------------------------
-- Gestão (login + aal2 + fator preso + lista de membros)
-- ---------------------------------------------------------------------
create or replace function time_agentes_api.meus_projetos()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid; v_admin boolean;
begin
  perform time_agentes._limpar();
  v_uid := time_agentes._gate('meus_projetos');
  if v_uid is null then return '{"erro":"acesso_negado"}'::jsonb; end if;
  select m.admin_painel into v_admin from time_agentes.membros m where m.user_id = v_uid;
  return jsonb_build_object(
    'admin_painel', v_admin,
    'projetos', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'vitrine_publica', p.vitrine_publica,
                                          've_seguranca', time_agentes._ve_seguranca(v_uid, p.id),
                                          'copia', time_agentes._situacao_copia(p.id, time_agentes._ve_seguranca(v_uid, p.id)))
                         order by p.nome)
        from time_agentes.projetos p
       where (v_admin or (p.ativo and exists (select 1 from time_agentes.membro_projeto mp
                                               where mp.user_id = v_uid and mp.projeto_id = p.id)))), '[]'::jsonb));
end $$;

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
                                    'atualizado_no_arquivo', p.atualizado_no_arquivo),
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

create or replace function time_agentes_api.historico_item(p_projeto text, p_item text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid; v_classe text;
begin
  v_uid := time_agentes._gate('historico_item', jsonb_build_object('projeto', left(p_projeto, 40),
                              'item', left(p_item, 20)), coalesce(p_projeto, ''));
  if v_uid is null then return '{"erro":"acesso_negado"}'::jsonb; end if;
  select i.classe into v_classe from time_agentes.backlog_itens i where i.projeto_id = p_projeto and i.item_id = p_item;
  -- item de segurança para quem não lê segurança: igual a item que não existe
  if v_classe is null or (v_classe = 'seguranca' and not time_agentes._ve_seguranca(v_uid, p_projeto)) then
    return '{"historico":[]}'::jsonb;
  end if;
  return jsonb_build_object('historico', coalesce((
    select jsonb_agg(jsonb_build_object('em', h.em, 'campo', h.campo, 'anterior', h.anterior, 'novo', h.novo,
                                        'commit', s.commit_sha) order by h.id)
      from time_agentes.backlog_historico h join time_agentes.backlog_sincronizacoes s on s.id = h.sinc_id
     where h.projeto_id = p_projeto and h.item_id = p_item), '[]'::jsonb));
end $$;

create or replace function time_agentes_api.sincronizacoes(p_projeto text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid; v_seg boolean;
begin
  v_uid := time_agentes._gate('sincronizacoes', jsonb_build_object('projeto', left(p_projeto, 40)), coalesce(p_projeto, ''));
  if v_uid is null then return '{"erro":"acesso_negado"}'::jsonb; end if;
  -- quem não lê segurança recebe só os números dos itens normais (nada que
  -- permita deduzir quantos itens de segurança existem)
  v_seg := time_agentes._ve_seguranca(v_uid, p_projeto);
  return jsonb_build_object('sincronizacoes', coalesce((
    select jsonb_agg(jsonb_build_object('em', s.recebida_em, 'resultado', s.resultado,
                     'motivo', time_agentes._motivo_visivel(s.motivo, v_seg),
                     'commit', s.commit_sha, 'evento', s.evento,
                     'lidos', case when v_seg then s.lidos else s.lidos_normais end,
                     'novos', case when v_seg then s.novos else s.novos_normais end,
                     'alterados', case when v_seg then s.alterados else s.alterados_normais end,
                     'concluidos', case when v_seg then s.concluidos else s.concluidos_normais end,
                     'sumidos', case when v_seg then s.sumidos else s.sumidos_normais end,
                     'versao_leitor', s.versao_leitor) order by s.id desc)
      from (select * from time_agentes.backlog_sincronizacoes x where x.projeto_id = p_projeto
             order by x.id desc limit 50) s), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------
-- Administração do painel (mesma porta, com "é administrador do painel")
-- O primeiro administrador entra por SQL (ver LEIAME).
-- ---------------------------------------------------------------------
create or replace function time_agentes_api.adm_projeto_salvar(p_id text, p_nome text, p_repositorio_nome text,
  p_repositorio_id bigint, p_repositorio_dono_id bigint, p_ramo text, p_caminho text default 'docs/backlog.md',
  p_ativo boolean default true)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if time_agentes._gate('adm_projeto_salvar', jsonb_build_object('projeto', left(p_id, 40)), null, true) is null then
    return '{"erro":"acesso_negado"}'::jsonb;
  end if;
  begin
    insert into time_agentes.projetos(id, nome, repositorio_nome, repositorio_id, repositorio_dono_id, ramo, caminho, ativo)
    values (p_id, p_nome, p_repositorio_nome, p_repositorio_id, p_repositorio_dono_id, p_ramo,
            coalesce(p_caminho, 'docs/backlog.md'), coalesce(p_ativo, true))
    on conflict (id) do update
       set nome = excluded.nome, repositorio_nome = excluded.repositorio_nome, repositorio_id = excluded.repositorio_id,
           repositorio_dono_id = excluded.repositorio_dono_id, ramo = excluded.ramo, caminho = excluded.caminho,
           ativo = excluded.ativo;
  exception when check_violation or not_null_violation or unique_violation then
    return '{"erro":"dados_invalidos"}'::jsonb;
  end;
  return '{"ok":true}'::jsonb;
end $$;

create or replace function time_agentes_api.adm_vitrine(p_projeto text, p_ligada boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if time_agentes._gate('adm_vitrine', jsonb_build_object('projeto', left(p_projeto, 40), 'ligada', p_ligada), null, true) is null then
    return '{"erro":"acesso_negado"}'::jsonb;
  end if;
  update time_agentes.projetos set vitrine_publica = coalesce(p_ligada, false) where id = p_projeto;
  return jsonb_build_object('ok', found);
end $$;

-- Inclui um login como membro INATIVO. Ele só fica ativo em adm_membro_ativar,
-- depois de cadastrar o autenticador na presença do administrador.
create or replace function time_agentes_api.adm_membro_incluir(p_email text, p_ve_atividade boolean default false,
  p_admin_painel boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_adm uuid; v_alvo uuid;
begin
  v_adm := time_agentes._gate('adm_membro_incluir', '{}'::jsonb, null, true);
  if v_adm is null then return '{"erro":"acesso_negado"}'::jsonb; end if;
  select u.id into v_alvo from auth.users u where lower(u.email) = lower(btrim(p_email)) and u.deleted_at is null;
  if v_alvo is null then return '{"erro":"login_nao_encontrado"}'::jsonb; end if;
  insert into time_agentes.membros(user_id, ve_atividade, admin_painel, ativo, incluido_por)
  values (v_alvo, coalesce(p_ve_atividade, false), coalesce(p_admin_painel, false), false, v_adm)
  on conflict (user_id) do update set ve_atividade = excluded.ve_atividade, admin_painel = excluded.admin_painel;
  return jsonb_build_object('ok', true, 'user_id', v_alvo);
end $$;

-- Ativação presencial (N1): guarda o ÚNICO fator TOTP verificado do membro.
create or replace function time_agentes_api.adm_membro_ativar(p_user uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_adm uuid; v_qtd int; v_fator uuid; v_totp boolean; v_criado timestamptz; v_nome text;
begin
  v_adm := time_agentes._gate('adm_membro_ativar', jsonb_build_object('alvo', p_user), null, true);
  if v_adm is null then return '{"erro":"acesso_negado"}'::jsonb; end if;
  if p_user is null or p_user = v_adm then return '{"erro":"nao_permitido"}'::jsonb; end if;
  if not exists (select 1 from time_agentes.membros where user_id = p_user) then
    return '{"erro":"nao_e_membro"}'::jsonb;
  end if;
  select count(*), (array_agg(f.id))[1], coalesce(bool_and(f.factor_type::text = 'totp'), false),
         (array_agg(f.created_at))[1], (array_agg(f.friendly_name))[1]
    into v_qtd, v_fator, v_totp, v_criado, v_nome
    from auth.mfa_factors f where f.user_id = p_user and f.status::text = 'verified';
  if v_qtd <> 1 or not v_totp then
    return '{"erro":"precisa_de_exatamente_um_autenticador"}'::jsonb;
  end if;
  -- Ativação presencial: o autenticador tem de ter sido cadastrado (e portanto
  -- verificado) na frente do administrador, há no máximo 15 minutos (gate, B5).
  -- Um fator antigo pode ser de quem trocou a senha antes da ativação.
  if v_criado is null or v_criado < clock_timestamp() - interval '15 minutes' then
    return jsonb_build_object('erro', 'autenticador_cadastrado_ha_mais_de_15_minutos',
                              'autenticador', v_nome, 'cadastrado_em', v_criado);
  end if;
  update time_agentes.membros
     set fator_id = v_fator, ativo = true, ativado_em = now(), ativado_por = v_adm,
         suspenso_em = null, motivo_suspensao = null
   where user_id = p_user;
  return jsonb_build_object('ok', true, 'autenticador', v_nome, 'cadastrado_em', v_criado);
end $$;

create or replace function time_agentes_api.adm_membro_desativar(p_user uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_adm uuid;
begin
  v_adm := time_agentes._gate('adm_membro_desativar', jsonb_build_object('alvo', p_user), null, true);
  if v_adm is null then return '{"erro":"acesso_negado"}'::jsonb; end if;
  if p_user is null or p_user = v_adm then return '{"erro":"nao_permitido"}'::jsonb; end if;
  update time_agentes.membros set ativo = false, suspenso_em = now(), motivo_suspensao = 'manual' where user_id = p_user;
  return jsonb_build_object('ok', found);
end $$;

create or replace function time_agentes_api.adm_membro_projeto(p_user uuid, p_projeto text,
  p_ve_seguranca boolean default false, p_remover boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if time_agentes._gate('adm_membro_projeto', jsonb_build_object('alvo', p_user, 'projeto', left(p_projeto, 40)),
                        null, true) is null then
    return '{"erro":"acesso_negado"}'::jsonb;
  end if;
  if coalesce(p_remover, false) then
    delete from time_agentes.membro_projeto where user_id = p_user and projeto_id = p_projeto;
    return jsonb_build_object('ok', found);
  end if;
  begin
    insert into time_agentes.membro_projeto(user_id, projeto_id, ve_seguranca)
    values (p_user, p_projeto, coalesce(p_ve_seguranca, false))
    on conflict (user_id, projeto_id) do update set ve_seguranca = excluded.ve_seguranca;
  exception when foreign_key_violation or not_null_violation then
    return '{"erro":"dados_invalidos"}'::jsonb;
  end;
  return '{"ok":true}'::jsonb;
end $$;

create or replace function time_agentes_api.adm_membros()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if time_agentes._gate('adm_membros', '{}'::jsonb, null, true) is null then
    return '{"erro":"acesso_negado"}'::jsonb;
  end if;
  return jsonb_build_object('membros', coalesce((
    select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'email', u.email, 'admin_painel', m.admin_painel,
             've_atividade', m.ve_atividade, 'ativo', m.ativo, 'suspenso_em', m.suspenso_em,
             'motivo_suspensao', m.motivo_suspensao, 'ativado_em', m.ativado_em,
             'projetos', (select coalesce(jsonb_agg(jsonb_build_object('projeto', mp.projeto_id,
                                                    've_seguranca', mp.ve_seguranca) order by mp.projeto_id), '[]'::jsonb)
                            from time_agentes.membro_projeto mp where mp.user_id = m.user_id)) order by u.email)
      from time_agentes.membros m left join auth.users u on u.id = m.user_id), '[]'::jsonb));
end $$;

create or replace function time_agentes_api.adm_acessos(p_dias int default 30)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if time_agentes._gate('adm_acessos', jsonb_build_object('dias', p_dias), null, true) is null then
    return '{"erro":"acesso_negado"}'::jsonb;
  end if;
  return jsonb_build_object('acessos', coalesce((
    select jsonb_agg(jsonb_build_object('em', a.em, 'user_id', a.user_id, 'visao', a.visao, 'filtros', a.filtros,
                                        'exportou', a.exportou, 'resultado', a.resultado,
                                        'quantidade', a.quantidade, 'ultima_em', a.ultima_em) order by a.id desc)
      from (select * from time_agentes.acessos x
             where x.em >= now() - make_interval(days => least(greatest(coalesce(p_dias, 30), 1), 180))
             order by x.id desc limit 1000) a), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------
-- Recebimento da cópia do backlog (só a função ta-backlog, com a chave de
-- serviço). A função já conferiu a assinatura do token do GitHub; aqui as
-- conferências se repetem (defesa em profundidade) e o jti é gravado.
-- ---------------------------------------------------------------------

-- Registra uma recusa no diário, só com campos de formato conhecido.
create or replace function time_agentes._recusar(p_projeto text, p_claims jsonb, p_copia jsonb, p_motivo text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  -- Recusa antes de reconhecer o projeto (token inválido, repositório não
  -- cadastrado, sem configuração): não grava nada. Qualquer conta do GitHub
  -- consegue um token com o nosso aud; gravar aqui encheria uma tabela que
  -- não se apaga (gate, M1). Fica só o registro da função (console).
  if p_projeto is null then
    return jsonb_build_object('resultado', 'recusada', 'motivo', p_motivo);
  end if;
  insert into time_agentes.backlog_sincronizacoes(projeto_id, repositorio_id, ramo, evento, commit_sha, resultado,
                                                 motivo, resumo_arquivo, versao_leitor)
  values (p_projeto,
          case when p_claims->>'repository_id' ~ '^[0-9]{1,18}$' then (p_claims->>'repository_id')::bigint end,
          case when p_claims->>'ref' ~ '^refs/heads/[A-Za-z0-9._/-]{1,100}$' then substr(p_claims->>'ref', 12) end,
          case when p_claims->>'event_name' ~ '^[a-z_]{1,40}$' then p_claims->>'event_name' end,
          case when p_claims->>'sha' ~ '^[0-9a-f]{40}$' then p_claims->>'sha' end,
          'recusada', p_motivo,
          case when p_copia->>'resumo' ~ '^[0-9a-f]{64}$' then p_copia->>'resumo' end,
          case when p_copia->>'versao_leitor' ~ '^[0-9.]{1,15}$' then p_copia->>'versao_leitor' end);
  return jsonb_build_object('resultado', 'recusada', 'motivo', p_motivo);
end $$;

-- Item como vai para o banco: reclassifica por conta própria (N3.4) e, se for
-- de segurança, tira o detalhe, qualquer que seja o rótulo recebido.
create or replace function time_agentes._normalizar_item(e jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare v_seg boolean;
begin
  v_seg := e->>'classe' = 'seguranca'
        or time_agentes._e_seguranca(e->>'grupo', e->>'titulo', e->>'descricao', e->>'origem', e->>'situacao_texto',
                                     e->>'prioridade_motivo', e->>'depende_de', e->>'referencia', e->>'prazo',
                                     e->>'concluido_em');
  if not v_seg then
    return jsonb_build_object('id', e->>'id', 'grupo', e->>'grupo', 'titulo', e->>'titulo', 'descricao', e->>'descricao',
      'origem', e->>'origem', 'depende_de', e->>'depende_de', 'prioridade', (e->>'prioridade')::smallint,
      'prioridade_motivo', e->>'prioridade_motivo', 'prazo', e->>'prazo', 'situacao_texto', e->>'situacao_texto',
      'situacao', e->>'situacao', 'concluido_em', e->>'concluido_em', 'referencia', e->>'referencia', 'classe', 'normal');
  end if;
  return jsonb_build_object('id', e->>'id', 'grupo', e->>'grupo',
    'titulo', case when time_agentes._titulo_neutro_ok(e->>'titulo') then e->>'titulo' else 'Item de segurança' end,
    'descricao', null, 'origem', null, 'depende_de', time_agentes._papeis(e->>'depende_de'),
    'prioridade', (e->>'prioridade')::smallint, 'prioridade_motivo', null,
    'prazo', time_agentes._prazo_reduzido(e->>'prazo'), 'situacao_texto', null, 'situacao', e->>'situacao',
    'concluido_em', substring(e->>'concluido_em' from '[0-9]{2}/[0-9]{2}/[0-9]{4}'), 'referencia', null,
    'classe', 'seguranca');
end $$;

create or replace function time_agentes_api.receber_backlog(p_claims jsonb, p_copia jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  c_iss constant text := 'https://token.actions.githubusercontent.com';
  c_campos constant text[] := array['id', 'grupo', 'titulo', 'descricao', 'origem', 'depende_de', 'prioridade',
    'prioridade_motivo', 'prazo', 'situacao_texto', 'situacao', 'concluido_em', 'referencia', 'classe'];
  c_textos constant text[] := array['id', 'grupo', 'titulo', 'descricao', 'origem', 'depende_de', 'prioridade_motivo',
    'prazo', 'situacao_texto', 'situacao', 'concluido_em', 'referencia', 'classe'];
  c_limites constant int[] := array[16, 150, 500, 6000, 1000, 1000, 1500, 500, 6000, 20, 200, 4000, 20];
  v_aud text;
  v_proj time_agentes.projetos%rowtype;
  v_exp numeric;
  v_jti text;
  v_publico boolean;
  e jsonb; n jsonb; v_old time_agentes.backlog_itens%rowtype;
  i bigint; k int; v_txt text;
  v_ids text[] := '{}'; v_seg_ids text[] := '{}'; v_citados text[];
  v_norm jsonb[] := '{}';
  v_crit jsonb := '[]'::jsonb;
  v_ult record;
  v_sinc bigint;
  v_lidos int := 0; v_novos int := 0; v_alt int := 0; v_concl int := 0; v_sumidos int := 0;
  -- os mesmos números só dos itens normais (o que vê quem não lê segurança)
  w_lidos int := 0; w_novos int := 0; w_alt int := 0; w_concl int := 0; w_sumidos int := 0;
  v_normal boolean;
  v_mudou boolean; r record;
begin
  perform time_agentes._limpar();

  -- 1. Token (N4). A assinatura, o iss, o aud e o exp já foram conferidos na função.
  select c.valor into v_aud from time_agentes.config c where c.chave = 'aud';
  if v_aud is null then
    return time_agentes._recusar(null, p_claims, p_copia, 'configuracao_ausente');
  end if;
  if jsonb_typeof(p_claims) is distinct from 'object'
     or p_claims->>'iss' is distinct from c_iss
     or p_claims->>'aud' is distinct from v_aud
     or coalesce(p_claims->>'exp', '') !~ '^[0-9]{1,12}$'
     or (p_claims->>'exp')::numeric <= extract(epoch from now())
     or coalesce(p_claims->>'event_name', '') not in ('push', 'workflow_dispatch')
     or coalesce(p_claims->>'repository_id', '') !~ '^[0-9]{1,18}$'
     or coalesce(p_claims->>'repository_owner_id', '') !~ '^[0-9]{1,18}$'
     or coalesce(p_claims->>'ref', '') !~ '^refs/heads/[A-Za-z0-9._/-]{1,100}$'
     or coalesce(p_claims->>'jti', '') !~ '^[A-Za-z0-9._:-]{8,200}$'
     or coalesce(p_claims->>'sha', '') !~ '^[0-9a-f]{40}$'
     -- visibilidade obrigatória: ausente não vale como "privado" (gate, B4)
     or coalesce(p_claims->>'repository_visibility', '') not in ('public', 'private', 'internal') then
    return time_agentes._recusar(null, p_claims, p_copia, 'token_invalido');
  end if;
  v_exp := (p_claims->>'exp')::numeric;
  v_jti := p_claims->>'jti';

  -- repositório e dono por identificador numérico + ramo oficial. Antes do jti:
  -- repositório desconhecido não grava nada (gate, M1).
  select * into v_proj from time_agentes.projetos p
   where p.repositorio_id = (p_claims->>'repository_id')::bigint
     and p.repositorio_dono_id = (p_claims->>'repository_owner_id')::bigint
     and 'refs/heads/' || p.ramo = p_claims->>'ref'
     and p.ativo;
  if not found then
    return time_agentes._recusar(null, p_claims, p_copia, 'repositorio_nao_cadastrado');
  end if;

  -- jti nunca reaproveitado (guardado até um dia depois de vencer)
  insert into time_agentes.jti_usados(jti, expira_em) values (v_jti, to_timestamp(v_exp) + interval '1 day')
  on conflict (jti) do nothing;
  if not found then
    return time_agentes._recusar(v_proj.id, p_claims, p_copia, 'token_repetido');
  end if;

  -- 2. Formato da cópia
  if jsonb_typeof(p_copia) is distinct from 'object'
     or exists (select 1 from jsonb_object_keys(p_copia) k2
                 where k2 not in ('formato', 'versao_leitor', 'atualizado_em', 'criterios', 'itens', 'passos', 'resumo', 'commit'))
     or p_copia->'formato' is distinct from '1'::jsonb
     or coalesce(p_copia->>'versao_leitor', '') !~ '^[0-9.]{1,15}$'
     or coalesce(p_copia->>'resumo', '') !~ '^[0-9a-f]{64}$'
     or (p_copia->'atualizado_em' is not null and jsonb_typeof(p_copia->'atualizado_em') <> 'null'
         and coalesce(p_copia->>'atualizado_em', '') !~ '^[0-9]{2}/[0-9]{2}/[0-9]{4}$')
     or jsonb_typeof(p_copia->'itens') is distinct from 'array'
     or jsonb_array_length(p_copia->'itens') not between 1 and 2000
     or jsonb_typeof(coalesce(p_copia->'passos', '[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p_copia->'passos', '[]'::jsonb)) > 100
     or jsonb_typeof(coalesce(p_copia->'criterios', '[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p_copia->'criterios', '[]'::jsonb)) > 10 then
    return time_agentes._recusar(v_proj.id, p_claims, p_copia, 'formato_invalido');
  end if;
  if p_copia->>'commit' is distinct from p_claims->>'sha' then
    return time_agentes._recusar(v_proj.id, p_claims, p_copia, 'commit_diferente');
  end if;

  -- 3. Itens: valida tudo antes de gravar qualquer coisa (recusa o arquivo inteiro)
  for e, i in select x, o from jsonb_array_elements(p_copia->'itens') with ordinality t(x, o) loop
    if jsonb_typeof(e) <> 'object'
       or exists (select 1 from jsonb_object_keys(e) k2 where k2 <> all (c_campos)) then
      return time_agentes._recusar(v_proj.id, p_claims, p_copia, 'campo_desconhecido item ' || i);
    end if;
    for k in 1 .. array_length(c_textos, 1) loop
      if coalesce(jsonb_typeof(e->c_textos[k]), 'null') not in ('string', 'null') then
        return time_agentes._recusar(v_proj.id, p_claims, p_copia, 'tipo_invalido item ' || i);
      end if;
      v_txt := e->>c_textos[k];
      if length(v_txt) > c_limites[k] then
        return time_agentes._recusar(v_proj.id, p_claims, p_copia, 'texto_longo item ' || i);
      end if;
      if time_agentes._sensivel(v_txt) then
        return time_agentes._recusar(v_proj.id, p_claims, p_copia, 'dado_sensivel item ' || i);
      end if;
    end loop;
    if coalesce(jsonb_typeof(e->'prioridade'), 'null') not in ('number', 'null')
       or (jsonb_typeof(e->'prioridade') = 'number' and (e->>'prioridade') not in ('1', '2', '3')) then
      return time_agentes._recusar(v_proj.id, p_claims, p_copia, 'prioridade_invalida item ' || i);
    end if;
    if coalesce(e->>'id', '') !~ '^[A-Z][A-Z0-9]{0,9}-[0-9]{1,5}$' then
      return time_agentes._recusar(v_proj.id, p_claims, p_copia, 'id_invalido item ' || i);
    end if;
    if (e->>'id') = any (v_ids) then
      return time_agentes._recusar(v_proj.id, p_claims, p_copia, 'id_repetido item ' || i);
    end if;
    if coalesce(btrim(e->>'grupo'), '') = '' or coalesce(btrim(e->>'titulo'), '') = ''
       or coalesce(e->>'situacao', '') not in ('aberto', 'andamento', 'aguardando', 'vigiar', 'concluido')
       or coalesce(e->>'classe', '') not in ('normal', 'seguranca') then
      return time_agentes._recusar(v_proj.id, p_claims, p_copia, 'valor_fora_da_lista item ' || i);
    end if;
    v_ids := array_append(v_ids, e->>'id');
    n := time_agentes._normalizar_item(e);
    v_norm := array_append(v_norm, n);
    if n->>'classe' = 'seguranca' then v_seg_ids := array_append(v_seg_ids, n->>'id'); end if;
  end loop;

  -- passos e critérios
  for e, i in select x, o from jsonb_array_elements(coalesce(p_copia->'passos', '[]'::jsonb)) with ordinality t(x, o) loop
    if jsonb_typeof(e) <> 'object'
       or exists (select 1 from jsonb_object_keys(e) k2 where k2 not in ('ordem', 'texto', 'classe', 'item_ref'))
       or coalesce(jsonb_typeof(e->'texto'), 'null') not in ('string', 'null')
       or length(e->>'texto') > 3000
       or coalesce(e->>'classe', '') not in ('normal', 'seguranca')
       or (e->>'item_ref' is not null and e->>'item_ref' !~ '^[A-Z][A-Z0-9]{0,9}-[0-9]{1,5}$') then
      return time_agentes._recusar(v_proj.id, p_claims, p_copia, 'formato_invalido passo ' || i);
    end if;
    if time_agentes._sensivel(e->>'texto') then
      return time_agentes._recusar(v_proj.id, p_claims, p_copia, 'dado_sensivel passo ' || i);
    end if;
  end loop;
  for e in select x from jsonb_array_elements(coalesce(p_copia->'criterios', '[]'::jsonb)) t(x) loop
    if jsonb_typeof(e) <> 'object' or coalesce(e->>'nivel', '') not in ('1', '2', '3')
       or jsonb_typeof(e->'texto') is distinct from 'string' or length(e->>'texto') > 600
       or time_agentes._sensivel(e->>'texto') then
      return time_agentes._recusar(v_proj.id, p_claims, p_copia, 'criterio_invalido');
    end if;
    -- critério que fala de segurança não é guardado (o critério deve ser genérico)
    if not time_agentes._tem_palavra_seg(e->>'texto') then
      v_crit := v_crit || jsonb_build_array(jsonb_build_object('nivel', (e->>'nivel')::int, 'texto', e->>'texto'));
    end if;
  end loop;

  -- 4. Repositório público: o detalhe "protegido no repositório" não existe;
  --    não aceita cópia com item de segurança (parecer, N4, bônus).
  v_publico := p_claims->>'repository_visibility' = 'public';
  if v_publico and cardinality(v_seg_ids) > 0 then
    return time_agentes._recusar(v_proj.id, p_claims, p_copia, 'repositorio_publico_com_item_de_seguranca');
  end if;

  -- 5. Arquivo igual ao da última cópia aceita: só registra
  select s.resumo_arquivo, s.versao_leitor into v_ult from time_agentes.backlog_sincronizacoes s
   where s.projeto_id = v_proj.id and s.resultado = 'aceita' order by s.id desc limit 1;
  if not found then
    null;  -- primeira cópia do projeto
  elsif v_ult.resumo_arquivo = p_copia->>'resumo' and v_ult.versao_leitor = p_copia->>'versao_leitor' then
    insert into time_agentes.backlog_sincronizacoes(projeto_id, repositorio_id, ramo, evento, commit_sha, resultado,
                                                   lidos, lidos_normais, resumo_arquivo, versao_leitor)
    values (v_proj.id, v_proj.repositorio_id, v_proj.ramo, p_claims->>'event_name', p_claims->>'sha', 'sem_mudanca',
            cardinality(v_norm), cardinality(v_norm) - cardinality(v_seg_ids), p_copia->>'resumo', p_copia->>'versao_leitor');
    return jsonb_build_object('resultado', 'sem_mudanca');
  end if;

  -- 6. Grava numa operação só. A linha do diário vai por último, já com os
  --    números; as chaves estrangeiras para ela são conferidas no fim da transação.
  v_sinc := nextval(pg_get_serial_sequence('time_agentes.backlog_sincronizacoes', 'id'));
  begin
    k := 0;
    foreach n in array v_norm loop
      k := k + 1;
      v_lidos := v_lidos + 1;
      v_normal := n->>'classe' = 'normal';
      if v_normal then w_lidos := w_lidos + 1; end if;
      select * into v_old from time_agentes.backlog_itens b where b.projeto_id = v_proj.id and b.item_id = n->>'id';
      if not found then
        v_novos := v_novos + 1;
        if v_normal then w_novos := w_novos + 1; end if;
        insert into time_agentes.backlog_historico(projeto_id, item_id, sinc_id, campo, anterior, novo)
        values (v_proj.id, n->>'id', v_sinc, 'novo', null, n->>'situacao');
      else
        v_mudou := false;
        if v_old.situacao is distinct from n->>'situacao' then
          v_mudou := true;
          insert into time_agentes.backlog_historico(projeto_id, item_id, sinc_id, campo, anterior, novo)
          values (v_proj.id, n->>'id', v_sinc, 'situacao', v_old.situacao, n->>'situacao');
          if n->>'situacao' = 'concluido' then
            v_concl := v_concl + 1;
            if v_normal then w_concl := w_concl + 1; end if;
          end if;
        end if;
        if v_old.prioridade is distinct from (n->>'prioridade')::smallint then
          v_mudou := true;
          insert into time_agentes.backlog_historico(projeto_id, item_id, sinc_id, campo, anterior, novo)
          values (v_proj.id, n->>'id', v_sinc, 'prioridade', v_old.prioridade::text, n->>'prioridade');
        end if;
        if v_old.prazo is distinct from n->>'prazo' then
          v_mudou := true;
          insert into time_agentes.backlog_historico(projeto_id, item_id, sinc_id, campo, anterior, novo)
          values (v_proj.id, n->>'id', v_sinc, 'prazo', null, null);
        end if;
        if v_old.classe is distinct from n->>'classe' then
          v_mudou := true;
          insert into time_agentes.backlog_historico(projeto_id, item_id, sinc_id, campo, anterior, novo)
          values (v_proj.id, n->>'id', v_sinc, 'classe', v_old.classe, n->>'classe');
        end if;
        if v_old.sumiu then
          v_mudou := true;
          insert into time_agentes.backlog_historico(projeto_id, item_id, sinc_id, campo, anterior, novo)
          values (v_proj.id, n->>'id', v_sinc, 'sumiu', 'true', 'false');
        end if;
        if n->>'classe' = 'normal' and v_old.classe = 'normal' then
          if v_old.grupo is distinct from n->>'grupo' then
            v_mudou := true;
            insert into time_agentes.backlog_historico(projeto_id, item_id, sinc_id, campo, anterior, novo)
            values (v_proj.id, n->>'id', v_sinc, 'grupo', left(v_old.grupo, 150), left(n->>'grupo', 150));
          end if;
          if v_old.titulo is distinct from n->>'titulo' then
            v_mudou := true;
            insert into time_agentes.backlog_historico(projeto_id, item_id, sinc_id, campo, anterior, novo)
            values (v_proj.id, n->>'id', v_sinc, 'titulo', null, null);
          end if;
        end if;
        if v_mudou or row(v_old.grupo, v_old.titulo, v_old.descricao, v_old.origem, v_old.depende_de,
                          v_old.prioridade_motivo, v_old.situacao_texto, v_old.concluido_em, v_old.referencia)
                      is distinct from
                      row(n->>'grupo', n->>'titulo', n->>'descricao', n->>'origem', n->>'depende_de',
                          n->>'prioridade_motivo', n->>'situacao_texto', n->>'concluido_em', n->>'referencia') then
          v_alt := v_alt + 1;
          if v_normal then w_alt := w_alt + 1; end if;
        end if;
      end if;
      insert into time_agentes.backlog_itens as b (projeto_id, item_id, grupo, titulo, descricao, origem, depende_de,
          prioridade, prioridade_motivo, prazo, situacao_texto, situacao, concluido_em, referencia, classe, ordem,
          sumiu, ultima_sinc, atualizado_em)
      values (v_proj.id, n->>'id', n->>'grupo', n->>'titulo', n->>'descricao', n->>'origem', n->>'depende_de',
          (n->>'prioridade')::smallint, n->>'prioridade_motivo', n->>'prazo', n->>'situacao_texto', n->>'situacao',
          n->>'concluido_em', n->>'referencia', n->>'classe', k, false, v_sinc, now())
      on conflict (projeto_id, item_id) do update set
          grupo = excluded.grupo, titulo = excluded.titulo, descricao = excluded.descricao, origem = excluded.origem,
          depende_de = excluded.depende_de, prioridade = excluded.prioridade,
          prioridade_motivo = excluded.prioridade_motivo, prazo = excluded.prazo,
          situacao_texto = excluded.situacao_texto, situacao = excluded.situacao, concluido_em = excluded.concluido_em,
          referencia = excluded.referencia, classe = excluded.classe, ordem = excluded.ordem, sumiu = false,
          ultima_sinc = excluded.ultima_sinc, atualizado_em = excluded.atualizado_em;
    end loop;

    -- item que sumiu do arquivo não é apagado: vira alerta
    for r in update time_agentes.backlog_itens b set sumiu = true, ultima_sinc = v_sinc, atualizado_em = now()
              where b.projeto_id = v_proj.id and not b.sumiu and b.item_id <> all (v_ids)
             returning b.item_id, b.classe loop
      v_sumidos := v_sumidos + 1;
      if r.classe = 'normal' then w_sumidos := w_sumidos + 1; end if;
      insert into time_agentes.backlog_historico(projeto_id, item_id, sinc_id, campo, anterior, novo)
      values (v_proj.id, r.item_id, v_sinc, 'sumiu', 'false', 'true');
    end loop;

    -- próximos passos: substitui. Passo de segurança vai sem texto (N3.1).
    delete from time_agentes.backlog_passos where projeto_id = v_proj.id;
    for e, i in select x, o from jsonb_array_elements(coalesce(p_copia->'passos', '[]'::jsonb)) with ordinality t(x, o) loop
      select coalesce(array_agg(m[1]), '{}') into v_citados
        from regexp_matches(coalesce(e->>'texto', ''), '([A-Z][A-Z0-9]{0,9}-[0-9]{1,5})', 'g') m;
      if e->>'classe' = 'seguranca' or time_agentes._tem_palavra_seg(e->>'texto')
         or v_citados && v_seg_ids then
        insert into time_agentes.backlog_passos(projeto_id, ordem, texto, classe, item_ref)
        values (v_proj.id, i, null, 'seguranca',
                coalesce((select c from unnest(v_citados) c where c = any (v_seg_ids) limit 1),
                         e->>'item_ref', v_citados[1]));
      else
        insert into time_agentes.backlog_passos(projeto_id, ordem, texto, classe, item_ref)
        values (v_proj.id, i, e->>'texto', 'normal', coalesce(e->>'item_ref', v_citados[1]));
      end if;
    end loop;

    update time_agentes.projetos set criterios = v_crit, atualizado_no_arquivo = p_copia->>'atualizado_em'
     where id = v_proj.id;

    insert into time_agentes.backlog_sincronizacoes(id, projeto_id, repositorio_id, ramo, evento, commit_sha, resultado,
        lidos, novos, alterados, concluidos, sumidos,
        lidos_normais, novos_normais, alterados_normais, concluidos_normais, sumidos_normais, resumo_arquivo, versao_leitor)
    overriding system value
    values (v_sinc, v_proj.id, v_proj.repositorio_id, v_proj.ramo, p_claims->>'event_name', p_claims->>'sha', 'aceita',
            v_lidos, v_novos, v_alt, v_concl, v_sumidos, w_lidos, w_novos, w_alt, w_concl, w_sumidos,
            p_copia->>'resumo', p_copia->>'versao_leitor');
  exception when others then
    -- desfaz só as gravações deste bloco; o jti continua gasto
    return time_agentes._recusar(v_proj.id, p_claims, p_copia, 'erro_interno');
  end;

  return jsonb_build_object('resultado', 'aceita', 'lidos', v_lidos, 'novos', v_novos, 'alterados', v_alt,
                            'concluidos', v_concl, 'sumidos', v_sumidos);
end $$;

-- ---------------------------------------------------------------------
-- Fecha tudo e libera uma a uma (N2)
-- ---------------------------------------------------------------------
select time_agentes._fechar();

grant execute on function time_agentes_api.vitrine() to anon, authenticated;

grant execute on function
  time_agentes_api.meus_projetos(),
  time_agentes_api.backlog(text, boolean),
  time_agentes_api.historico_item(text, text),
  time_agentes_api.sincronizacoes(text),
  time_agentes_api.adm_projeto_salvar(text, text, text, bigint, bigint, text, text, boolean),
  time_agentes_api.adm_vitrine(text, boolean),
  time_agentes_api.adm_membro_incluir(text, boolean, boolean),
  time_agentes_api.adm_membro_ativar(uuid),
  time_agentes_api.adm_membro_desativar(uuid),
  time_agentes_api.adm_membro_projeto(uuid, text, boolean, boolean),
  time_agentes_api.adm_membros(),
  time_agentes_api.adm_acessos(int)
to authenticated;

grant execute on function time_agentes_api.receber_backlog(jsonb, jsonb) to service_role;

commit;
