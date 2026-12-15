-- =====================================================================
-- Time de agentes, fase 1 (backlog central): estrutura.
--
-- Terceiro sistema no projeto labdame, ao lado do Lab Dame (schema public)
-- e do My Notes (schema mynotes). NADA do Lab Dame ou do My Notes muda aqui:
-- só dois schemas novos.
--   time_agentes      dados; FECHADO: nenhum papel da API tem uso do schema
--                     nem permissão nas tabelas, e ele NÃO entra na lista
--                     "Exposed schemas".
--   time_agentes_api  a "janela": só funções (nenhuma tabela, nenhuma vista).
--                     Entra na lista "Exposed schemas" (configuração do projeto).
-- Proposta: painel-automatico-v2.md; parecer de Segurança: N1 a N4.
--
-- Rodar no SQL Editor do projeto labdame, como postgres, ANTES de
-- 20261215b_time_agentes_funcoes.sql. Só depois de C3/N5 e N7 (ver LEIAME).
-- =====================================================================
begin;

create schema if not exists time_agentes;
create schema if not exists time_agentes_api;

-- Ninguém além do dono usa o schema de dados. A janela tem uso (é exigido pela
-- API para chamar as funções), mas cada função é liberada uma a uma.
revoke all on schema time_agentes from public, anon, authenticated, service_role;
revoke all on schema time_agentes_api from public, anon, authenticated, service_role;
grant usage on schema time_agentes_api to anon, authenticated, service_role;

-- Privilégios padrão (N2), SÓ nestes dois schemas; os padrões do projeto não mudam.
-- Atenção: o EXECUTE para PUBLIC em função nova é um padrão GLOBAL do Postgres e
-- não é retirado por "in schema" (conferido no Postgres 16). Por isso cada
-- migration termina com time_agentes._fechar() e o teste 10_portas_fechadas
-- varre todas as funções dos dois schemas.
alter default privileges in schema time_agentes revoke all on tables from public, anon, authenticated, service_role;
alter default privileges in schema time_agentes revoke all on sequences from public, anon, authenticated, service_role;
alter default privileges in schema time_agentes revoke all on functions from public, anon, authenticated, service_role;
alter default privileges in schema time_agentes_api revoke all on tables from public, anon, authenticated, service_role;
alter default privileges in schema time_agentes_api revoke all on sequences from public, anon, authenticated, service_role;
alter default privileges in schema time_agentes_api revoke all on functions from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- Regras puras (imutáveis), usadas nas checagens das tabelas e no
-- recebimento. A regra de segurança é a mesma do leitor
-- (time_agentes/leitor/ler_backlog.py): mudar nos dois lugares.
-- ---------------------------------------------------------------------

-- Texto com palavra de segurança? (lista decidida em 15/12/2026, mais os termos
-- de falha da lista negra do título neutro; na dúvida, é segurança)
create or replace function time_agentes._tem_palavra_seg(p text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p, '') ~* (
         'seguran|lgpd|privacidade|vazamento|vaza|permiss|acesso|senha|segredo|chave|token|'
      || 'rls|policy|regra de acesso|mfa|autenticador|2fa|login|sess[ãa]o|owasp|ataque|'
      || 'injection|xss|cors|jwt|exclus[ãa]o de dados|dados pessoais|e-mail de terceiros|'
      || 'inje[çc]|sql|csrf|ssrf|vulnerab|bypass|brecha|falha|explor')
$$;

-- Item de segurança? Grupo de segurança, ou palavra da lista em QUALQUER campo
-- de texto do item (título, descrição, origem, situação, motivo da prioridade,
-- depende de, referência, prazo, data de conclusão).
create or replace function time_agentes._e_seguranca(p_grupo text, variadic p_textos text[])
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_grupo, '') ~* 'seguran|lgpd|privacidade|riscos? a vigiar'
      or time_agentes._tem_palavra_seg(array_to_string(p_textos, ' '))
$$;

