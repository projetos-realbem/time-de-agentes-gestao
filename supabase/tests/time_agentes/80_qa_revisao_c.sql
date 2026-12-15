-- =====================================================================
-- Revisão do QA da migration 20261215c (15/12/2026): casos que 60 e 70 não
-- cobriam. Contas, fatores e sessões do _comum (fictícios, domínio .invalid).
--   A. resetar: administrador com sessão encerrada ou com fator trocado;
--      reset de outro administrador do painel; ação repetida; fator não
--      verificado; membro que também é admin do Lab Dame;
--   B. login do Lab Dame que não é membro: incluir e depois resetar é
--      recusado (reset só de membro já ativado alguma vez; ajuste do Dev
--      Backend de 15/12/2026, antes o caso documentava que passava); a
--      inclusão registra o alvo pelo user_id, sem e-mail.
--   C. adm_projetos: administrador desativado; não grava nada além do acesso;
--   D. alerta: só recusa antiga não dá data; suspensos por fator de mais de
--      um membro; reset tira o membro da contagem de suspensos por fator.
-- A corrida entre reset e ativação não cabe numa transação só: ver o
-- roteiro do QA (duas sessões psql) no parecer.
-- =====================================================================
create temp table _q(caso text primary key, r jsonb);
grant all on _q to public;
create function pg_temp.auth_de(p uuid) returns text language sql as $$
  select concat_ws('/', (select count(*) from auth.mfa_factors where user_id = p),
                        (select count(*) from auth.sessions where user_id = p),
                        (select count(*) from auth.refresh_tokens where user_id = p::text))
$$;
grant execute on function pg_temp.auth_de(uuid) to public;
create temp table _foto as select u.id, pg_temp.auth_de(u.id) a from auth.users u;
grant select on _foto to public;

-- ---------- A1. administrador com aal2 no token, mas a sessão já foi encerrada ----------
select pg_temp.como('a0000000-0000-0000-0000-000000000001', 'aal2', '5000000f-0000-0000-0000-000000000001');
insert into _q select 'sessao_encerrada', time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-000000000003');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('A1 resetar: administrador com sessão encerrada (aal2 só no token) é recusado e nada muda',
  concat_ws('/', (select r::text from _q where caso = 'sessao_encerrada'),
    (select resultado from time_agentes.acessos where visao = 'adm_membro_resetar_autenticador' order by id desc limit 1),
    (select count(*) from _foto f where f.a <> pg_temp.auth_de(f.id))),
  '{"erro": "acesso_negado"}/negado_aal/0');

-- ---------- A2. administrador com um segundo autenticador (fator trocado) ----------
insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status)
values ('f0000000-0000-0000-0000-0000000000e1', 'a0000000-0000-0000-0000-000000000001', 'intruso', 'totp', 'verified');
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _q select 'adm_fator_trocado', time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-000000000002');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('A2 resetar: administrador com autenticador a mais é recusado, suspenso, e o outro administrador fica intacto',
  concat_ws('/', (select r::text from _q where caso = 'adm_fator_trocado'),
    (select motivo_suspensao from time_agentes.membros where user_id = 'a0000000-0000-0000-0000-000000000001'),
    (select a = pg_temp.auth_de(id) from _foto where id = 'a0000000-0000-0000-0000-000000000002'),
    (select ativo from time_agentes.membros where user_id = 'a0000000-0000-0000-0000-000000000002')),
  '{"erro": "acesso_negado"}/fator/t/t');
delete from auth.mfa_factors where id = 'f0000000-0000-0000-0000-0000000000e1';
update time_agentes.membros set ativo = true, suspenso_em = null, motivo_suspensao = null
 where user_id = 'a0000000-0000-0000-0000-000000000001';

