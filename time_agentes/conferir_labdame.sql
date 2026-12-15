-- =====================================================================
-- Conferência SÓ DE LEITURA no projeto labdame, antes de aplicar a fase 1.
-- Não cria, não altera e não apaga nada. Rodar no SQL Editor (papel postgres).
-- Cada bloco diz o que se espera.
-- =====================================================================

-- 1. Colunas do Auth que a porta da gestão e a ativação usam.
--    Esperado: 15 linhas (aal e factor_status/factor_type são enums: udt_name aal_level etc.).
select table_name, column_name, udt_name
  from information_schema.columns
 where table_schema = 'auth'
   and (table_name, column_name) in (
     ('sessions', 'id'), ('sessions', 'user_id'), ('sessions', 'aal'), ('sessions', 'factor_id'), ('sessions', 'not_after'),
     ('mfa_factors', 'id'), ('mfa_factors', 'user_id'), ('mfa_factors', 'factor_type'), ('mfa_factors', 'status'), ('mfa_factors', 'created_at'), ('mfa_factors', 'friendly_name'),
     ('users', 'id'), ('users', 'email'), ('users', 'banned_until'), ('users', 'deleted_at'))
 order by 1, 2;

-- 2. Valores dos enums. Esperado: aal1/aal2/aal3; totp aparece em factor_type; verified em factor_status.
select 'aal_level' as tipo, enum_range(null::auth.aal_level)::text as valores
union all select 'factor_type', enum_range(null::auth.factor_type)::text
union all select 'factor_status', enum_range(null::auth.factor_status)::text;

-- 3. O papel postgres (dono das funções SECURITY DEFINER) lê o que precisa do Auth.
--    Esperado: tudo true. Se der false, a gestão falha fechada (ninguém entra).
select o as objeto, has_table_privilege('postgres', o, 'select') as le
  from unnest(array['auth.users', 'auth.mfa_factors', 'auth.sessions']) o
union all
select 'auth.uid()', has_function_privilege('postgres', 'auth.uid()', 'execute')
union all
select 'auth.jwt()', has_function_privilege('postgres', 'auth.jwt()', 'execute')
union all
select 'referenciar auth.users (FK de membros)', has_table_privilege('postgres', 'auth.users', 'references');

-- 3b. Para adm_membro_resetar_autenticador (migration c): o papel postgres apaga
--     fatores, sessões e refresh tokens de um login, e as colunas existem.
--     Esperado: tudo true e 2 linhas de colunas. Se der false, a função falha
--     inteira (nada é apagado nem suspenso) e o celular perdido volta a ser
--     tratado no painel do Supabase.
select o as objeto, has_table_privilege('postgres', o, 'delete') as apaga
  from unnest(array['auth.mfa_factors', 'auth.sessions', 'auth.refresh_tokens']) o;
select table_name, column_name, udt_name from information_schema.columns
 where table_schema = 'auth' and (table_name, column_name) in (('refresh_tokens', 'user_id'), ('refresh_tokens', 'session_id'))
 order by 1, 2;

-- 4. Nada do Time de agentes existe ainda. Esperado: 0 linhas.
select nspname from pg_namespace where nspname like 'time\_agentes%';

-- 5. Privilégios padrão do projeto (só para registro: as migrations fecham tudo de
--    qualquer forma, e o teste 10 prova isso com o pior caso).
select pg_get_userbyid(defaclrole) as papel, defaclnamespace::regnamespace as schema, defaclobjtype as tipo,
       defaclacl::text as acl
  from pg_default_acl order by 1, 2, 3;

-- 6. Papéis da API. Esperado: anon, authenticated e service_role existem; postgres não é superusuário.
select rolname, rolsuper, rolbypassrls from pg_roles
 where rolname in ('postgres', 'anon', 'authenticated', 'service_role') order by 1;

-- 7. Chaves: NÃO dá para conferir por SQL. No painel, Settings > API Keys:
--    se as chaves antigas (anon/service_role JWT) estiverem desativadas, a função precisa
--    receber a chave nova (sb_secret_) numa variável própria (ver LEIAME, passo 7).
--    Também no painel: Authentication > MFA com TOTP ligado; cadastro livre de login desligado;
--    Settings > API > Exposed schemas (anotar a lista atual).

-- =====================================================================
-- 8. Antes da migration e (fase 2, atividade dos agentes). Rodar DEPOIS de
--    a, b, c e d aplicadas; continua só de leitura.
-- =====================================================================

-- 8a. O que a migration e usa das anteriores. Esperado: 6 linhas, todas true.
select o as objeto, to_regprocedure(o) is not null as existe
  from unnest(array['time_agentes._porta(text,jsonb,text,boolean,boolean,text)', 'time_agentes._gate(text,jsonb,text,boolean,boolean)',
                    'time_agentes._fechar()', 'time_agentes._numeros(text,boolean)', 'time_agentes_api.adm_vitrine(text,boolean)',
                    'time_agentes_api.receber_backlog(jsonb,jsonb)']) o;
select 'membros.ve_atividade' as objeto, exists (select 1 from information_schema.columns
  where table_schema = 'time_agentes' and table_name = 'membros' and column_name = 've_atividade') as existe;

-- 8b. Nada da fase 2 existe ainda (primeira aplicação). Esperado: 0 linhas.
--     Se a migration e já tiver sido aplicada numa versão anterior desta
--     branch, aparecem as tabelas e a função antiga receber_aviso(jsonb, text);
--     a migration as mantém (create if not exists) e troca a função.
select c.relname from pg_class c
 where c.relnamespace = 'time_agentes'::regnamespace
   and c.relname in ('projeto_pastas', 'execucoes', 'execucoes_mensal', 'contadores', 'atividade_config', 'atividade_estado');
select p.oid::regprocedure from pg_proc p
 where p.pronamespace = 'time_agentes_api'::regnamespace and p.proname = 'receber_aviso';

-- 8c. Fuso de São Paulo e funções que a migration usa. Esperado: true, true.
select exists (select 1 from pg_timezone_names where name = 'America/Sao_Paulo') as fuso_sp,
       to_regprocedure('sha256(bytea)') is not null as sha256;

-- 8d. Regra atual dos resultados de acessos (a migration e acrescenta
--     'negado_atividade'). Esperado: 1 linha com a lista da migration c.
select conname, pg_get_constraintdef(oid) from pg_constraint
 where conrelid = 'time_agentes.acessos'::regclass and conname = 'acessos_resultado_check';

-- 8e. pg_cron (opcional, para agendar a guarda): esperado 0 ou 1 linha; a
--     migration não depende dele.
select extname, extversion from pg_extension where extname = 'pg_cron';

-- 8f. Depois de publicar a ta-aviso, conferir a origem com chamada real
--     (LEIAME, "Conferir a origem depois da publicação"). Não é SQL.
