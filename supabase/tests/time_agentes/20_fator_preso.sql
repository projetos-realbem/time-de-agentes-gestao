-- =====================================================================
-- N1: segundo fator preso ao autenticador guardado em membros.
-- O cadastro de logins é do projeto inteiro: um admin do Lab Dame troca a
-- senha de qualquer login (função usuarios, ação "criar"). Os casos abaixo
-- imitam o que ele (ou quem tem a chave de serviço) consegue fazer depois.
-- =====================================================================
create temp table _r(caso text primary key, r jsonb);
grant all on _r to public;

-- ---------- linha de base ----------
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'base', time_agentes_api.backlog('proj-a');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('leitor com aal2, um fator TOTP igual ao guardado e sessão com ele: lê o backlog',
  (select (r ? 'itens')::text from _r where caso = 'base'), 'true');

-- ---------- sessão só com senha (aal1) ----------
select pg_temp.como('a0000000-0000-0000-0000-000000000003', 'aal1');
insert into _r select 'aal1', time_agentes_api.backlog('proj-a');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('token aal1 (só senha): negado', (select r::text from _r where caso = 'aal1'), '{"erro": "acesso_negado"}'),
 ('token aal1: registrado como negado_aal e o membro NÃO é suspenso',
  (select concat_ws('/', (select resultado from time_agentes.acessos order by id desc limit 1),
                         (select ativo from time_agentes.membros where user_id = 'a0000000-0000-0000-0000-000000000003'))),
  'negado_aal/t');

-- ---------- token aal2 de sessão encerrada (ou que no banco ficou aal1) ----------
insert into auth.sessions(id, user_id, aal, factor_id)
values ('50000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-000000000003', 'aal1', null);
select pg_temp.como('a0000000-0000-0000-0000-000000000003', 'aal2', '50000000-0000-0000-0000-0000000000a1');
insert into _r select 'sessao_aal1', time_agentes_api.backlog('proj-a');
select pg_temp.como('a0000000-0000-0000-0000-000000000003', 'aal2', '50000000-0000-0000-0000-0000000000ff');
insert into _r select 'sem_sessao', time_agentes_api.backlog('proj-a');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('sessão que no banco é aal1: negado', (select r::text from _r where caso = 'sessao_aal1'), '{"erro": "acesso_negado"}'),
 ('sessão que não existe mais (saiu): negado', (select r::text from _r where caso = 'sem_sessao'), '{"erro": "acesso_negado"}'),
 ('sessão encerrada não suspende o membro',
  (select ativo::text from time_agentes.membros where user_id = 'a0000000-0000-0000-0000-000000000003'), 'true');

-- ---------- SENHA TROCADA + FATOR NOVO cadastrado na sessão aal1 ----------
-- Quem trocou a senha entra (aal1), cadastra o autenticador dele (fator a mais,
-- verificado) e sobe a sessão a aal2 com ele.
insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status)
values ('f0000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-000000000003', 'outro', 'totp', 'verified');
insert into auth.sessions(id, user_id, aal, factor_id)
values ('50000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-000000000003', 'aal2', 'f0000000-0000-0000-0000-0000000000b1');
select pg_temp.como('a0000000-0000-0000-0000-000000000003', 'aal2', '50000000-0000-0000-0000-0000000000b1');
insert into _r select 'fator_novo', time_agentes_api.backlog('proj-a');
insert into _r select 'fator_novo_meus', time_agentes_api.meus_projetos();
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('senha trocada + fator novo (aal2 legítimo do Supabase): NEGADO',
  (select r::text from _r where caso = 'fator_novo'), '{"erro": "acesso_negado"}'),
 ('senha trocada + fator novo: membro suspenso por fator',
  (select concat_ws('/', ativo, motivo_suspensao, suspenso_em is not null) from time_agentes.membros
    where user_id = 'a0000000-0000-0000-0000-000000000003'), 'f/fator/t'),
 ('senha trocada + fator novo: recusa registrada como negado_fator (N1.4)',
  (select count(*)::text from time_agentes.acessos
    where user_id = 'a0000000-0000-0000-0000-000000000003' and resultado = 'negado_fator'), '1'),
 ('depois de suspenso, a sessão seguinte também é negada (negado_inativo)',
  (select concat_ws('/', (select r::text from _r where caso = 'fator_novo_meus'),
     (select resultado from time_agentes.acessos where user_id = 'a0000000-0000-0000-0000-000000000003'
       order by id desc limit 1))), '{"erro": "acesso_negado"}/negado_inativo');

