-- =====================================================================
-- Números da visão geral em meus_projetos() (migration 20261215d; adendo v2
-- da tela, seção 5.2). Projeto proj-n com cópias controladas:
--   cópia 1: N-001 aberto P1, N-002 andamento, N-003 aguardando, N-004 vigiar P1,
--            N-005 e N-008 já entram concluídos, N-006 aberto,
--            S-001 segurança aberto P1, S-002 segurança andamento
--   cópia 2: só muda segurança (S-002 concluído, S-003 novo aberto P1)
--   cópia 3: muda os normais (N-006 concluído; N-003 sai do arquivo)
-- leitor …03 sem segurança e leitor …04 com segurança no mesmo projeto.
-- =====================================================================
create temp table _r(caso text primary key, r jsonb);
grant all on _r to public;

insert into time_agentes.projetos(id, nome, repositorio_id, repositorio_dono_id, ramo) values
 ('proj-n', 'Projeto N', 1003, 2001, 'main'),
 ('proj-c', 'Projeto C sem copia', 1004, 2001, 'main');
insert into time_agentes.membro_projeto(user_id, projeto_id, ve_seguranca) values
 ('a0000000-0000-0000-0000-000000000003', 'proj-n', false),
 ('a0000000-0000-0000-0000-000000000004', 'proj-n', true),
 ('a0000000-0000-0000-0000-000000000003', 'proj-c', false);

create function pg_temp.it(p_id text, p_sit text, p_pri int default null, p_seg boolean default false) returns jsonb
language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('id', p_id,
    'grupo', case when p_seg then 'Segurança' else 'Produto' end,
    'titulo', case when p_seg then 'Item de segurança' else 'Tarefa ' || p_id end,
    'situacao', p_sit, 'prioridade', p_pri, 'classe', case when p_seg then 'seguranca' else 'normal' end))
$$;
create function pg_temp.copia(p_sha text, p_itens jsonb) returns jsonb language sql as $$
  select jsonb_build_object('formato', 1, 'versao_leitor', '1.0.0', 'resumo', repeat(left(p_sha, 1), 64),
                            'commit', p_sha, 'itens', p_itens)
$$;
grant execute on function pg_temp.it(text, text, int, boolean), pg_temp.copia(text, jsonb) to public;

create temp table _copias(n int primary key, sha text, itens jsonb);
insert into _copias values
 (1, '3333333333333333333333333333333333333333', jsonb_build_array(
     pg_temp.it('N-001', 'aberto', 1), pg_temp.it('N-002', 'andamento', 2), pg_temp.it('N-003', 'aguardando'),
     pg_temp.it('N-004', 'vigiar', 1), pg_temp.it('N-005', 'concluido'), pg_temp.it('N-006', 'aberto'),
     pg_temp.it('N-008', 'concluido'),
     pg_temp.it('S-001', 'aberto', 1, true), pg_temp.it('S-002', 'andamento', 2, true))),
 (2, '4444444444444444444444444444444444444444', jsonb_build_array(
     pg_temp.it('N-001', 'aberto', 1), pg_temp.it('N-002', 'andamento', 2), pg_temp.it('N-003', 'aguardando'),
     pg_temp.it('N-004', 'vigiar', 1), pg_temp.it('N-005', 'concluido'), pg_temp.it('N-006', 'aberto'),
     pg_temp.it('N-008', 'concluido'),
     pg_temp.it('S-001', 'aberto', 1, true), pg_temp.it('S-002', 'concluido', 2, true), pg_temp.it('S-003', 'aberto', 1, true))),
 (3, '5555555555555555555555555555555555555555', jsonb_build_array(
     pg_temp.it('N-001', 'aberto', 1), pg_temp.it('N-002', 'andamento', 2),
     pg_temp.it('N-004', 'vigiar', 1), pg_temp.it('N-005', 'concluido'), pg_temp.it('N-006', 'concluido'),
     pg_temp.it('N-008', 'concluido'),
     pg_temp.it('S-001', 'aberto', 1, true), pg_temp.it('S-002', 'concluido', 2, true), pg_temp.it('S-003', 'aberto', 1, true)));
