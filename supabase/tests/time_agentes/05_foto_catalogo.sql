-- Foto de tudo o que NÃO é do Time de agentes: tabelas, colunas, funções,
-- policies, gatilhos e permissões dos schemas public, mynotes e auth.
-- Tirada antes e depois das migrations do Time de agentes: tem de ser igual.
\pset format unaligned
\pset tuples_only on
select md5(string_agg(linha, E'\n' order by linha)) from (
  select format('rel %s.%s %s %s %s', n.nspname, c.relname, c.relkind, c.relrowsecurity, c.relacl) as linha
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('public', 'mynotes', 'auth')
  union all
  select format('col %s.%s %s %s', n.nspname, c.relname, a.attname, format_type(a.atttypid, a.atttypmod))
    from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('public', 'mynotes', 'auth') and a.attnum > 0 and not a.attisdropped
  union all
  select format('fn %s %s %s %s', p.oid::regprocedure, p.prosecdef, p.proacl, md5(p.prosrc))
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'mynotes'::regnamespace, 'auth'::regnamespace)
  union all
  select format('pol %s.%s %s %s %s %s', schemaname, tablename, policyname, roles, qual, with_check)
    from pg_policies where schemaname in ('public', 'mynotes', 'auth')
  union all
  select format('trg %s %s %s', tgrelid::regclass, tgname, tgenabled) from pg_trigger t
    join pg_class c on c.oid = t.tgrelid where not t.tgisinternal and c.relnamespace in ('public'::regnamespace, 'mynotes'::regnamespace, 'auth'::regnamespace)
  union all
  select format('nsp %s %s', nspname, nspacl) from pg_namespace where nspname in ('public', 'mynotes', 'auth')
) x;
