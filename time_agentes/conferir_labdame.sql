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
