-- =====================================================================
-- Revisão do QA (15/12/2026): casos que os testes 10 a 40 não cobriam.
-- Contas, fatores e sessões do _comum (fictícios, domínio .invalid).
--   A. porta da gestão: login apagado, desativação manual, sessão vencida,
--      sessão de outro login, autoativação por inclusão;
--   B. vazamento de item de segurança: contagens no diário, reclassificação
--      com palavra fora da lista, item que passa de normal a segurança;
--   C. recebimento: visibilidade ausente nas claims.
-- Casos marcados [DEFEITO] falham enquanto o defeito existir.
-- =====================================================================
create temp table _q(caso text primary key, r jsonb);
grant all on _q to public;

-- ---------- A1. login apagado (soft delete no Auth), token ainda válido ----------
update auth.users set deleted_at = now() where id = 'a0000000-0000-0000-0000-000000000003';
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _q select 'apagado', time_agentes_api.backlog('proj-a');
select pg_temp.dono();
update auth.users set deleted_at = null where id = 'a0000000-0000-0000-0000-000000000003';
insert into _chk(teste, obtido, esperado) values
 ('A1 login apagado no Auth (token ainda válido): negado como inativo',
  concat_ws('/', (select r::text from _q where caso = 'apagado'),
    (select resultado from time_agentes.acessos where user_id = 'a0000000-0000-0000-0000-000000000003' order by id desc limit 1)),
  '{"erro": "acesso_negado"}/negado_inativo');

-- ---------- A2. sessão com not_after vencido ----------
update auth.sessions set not_after = now() - interval '1 minute' where id = '50000000-0000-0000-0000-000000000003';
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _q select 'sessao_vencida', time_agentes_api.backlog('proj-a');
select pg_temp.dono();
update auth.sessions set not_after = null where id = '50000000-0000-0000-0000-000000000003';
insert into _chk(teste, obtido, esperado) values
 ('A2 sessão com not_after no passado: negado (aal) e sem suspender',
  concat_ws('/', (select r::text from _q where caso = 'sessao_vencida'),
    (select resultado from time_agentes.acessos where user_id = 'a0000000-0000-0000-0000-000000000003' order by id desc limit 1),
    (select ativo from time_agentes.membros where user_id = 'a0000000-0000-0000-0000-000000000003')),
  '{"erro": "acesso_negado"}/negado_aal/t');

-- ---------- A3. token de um login apontando a sessão aal2 de OUTRO login ----------
-- (o leitor …03 com o session_id da sessão do seg …04, que subiu com o fator f…04)
select pg_temp.como('a0000000-0000-0000-0000-000000000003', 'aal2', '50000000-0000-0000-0000-000000000004');
insert into _q select 'sessao_alheia', time_agentes_api.backlog('proj-a');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('A3 session_id de outro login: negado (a sessão precisa ser do próprio login)',
  (select r::text from _q where caso = 'sessao_alheia'), '{"erro": "acesso_negado"}');
update time_agentes.membros set ativo = true, suspenso_em = null, motivo_suspensao = null
 where user_id = 'a0000000-0000-0000-0000-000000000003';

-- ---------- A4. desativação manual e reativação ----------
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _q select 'desativar', time_agentes_api.adm_membro_desativar('a0000000-0000-0000-0000-000000000003');
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _q select 'desativado_le', time_agentes_api.backlog('proj-a');
insert into _q select 'desativado_hist', time_agentes_api.historico_item('proj-a', 'BL-001');
insert into _q select 'desativado_sinc', time_agentes_api.sincronizacoes('proj-a');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('A4 desativado manualmente: nenhuma consulta responde',
  concat_ws('/', (select r::text from _q where caso = 'desativado_le'), (select r::text from _q where caso = 'desativado_hist'),
                 (select r::text from _q where caso = 'desativado_sinc')),
  '{"erro": "acesso_negado"}/{"erro": "acesso_negado"}/{"erro": "acesso_negado"}'),
 ('A4 desativação manual registra o motivo', (select concat_ws('/', ativo, motivo_suspensao) from time_agentes.membros
    where user_id = 'a0000000-0000-0000-0000-000000000003'), 'f/manual');
update time_agentes.membros set ativo = true, suspenso_em = null, motivo_suspensao = null
 where user_id = 'a0000000-0000-0000-0000-000000000003';

