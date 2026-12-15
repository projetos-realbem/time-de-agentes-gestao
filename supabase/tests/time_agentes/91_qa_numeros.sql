-- =====================================================================
-- Revisão do QA da migration 20261215d (números da visão geral). Casos
-- que o 90_numeros não cobre:
--   A. item ABERTO que some do arquivo sai de abertos, P1 e andamento
--      (no 90, o único sumido estava concluído, e "not i.sumiu" na conta
--      principal podia ser retirado sem nenhum teste falhar).
--   B. segurança decidida POR PROJETO: quem lê segurança em proj-a e não
--      em proj-q recebe em proj-q os mesmos números de quem não lê nada.
--   C. item reclassificado para segurança sai dos números de quem não lê
--      segurança, inclusive de "concluídos em 30 dias", junto com o backlog().
--   D. números de quem não lê segurança batem, um a um, com o backlog().
--   E. membro desativado, sessão sem segundo fator e projeto inativo: nada
--      de números.
-- Dados fictícios.
-- =====================================================================
create temp table _q(caso text primary key, r jsonb);
grant all on _q to public;

insert into time_agentes.projetos(id, nome, repositorio_id, repositorio_dono_id, ramo, ativo) values
 ('proj-q', 'Projeto Q', 1013, 2001, 'main', true),
 ('proj-i', 'Projeto inativo', 1014, 2001, 'main', false);
insert into time_agentes.membro_projeto(user_id, projeto_id, ve_seguranca) values
 ('a0000000-0000-0000-0000-000000000003', 'proj-q', false),
 ('a0000000-0000-0000-0000-000000000004', 'proj-q', false),   -- lê segurança em proj-a, NÃO em proj-q
 ('a0000000-0000-0000-0000-000000000005', 'proj-q', true),
 ('a0000000-0000-0000-0000-000000000003', 'proj-i', false);

create function pg_temp.qit(p_id text, p_sit text, p_pri int default null, p_seg boolean default false) returns jsonb
language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('id', p_id,
    'grupo', case when p_seg then 'Segurança' else 'Produto' end,
    'titulo', case when p_seg then 'Item de segurança' else 'Tarefa ' || p_id end,
    'situacao', p_sit, 'prioridade', p_pri, 'classe', case when p_seg then 'seguranca' else 'normal' end))
$$;
create function pg_temp.qcop(p_sha text, p_itens jsonb) returns jsonb language sql as $$
  select jsonb_build_object('formato', 1, 'versao_leitor', '1.0.0', 'resumo', repeat(left(p_sha, 1), 64),
                            'commit', p_sha, 'itens', p_itens)
$$;
grant execute on function pg_temp.qit(text, text, int, boolean), pg_temp.qcop(text, jsonb) to public;

create temp table _qc(n int primary key, sha text, itens jsonb);
insert into _qc values
 -- cópia 1: tudo aberto
 (1, '7777777777777777777777777777777777777777', jsonb_build_array(
     pg_temp.qit('Q-001', 'aberto', 1), pg_temp.qit('Q-002', 'andamento', 1), pg_temp.qit('Q-003', 'aguardando', 1),
     pg_temp.qit('Q-004', 'aberto', 2), pg_temp.qit('S-101', 'aberto', 1, true))),
 -- cópia 2: Q-002 e Q-003 (abertos, P1) somem; Q-004 é concluído
 (2, '8888888888888888888888888888888888888888', jsonb_build_array(
     pg_temp.qit('Q-001', 'aberto', 1), pg_temp.qit('Q-004', 'concluido', 2), pg_temp.qit('S-101', 'aberto', 1, true))),
 -- cópia 3: Q-004 (concluído) vira item de segurança
 (3, '9999999999999999999999999999999999999999', jsonb_build_array(
     pg_temp.qit('Q-001', 'aberto', 1), pg_temp.qit('Q-004', 'concluido', 2, true), pg_temp.qit('S-101', 'aberto', 1, true)));
grant select on _qc to public;

select pg_temp.servico();
create temp table _q1 as select time_agentes_api.receber_backlog(pg_temp.claims(1013, 2001, 'refs/heads/main', null, sha),
  pg_temp.qcop(sha, itens)) r from _qc where n = 1;
create temp table _q2 as select time_agentes_api.receber_backlog(pg_temp.claims(1013, 2001, 'refs/heads/main', null, sha),
  pg_temp.qcop(sha, itens)) r from _qc where n = 2;
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _q select 'leitor_2', time_agentes_api.meus_projetos();
insert into _q select 'leitor_2_backlog', time_agentes_api.backlog('proj-q');
select pg_temp.como('a0000000-0000-0000-0000-000000000004');
insert into _q select 'segA_2', time_agentes_api.meus_projetos();
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _q select 'segQ_2', time_agentes_api.meus_projetos();
select pg_temp.servico();
create temp table _q3 as select time_agentes_api.receber_backlog(pg_temp.claims(1013, 2001, 'refs/heads/main', null, sha),
  pg_temp.qcop(sha, itens)) r from _qc where n = 3;
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _q select 'leitor_3', time_agentes_api.meus_projetos();
insert into _q select 'leitor_3_backlog', time_agentes_api.backlog('proj-q');
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _q select 'segQ_3', time_agentes_api.meus_projetos();
-- E: sessão só com senha (aal1)
select pg_temp.como('a0000000-0000-0000-0000-000000000003', 'aal1');
insert into _q select 'aal1', time_agentes_api.meus_projetos();
-- E: membro desativado
select pg_temp.dono();
update time_agentes.membros set ativo = false where user_id = 'a0000000-0000-0000-0000-000000000005';
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _q select 'desativado', time_agentes_api.meus_projetos();
select pg_temp.dono();
grant select on _q1, _q2, _q3 to public;