-- ---------- A3. administrador reseta OUTRO administrador do painel; ação repetida ----------
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _q select 'adm2_1', time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-000000000002');
insert into _q select 'adm2_2', time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-000000000002');
insert into _q select 'adm1_segue', time_agentes_api.adm_membros();
select pg_temp.como('a0000000-0000-0000-0000-000000000002');
insert into _q select 'adm2_depois', time_agentes_api.adm_membros();
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('A3 resetar: outro administrador do painel pode ser resetado e fica suspenso',
  concat_ws('/', (select r->>'ok' from _q where caso = 'adm2_1'),
    pg_temp.auth_de('a0000000-0000-0000-0000-000000000002'),
    (select concat_ws(',', ativo, motivo_suspensao, admin_painel) from time_agentes.membros
      where user_id = 'a0000000-0000-0000-0000-000000000002'),
    (select r::text from _q where caso = 'adm2_depois')),
  'true/0/0/0/f,manual,t/{"erro": "acesso_negado"}'),
 ('A3 resetar repetido: responde ok com zero apagado e fica registrado duas vezes',
  concat_ws('/', (select r::text from _q where caso = 'adm2_2'),
    (select count(*) from time_agentes.acessos where visao = 'adm_membro_resetar_autenticador' and resultado = 'ok'
        and filtros->>'alvo' = 'a0000000-0000-0000-0000-000000000002')),
  '{"ok": true, "sessoes_encerradas": 0, "autenticadores_apagados": 0}/2'),
 ('A3 quem resetou continua com acesso (não foi atingido)',
  (select (r ? 'membros')::text from _q where caso = 'adm1_segue'), 'true'),
 ('A3 os demais logins não foram atingidos',
  (select count(*)::text from _foto f where f.id <> 'a0000000-0000-0000-0000-000000000002' and f.a <> pg_temp.auth_de(f.id)), '0');

-- ---------- A4. fator não verificado (cadastro pela metade) também sai ----------
insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status)
values ('f0000000-0000-0000-0000-0000000000b5', 'a0000000-0000-0000-0000-000000000005', 'pela metade', 'totp', 'unverified');
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _q select 'nao_verificado', time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-000000000005');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('A4 resetar: apaga também o autenticador não verificado',
  concat_ws('/', (select r->>'autenticadores_apagados' from _q where caso = 'nao_verificado'),
    pg_temp.auth_de('a0000000-0000-0000-0000-000000000005')), '2/0/0/0');

-- ---------- A5. membro do painel que também é admin do Lab Dame ----------
-- (efeito documentado no LEIAME: o login é do projeto inteiro)
insert into time_agentes.membros(user_id, fator_id, admin_painel, ativo, ativado_em) values
 ('a0000000-0000-0000-0000-000000000006', 'f0000000-0000-0000-0000-000000000006', false, true, now() - interval '1 day');
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _q select 'labdame_membro', time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-000000000006');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('A5 resetar membro que também é admin do Lab Dame: o login perde autenticador e TODAS as sessões (também as do Lab Dame); public.admins intacto',
  concat_ws('/', (select r->>'ok' from _q where caso = 'labdame_membro'),
    pg_temp.auth_de('a0000000-0000-0000-0000-000000000006'),
    (select count(*) from public.admins where email = 'labdame@teste.invalid')), 'true/0/0/0/1');
delete from time_agentes.membros where user_id = 'a0000000-0000-0000-0000-000000000006';

-- ---------- B. incluir e resetar quem não era membro: recusado ----------
-- O login comum …07 recebe um autenticador (como se usasse o Lab Dame com 2FA).
insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status)
values ('f0000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000007', 'lab dame', 'totp', 'verified');
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _q select 'b_antes', time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-000000000007');
insert into _q select 'b_incluir', time_agentes_api.adm_membro_incluir('novo@teste.invalid');
insert into _q select 'b_depois', time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-000000000007');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('B login de fora: recusado direto, e incluir + resetar também é recusado (nunca ativado); autenticador e sessões intactos',
  concat_ws('/', (select r->>'erro' from _q where caso = 'b_antes'), (select r->>'ok' from _q where caso = 'b_incluir'),
    (select r->>'erro' from _q where caso = 'b_depois'), pg_temp.auth_de('a0000000-0000-0000-0000-000000000007')),
  'nao_e_membro/true/membro_nunca_ativado/1/1/1'),
 ('B a inclusão registra o alvo pelo user_id, sem e-mail',
  (select filtros::text from time_agentes.acessos where visao = 'adm_membro_incluir' order by id desc limit 1),
  '{"alvo": "a0000000-0000-0000-0000-000000000007"}');

