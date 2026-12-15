-- =====================================================================
-- Celular perdido: adm_membro_resetar_autenticador (migration 20261215c).
--   só administrador do painel; nunca a si mesmo; só membro do painel (o
--   cadastro de logins é do projeto inteiro: login do Lab Dame que não é
--   membro fica intocado); apaga os fatores, encerra as sessões, suspende;
--   ninguém mais é afetado; fica registrado em acessos; o ciclo termina com
--   novo autenticador e nova ativação.
-- =====================================================================
create temp table _r(caso text primary key, r jsonb);
grant all on _r to public;

-- foto do Auth de cada login: fatores/sessões/refresh tokens/desafios
create function pg_temp.auth_de(p uuid) returns text language sql as $$
  select concat_ws('/', (select count(*) from auth.mfa_factors where user_id = p),
                        (select count(*) from auth.sessions where user_id = p),
                        (select count(*) from auth.refresh_tokens where user_id = p::text),
                        (select count(*) from auth.mfa_challenges c join auth.mfa_factors f on f.id = c.factor_id
                          where f.user_id = p))
$$;
-- refresh token antigo, sem sessão, do alvo (tem de sair também)
insert into auth.refresh_tokens(token, user_id, revoked, session_id)
values ('rt-ficticio-antigo', 'a0000000-0000-0000-0000-000000000003', false, null);
create temp table _foto as
  select u.id, pg_temp.auth_de(u.id) as auth, (select row(m.*)::text from time_agentes.membros m where m.user_id = u.id) as membro
    from auth.users u;
-- login comum (não membro) com autenticador
insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status)
values ('f0000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000007', 'autenticador', 'totp', 'verified');
create temp table _foto7 as select pg_temp.auth_de('a0000000-0000-0000-0000-000000000007') auth;
grant select on _foto, _foto7 to public;