grant select on _copias to public;

-- ---------- projeto sem cópia aceita (só uma recusada) ----------
select pg_temp.servico();
create temp table _rc as select time_agentes_api.receber_backlog(pg_temp.claims(1004, 2001, 'refs/heads/main', null,
  '6666666666666666666666666666666666666666'), '{"formato":2}'::jsonb) r;
-- cópia 1
create temp table _c1 as select time_agentes_api.receber_backlog(pg_temp.claims(1003, 2001, 'refs/heads/main', null, sha),
  pg_temp.copia(sha, itens)) r from _copias where n = 1;
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'leitor_1', time_agentes_api.meus_projetos();
select pg_temp.como('a0000000-0000-0000-0000-000000000004');
insert into _r select 'seg_1', time_agentes_api.meus_projetos();
-- cópia 2: só itens de segurança mudam ou entram
select pg_temp.servico();
create temp table _c2 as select time_agentes_api.receber_backlog(pg_temp.claims(1003, 2001, 'refs/heads/main', null, sha),
  pg_temp.copia(sha, itens)) r from _copias where n = 2;
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'leitor_2', time_agentes_api.meus_projetos();
select pg_temp.como('a0000000-0000-0000-0000-000000000004');
insert into _r select 'seg_2', time_agentes_api.meus_projetos();
-- cópia 3: muda os normais
select pg_temp.servico();
create temp table _c3 as select time_agentes_api.receber_backlog(pg_temp.claims(1003, 2001, 'refs/heads/main', null, sha),
  pg_temp.copia(sha, itens)) r from _copias where n = 3;
select pg_temp.dono();
grant select on _c1, _c2, _c3, _rc to public;

-- histórico com datas controladas (como dono; o registro aceita inclusão):
--   N-005 concluído há exatamente 30 dias (no limite: conta)
--   N-008 concluído há 30 dias e 1 segundo (fora)
--   N-006 concluído também há 5 dias (reaberto e concluído de novo: conta uma vez)
--   N-001 concluído há 3 dias, mas hoje está aberto (não conta)
--   N-003 concluído há 2 dias e depois sumiu do arquivo (não conta)
insert into time_agentes.backlog_historico(projeto_id, item_id, sinc_id, campo, anterior, novo, em)
select 'proj-n', x.item, (select max(id) from time_agentes.backlog_sincronizacoes where projeto_id = 'proj-n'),
       'situacao', 'aberto', 'concluido', now() - x.idade
  from (values ('N-005', interval '30 days'), ('N-008', interval '30 days 1 second'), ('N-006', interval '5 days'),
               ('N-001', interval '3 days'), ('N-003', interval '2 days')) x(item, idade);
-- regra 5 do adendo: item de segurança P1 aberto concluído há 10 dias
-- (S-002 já está concluído; a passagem dele fica datada de 10 dias atrás)
insert into time_agentes.backlog_historico(projeto_id, item_id, sinc_id, campo, anterior, novo, em)
select 'proj-n', 'S-002', (select max(id) from time_agentes.backlog_sincronizacoes where projeto_id = 'proj-n'),
       'situacao', 'andamento', 'concluido', now() - interval '10 days';

-- N-003 estava concluído na última cópia em que apareceu
update time_agentes.backlog_itens set situacao = 'concluido' where projeto_id = 'proj-n' and item_id = 'N-003';
create temp table _a0 as select count(*) n from time_agentes.acessos;
grant select on _a0 to public;
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'leitor_3', time_agentes_api.meus_projetos();
select pg_temp.dono();
create temp table _a1 as select count(*) n from time_agentes.acessos;
select pg_temp.como('a0000000-0000-0000-0000-000000000004');
insert into _r select 'seg_3', time_agentes_api.meus_projetos();
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'adm_3', time_agentes_api.meus_projetos();
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _r select 'outro_3', time_agentes_api.meus_projetos();
select pg_temp.dono();