-- o dono da conta volta, com o autenticador dele: continua suspenso
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'legitimo_suspenso', time_agentes_api.backlog('proj-a');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('suspenso: nem a sessão legítima lê até a nova ativação presencial',
  (select r::text from _r where caso = 'legitimo_suspenso'), '{"erro": "acesso_negado"}');

-- reativação: com dois fatores verificados o administrador não consegue ativar
select pg_temp.como('a0000000-0000-0000-0000-000000000002');
insert into _r select 'ativar_2fatores', time_agentes_api.adm_membro_ativar('a0000000-0000-0000-0000-000000000003');
select pg_temp.dono();
delete from auth.mfa_factors where id = 'f0000000-0000-0000-0000-0000000000b1';
select pg_temp.como('a0000000-0000-0000-0000-000000000002');
insert into _r select 'ativar_ok', time_agentes_api.adm_membro_ativar('a0000000-0000-0000-0000-000000000003');
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'depois_ativar', time_agentes_api.backlog('proj-a');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('ativação recusada com dois autenticadores verificados',
  (select r::text from _r where caso = 'ativar_2fatores'), '{"erro": "precisa_de_exatamente_um_autenticador"}'),
 ('ativação presencial com um autenticador: ok', (select r->>'ok' from _r where caso = 'ativar_ok'), 'true'),
 ('depois da ativação, o leitor volta a ler', (select (r ? 'itens')::text from _r where caso = 'depois_ativar'), 'true');

-- ---------- ativação presencial: fator cadastrado há mais de 15 minutos (gate, B5) ----------
-- Quem trocou a senha antes da ativação pode ter cadastrado o autenticador dele
-- há horas; a ativação só aceita o cadastrado na frente do administrador.
update time_agentes.membros set ativo = false, suspenso_em = now(), motivo_suspensao = 'manual'
 where user_id = 'a0000000-0000-0000-0000-000000000005';
update auth.mfa_factors set created_at = now() - interval '16 minutes' where id = 'f0000000-0000-0000-0000-000000000005';
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'ativar_antigo', time_agentes_api.adm_membro_ativar('a0000000-0000-0000-0000-000000000005');
select pg_temp.dono();
update auth.mfa_factors set created_at = now() - interval '14 minutes' where id = 'f0000000-0000-0000-0000-000000000005';
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'ativar_recente', time_agentes_api.adm_membro_ativar('a0000000-0000-0000-0000-000000000005');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('ativação recusada com autenticador cadastrado há 16 minutos (e mostra nome e data ao administrador)',
  (select concat_ws('/', r->>'erro', r ? 'autenticador', r ? 'cadastrado_em') from _r where caso = 'ativar_antigo'),
  'autenticador_cadastrado_ha_mais_de_15_minutos/t/t'),
 ('ativação aceita com autenticador cadastrado há 14 minutos',
  (select concat_ws('/', r->>'ok', (select ativo from time_agentes.membros where user_id = 'a0000000-0000-0000-0000-000000000005'))
     from _r where caso = 'ativar_recente'), 'true/t');

-- ---------- sessão antiga, do fator guardado, ainda aberta depois da troca do fator ----------
-- A sessão confere com o fator guardado; quem denuncia a troca é a lista de fatores.
update auth.mfa_factors set status = 'unverified' where id = 'f0000000-0000-0000-0000-000000000003';
insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status)
values ('f0000000-0000-0000-0000-0000000000b3', 'a0000000-0000-0000-0000-000000000003', 'trocado', 'totp', 'verified');
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'sessao_antiga', time_agentes_api.backlog('proj-a');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('fator trocado com a sessão antiga ainda aberta: NEGADO e suspenso',
  (select concat_ws('/', (select r::text from _r where caso = 'sessao_antiga'),
     (select motivo_suspensao from time_agentes.membros where user_id = 'a0000000-0000-0000-0000-000000000003'))),
  '{"erro": "acesso_negado"}/fator');
delete from auth.mfa_factors where id = 'f0000000-0000-0000-0000-0000000000b3';
update auth.mfa_factors set status = 'verified' where id = 'f0000000-0000-0000-0000-000000000003';
update time_agentes.membros set ativo = true, suspenso_em = null, motivo_suspensao = null
 where user_id = 'a0000000-0000-0000-0000-000000000003';