-- ---------- quem não pode ----------
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'leitor', time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-000000000004');
select pg_temp.como('a0000000-0000-0000-0000-000000000004');
insert into _r select 'seg', time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-000000000003');
select pg_temp.como('a0000000-0000-0000-0000-000000000006');
insert into _r select 'labdame', time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-000000000003');
select pg_temp.como('a0000000-0000-0000-0000-000000000001', 'aal1');
insert into _r select 'adm_aal1', time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-000000000003');
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'si_mesmo', time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-000000000001');
insert into _r select 'nulo', time_agentes_api.adm_membro_resetar_autenticador(null);
insert into _r select 'nao_membro', time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-000000000006');
insert into _r select 'nao_membro2', time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-000000000007');
insert into _r select 'inexistente', time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-0000000000ff');
select pg_temp.anon();
insert into _r select 'anon', to_jsonb(pg_temp.um($q$select time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-000000000003')::text$q$));
select pg_temp.servico();
insert into _r select 'servico', to_jsonb(pg_temp.um($q$select time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-000000000003')::text$q$));
select pg_temp.dono();

insert into _chk(teste, obtido, esperado) values
 ('resetar: leitor, leitor de segurança, admin do Lab Dame e administrador com aal1 recebem acesso_negado',
  (select string_agg(r::text, '|' order by caso) from _r where caso in ('adm_aal1', 'labdame', 'leitor', 'seg')),
  '{"erro": "acesso_negado"}|{"erro": "acesso_negado"}|{"erro": "acesso_negado"}|{"erro": "acesso_negado"}'),
 ('resetar: anon e chave de serviço nem executam',
  (select string_agg(r #>> '{}', '|' order by caso) from _r where caso in ('anon', 'servico')), 'erro|erro'),
 ('resetar: administrador não reseta a si mesmo nem nulo',
  (select string_agg(r::text, '|' order by caso) from _r where caso in ('nulo', 'si_mesmo')),
  '{"erro": "nao_permitido"}|{"erro": "nao_permitido"}'),
 ('resetar: login que não é membro do painel (admin do Lab Dame, login comum, inexistente) é recusado',
  (select string_agg(r::text, '|' order by caso) from _r where caso in ('inexistente', 'nao_membro', 'nao_membro2')),
  '{"erro": "nao_e_membro"}|{"erro": "nao_e_membro"}|{"erro": "nao_e_membro"}'),
 ('resetar: nenhuma tentativa recusada mexeu no Auth ou em membros',
  (select count(*)::text from _foto f where f.auth <> pg_temp.auth_de(f.id) and f.id <> 'a0000000-0000-0000-0000-000000000007'
       or f.membro is distinct from (select row(m.*)::text from time_agentes.membros m where m.user_id = f.id)), '0'),
 ('resetar: login comum que não é membro mantém o autenticador',
  (select (auth = pg_temp.auth_de('a0000000-0000-0000-0000-000000000007'))::text from _foto7), 'true'),
 ('resetar: recusa do leitor registrada como negado_admin, com o alvo',
  (select concat_ws('/', resultado, filtros->>'alvo') from time_agentes.acessos
    where visao = 'adm_membro_resetar_autenticador' and user_id = 'a0000000-0000-0000-0000-000000000003'),
  'negado_admin/a0000000-0000-0000-0000-000000000004');

-- ---------- o administrador reseta o leitor (…03) ----------
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'ok', time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-000000000003');
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'alvo_depois', time_agentes_api.backlog('proj-a');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('resetar: responde ok com o que apagou', (select r::text from _r where caso = 'ok'),
  '{"ok": true, "sessoes_encerradas": 1, "autenticadores_apagados": 1}'),
 ('resetar: o alvo fica sem fator, sem sessão, sem refresh token (nem o antigo) e sem desafio',
  pg_temp.auth_de('a0000000-0000-0000-0000-000000000003'), '0/0/0/0'),
 ('resetar: o alvo fica suspenso (inativo, manual, sem fator guardado)',
  (select concat_ws('/', ativo, motivo_suspensao, fator_id is null, suspenso_em is not null) from time_agentes.membros
    where user_id = 'a0000000-0000-0000-0000-000000000003'), 'f/manual/t/t'),
 ('resetar: o token que o alvo ainda tiver não lê mais nada',
  (select r::text from _r where caso = 'alvo_depois'), '{"erro": "acesso_negado"}'),
 ('resetar: nenhum outro login foi afetado (Auth e membros iguais)',
  (select count(*)::text from _foto f
    where f.id not in ('a0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000007')
      and (f.auth <> pg_temp.auth_de(f.id)
           or f.membro is distinct from (select row(m.*)::text from time_agentes.membros m where m.user_id = f.id))), '0'),
 ('resetar: login comum continua com o autenticador depois do reset de outro',
  (select (auth = pg_temp.auth_de('a0000000-0000-0000-0000-000000000007'))::text from _foto7), 'true'),
 ('resetar: fica registrado em acessos (ok, com o alvo)',
  (select concat_ws('/', resultado, filtros->>'alvo') from time_agentes.acessos
    where visao = 'adm_membro_resetar_autenticador' and user_id = 'a0000000-0000-0000-0000-000000000001'
      and resultado = 'ok' and filtros->>'alvo' = 'a0000000-0000-0000-0000-000000000003'),
  'ok/a0000000-0000-0000-0000-000000000003'),
 ('resetar: não conta como alerta de autenticador (B10)',
  (select count(*)::text from time_agentes.acessos where resultado = 'negado_fator'), '0');

-- ---------- ciclo: novo autenticador, nova ativação, volta a ler ----------
insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status)
values ('f0000000-0000-0000-0000-0000000000a3', 'a0000000-0000-0000-0000-000000000003', 'celular novo', 'totp', 'verified');
insert into auth.sessions(id, user_id, aal, factor_id)
values ('50000000-0000-0000-0000-0000000000a3', 'a0000000-0000-0000-0000-000000000003', 'aal2', 'f0000000-0000-0000-0000-0000000000a3');
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'reativar_sem_entrar', time_agentes_api.adm_membro_ativar('a0000000-0000-0000-0000-000000000003');
-- a pessoa entra no painel com o celular novo e vê "ainda não ativado"
select pg_temp.como('a0000000-0000-0000-0000-000000000003', 'aal2', '50000000-0000-0000-0000-0000000000a3');
insert into _r select 'entra_inativo', time_agentes_api.meus_projetos();
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'reativar', time_agentes_api.adm_membro_ativar('a0000000-0000-0000-0000-000000000003');
select pg_temp.como('a0000000-0000-0000-0000-000000000003', 'aal2', '50000000-0000-0000-0000-0000000000a3');
insert into _r select 'volta', time_agentes_api.backlog('proj-a');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('resetar: com o autenticador novo mas sem entrar de novo no painel, a ativação é recusada',
  concat_ws('/', (select r->>'erro' from _r where caso = 'reativar_sem_entrar'),
                 (select r::text from _r where caso = 'entra_inativo')),
  'pessoa_nao_entrou_no_painel/{"erro": "acesso_negado"}'),
 ('M1: token antigo do alvo depois do reset (sessão encerrada) fica como negado_aal e não serve de prova de presença',
  (select string_agg(resultado, ',' order by id) from time_agentes.acessos
    where user_id = 'a0000000-0000-0000-0000-000000000003' and visao in ('backlog', 'meus_projetos') and resultado <> 'ok'),
  'negado_aal,negado_inativo'),
 ('resetar: depois do novo autenticador, a ativação mostra o nome dele e o membro volta a ler',
  concat_ws('/', (select r->>'autenticador' from _r where caso = 'reativar'),
                 (select fator_id::text from time_agentes.membros where user_id = 'a0000000-0000-0000-0000-000000000003'),
                 (select (r ? 'itens')::text from _r where caso = 'volta')),
  'celular novo/f0000000-0000-0000-0000-0000000000a3/true');

-- ---------- revisão do QA da c: só membro já ativado; recusa registrada como recusa ----------
insert into auth.users(id, email) values ('a0000000-0000-0000-0000-000000000008', 'incluido@teste.invalid');
insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status)
values ('f0000000-0000-0000-0000-000000000008', 'a0000000-0000-0000-0000-000000000008', 'autenticador', 'totp', 'verified');
insert into auth.sessions(id, user_id, aal, factor_id)
values ('50000000-0000-0000-0000-000000000008', 'a0000000-0000-0000-0000-000000000008', 'aal2', 'f0000000-0000-0000-0000-000000000008');
create temp table _foto8 as select pg_temp.auth_de('a0000000-0000-0000-0000-000000000008') auth;
grant select on _foto8 to public;
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'q_incluir', time_agentes_api.adm_membro_incluir('incluido@teste.invalid');
insert into _r select 'q_reset_incluido', time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-000000000008');
insert into _r select 'q_incluir_sem_login', time_agentes_api.adm_membro_incluir('ninguem@teste.invalid');
insert into _r select 'q_desativar_si', time_agentes_api.adm_membro_desativar('a0000000-0000-0000-0000-000000000001');
select pg_temp.dono();
create temp table _apos8 as select pg_temp.auth_de('a0000000-0000-0000-0000-000000000008') auth;
insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status)
values ('f0000000-0000-0000-0000-0000000000a8', 'a0000000-0000-0000-0000-000000000008', 'outro', 'totp', 'verified');
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'q_ativar_incluido_2', time_agentes_api.adm_membro_ativar('a0000000-0000-0000-0000-000000000008');
select pg_temp.dono();
delete from auth.mfa_factors where id = 'f0000000-0000-0000-0000-0000000000a8';
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
-- ataque do gate da página (M1): incluir + ativar + resetar um login que nunca entrou no painel
insert into _r select 'q_ativar_incluido', time_agentes_api.adm_membro_ativar('a0000000-0000-0000-0000-000000000008');
insert into _r select 'q_reset_ativado', time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-000000000008');
select pg_temp.dono();
create temp table _ataque8 as select pg_temp.auth_de('a0000000-0000-0000-0000-000000000008') auth,
  (select concat_ws(',', ativo, fator_id, ativado_em) from time_agentes.membros where user_id = 'a0000000-0000-0000-0000-000000000008') membro;
-- tentativa velha (31 minutos) ou de outro login não serve
insert into time_agentes.acessos(user_id, em, ultima_em, visao, resultado)
values ('a0000000-0000-0000-0000-000000000008', now() - interval '31 minutes', now() - interval '31 minutes', 'meus_projetos', 'negado_inativo'),
       ('a0000000-0000-0000-0000-000000000003', now(), now(), 'meus_projetos', 'negado_inativo');
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'q_ativar_velha', time_agentes_api.adm_membro_ativar('a0000000-0000-0000-0000-000000000008');
-- fluxo legítimo: a pessoa entra no painel (senha e código), vê "ainda não ativado"; o administrador ativa
select pg_temp.como('a0000000-0000-0000-0000-000000000008', 'aal2', '50000000-0000-0000-0000-000000000008');
insert into _r select 'q_entra', time_agentes_api.meus_projetos();
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'q_ativar_presente', time_agentes_api.adm_membro_ativar('a0000000-0000-0000-0000-000000000008');
insert into _r select 'q_reset_presente', time_agentes_api.adm_membro_resetar_autenticador('a0000000-0000-0000-0000-000000000008');
select pg_temp.dono();
-- depois do reset: tentativa ANTERIOR à suspensão não serve para reativar
insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status)
values ('f0000000-0000-0000-0000-0000000000b8', 'a0000000-0000-0000-0000-000000000008', 'novo', 'totp', 'verified');
update time_agentes.membros set suspenso_em = now() + interval '1 second' where user_id = 'a0000000-0000-0000-0000-000000000008';
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'q_ativar_antes_suspensao', time_agentes_api.adm_membro_ativar('a0000000-0000-0000-0000-000000000008');
select pg_temp.como('a0000000-0000-0000-0000-000000000002');
insert into _r select 'q_alerta', time_agentes_api.meus_projetos();
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('M1: login que nunca entrou no painel: incluir + ativar é recusado, e o reset em seguida também; Auth e membro intactos',
  concat_ws('/', (select r->>'erro' from _r where caso = 'q_ativar_incluido'), (select r->>'erro' from _r where caso = 'q_reset_ativado'),
    (select (a.auth = f.auth)::text from _ataque8 a, _foto8 f), (select membro from _ataque8)),
  'pessoa_nao_entrou_no_painel/membro_nunca_ativado/true/f'),
 ('M1: as recusas por falta de presença ficam como negado_parametro com o motivo',
  (select count(*)::text from time_agentes.acessos where visao = 'adm_membro_ativar' and resultado = 'negado_parametro'
      and filtros->>'motivo' = 'pessoa_nao_entrou_no_painel'), '4'),
 ('M1: tentativa de 31 minutos atrás ou de outro login não serve',
  (select r->>'erro' from _r where caso = 'q_ativar_velha'), 'pessoa_nao_entrou_no_painel'),
 ('M1: a pessoa entrou no painel há pouco (negado_inativo dela): ativação aceita e reset possível',
  concat_ws('/', (select r::text from _r where caso = 'q_entra'), (select r->>'ok' from _r where caso = 'q_ativar_presente'),
    (select r->>'ok' from _r where caso = 'q_reset_presente')), '{"erro": "acesso_negado"}/true/true'),
 ('M1: depois de uma suspensão, a tentativa anterior a ela não serve',
  (select r->>'erro' from _r where caso = 'q_ativar_antes_suspensao'), 'pessoa_nao_entrou_no_painel'),
 ('M1: ativações e resets dos últimos 7 dias entram no alerta do outro administrador, só como números',
  (select concat_ws('/', r->'alerta_autenticador'->>'ativacoes_7_dias', r->'alerta_autenticador'->>'resets_autenticador_7_dias',
                    (r->'alerta_autenticador')::text ~ 'a0000000|@')
     from _r where caso = 'q_alerta'),
  (select concat_ws('/', count(*) filter (where visao = 'adm_membro_ativar'),
                         count(*) filter (where visao = 'adm_membro_resetar_autenticador'), 'f')
     from time_agentes.acessos where resultado = 'ok' and visao in ('adm_membro_ativar', 'adm_membro_resetar_autenticador'))),
 ('QA-c: incluído e nunca ativado não pode ser resetado; autenticador e sessão intactos',
  concat_ws('/', (select r->>'ok' from _r where caso = 'q_incluir'), (select r->>'erro' from _r where caso = 'q_reset_incluido'),
    (select (f.auth = d.auth)::text from _foto8 f, _apos8 d)), 'true/membro_nunca_ativado/true'),
 ('QA-c: depois de ativado (com a pessoa presente), o mesmo login pode ser resetado',
  concat_ws('/', (select r->>'ok' from _r where caso = 'q_ativar_presente'), (select r->>'ok' from _r where caso = 'q_reset_presente')),
  'true/true'),
 ('QA-c: recusas depois da porta ficam como negado_parametro com o motivo, nunca ok',
  (select string_agg(visao || ':' || resultado || ':' || (filtros->>'motivo'), ',' order by id) from time_agentes.acessos
    where user_id = 'a0000000-0000-0000-0000-000000000001' and resultado <> 'ok'
      and filtros->>'motivo' is distinct from 'pessoa_nao_entrou_no_painel'),
  'adm_membro_resetar_autenticador:negado_parametro:nao_permitido,adm_membro_resetar_autenticador:negado_parametro:nao_permitido,'
  || 'adm_membro_resetar_autenticador:negado_parametro:nao_e_membro,adm_membro_resetar_autenticador:negado_parametro:nao_e_membro,'
  || 'adm_membro_resetar_autenticador:negado_parametro:nao_e_membro,'
  || 'adm_membro_resetar_autenticador:negado_parametro:membro_nunca_ativado,adm_membro_incluir:negado_parametro:login_nao_encontrado,'
  || 'adm_membro_desativar:negado_parametro:nao_permitido,adm_membro_ativar:negado_parametro:precisa_de_exatamente_um_autenticador,'
  || 'adm_membro_resetar_autenticador:negado_parametro:membro_nunca_ativado'),
 ('QA-c: as respostas dessas recusas não mudaram para o administrador',
  (select string_agg(r->>'erro', ',' order by caso) from _r
    where caso in ('q_desativar_si', 'q_incluir_sem_login', 'q_ativar_incluido_2')),
  'precisa_de_exatamente_um_autenticador,nao_permitido,login_nao_encontrado'),
 ('QA-c: inclusão registra o alvo pelo user_id, nunca o e-mail; sem login, alvo nulo',
  (select string_agg(filtros::text, '|' order by id) from time_agentes.acessos where visao = 'adm_membro_incluir'),
  '{"alvo": "a0000000-0000-0000-0000-000000000008"}|{"alvo": null, "motivo": "login_nao_encontrado"}'),
 ('QA-c: nenhum registro de acessos guarda e-mail',
  (select count(*)::text from time_agentes.acessos where filtros::text ~ '@'), '0'),
 ('QA-c: chamadas aceitas continuam ok',
  (select string_agg(distinct resultado, ',') from time_agentes.acessos
    where user_id = 'a0000000-0000-0000-0000-000000000001' and visao in ('adm_membro_incluir', 'adm_membro_ativar')
      and filtros->>'motivo' is null), 'ok');