-- Título de item de segurança (N3.3): "Segurança: " + área ampla, até 60
-- caracteres, só letras, espaço, vírgula e hífen, sem termo da lista negra.
-- Ou o título genérico "Item de segurança".
create or replace function time_agentes._titulo_neutro_ok(p text)
returns boolean language sql immutable set search_path = '' as $$
  select p = 'Item de segurança'
      or (p ~ '^Segurança: [A-Za-zÀ-ÖØ-öø-ÿ ,-]{3,48}$'
          and substr(p, 12) !~* (
             'inje[çc]|injection|xss|csrf|ssrf|sql|senha|token|chave|segredo|bypass|contorn|upload|rls|policy|'
          || 'pol[íi]tica|jwt|cors|rota|endpoint|par[âa]metro|campo|tabela|fun[çc][ãa]o|function|api|header|'
          || 'cabe[çc]alho|cookie|sess[ãa]o|vulnerab|explor|falha|brecha|vaza|exp[õo]e|valida|bucket|storage|'
          || 'admin|service|anon|login|mfa|2fa|autenticador'))
$$;

-- "Depende de" de item de segurança: só os papéis conhecidos, em ordem fixa.
create or replace function time_agentes._papeis(p text)
returns text language sql immutable set search_path = '' as $$
  select nullif(string_agg(papel, ', ' order by ord), '')
    from unnest(array['usuário', 'Arquiteto', 'Dev Backend', 'Dev Frontend', 'QA', 'Segurança e LGPD',
                      'Product Owner', 'UX/UI', 'DevOps', 'go-to-market', 'Cientista de dados', 'terceiros'])
         with ordinality as t(papel, ord)
   where p is not null
     and p ~* ('(^|[^A-Za-zÀ-ÿ])' || regexp_replace(papel, '([./+-])', '\\\1', 'g') || '($|[^A-Za-zÀ-ÿ])')
$$;