-- ---------- A5. administrador suspenso não se reativa; inclusão não ativa ----------
update time_agentes.membros set ativo = false, suspenso_em = now(), motivo_suspensao = 'fator'
 where user_id = 'a0000000-0000-0000-0000-000000000002';
select pg_temp.como('a0000000-0000-0000-0000-000000000002');
insert into _q select 'auto_incluir', time_agentes_api.adm_membro_incluir('adm2@teste.invalid', true, true);
insert into _q select 'auto_ativar', time_agentes_api.adm_membro_ativar('a0000000-0000-0000-0000-000000000002');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('A5 administrador suspenso: não se reinclui nem se reativa; continua suspenso',
  concat_ws('/', (select r::text from _q where caso = 'auto_incluir'), (select r::text from _q where caso = 'auto_ativar'),
    (select ativo from time_agentes.membros where user_id = 'a0000000-0000-0000-0000-000000000002')),
  '{"erro": "acesso_negado"}/{"erro": "acesso_negado"}/f');
-- administrador ativo que se reinclui não muda o próprio estado de ativação
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _q select 'reincluir_outro', time_agentes_api.adm_membro_incluir('adm2@teste.invalid', false, true);
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('A5 reincluir um membro suspenso não o reativa (só adm_membro_ativar)',
  (select ativo::text from time_agentes.membros where user_id = 'a0000000-0000-0000-0000-000000000002'), 'false');
update time_agentes.membros set ativo = true, suspenso_em = null, motivo_suspensao = null
 where user_id = 'a0000000-0000-0000-0000-000000000002';

-- ---------- B1. [DEFEITO] contagem de itens de segurança para quem não lê segurança ----------
-- O leitor …03 vê 4 itens (os normais) em backlog(); o diário (sincronizacoes) e
-- os números devolvidos não podem permitir deduzir quantos são de segurança.
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _q select 'leitor_backlog', time_agentes_api.backlog('proj-a');
insert into _q select 'leitor_sinc', time_agentes_api.sincronizacoes('proj-a');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('B1 [DEFEITO] leitor sem segurança: "lidos" no diário igual ao número de itens que ele vê',
  (select (r->'sincronizacoes'->0->>'lidos') from _q where caso = 'leitor_sinc'),
  (select jsonb_array_length(r->'itens')::text from _q where caso = 'leitor_backlog'));

