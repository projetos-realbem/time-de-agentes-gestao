-- =====================================================================
-- Leitura: quem vê o quê (proposta v2, seção 5.1) e a vitrine pública.
--   leitor sem segurança, leitor de segurança, administrador do painel,
--   histórico de item, diário, avisos da cópia, exportação registrada,
--   vitrine sem nada de segurança (nem contagem) e sem descrição.
-- =====================================================================
create temp table _r(caso text primary key, r jsonb);
grant all on _r to public;

select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'leitor', time_agentes_api.backlog('proj-a');
insert into _r select 'leitor_hist_seg', time_agentes_api.historico_item('proj-a', 'BL-010');
insert into _r select 'leitor_hist_nada', time_agentes_api.historico_item('proj-a', 'BL-999');
insert into _r select 'leitor_hist_ok', time_agentes_api.historico_item('proj-a', 'BL-001');
insert into _r select 'leitor_sinc', time_agentes_api.sincronizacoes('proj-a');
insert into _r select 'leitor_vitrine', time_agentes_api.adm_vitrine('proj-a', true);
insert into _r select 'leitor_acessos', time_agentes_api.adm_acessos();
insert into _r select 'leitor_export', time_agentes_api.backlog('proj-a', true);
select pg_temp.como('a0000000-0000-0000-0000-000000000004');
insert into _r select 'seg', time_agentes_api.backlog('proj-a');
insert into _r select 'seg_hist', time_agentes_api.historico_item('proj-a', 'BL-010');
insert into _r select 'seg_b', time_agentes_api.backlog('proj-b');
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'adm_meus', time_agentes_api.meus_projetos();
insert into _r select 'adm_b', time_agentes_api.backlog('proj-b');
insert into _r select 'adm_membros', time_agentes_api.adm_membros();
insert into _r select 'adm_acessos', time_agentes_api.adm_acessos(7);
select pg_temp.dono();

insert into _chk(teste, obtido, esperado) values
 ('leitor sem segurança: só itens normais',
  (select string_agg(i->>'id', ',' order by i->>'id') from _r, jsonb_array_elements(r->'itens') i where caso = 'leitor'),
  'BL-001,BL-002,BL-021,BL-040'),
 ('leitor sem segurança: nem contagem nem identificador de item de segurança na resposta',
  (select substring(r::text from 'BL-010|BL-020|BL-022|BL-030|BL-041|"seguranca"|Item de segurança') from _r where caso = 'leitor'), null),
 ('leitor sem segurança: só o passo normal', (select jsonb_array_length(r->'passos')::text from _r where caso = 'leitor'), '1'),
 ('leitor sem segurança: lê descrição e origem dos itens normais',
  (select i->>'descricao' from _r, jsonb_array_elements(r->'itens') i where caso = 'leitor' and i->>'id' = 'BL-002'),
  'Descrição normal ZZNORMAL1.'),
 ('leitor sem segurança: histórico de item de segurança igual ao de item inexistente',
  (select concat_ws('/', (select r::text from _r where caso = 'leitor_hist_seg'), (select r::text from _r where caso = 'leitor_hist_nada'))),
  '{"historico": []}/{"historico": []}'),
 ('leitor: histórico de item normal', (select r->'historico'->0->>'campo' from _r where caso = 'leitor_hist_ok'), 'novo'),
 ('leitor: diário da sincronização do projeto', (select r->'sincronizacoes'->0->>'resultado' from _r where caso = 'leitor_sinc'), 'aceita'),
 ('leitor não liga vitrine nem lê o registro de acessos',
  (select concat_ws('/', (select r::text from _r where caso = 'leitor_vitrine'), (select r::text from _r where caso = 'leitor_acessos'))),
  '{"erro": "acesso_negado"}/{"erro": "acesso_negado"}'),
 ('exportação fica registrada em acessos',
  (select count(*)::text from time_agentes.acessos where user_id = 'a0000000-0000-0000-0000-000000000003' and visao = 'backlog' and exportou), '1'),
 ('leitor de segurança: todos os itens, os de segurança com título neutro e sem detalhe',
  (select concat_ws('/', count(*), count(*) filter (where i->>'classe' = 'seguranca'),
                    count(*) filter (where i->>'classe' = 'seguranca' and i->>'descricao' is null and i->>'origem' is null))
     from _r, jsonb_array_elements(r->'itens') i where caso = 'seg'), '9/5/5'),
 ('leitor de segurança: passos de segurança só como "ver item"',
  (select string_agg(coalesce(p->>'texto', 'ver ' || coalesce(p->>'item_ref', '-')), '|' order by (p->>'ordem')::int)
     from _r, jsonb_array_elements(r->'passos') p where caso = 'seg' and p->>'classe' = 'seguranca'), 'ver BL-010|ver -'),
 ('leitor de segurança: histórico do item de segurança', (select r->'historico'->0->>'campo' from _r where caso = 'seg_hist'), 'novo'),
 ('leitor de segurança de proj-a não lê proj-b', (select r::text from _r where caso = 'seg_b'), '{"erro": "acesso_negado"}'),
 ('administrador do painel: todos os projetos',
  (select string_agg(p->>'id', ',' order by p->>'id') from _r, jsonb_array_elements(r->'projetos') p where caso = 'adm_meus'), 'proj-a,proj-b'),
 ('administrador do painel: segurança de qualquer projeto',
  (select count(*)::text from _r, jsonb_array_elements(r->'itens') i where caso = 'adm_b' and i->>'classe' = 'seguranca'), '1'),
 ('administrador do painel: lista de membros e de acessos',
  (select concat_ws('/', jsonb_array_length((select r->'membros' from _r where caso = 'adm_membros')),
                    jsonb_array_length((select r->'acessos' from _r where caso = 'adm_acessos')) > 0)), '5/t');