-- ---------- FATOR APAGADO E RECADASTRADO (chave de serviço / API de administração) ----------
delete from auth.mfa_factors where id = 'f0000000-0000-0000-0000-000000000004';
insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status)
values ('f0000000-0000-0000-0000-0000000000c1', 'a0000000-0000-0000-0000-000000000004', 'novo', 'totp', 'verified');
insert into auth.sessions(id, user_id, aal, factor_id)
values ('50000000-0000-0000-0000-0000000000c1', 'a0000000-0000-0000-0000-000000000004', 'aal2', 'f0000000-0000-0000-0000-0000000000c1');
select pg_temp.como('a0000000-0000-0000-0000-000000000004', 'aal2', '50000000-0000-0000-0000-0000000000c1');
insert into _r select 'recadastro', time_agentes_api.backlog('proj-a');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('fator apagado e recadastrado (um só, mas diferente do guardado): NEGADO',
  (select r::text from _r where caso = 'recadastro'), '{"erro": "acesso_negado"}'),
 ('fator apagado e recadastrado: membro suspenso por fator',
  (select concat_ws('/', ativo, motivo_suspensao) from time_agentes.membros
    where user_id = 'a0000000-0000-0000-0000-000000000004'), 'f/fator');

-- ---------- fator sumido (nenhum verificado) ----------
update time_agentes.membros set ativo = true, suspenso_em = null, motivo_suspensao = null
 where user_id = 'a0000000-0000-0000-0000-000000000005';
update auth.mfa_factors set status = 'unverified' where id = 'f0000000-0000-0000-0000-000000000005';
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _r select 'sem_fator', time_agentes_api.meus_projetos();
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('fator guardado sumiu (nenhum verificado): NEGADO e suspenso',
  (select concat_ws('/', (select r::text from _r where caso = 'sem_fator'),
     (select ativo from time_agentes.membros where user_id = 'a0000000-0000-0000-0000-000000000005'))),
  '{"erro": "acesso_negado"}/f');

-- ---------- sessão elevada com outro fator, já apagado ----------
-- (subiu a aal2 com um autenticador intruso e depois o apagou para sobrar um só)
update time_agentes.membros set ativo = true where user_id = 'a0000000-0000-0000-0000-000000000001';
insert into auth.sessions(id, user_id, aal, factor_id)
values ('50000000-0000-0000-0000-0000000000d1', 'a0000000-0000-0000-0000-000000000001', 'aal2', 'f0000000-0000-0000-0000-0000000000d9');
select pg_temp.como('a0000000-0000-0000-0000-000000000001', 'aal2', '50000000-0000-0000-0000-0000000000d1');
insert into _r select 'sessao_outro_fator', time_agentes_api.meus_projetos();
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('sessão aal2 subida com fator que não é o guardado: NEGADO e suspenso',
  (select concat_ws('/', (select r::text from _r where caso = 'sessao_outro_fator'),
     (select motivo_suspensao from time_agentes.membros where user_id = 'a0000000-0000-0000-0000-000000000001'))),
  '{"erro": "acesso_negado"}/fator');
update time_agentes.membros set ativo = true, suspenso_em = null, motivo_suspensao = null
 where user_id = 'a0000000-0000-0000-0000-000000000001';

-- ---------- cadastro pela metade não conta; fator de outro tipo conta ----------
insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status)
values ('f0000000-0000-0000-0000-0000000000e1', 'a0000000-0000-0000-0000-000000000002', 'metade', 'totp', 'unverified');
select pg_temp.como('a0000000-0000-0000-0000-000000000002');
insert into _r select 'metade', time_agentes_api.meus_projetos();
select pg_temp.dono();
insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status)
values ('f0000000-0000-0000-0000-0000000000e2', 'a0000000-0000-0000-0000-000000000002', 'telefone', 'phone', 'verified');
select pg_temp.como('a0000000-0000-0000-0000-000000000002');
insert into _r select 'telefone', time_agentes_api.meus_projetos();
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('fator extra não verificado (cadastro pela metade) não bloqueia',
  (select (r ? 'projetos')::text from _r where caso = 'metade'), 'true'),
 ('fator extra verificado de outro tipo (telefone): NEGADO',
  (select r::text from _r where caso = 'telefone'), '{"erro": "acesso_negado"}');
delete from auth.mfa_factors where id in ('f0000000-0000-0000-0000-0000000000e1', 'f0000000-0000-0000-0000-0000000000e2');
update time_agentes.membros set ativo = true, suspenso_em = null, motivo_suspensao = null
 where user_id = 'a0000000-0000-0000-0000-000000000002';

