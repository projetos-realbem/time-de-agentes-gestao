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
                           where not m.ativo and m.motivo_suspensao = 'fator'))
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
-- Fecha tudo e libera uma a uma (N2). A lista é a da 20261215b mais
-- adm_projetos(); _fechar() tira também as liberações anteriores.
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
  time_agentes_api.adm_membro_projeto(uuid, text, boolean, boolean),
  time_agentes_api.adm_membros(),
  time_agentes_api.adm_acessos(int)
to authenticated;

grant execute on function time_agentes_api.receber_backlog(jsonb, jsonb) to service_role;

commit;