-- ---------- diário: quem não lê segurança vê só os números dos itens normais (QA 2) ----------
select pg_temp.como('a0000000-0000-0000-0000-000000000004');
insert into _r select 'seg_sinc', time_agentes_api.sincronizacoes('proj-a');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('diário: leitor sem segurança vê lidos/novos dos itens normais; leitor de segurança vê todos',
  concat_ws('/', (select r->'sincronizacoes'->0->>'lidos' from _r where caso = 'leitor_sinc'),
                 (select r->'sincronizacoes'->0->>'novos' from _r where caso = 'leitor_sinc'),
                 (select r->'sincronizacoes'->0->>'lidos' from _r where caso = 'seg_sinc')), '4/4/9');

-- recusa por repositório público com item de segurança e item de segurança que some
select pg_temp.servico();
create temp table _rec_pub as select time_agentes_api.receber_backlog(pg_temp.claims(p_extra => '{"repository_visibility":"public"}'),
  :'copia'::jsonb || '{"resumo":"abababababababababababababababababababababababababababababababab"}'::jsonb) r;
select pg_temp.dono();
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'leitor_pub', time_agentes_api.sincronizacoes('proj-a');
insert into _r select 'leitor_meus_pub', time_agentes_api.meus_projetos();
select pg_temp.como('a0000000-0000-0000-0000-000000000004');
insert into _r select 'seg_pub', time_agentes_api.sincronizacoes('proj-a');
select pg_temp.dono();
update time_agentes.backlog_itens set sumiu = true where projeto_id = 'proj-a' and item_id = 'BL-010';
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'leitor_sumiu', time_agentes_api.meus_projetos();
select pg_temp.como('a0000000-0000-0000-0000-000000000004');
insert into _r select 'seg_sumiu', time_agentes_api.meus_projetos();
select pg_temp.dono();
update time_agentes.backlog_itens set sumiu = false where projeto_id = 'proj-a' and item_id = 'BL-010';
insert into _chk(teste, obtido, esperado) values
 ('motivo "repositório público com item de segurança" mascarado para quem não lê segurança',
  concat_ws('/', (select r->'sincronizacoes'->0->>'motivo' from _r where caso = 'leitor_pub'),
    (select p->'copia'->'ultima_tentativa'->>'motivo' from _r, jsonb_array_elements(r->'projetos') p where caso = 'leitor_meus_pub'),
    (select r->'sincronizacoes'->0->>'motivo' from _r where caso = 'seg_pub')),
  'conteudo_recusado/conteudo_recusado/repositorio_publico_com_item_de_seguranca'),
 ('alerta "itens sumidos" de item de segurança só para quem lê segurança',
  concat_ws('/', (select p->'copia'->'alertas' ? 'itens_sumidos' from _r, jsonb_array_elements(r->'projetos') p where caso = 'leitor_sumiu'),
                 (select p->'copia'->'alertas' ? 'itens_sumidos' from _r, jsonb_array_elements(r->'projetos') p where caso = 'seg_sumiu')),
  'f/t');

