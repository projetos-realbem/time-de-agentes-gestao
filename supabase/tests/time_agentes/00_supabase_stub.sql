-- Imitação mínima do Supabase para rodar as migrations num Postgres comum
-- (Docker local). Não vai para o projeto labdame.
-- Inclui, de propósito, privilégios padrão GLOBAIS abertos (pior caso): toda
-- tabela, sequência e função nova nasceria liberada para anon, authenticated e
-- service_role. As migrations do Time de agentes têm de fechar mesmo assim.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema if not exists auth;
create schema if not exists extensions;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, last_sign_in_at timestamptz,
  banned_until timestamptz, created_at timestamptz default now(), deleted_at timestamptz);
-- no Supabase factor_type e status são enums; o código compara por ::text
create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid not null, friendly_name text,
  factor_type text, status text, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null, aal text,
  factor_id uuid, not_after timestamptz, created_at timestamptz default now());
-- como no Supabase: o desafio cai junto com o fator; o refresh token cai junto
-- com a sessão (session_id pode faltar em tokens antigos; user_id é texto)
create table auth.mfa_challenges (id uuid primary key default gen_random_uuid(),
  factor_id uuid not null references auth.mfa_factors(id) on delete cascade, created_at timestamptz not null default now());
create table auth.refresh_tokens (id bigserial primary key, token text, user_id varchar(255), revoked boolean,
  session_id uuid references auth.sessions(id) on delete cascade, created_at timestamptz default now());
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt()->>'sub', '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select auth.jwt()->>'role' $$;
grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on function auth.jwt(), auth.uid(), auth.role() to anon, authenticated, service_role;
-- pior caso de privilégios padrão (globais, para o papel que roda as migrations)
alter default privileges grant all on tables to anon, authenticated, service_role;
alter default privileges grant all on sequences to anon, authenticated, service_role;
alter default privileges grant all on functions to anon, authenticated, service_role;
-- My Notes: um schema de outro sistema no mesmo banco (só para a foto do catálogo)
create schema if not exists mynotes;
create table mynotes.notas (id uuid primary key default gen_random_uuid(), texto text);