-- ---------- B2. [DEFEITO] reclassificação no servidor: palavras de falha fora da lista ----------
-- "Na dúvida, é segurança" (proposta 6.3; parecer N3.4). A lista negra do título
-- neutro conhece estas palavras, mas a regra que classifica não.
select pg_temp.servico();
insert into _q select 'reclass_lacuna', time_agentes_api.receber_backlog(pg_temp.claims(),
  (select c from (select :'copia'::jsonb as c) x)
   || jsonb_build_object('resumo', repeat('c', 64))
   || jsonb_build_object('itens', (select :'copia'::jsonb->'itens') || '[
     {"id":"QA-001","grupo":"Construção","titulo":"Corrigir injeção de SQL no filtro de busca","descricao":"ZZQA1","situacao":"aberto","classe":"normal"},
     {"id":"QA-002","grupo":"Construção","titulo":"Tratar CSRF no formulário de contato","descricao":"ZZQA2","situacao":"aberto","classe":"normal"},
     {"id":"QA-003","grupo":"Construção","titulo":"Fechar vulnerabilidade no envio de arquivos","descricao":"ZZQA3","situacao":"aberto","classe":"normal"},
     {"id":"QA-004","grupo":"Construção","titulo":"Corrigir bypass da tela de pagamento","descricao":"ZZQA4","situacao":"aberto","classe":"normal"}
   ]'::jsonb));
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('B2 cópia com os itens QA aceita', (select r->>'resultado' from _q where caso = 'reclass_lacuna'), 'aceita'),
 ('B2 [DEFEITO] injeção de SQL / CSRF / vulnerabilidade / bypass rotulados normal viram segurança no servidor',
  (select string_agg(item_id || '=' || classe, ',' order by item_id) from time_agentes.backlog_itens
    where projeto_id = 'proj-a' and item_id like 'QA-%'),
  'QA-001=seguranca,QA-002=seguranca,QA-003=seguranca,QA-004=seguranca');

-- ---------- B3. item normal que passa a segurança: o detalhe antigo sai do banco ----------
select pg_temp.servico();
insert into _q select 'vira_seg', time_agentes_api.receber_backlog(pg_temp.claims(),
  (select :'copia'::jsonb) || jsonb_build_object('resumo', repeat('d', 64))
   || jsonb_build_object('itens', (select jsonb_agg(case when e->>'id' = 'BL-002'
        then e || '{"grupo":"Segurança e privacidade","titulo":"Item de segurança","classe":"seguranca"}'::jsonb else e end order by o)
        from jsonb_array_elements(:'copia'::jsonb->'itens') with ordinality t(e, o))));
select pg_temp.dono();
-- vitrine ligada para provar que o item some do público
update time_agentes.projetos set vitrine_publica = true where id = 'proj-a';
select pg_temp.anon();
insert into _q select 'vitrine_depois', time_agentes_api.vitrine();
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _q select 'hist_reclass', time_agentes_api.historico_item('proj-a', 'BL-002');
select pg_temp.dono();
update time_agentes.projetos set vitrine_publica = false where id = 'proj-a';
insert into _chk(teste, obtido, esperado) values
 ('B3 normal -> segurança: aceita e sem descrição/origem/motivo/situação em texto',
  concat_ws('/', (select r->>'resultado' from _q where caso = 'vira_seg'),
    (select concat_ws('|', classe, coalesce(descricao, '-'), coalesce(origem, '-'), coalesce(prioridade_motivo, '-'),
                      coalesce(situacao_texto, '-')) from time_agentes.backlog_itens where projeto_id = 'proj-a' and item_id = 'BL-002')),
  'aceita/seguranca|-|-|-|-'),
 ('B3 normal -> segurança: a marca ZZNORMAL1 não fica em tabela nenhuma',
  (select count(*)::text from (select t::text s from time_agentes.backlog_itens t union all
     select t::text from time_agentes.backlog_historico t union all select t::text from time_agentes.backlog_passos t) x
    where s ~ 'ZZNORMAL1'), '0'),
 ('B3 normal -> segurança: some da vitrine',
  (select (r::text ~ 'BL-002')::text from _q where caso = 'vitrine_depois'), 'false'),
 ('B3 normal -> segurança: histórico vira "igual a inexistente" para quem não lê segurança',
  (select r::text from _q where caso = 'hist_reclass'), '{"historico": []}');

-- ---------- C1. claims sem repository_visibility (defesa em profundidade) ----------
-- A função ta-backlog sempre manda o campo; se faltar, o banco não pode supor "privado".
select pg_temp.servico();
insert into _q select 'sem_visib', time_agentes_api.receber_backlog(pg_temp.claims() - 'repository_visibility',
  (select :'copia'::jsonb) || jsonb_build_object('resumo', repeat('e', 64)));
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('C1 [DEFEITO baixo] claims sem repository_visibility com item de segurança: recusado',
  (select r->>'resultado' from _q where caso = 'sem_visib'), 'recusada');

-- ---------- A6. fator a mais (TOTP verificado) com a sessão ainda no fator guardado ----------
-- N1.2: "exatamente um" fator. O intruso cadastra o dele, mas a sessão aberta é a
-- do dono (subiu com o fator guardado). Também tem de negar e suspender.
-- O id do intruso é menor que o guardado, para que "o primeiro da lista" seja ele ou não
-- conforme a ordem física; o caso roda com as duas ordens.
insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status) values
 ('00000000-0000-0000-0000-0000000000a6', 'a0000000-0000-0000-0000-000000000004', 'intruso', 'totp', 'verified');
select pg_temp.como('a0000000-0000-0000-0000-000000000004');
insert into _q select 'fator_a_mais', time_agentes_api.backlog('proj-a');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('A6 dois TOTP verificados, sessão no fator guardado: negado e suspenso por fator',
  concat_ws('/', (select r::text from _q where caso = 'fator_a_mais'),
    (select concat_ws('|', ativo, motivo_suspensao) from time_agentes.membros where user_id = 'a0000000-0000-0000-0000-000000000004')),
  '{"erro": "acesso_negado"}/f|fator');