-- ---------- avisos da cópia ----------
select pg_temp.servico();
create temp table _rec as select time_agentes_api.receber_backlog(pg_temp.claims(), '{"formato":2}'::jsonb) r;
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'avisos', time_agentes_api.meus_projetos();
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('última tentativa recusada aparece como aviso, com a última cópia boa',
  (select concat_ws('/', p->'copia'->'alertas', p->'copia'->'ultima_tentativa'->>'motivo', p->'copia'->'ultima_copia'->>'commit')
     from _r, jsonb_array_elements(r->'projetos') p where caso = 'avisos' and p->>'id' = 'proj-a'),
  '["ultima_copia_recusada"]/formato_invalido/1111111111111111111111111111111111111111');

-- ---------- vitrine pública ----------
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'liga', time_agentes_api.adm_vitrine('proj-a', true);
select pg_temp.anon();
create temp table _v as select time_agentes_api.vitrine() v;
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('administrador liga a vitrine de proj-a', (select r::text from _r where caso = 'liga'), '{"ok": true}'),
 ('vitrine: só o projeto ligado', (select string_agg(p->>'id', ',') from _v, jsonb_array_elements(v->'projetos') p), 'proj-a'),
 ('vitrine: só itens normais',
  (select string_agg(i->>'titulo', ',' order by i->>'titulo') from _v, jsonb_array_elements(v->'projetos') p, jsonb_array_elements(p->'itens') i),
  'Conferir o painel de vendas,Criar o plano de vendas,Melhorar o relatório mensal,Relatório de vendas entregue'),
 ('vitrine: prazo só com as datas',
  (select string_agg(i->>'prazo', ',') from _v, jsonb_array_elements(v->'projetos') p, jsonb_array_elements(p->'itens') i
    where i->>'prazo' is not null), '20/12/2026'),
 ('vitrine: números sem os itens de segurança (abertos/p1/concluídos)',
  (select concat_ws('/', p->'numeros'->>'abertos', p->'numeros'->>'prioridade_1', p->'numeros'->>'concluidos')
     from _v, jsonb_array_elements(v->'projetos') p), '3/1/1'),
 ('vitrine: sem descrição, origem, passos, nem qualquer sinal de segurança',
  -- sem o catálogo de agentes (migration f), que tem o papel "Segurança/LGPD" e não fala de itens
  (select ((v - 'catalogo')::text ~ 'descricao|origem|passos|ZZNORMAL|BL-010|BL-020|BL-022|BL-030|BL-041|seguranca|egurança|Riscos')::text from _v), 'false'),
 ('vitrine: cada item só com id, grupo, título, prioridade, prazo e situação',
  (select string_agg(distinct k, ',' order by k) from _v, jsonb_array_elements(v->'projetos') p,
          jsonb_array_elements(p->'itens') i, jsonb_object_keys(i) k), 'grupo,prazo,prioridade,situacao,titulo');

-- ---------- projeto desativado ----------
update time_agentes.projetos set ativo = false where id = 'proj-b';
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _r select 'b_inativo', time_agentes_api.backlog('proj-b');
select pg_temp.anon();
create temp table _v2 as select time_agentes_api.vitrine() v;
select pg_temp.dono();
update time_agentes.projetos set vitrine_publica = true where id = 'proj-b';
select pg_temp.anon();
create temp table _v3 as select time_agentes_api.vitrine() v;
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('projeto desativado: o leitor dele não lê mais', (select r::text from _r where caso = 'b_inativo'), '{"erro": "acesso_negado"}'),
 ('projeto desativado não aparece na vitrine, mesmo ligada',
  (select string_agg(p->>'id', ',') from _v3, jsonb_array_elements(v->'projetos') p), 'proj-a');