-- Prazo de item de segurança: só as datas (primeira e última) ou "com prazo".
create or replace function time_agentes._prazo_reduzido(p text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p is null or btrim(p) = '' then null
    when (select count(*) from regexp_matches(p, '[0-9]{2}/[0-9]{2}/[0-9]{4}', 'g')) = 0 then 'com prazo'
    when (select count(*) from regexp_matches(p, '[0-9]{2}/[0-9]{2}/[0-9]{4}', 'g')) = 1
      then substring(p from '[0-9]{2}/[0-9]{2}/[0-9]{4}')
    else substring(p from '[0-9]{2}/[0-9]{2}/[0-9]{4}') || ' a '
      || (select (m)[1] from regexp_matches(p, '([0-9]{2}/[0-9]{2}/[0-9]{4})', 'g') with ordinality x(m, o)
           order by o desc limit 1)
  end
$$;

-- Texto com cara de e-mail (fora dos domínios reservados para exemplo pela RFC 2606:
-- example.com/.net/.org, .example, .test, .invalid, .localhost) ou de chave.
create or replace function time_agentes._sensivel(p text)
returns boolean language sql immutable set search_path = '' as $$
  select p is not null and (
       exists (select 1 from regexp_matches(p, '([A-Za-z0-9._%+-]+@([A-Za-z0-9-]+\.)+[A-Za-z]{2,})', 'g') m(e)
                where (e)[1] !~* '@([A-Za-z0-9-]+\.)*(example\.(com|org|net)|[A-Za-z0-9-]+\.(example|test|invalid|localhost))$')
    or p ~ ('sb_secret_|sb_publishable_|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9]{20,}|'
         || 'github_pat_|sk-[A-Za-z0-9]{20,}|sk_(live|test)_|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|'
         || 'xox[abprs]-|AIza[0-9A-Za-z_-]{30,}')
    or exists (select 1 from regexp_matches(p, '([A-Za-z0-9+/_-]{40,})', 'g') m(t)
                where (t)[1] ~ '[A-Z]' and (t)[1] ~ '[a-z]' and (t)[1] ~ '[0-9]'))
$$;

-- ---------------------------------------------------------------------
-- Cadastro e acesso
-- ---------------------------------------------------------------------

-- Configuração do servidor. 'aud' = destinatário esperado no token do GitHub
-- (o endereço da função ta-backlog). Sem 'aud', toda cópia é recusada.
create table if not exists time_agentes.config (
  chave text primary key check (chave in ('aud')),
  valor text not null check (length(valor) between 8 and 300)
);

create table if not exists time_agentes.projetos (
  id                  text primary key check (id ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  nome                text not null check (length(nome) between 1 and 80),
  -- de onde vem o backlog: identificadores NUMÉRICOS do GitHub (N4), não nomes
  repositorio_id      bigint not null check (repositorio_id > 0),
  repositorio_dono_id bigint not null check (repositorio_dono_id > 0),
  repositorio_nome    text check (length(repositorio_nome) <= 140),  -- só para exibição
  ramo                text not null default 'main' check (ramo ~ '^[A-Za-z0-9._/-]{1,100}$'),
  caminho             text not null default 'docs/backlog.md' check (caminho ~ '^[A-Za-z0-9._/-]{1,200}$'),
  vitrine_publica     boolean not null default false,
  ativo               boolean not null default true,
  criterios           jsonb not null default '[]'::jsonb,
  atualizado_no_arquivo text check (atualizado_no_arquivo ~ '^[0-9]{2}/[0-9]{2}/[0-9]{4}$'),
  criado_em           timestamptz not null default now(),
  unique (repositorio_id, ramo)
);

-- Quem entra na gestão: pelo identificador do login (nunca pelo e-mail; F6).
-- N1: fator_id guarda o autenticador cadastrado na ativação presencial; o
-- membro só fica ativo com ele.
create table if not exists time_agentes.membros (
  user_id          uuid primary key references auth.users(id) on delete cascade,
  fator_id         uuid,
  ve_atividade     boolean not null default false,   -- fase 2
  admin_painel     boolean not null default false,
  ativo            boolean not null default false,
  ativado_em       timestamptz,
  ativado_por      uuid,
  suspenso_em      timestamptz,
  motivo_suspensao text check (motivo_suspensao in ('fator', 'manual')),
  incluido_por     uuid,
  incluido_em      timestamptz not null default now(),
  constraint ativo_com_fator check (not ativo or fator_id is not null)
);

create table if not exists time_agentes.membro_projeto (
  user_id      uuid not null references time_agentes.membros(user_id) on delete cascade,
  projeto_id   text not null references time_agentes.projetos(id),
  ve_seguranca boolean not null default false,
  primary key (user_id, projeto_id)
);

-- Registro de cada consulta da gestão (A09), inclusive as recusas (N1.4).
-- Nunca o conteúdo. Só inclusão; guarda de 180 dias.
create table if not exists time_agentes.acessos (
  id        bigint generated always as identity primary key,
  user_id   uuid,
  em        timestamptz not null default now(),
  -- recusas de quem não é membro (negado_membro, negado_sem_login) são somadas
  -- numa linha por login a cada 10 minutos (abuso não enche a tabela)
  quantidade int not null default 1 check (quantidade >= 1),
  ultima_em  timestamptz not null default now(),
  visao     text not null check (visao ~ '^[a-z_]{1,40}$'),
  filtros   jsonb not null default '{}'::jsonb check (length(filtros::text) <= 500),
  exportou  boolean not null default false,
  resultado text not null check (resultado in ('ok', 'negado_sem_login', 'negado_aal', 'negado_membro',
              'negado_inativo', 'negado_fator', 'negado_projeto', 'negado_admin', 'negado_parametro'))
);
create index if not exists acessos_em on time_agentes.acessos (em);
create index if not exists acessos_agregar on time_agentes.acessos (user_id, resultado, em desc);

-- ---------------------------------------------------------------------
-- Backlog
-- ---------------------------------------------------------------------

-- Diário da sincronização. Só inclusão. O motivo é só a regra (e o número do
-- item na cópia), nunca o conteúdo (N3.2).
create table if not exists time_agentes.backlog_sincronizacoes (
  id             bigint generated always as identity primary key,
  projeto_id     text references time_agentes.projetos(id),
  repositorio_id bigint,
  ramo           text check (length(ramo) <= 120),
  evento         text check (evento ~ '^[a-z_]{1,40}$'),
  commit_sha     text check (commit_sha ~ '^[0-9a-f]{40}$'),
  recebida_em    timestamptz not null default now(),
  resultado      text not null check (resultado in ('aceita', 'sem_mudanca', 'recusada')),
  motivo         text check (motivo ~ '^[a-z_]{1,60}( (item|passo) [0-9]{1,4})?$'),
  lidos int, novos int, alterados int, concluidos int, sumidos int,
  -- os mesmos números só dos itens normais: é o que vê quem não lê segurança
  lidos_normais int, novos_normais int, alterados_normais int, concluidos_normais int, sumidos_normais int,
  resumo_arquivo text check (resumo_arquivo ~ '^[0-9a-f]{64}$'),
  versao_leitor  text check (versao_leitor ~ '^[0-9.]{1,15}$'),
  constraint recusa_com_motivo check ((resultado = 'recusada') = (motivo is not null))
);
create index if not exists sinc_projeto on time_agentes.backlog_sincronizacoes (projeto_id, id desc);

create table if not exists time_agentes.backlog_itens (
  projeto_id        text not null references time_agentes.projetos(id),
  item_id           text not null check (item_id ~ '^[A-Z][A-Z0-9]{0,9}-[0-9]{1,5}$'),
  grupo             text not null check (length(grupo) between 1 and 150),
  titulo            text not null check (length(titulo) between 1 and 500),
  descricao         text check (length(descricao) <= 6000),
  origem            text check (length(origem) <= 1000),
  depende_de        text check (length(depende_de) <= 1000),
  prioridade        smallint check (prioridade between 1 and 3),
  prioridade_motivo text check (length(prioridade_motivo) <= 1500),
  prazo             text check (length(prazo) <= 500),
  situacao_texto    text check (length(situacao_texto) <= 6000),
  situacao          text not null check (situacao in ('aberto', 'andamento', 'aguardando', 'vigiar', 'concluido')),
  concluido_em      text check (length(concluido_em) <= 200),
  referencia        text check (length(referencia) <= 4000),
  classe            text not null check (classe in ('normal', 'seguranca')),
  ordem             int not null default 0,              -- posição no arquivo
  sumiu             boolean not null default false,
  -- adiável: o recebimento grava a linha do diário por último, já com os números
  ultima_sinc       bigint references time_agentes.backlog_sincronizacoes(id) on delete set null deferrable initially deferred,
  atualizado_em     timestamptz not null default now(),
  primary key (projeto_id, item_id),
  -- Item de segurança nunca guarda o detalhe (N3), seja quem for que grave.
  constraint seguranca_sem_detalhe check (
    classe = 'normal' or (
          descricao is null and origem is null and referencia is null
      and situacao_texto is null and prioridade_motivo is null
      and (concluido_em is null or concluido_em ~ '^[0-9]{2}/[0-9]{2}/[0-9]{4}$')
      and time_agentes._titulo_neutro_ok(titulo)
      and (depende_de is null or depende_de = time_agentes._papeis(depende_de))
      and (prazo is null or prazo = time_agentes._prazo_reduzido(prazo))))
);

-- Próximos passos. Passo de segurança vai sem texto, só "ver item X" (N3.1).
create table if not exists time_agentes.backlog_passos (
  projeto_id text not null references time_agentes.projetos(id),
  ordem      smallint not null check (ordem between 1 and 100),
  texto      text check (length(texto) <= 3000),
  classe     text not null check (classe in ('normal', 'seguranca')),
  item_ref   text check (item_ref ~ '^[A-Z][A-Z0-9]{0,9}-[0-9]{1,5}$'),
  primary key (projeto_id, ordem),
  constraint passo_seguranca_sem_texto check (classe = 'normal' or texto is null)
);

-- O que mudou em cada item. Só inclusão. Guarda valor só de campos sem texto
-- livre (situação, prioridade, classe, sumiu, grupo); título e prazo ficam como
-- "mudou" (anterior e novo nulos). Item de segurança: só situação, prioridade,
-- prazo, classe e sumiu.
create table if not exists time_agentes.backlog_historico (
  id         bigint generated always as identity primary key,
  projeto_id text not null references time_agentes.projetos(id),
  item_id    text not null,
  sinc_id    bigint not null references time_agentes.backlog_sincronizacoes(id) deferrable initially deferred,
  campo      text not null check (campo in ('novo', 'situacao', 'prioridade', 'prazo', 'classe', 'titulo', 'grupo', 'sumiu')),
  anterior   text check (length(anterior) <= 150),
  novo       text check (length(novo) <= 150),
  em         timestamptz not null default now(),
  constraint sem_texto_livre check (campo not in ('titulo', 'prazo') or (anterior is null and novo is null))
);
create index if not exists hist_item on time_agentes.backlog_historico (projeto_id, item_id, id);

-- Tokens do GitHub já usados (N4: jti não reaproveitado). Guarda curta.
create table if not exists time_agentes.jti_usados (
  jti       text primary key check (length(jti) between 8 and 200),
  expira_em timestamptz not null
);

-- ---------------------------------------------------------------------
-- Registros que servem de prova: só inclusão (MÉDIO 1, item c).
-- O gatilho vale também para o dono e para as funções SECURITY DEFINER.
-- Exceções:
--   * limpeza por retenção (decisão de 15/12/2026): acessos com mais de 180
--     dias; diário de sincronização e histórico com mais de 12 meses;
--   * em acessos, somar mais uma recusa de não membro na linha agregada
--     (só quantidade e ultima_em mudam).
-- Não segura quem tem conexão direta e pode desligar gatilhos (risco R4).
-- ---------------------------------------------------------------------
create or replace function time_agentes._so_inclusao()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if tg_table_name = 'acessos' then
      if old.em < now() - interval '180 days' then return old; end if;
    elsif tg_table_name = 'backlog_sincronizacoes' then
      if old.recebida_em < now() - interval '12 months' then return old; end if;
    elsif tg_table_name = 'backlog_historico' then
      if old.em < now() - interval '12 months' then return old; end if;
    end if;
  elsif tg_op = 'UPDATE' and tg_table_name = 'acessos' then
    if old.resultado in ('negado_membro', 'negado_sem_login')
       and (new.id, new.user_id, new.em, new.visao, new.filtros, new.exportou, new.resultado)
           is not distinct from (old.id, old.user_id, old.em, old.visao, old.filtros, old.exportou, old.resultado)
       and new.quantidade = old.quantidade + 1 and new.ultima_em >= old.ultima_em then
      return new;
    end if;
  end if;
  raise exception 'registro só aceita inclusão' using errcode = '42501';
end $$;

create or replace function time_agentes._sem_truncate()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'registro só aceita inclusão' using errcode = '42501';
end $$;

do $$
declare t text;
begin
  foreach t in array array['acessos', 'backlog_sincronizacoes', 'backlog_historico'] loop
    execute format('drop trigger if exists so_inclusao on time_agentes.%I', t);
    execute format('create trigger so_inclusao before update or delete on time_agentes.%I
                    for each row execute function time_agentes._so_inclusao()', t);
    execute format('drop trigger if exists sem_truncate on time_agentes.%I', t);
    execute format('create trigger sem_truncate before truncate on time_agentes.%I
                    for each statement execute function time_agentes._sem_truncate()', t);
  end loop;
end $$;

-- RLS ligada em todas as tabelas e NENHUMA policy: segunda barreira (C4).
do $$
declare t text;
begin
  for t in select c.relname from pg_class c
            where c.relnamespace = 'time_agentes'::regnamespace and c.relkind in ('r', 'p') loop
    -- sem FORCE: o dono (e as funções SECURITY DEFINER dele) continua lendo
    execute format('alter table time_agentes.%I enable row level security', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Fechamento (N2): tira de PUBLIC, anon, authenticated e service_role tudo o
-- que existir nos dois schemas. As liberações vêm depois, uma a uma, na
-- migration das funções. Cada migration futura deve terminar chamando
-- time_agentes._fechar() e repetindo as liberações que quiser manter.
-- ---------------------------------------------------------------------
create or replace function time_agentes._fechar()
returns void language plpgsql set search_path = '' as $$
declare r record;
begin
  for r in select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname in ('time_agentes', 'time_agentes_api') and c.relkind in ('r', 'p', 'v', 'm', 'f') loop
    execute format('revoke all on table %I.%I from public, anon, authenticated, service_role', r.nspname, r.relname);
  end loop;
  for r in select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname in ('time_agentes', 'time_agentes_api') and c.relkind = 'S' loop
    execute format('revoke all on sequence %I.%I from public, anon, authenticated, service_role', r.nspname, r.relname);
  end loop;
  for r in select p.oid::regprocedure as f from pg_proc p
            where p.pronamespace in ('time_agentes'::regnamespace, 'time_agentes_api'::regnamespace) loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', r.f);
  end loop;
end $$;

select time_agentes._fechar();

commit;