-- ---------- login bloqueado no Auth ----------
update auth.users set banned_until = now() + interval '1 day' where id = 'a0000000-0000-0000-0000-000000000003';
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'bloqueado', time_agentes_api.backlog('proj-a');
select pg_temp.dono();
update auth.users set banned_until = null where id = 'a0000000-0000-0000-0000-000000000003';
insert into _chk(teste, obtido, esperado) values
 ('login bloqueado no Auth (token ainda válido): NEGADO', (select r::text from _r where caso = 'bloqueado'), '{"erro": "acesso_negado"}');

-- ---------- ativação presencial: só TOTP, só administrador, nunca a si mesmo ----------
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'incluir_novo', time_agentes_api.adm_membro_incluir('NOVO@teste.invalid');
insert into _r select 'incluir_inexistente', time_agentes_api.adm_membro_incluir('ninguem@teste.invalid');
insert into _r select 'ativar_sem_fator', time_agentes_api.adm_membro_ativar('a0000000-0000-0000-0000-000000000007');
insert into _r select 'ativar_si_mesmo', time_agentes_api.adm_membro_ativar('a0000000-0000-0000-0000-000000000001');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('incluir guarda o identificador do login (não o e-mail) e nasce inativo',
  (select concat_ws('/', (select r->>'user_id' from _r where caso = 'incluir_novo'),
     (select ativo from time_agentes.membros where user_id = 'a0000000-0000-0000-0000-000000000007'),
     (select count(*) from information_schema.columns where table_schema = 'time_agentes' and column_name like '%mail%'))),
  'a0000000-0000-0000-0000-000000000007/f/0');
insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status)
values ('f0000000-0000-0000-0000-000000000007', 'a0000000-0000-0000-0000-000000000007', 'telefone', 'phone', 'verified');
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'ativar_telefone', time_agentes_api.adm_membro_ativar('a0000000-0000-0000-0000-000000000007');
select pg_temp.dono();
update auth.mfa_factors set factor_type = 'totp' where id = 'f0000000-0000-0000-0000-000000000007';
select pg_temp.como('a0000000-0000-0000-0000-000000000007', 'aal2');
insert into _r select 'novo_antes', time_agentes_api.meus_projetos();
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'leitor_ativa', time_agentes_api.adm_membro_ativar('a0000000-0000-0000-0000-000000000007');
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'ativar_totp', time_agentes_api.adm_membro_ativar('a0000000-0000-0000-0000-000000000007');
select pg_temp.dono();
update auth.sessions set aal = 'aal2', factor_id = 'f0000000-0000-0000-0000-000000000007'
 where id = '50000000-0000-0000-0000-000000000007';
select pg_temp.como('a0000000-0000-0000-0000-000000000007', 'aal2');
insert into _r select 'novo_depois', time_agentes_api.meus_projetos();
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('incluir e-mail sem login', (select r::text from _r where caso = 'incluir_inexistente'), '{"erro": "login_nao_encontrado"}'),
 ('ativar sem autenticador', (select r::text from _r where caso = 'ativar_sem_fator'), '{"erro": "precisa_de_exatamente_um_autenticador"}'),
 ('administrador não ativa a si mesmo', (select r::text from _r where caso = 'ativar_si_mesmo'), '{"erro": "nao_permitido"}'),
 ('ativar com fator que não é TOTP', (select r::text from _r where caso = 'ativar_telefone'), '{"erro": "precisa_de_exatamente_um_autenticador"}'),
 ('membro incluído e ainda não ativado: negado', (select r::text from _r where caso = 'novo_antes'), '{"erro": "acesso_negado"}'),
 ('leitor (não administrador) não ativa ninguém', (select r::text from _r where caso = 'leitor_ativa'), '{"erro": "acesso_negado"}'),
 ('ativação com um TOTP guarda o fator',
  (select concat_ws('/', (select r->>'ok' from _r where caso = 'ativar_totp'),
     (select fator_id from time_agentes.membros where user_id = 'a0000000-0000-0000-0000-000000000007'))),
  'true/f0000000-0000-0000-0000-000000000007'),
 ('ativado, sem projeto: entra e não vê nenhum projeto',
  (select (r->'projetos')::text from _r where caso = 'novo_depois'), '[]'),
 ('a tabela de membros não aceita ativo sem fator (checagem no banco)',
  pg_temp.mexe($q$update time_agentes.membros set fator_id = null where user_id = 'a0000000-0000-0000-0000-000000000003'$q$), 'erro');
