-- =====================================================================
-- Contrato da tela da gestão (migration 20261215c; spec da tela, seção 9):
--   adm_projetos()  cadastro completo, só administrador do painel;
--   backlog()       traz o caminho do arquivo;
--   meus_projetos() alerta de autenticador (B10) só para administrador,
--                   só números e data, sem linha extra em acessos.
-- =====================================================================
create temp table _r(caso text primary key, r jsonb);
grant all on _r to public;

-- ---------- 1. adm_projetos ----------
update time_agentes.projetos set repositorio_nome = 'org-ficticia/projeto-b', caminho = 'docs/outro/backlog.md',
       ativo = false where id = 'proj-b';
create temp table _n0 as select count(*) n from time_agentes.acessos;
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'adm', time_agentes_api.adm_projetos();
select pg_temp.dono();
create temp table _n1 as select count(*) n from time_agentes.acessos;
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'leitor', time_agentes_api.adm_projetos();
select pg_temp.como('a0000000-0000-0000-0000-000000000004');
insert into _r select 'seg', time_agentes_api.adm_projetos();
select pg_temp.como('a0000000-0000-0000-0000-000000000006');
insert into _r select 'labdame', time_agentes_api.adm_projetos();
select pg_temp.como('a0000000-0000-0000-0000-000000000001', 'aal1');
insert into _r select 'adm_aal1', time_agentes_api.adm_projetos();
select pg_temp.dono();
update time_agentes.projetos set repositorio_nome = null, caminho = 'docs/backlog.md', ativo = true where id = 'proj-b';

insert into _chk(teste, obtido, esperado) values
 ('adm_projetos: administrador do painel vê todos os projetos, inclusive o inativo',
  (select string_agg(p->>'id' || ':' || (p->>'ativo'), ',' order by p->>'id') from _r, jsonb_array_elements(r->'projetos') p
    where caso = 'adm'), 'proj-a:true,proj-b:false'),
 ('adm_projetos: cada projeto com exatamente os campos do cadastro',
  (select string_agg(distinct k, ',' order by k) from _r, jsonb_array_elements(r->'projetos') p, jsonb_object_keys(p) k
    where caso = 'adm'),
  -- 'pastas' entrou na migration e (fase 2, spec v3 9.6)
  'ativo,caminho,id,nome,pastas,ramo,repositorio_dono_id,repositorio_id,repositorio_nome,vitrine_publica'),
 ('adm_projetos: valores do cadastro de proj-b',
  (select concat_ws('|', p->>'nome', p->>'repositorio_nome', p->>'repositorio_id', p->>'repositorio_dono_id', p->>'ramo',
                    p->>'caminho', p->>'vitrine_publica')
     from _r, jsonb_array_elements(r->'projetos') p where caso = 'adm' and p->>'id' = 'proj-b'),
  'Projeto B|org-ficticia/projeto-b|1002|2001|oficial|docs/outro/backlog.md|false'),
 ('adm_projetos: identificadores do GitHub saem como número',
  (select jsonb_typeof(p->'repositorio_id') || '/' || jsonb_typeof(p->'repositorio_dono_id')
     from _r, jsonb_array_elements(r->'projetos') p where caso = 'adm' and p->>'id' = 'proj-a'), 'number/number'),
 ('adm_projetos: leitor, leitor de segurança e admin do Lab Dame recebem acesso_negado',
  (select string_agg(r::text, '/' order by caso) from _r where caso in ('labdame', 'leitor', 'seg')),
  '{"erro": "acesso_negado"}/{"erro": "acesso_negado"}/{"erro": "acesso_negado"}'),
 ('adm_projetos: administrador com token aal1 recebe acesso_negado',
  (select r::text from _r where caso = 'adm_aal1'), '{"erro": "acesso_negado"}'),
 ('adm_projetos: a consulta do administrador fica registrada (uma linha, ok)',
  (select concat_ws('/', (select n from _n1) - (select n from _n0),
     (select resultado from time_agentes.acessos where visao = 'adm_projetos'
         and user_id = 'a0000000-0000-0000-0000-000000000001' order by id limit 1))), '1/ok'),
 ('adm_projetos: a recusa do leitor fica registrada como negado_admin',
  (select resultado from time_agentes.acessos where visao = 'adm_projetos'
      and user_id = 'a0000000-0000-0000-0000-000000000003'), 'negado_admin'),
 ('adm_projetos: não muda nenhum dado (proj-b voltou ao original e nada novo em projetos)',
  (select count(*)::text from time_agentes.projetos), '2');