-- ---------- C. adm_projetos ----------
create temp table _p0 as select md5(string_agg(row(p.*)::text, ',' order by p.id)) h from time_agentes.projetos p;
grant select on _p0 to public;
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _q select 'c_ok', time_agentes_api.adm_projetos();
select pg_temp.dono();
update time_agentes.membros set ativo = false, suspenso_em = now(), motivo_suspensao = 'manual'
 where user_id = 'a0000000-0000-0000-0000-000000000001';
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _q select 'c_desativado', time_agentes_api.adm_projetos();
select pg_temp.como('a0000000-0000-0000-0000-000000000007', 'aal1');
insert into _q select 'c_login_comum', time_agentes_api.adm_projetos();
select pg_temp.dono();
update time_agentes.membros set ativo = true, suspenso_em = null, motivo_suspensao = null
 where user_id = 'a0000000-0000-0000-0000-000000000001';
insert into _chk(teste, obtido, esperado) values
 ('C adm_projetos: administrador desativado e login comum recebem acesso_negado',
  concat_ws('/', (select r::text from _q where caso = 'c_desativado'), (select r::text from _q where caso = 'c_login_comum'),
    (select resultado from time_agentes.acessos where visao = 'adm_projetos' and user_id = 'a0000000-0000-0000-0000-000000000001'
      order by id desc limit 1)),
  '{"erro": "acesso_negado"}/{"erro": "acesso_negado"}/negado_inativo'),
 ('C adm_projetos: não traz critérios nem itens do backlog, e não muda projetos',
  concat_ws('/', (select bool_or(p ? 'criterios' or p ? 'itens')::text from _q, jsonb_array_elements(r->'projetos') p where caso = 'c_ok'),
    (select h = (select md5(string_agg(row(p.*)::text, ',' order by p.id)) from time_agentes.projetos p) from _p0)),
  'false/t');

-- ---------- D. alerta de autenticador ----------
-- só recusa antiga: zero e sem data
insert into time_agentes.acessos(user_id, em, ultima_em, visao, resultado)
values ('a0000000-0000-0000-0000-000000000005', now() - interval '7 days 1 minute', now() - interval '7 days', 'backlog', 'negado_fator');
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _q select 'd_antiga', time_agentes_api.meus_projetos();
select pg_temp.dono();
-- dois membros suspensos por fator
update time_agentes.membros set ativo = false, suspenso_em = now(), motivo_suspensao = 'fator'
 where user_id in ('a0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000004');
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _q select 'd_dois', time_agentes_api.meus_projetos();
-- o administrador reseta um deles (celular perdido): sai da contagem de suspensos por fator
insert into _q select 'd_reset', time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-000000000004');
insert into _q select 'd_depois', time_agentes_api.meus_projetos();
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('D alerta: a recusa de 7 dias e 1 minuto atrás fica fora (só a do caso A2 conta)',
  (select concat_ws('/', r->'alerta_autenticador'->>'recusas_7_dias',
     (r->'alerta_autenticador'->>'ultima_recusa_em')::timestamptz > now() - interval '7 days')
     from _q where caso = 'd_antiga'), '1/t'),
 ('D alerta: dois membros suspensos por fator contam 2',
  (select r->'alerta_autenticador'->>'membros_suspensos' from _q where caso = 'd_dois'), '2'),
 ('D [COMPORTAMENTO ATUAL] reset de suspenso por fator troca o motivo para manual e tira da contagem do alerta',
  concat_ws('/', (select r->'alerta_autenticador'->>'membros_suspensos' from _q where caso = 'd_depois'),
    (select motivo_suspensao from time_agentes.membros where user_id = 'a0000000-0000-0000-0000-000000000004')),
  '1/manual');