create function pg_temp.num(p_caso text, p_proj text default 'proj-n') returns text language sql as $$
  select coalesce((select concat_ws('/', p->'numeros'->>'abertos', p->'numeros'->>'prioridade_1',
                                    p->'numeros'->>'andamento', p->'numeros'->>'concluidos_30_dias')
                     from _r, jsonb_array_elements(r->'projetos') p where caso = p_caso and p->>'id' = p_proj), '(sem projeto)')
$$;

insert into _chk(teste, obtido, esperado) values
 ('pré-condição: as três cópias aceitas e a de proj-c recusada',
  concat_ws('/', (select r->>'resultado' from _c1), (select r->>'resultado' from _c2), (select r->>'resultado' from _c3),
                 (select r->>'resultado' from _rc)), 'aceita/aceita/aceita/recusada'),
 ('cópia 1, leitor sem segurança: abertos/P1/andamento/concluídos 30 dias (vigiar e segurança fora; já concluídos não contam)',
  pg_temp.num('leitor_1'), '4/1/1/0'),
 ('cópia 1, leitor de segurança: com os itens de segurança', pg_temp.num('seg_1'), '6/2/2/0'),
 ('leitor sem segurança: acrescentar e concluir itens de segurança não muda NENHUM número',
  concat_ws(' = ', pg_temp.num('leitor_1'), pg_temp.num('leitor_2')), '4/1/1/0 = 4/1/1/0'),
 ('leitor de segurança: a mesma cópia muda os números dele',
  pg_temp.num('seg_2'), '6/3/1/1'),
 ('leitor sem segurança: numeros só com as quatro chaves, e nenhum sinal de item de segurança na resposta',
  (select concat_ws('/', (select string_agg(k, ',' order by k) from jsonb_object_keys(p->'numeros') k),
                    (r::text ~ 'S-00|"seguranca"|Item de segurança|Segurança'))
     from _r, jsonb_array_elements(r->'projetos') p where caso = 'leitor_3' and p->>'id' = 'proj-n'),
  'abertos,andamento,concluidos_30_dias,prioridade_1/f'),
 ('cópia 3 + histórico: leitor sem segurança (sumido fora; 30 dias no limite conta, 1 s antes não; reaberto conta 1 vez)',
  pg_temp.num('leitor_3'), '2/1/1/2'),
 ('regra 5: leitor de segurança difere exatamente pelos itens de segurança (S-001 e S-003 abertos em P1; S-002 concluído, passagem datada de 10 dias atrás)',
  pg_temp.num('seg_3'), '4/3/1/3'),
 ('administrador do painel conta como quem lê segurança', pg_temp.num('adm_3'), '4/3/1/3'),
 ('projeto sem cópia aceita (só recusada): numeros nulo, e a chave existe',
  (select concat_ws('/', p ? 'numeros', jsonb_typeof(p->'numeros'))
     from _r, jsonb_array_elements(r->'projetos') p where caso = 'leitor_3' and p->>'id' = 'proj-c'), 't/null'),
 ('projeto com cópia: números de outro projeto não aparecem para quem não é leitor dele',
  pg_temp.num('outro_3'), '(sem projeto)'),
 ('meus_projetos com números grava uma linha só em acessos',
  concat_ws('/', (select n from _a1) - (select n from _a0),
    (select visao || ':' || resultado from time_agentes.acessos order by id desc offset 3 limit 1)), '1/meus_projetos:ok');

-- ---------- os números batem com o backlog() que a pessoa abre ----------
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'leitor_backlog', time_agentes_api.backlog('proj-n');
select pg_temp.como('a0000000-0000-0000-0000-000000000004');
insert into _r select 'seg_backlog', time_agentes_api.backlog('proj-n');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('os "abertos" batem com os itens em aberto do backlog() de cada um',
  concat_ws('/',
    (select count(*) from _r, jsonb_array_elements(r->'itens') i where caso = 'leitor_backlog' and not (i->>'sumiu')::boolean
        and i->>'situacao' in ('aberto', 'andamento', 'aguardando')),
    (select count(*) from _r, jsonb_array_elements(r->'itens') i where caso = 'seg_backlog' and not (i->>'sumiu')::boolean
        and i->>'situacao' in ('aberto', 'andamento', 'aguardando'))), '2/4');