-- ---------- 2. backlog() com o caminho do arquivo ----------
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'bl_padrao', time_agentes_api.backlog('proj-a');
select pg_temp.dono();
update time_agentes.projetos set caminho = 'docs/planejamento/backlog.md' where id = 'proj-a';
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'bl_outro', time_agentes_api.backlog('proj-a');
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _r select 'bl_alheio', time_agentes_api.backlog('proj-a');
select pg_temp.dono();
update time_agentes.projetos set caminho = 'docs/backlog.md' where id = 'proj-a';
insert into _chk(teste, obtido, esperado) values
 ('backlog(): traz o caminho do arquivo do projeto',
  concat_ws('/', (select r->'projeto'->>'caminho' from _r where caso = 'bl_padrao'),
                 (select r->'projeto'->>'caminho' from _r where caso = 'bl_outro')),
  'docs/backlog.md/docs/planejamento/backlog.md'),
 ('backlog(): o projeto continua sem repositório, ramo e ids do GitHub (isso é só de adm_projetos)',
  (select string_agg(k, ',' order by k) from _r, jsonb_object_keys(r->'projeto') k where caso = 'bl_padrao'),
  'atualizado_no_arquivo,caminho,criterios,id,nome'),
 ('backlog(): quem não é leitor do projeto não recebe o caminho',
  (select r::text from _r where caso = 'bl_alheio'), '{"erro": "acesso_negado"}');

-- ---------- 3. alerta de autenticador em meus_projetos (B10) ----------
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'adm_limpo', time_agentes_api.meus_projetos();
select pg_temp.dono();

-- uma recusa antiga (fora da janela de 7 dias) e uma suspensão manual não contam
insert into time_agentes.acessos(user_id, em, ultima_em, visao, resultado)
values ('a0000000-0000-0000-0000-000000000005', now() - interval '8 days', now() - interval '8 days', 'backlog', 'negado_fator');
update time_agentes.membros set ativo = false, suspenso_em = now(), motivo_suspensao = 'manual'
 where user_id = 'a0000000-0000-0000-0000-000000000004';

-- membro de proj-b com um autenticador a mais: negado_fator e suspenso
insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status)
values ('f0000000-0000-0000-0000-0000000000c5', 'a0000000-0000-0000-0000-000000000005', 'outro', 'totp', 'verified');
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _r select 'fator', time_agentes_api.backlog('proj-b');
select pg_temp.dono();

create temp table _m0 as select count(*) n from time_agentes.acessos;
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'adm_alerta', time_agentes_api.meus_projetos();
select pg_temp.dono();
create temp table _m1 as select count(*) n from time_agentes.acessos;
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'leitor_meus', time_agentes_api.meus_projetos();
select pg_temp.dono();
-- leitor de segurança volta a ativo para conferir que ele também não recebe o alerta
update time_agentes.membros set ativo = true, suspenso_em = null, motivo_suspensao = null
 where user_id = 'a0000000-0000-0000-0000-000000000004';
select pg_temp.como('a0000000-0000-0000-0000-000000000004');
insert into _r select 'seg_meus', time_agentes_api.meus_projetos();
select pg_temp.dono();

insert into _chk(teste, obtido, esperado) values
 ('B10: recusa por autenticador gravada (pré-condição do caso)',
  (select concat_ws('/', (select r::text from _r where caso = 'fator'),
     (select motivo_suspensao from time_agentes.membros where user_id = 'a0000000-0000-0000-0000-000000000005'))),
  '{"erro": "acesso_negado"}/fator'),
 ('B10: administrador sem recusa recente recebe o alerta zerado',
  (select r->>'alerta_autenticador' from _r where caso = 'adm_limpo'),
  '{"recusas_7_dias": 0, "ativacoes_7_dias": 0, "ultima_recusa_em": null, "membros_suspensos": 0, '
  || '"resets_autenticador_7_dias": 0}'),
 ('B10: administrador vê 1 recusa nos 7 dias e 1 suspenso por fator (antiga e manual fora)',
  (select concat_ws('/', r->'alerta_autenticador'->>'recusas_7_dias', r->'alerta_autenticador'->>'membros_suspensos')
     from _r where caso = 'adm_alerta'), '1/1'),
 ('B10: quando é a data da recusa mais recente',
  (select ((r->'alerta_autenticador'->>'ultima_recusa_em')::timestamptz =
           (select max(em) from time_agentes.acessos where resultado = 'negado_fator' and em >= now() - interval '7 days'))::text
     from _r where caso = 'adm_alerta'), 'true'),
 ('B10: o alerta tem só os cinco números/data, sem identificador nem e-mail',
  (select concat_ws('/', (select string_agg(k, ',' order by k) from jsonb_object_keys(r->'alerta_autenticador') k),
                    (r->'alerta_autenticador')::text ~ 'a0000000|f0000000|@|user')
     from _r where caso = 'adm_alerta'), 'ativacoes_7_dias,membros_suspensos,recusas_7_dias,resets_autenticador_7_dias,ultima_recusa_em/f'),
 ('B10: meus_projetos do administrador grava só a própria linha em acessos (nenhuma de adm_membros/adm_acessos)',
  (select concat_ws('/', (select n from _m1) - (select n from _m0),
     (select string_agg(visao, ',') from (select visao from time_agentes.acessos order by id desc
                                           limit ((select n from _m1) - (select n from _m0))) x))), '1/meus_projetos'),
 ('B10: leitor e leitor de segurança não recebem a chave do alerta',
  (select string_agg((r ? 'alerta_autenticador')::text, '/' order by caso) from _r where caso in ('leitor_meus', 'seg_meus')),
  'false/false'),
 ('B10: leitor continua recebendo os projetos normalmente',
  (select string_agg(p->>'id', ',') from _r, jsonb_array_elements(r->'projetos') p where caso = 'leitor_meus'), 'proj-a');