create function pg_temp.qnum(p_caso text, p_proj text default 'proj-q') returns text language sql as $$
  select coalesce((select concat_ws('/', p->'numeros'->>'abertos', p->'numeros'->>'prioridade_1',
                                    p->'numeros'->>'andamento', p->'numeros'->>'concluidos_30_dias')
                     from _q, jsonb_array_elements(r->'projetos') p where caso = p_caso and p->>'id' = p_proj), '(sem projeto)')
$$;
-- os mesmos quatro números, contados a partir do backlog() que a pessoa abre
-- (concluídos: itens concluídos visíveis cuja passagem está no histórico de 30 dias)
create function pg_temp.qnum_backlog(p_caso text) returns text language sql as $$
  select concat_ws('/',
    count(*) filter (where not (i->>'sumiu')::boolean and i->>'situacao' in ('aberto', 'andamento', 'aguardando')),
    count(*) filter (where not (i->>'sumiu')::boolean and i->>'situacao' in ('aberto', 'andamento', 'aguardando') and (i->>'prioridade')::int = 1),
    count(*) filter (where not (i->>'sumiu')::boolean and i->>'situacao' = 'andamento'),
    count(*) filter (where not (i->>'sumiu')::boolean and i->>'situacao' = 'concluido'
                       and exists (select 1 from time_agentes.backlog_historico h where h.projeto_id = 'proj-q'
                                     and h.item_id = i->>'id' and h.campo = 'situacao' and h.novo = 'concluido'
                                     and h.em >= now() - interval '30 days')))
    from _q, jsonb_array_elements(r->'itens') i where caso = p_caso
$$;

insert into _chk(teste, obtido, esperado) values
 ('QA d: pré-condição, três cópias de proj-q aceitas',
  concat_ws('/', (select r->>'resultado' from _q1), (select r->>'resultado' from _q2), (select r->>'resultado' from _q3)), 'aceita/aceita/aceita'),
 ('QA d (A): itens ABERTOS que somem do arquivo saem de abertos, P1 e andamento (leitor sem segurança)',
  pg_temp.qnum('leitor_2'), '1/1/0/1'),
 ('QA d (A): idem para quem lê segurança no projeto (S-101 aberto P1 a mais)',
  pg_temp.qnum('segQ_2'), '2/2/0/1'),
 ('QA d (B): quem lê segurança em OUTRO projeto recebe em proj-q os números de quem não lê',
  concat_ws(' = ', pg_temp.qnum('segA_2'), pg_temp.qnum('leitor_2')), '1/1/0/1 = 1/1/0/1'),
 ('QA d (C): item concluído reclassificado para segurança sai de "concluídos" de quem não lê segurança',
  pg_temp.qnum('leitor_3'), '1/1/0/0'),
 ('QA d (C): e continua em "concluídos" de quem lê segurança no projeto',
  pg_temp.qnum('segQ_3'), '2/2/0/1'),
 ('QA d (D): números de quem não lê segurança batem com o backlog() dele (cópia 2 e cópia 3)',
  concat_ws(' | ', pg_temp.qnum('leitor_2') = pg_temp.qnum_backlog('leitor_2_backlog'),
                   pg_temp.qnum('leitor_3') = pg_temp.qnum_backlog('leitor_3_backlog')), 't | t'),
 ('QA d (D): o backlog() de quem não lê segurança não traz nenhum item de segurança',
  (select count(*)::text from _q, jsonb_array_elements(r->'itens') i
    where caso in ('leitor_2_backlog', 'leitor_3_backlog') and (i->>'classe' <> 'normal' or i->>'id' in ('S-101', 'Q-004') and caso = 'leitor_3_backlog')), '0'),
 ('QA d (E): projeto inativo não aparece para o leitor (sem números dele)',
  pg_temp.qnum('leitor_3', 'proj-i'), '(sem projeto)'),
 ('QA d (E): sessão sem o segundo fator não recebe projetos nem números',
  coalesce((select r->>'erro' from _q where caso = 'aal1'), '(sem erro)') || '/' || ((select r from _q where caso = 'aal1') ? 'projetos')::text,
  'acesso_negado/false'),
 ('QA d (E): membro desativado não recebe projetos nem números',
  coalesce((select r->>'erro' from _q where caso = 'desativado'), '(sem erro)') || '/' || ((select r from _q where caso = 'desativado') ? 'projetos')::text,
  'acesso_negado/false');
