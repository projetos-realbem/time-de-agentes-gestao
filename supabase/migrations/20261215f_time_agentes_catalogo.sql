-- =====================================================================
-- Time de agentes: catálogo de agentes (com governança), agente pendente,
-- estimativa no banco e números públicos de 30 dias numa foto.
--
-- Depois de 20261215a a e (não edita nenhuma delas). Desenho:
-- docs/design/monitor-horas/contrato.md (versão 2, seções 2 a 4 e 7.1);
-- docs/adr/0001 a 0004; parecer de Segurança de 18/12/2026 (O1 opção a, O2,
-- O3, O4, R1, R2, R3).
--
-- Tabelas novas (schema fechado time_agentes, RLS ligada, nenhuma policy,
-- nenhuma permissão para os papéis da API):
--   agentes              o catálogo: código, situação (pendente, piloto,
--                        aprovado, aposentado), nome, apoio, ordem, fator,
--                        dono (ÁREA, nunca pessoa), versão
--   catalogo_aplicacoes  uma linha por aplicação do arquivo do catálogo
--                        (data, quantidade, SHA-256 da lista). Só inclusão
--   vitrine_foto         uma linha: os números públicos de 30 dias e a ordem
--                        de uso, gravados na hora cheia (regra dos 3)
--
-- Funções novas (internas, sem permissão para os papéis da API):
--   _codigo_valido            formato do código, o mesmo da ta-aviso (O4)
--   _texto_catalogo_valido    regra de texto de nome, apoio e dono (O3)
--   _agente_ativo             piloto ou aprovado
--   _catalogo_gravar          aplica o arquivo time_agentes/catalogo_agentes.sql
--                             (SEM security definer: só o papel postgres, no SQL Editor)
--   _pendente_descartar       descarta um código pendente e as execuções dele
--                             (SEM security definer, idem)
--   _foto_avancar             avança a foto na hora cheia, com 3 ou mais execuções
--                             terminadas com duração (ok, falhou, interrompido)
--   _foto_periodo, _foto_ordem, _vitrine_catalogo, _vitrine_ordem,
--   _catalogo_gestao, _pendentes
-- Refeitas: receber_aviso (formato no lugar da lista; pendente; foto),
--   _guardar_atividade (apaga pendente sem execução), _limpar (foto),
--   _vitrine_atividade e vitrine (catálogo, outros, periodo_30d, ordem_30d),
--   atividade_resumo (catalogo, estimativa, pendentes, estimativa_seg),
--   atividade_execucoes (p_agente por formato; catalogo na primeira página),
--   meus_projetos (atividade_alerta com pendente).
-- Sai: time_agentes._agentes() (a lista fixa dos dez), trocada pela chave
--   estrangeira execucoes.agente -> agentes.codigo.
-- Muda: contadores.chave aceita 'estouro:pendente'.
--
-- Mesmo padrão das anteriores: search_path vazio, _fechar() no fim e
-- liberações repetidas uma a uma. Nenhuma função nova na API.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 0. Regras puras
-- ---------------------------------------------------------------------

-- Formato do código do agente (contrato 2.2, O4). Uma regra só, usada na
-- coluna agentes.codigo, em receber_aviso, no filtro p_agente e em
-- _catalogo_gravar. A ta-aviso (validar.ts) usa o MESMO texto da expressão;
-- o teste validar.test.ts compara os dois. Tamanho conferido antes da
-- expressão; "C" deixa as faixas [a-z] presas ao código do caractere,
-- qualquer que seja o agrupamento do banco.
create or replace function time_agentes._codigo_valido(p text)
returns boolean language sql immutable set search_path = '' as $$
  select case when p is null or char_length(p) not between 2 and 40 then false
              else p collate "C" ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$' end
$$;

-- Regra de texto de nome, apoio e dono (contrato 2.1, O3). Tamanho em
-- caracteres; sem espaço nas pontas nem dois espaços seguidos; sem caractere
-- de controle, invisível, de direção de texto ou separador de linha; nada
-- acima de U+FFFF. Motivo: o texto que aparece na TV tem de ser o mesmo que o
-- revisor leu no PR. Comparação por código do caractere (decimal; o hexa no
-- comentário), que não depende do agrupamento nem de classes de caracteres.
create or replace function time_agentes._texto_catalogo_valido(p text, p_maximo int)
returns boolean language sql immutable set search_path = '' as $$
  select case when p is null or p_maximo is null or char_length(p) not between 1 and p_maximo then false
              when p <> btrim(p, ' ') or position('  ' in p) > 0 then false
              else not exists (
                select 1 from unnest(string_to_array(p, null)) c, lateral (select ascii(c) u) x
                 where x.u <= 31                          -- U+0000..001F (inclui quebra de linha e tabulação)
                    or x.u between 127 and 159            -- U+007F..009F
                    or x.u = 173                          -- U+00AD
                    or x.u between 1536 and 1541          -- U+0600..0605
                    or x.u in (1564, 1757, 1807)          -- U+061C, U+06DD, U+070F
                    or x.u in (2192, 2193, 2274)          -- U+0890, U+0891, U+08E2
                    or x.u = 6158                         -- U+180E
                    or x.u between 8203 and 8207          -- U+200B..200F
                    or x.u between 8232 and 8238          -- U+2028, U+2029, U+202A..202E
                    or x.u between 8288 and 8292          -- U+2060..2064
                    or x.u between 8294 and 8303          -- U+2066..206F
                    or x.u = 65279                        -- U+FEFF
                    or x.u between 65529 and 65531        -- U+FFF9..FFFB
                    or x.u > 65535)                       -- acima de U+FFFF
         end
$$;

-- "Ativo" = piloto ou aprovado; "inativo" = aposentado (contrato 2.1)
create or replace function time_agentes._agente_ativo(p_situacao text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_situacao in ('piloto', 'aprovado'), false)
$$;

-- ---------------------------------------------------------------------
-- 1. Tabelas
-- ---------------------------------------------------------------------

-- Catálogo (contrato 2.1). "pendente" é posto só pelo banco (código no
-- formato que chegou num início e não está aqui); as outras situações, só
-- pelo arquivo do catálogo. dono é a ÁREA responsável, nunca o nome de uma
-- pessoa: o banco não distingue as duas coisas, a revisão do PR sim.
create table if not exists time_agentes.agentes (
  codigo    text primary key check (time_agentes._codigo_valido(codigo)),
  situacao  text not null check (situacao in ('pendente', 'piloto', 'aprovado', 'aposentado')),
  nome      text check (nome is null or time_agentes._texto_catalogo_valido(nome, 40)),
  apoio     text check (apoio is null or time_agentes._texto_catalogo_valido(apoio, 60)),
  ordem     int check (ordem is null or ordem >= 1),
  -- horas de squad humana por hora de execução concluída; vazio = sem estimativa
  fator     numeric check (fator is null or (fator > 0 and fator <= 1000 and fator = round(fator, 2))),
  dono      text check (dono is null or time_agentes._texto_catalogo_valido(dono, 40)),
  versao    text check (versao is null or versao ~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$'),
  criado_em timestamptz not null default now(),
  constraint agentes_situacao_coerente check (case when situacao = 'pendente'
    then nome is null and apoio is null and ordem is null and fator is null and dono is null and versao is null
    else nome is not null and apoio is not null and ordem is not null end),
  -- adiada: a aplicação do catálogo renumera todos de uma vez
  constraint agentes_ordem_unica unique (ordem) deferrable initially deferred
);

-- Os dez agentes de hoje, na ordem e com os fatores do docs/app.js; todos
-- aprovados, dono e versão vazios (contrato 2.1). Depois desta foto, vale o
-- arquivo time_agentes/catalogo_agentes.sql.
insert into time_agentes.agentes(codigo, situacao, nome, apoio, ordem, fator) values
 ('product-owner',      'aprovado', 'Product Owner',      'Escreve os requisitos',            1,   22),
 ('cientista-de-dados', 'aprovado', 'Cientista de dados', 'Métricas e análises',              2,   null),
 ('go-to-market',       'aprovado', 'Go-to-market',       'Cliente, preço e funil',           3,   115),
 ('arquiteto',          'aprovado', 'Arquiteto',          'Propõe opções e registra ADRs',    4,   63),
 ('ux-ui',              'aprovado', 'UX/UI',              'Desenha as telas e o visual',      5,   80),
 ('dev-backend',        'aprovado', 'Dev Backend/DBA',    'Banco, regras de acesso, testes',  6,   36),
 ('dev-frontend',       'aprovado', 'Dev Frontend',       'Constrói as telas',                7,   52),
 ('qa-revisor',         'aprovado', 'QA',                 'Confere contra os requisitos',     8,   31),
 ('seguranca-lgpd',     'aprovado', 'Segurança/LGPD',     'Revisa riscos e dados pessoais',   9,   60),
 ('devops',             'aprovado', 'DevOps',             'Esteira: verifica o PR e publica', 10,  75)
on conflict (codigo) do nothing;

-- Registro de cada aplicação do catálogo (R3): quando, quantos itens e o
-- SHA-256 (hex) do texto jsonb da lista. Sem pessoa. Só inclusão.
create table if not exists time_agentes.catalogo_aplicacoes (
  id          bigint generated always as identity primary key,
  aplicado_em timestamptz not null default now(),
  itens       int not null check (itens >= 1),
  resumo      text not null check (resumo ~ '^[0-9a-f]{64}$')
);
drop trigger if exists so_inclusao on time_agentes.catalogo_aplicacoes;
create trigger so_inclusao before update or delete on time_agentes.catalogo_aplicacoes
  for each row execute function time_agentes._so_inclusao();
drop trigger if exists sem_truncate on time_agentes.catalogo_aplicacoes;
create trigger sem_truncate before truncate on time_agentes.catalogo_aplicacoes
  for each statement execute function time_agentes._sem_truncate();

-- Foto dos números públicos (contrato 2.6; O1, opção a). Uma linha. Só somas
-- e uma ordem de códigos; substituída a cada avanço, sem histórico.
create table if not exists time_agentes.vitrine_foto (
  id            boolean primary key default true check (id),
  corte         timestamptz,       -- hora cheia retratada; vazio = ainda não há foto
  conferido_ate timestamptz,       -- última hora cheia em que a regra foi conferida
  periodo_30d   jsonb,
  ordem_30d     jsonb,
  gravada_em    timestamptz not null default now(),   -- diagnóstico; nunca publicada
  constraint vitrine_foto_coerente check ((corte is null) = (periodo_30d is null) and (corte is null) = (ordem_30d is null))
);
insert into time_agentes.vitrine_foto(id) values (true) on conflict (id) do nothing;

-- execucoes e execucoes_mensal: sai a regra da lista fixa, entra a chave
-- estrangeira (contrato 2.4). As regras são achadas pela definição, não pelo
-- nome, para não depender do nome que o Postgres deu.
do $$
declare r record;
begin
  for r in select c.conrelid::regclass as tabela, c.conname from pg_constraint c
            where c.conrelid in ('time_agentes.execucoes'::regclass, 'time_agentes.execucoes_mensal'::regclass)
              and c.contype = 'c' and pg_get_constraintdef(c.oid) like '%_agentes()%' loop
    execute format('alter table %s drop constraint %I', r.tabela, r.conname);
  end loop;
end $$;
alter table time_agentes.execucoes drop constraint if exists execucoes_agente_fk;
alter table time_agentes.execucoes add constraint execucoes_agente_fk
  foreign key (agente) references time_agentes.agentes(codigo);
alter table time_agentes.execucoes_mensal drop constraint if exists execucoes_mensal_agente_fk;
alter table time_agentes.execucoes_mensal add constraint execucoes_mensal_agente_fk
  foreign key (agente) references time_agentes.agentes(codigo);
-- 30 dias por agente (ordem de uso, pendentes) e o descarte de um pendente
create index if not exists execucoes_agente_inicio on time_agentes.execucoes (agente, inicio);

-- contadores: estouro:pendente (início recusado por já haver 5 pendentes)
alter table time_agentes.contadores drop constraint if exists contadores_chave_check;
alter table time_agentes.contadores add constraint contadores_chave_check check (
  chave ~ '^(global|guarda|diario|(apelido|origem):[0-9a-f]{64}|estouro:(apelido|origem|global|diario|pendente))$');

-- RLS ligada em todas as tabelas (também as novas) e nenhuma policy (C4)
do $$
declare t text;
begin
  for t in select c.relname from pg_class c
            where c.relnamespace = 'time_agentes'::regnamespace and c.relkind in ('r', 'p') loop
    execute format('alter table time_agentes.%I enable row level security', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 2. Aplicação do catálogo e descarte de pendente (só SQL Editor)
-- ---------------------------------------------------------------------

-- Aplica a lista do arquivo time_agentes/catalogo_agentes.sql (contrato 2.3).
-- Sem security definer (R2): roda com o papel de quem chama, e nenhum papel
-- da API pode chamá-la. Falha inteira, sem gravar nada, em qualquer item fora
-- da regra; o resultado é sempre a tabela igual ao arquivo. Não mexe na foto.
create or replace function time_agentes._catalogo_gravar(p_lista jsonb)
returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  v_campos constant text[] := array['apoio', 'ciclo', 'codigo', 'dono', 'fator', 'nome', 'versao'];
  v_item jsonb; v_i int := 0; v_cod text; v_n int; v_faltou text; v_resumo text;
begin
  if jsonb_typeof(p_lista) is distinct from 'array' or jsonb_array_length(p_lista) = 0 then
    raise exception 'catalogo_agentes: a lista tem de ser um array JSON com pelo menos um agente';
  end if;
  for v_item in select e from jsonb_array_elements(p_lista) e loop
    v_i := v_i + 1;
    if jsonb_typeof(v_item) is distinct from 'object'
       or (select array_agg(k order by k) from jsonb_object_keys(v_item) k) is distinct from v_campos then
      raise exception 'catalogo_agentes: item %: os campos têm de ser exatamente %', v_i, array_to_string(v_campos, ', ');
    end if;
    v_cod := case when jsonb_typeof(v_item->'codigo') = 'string' then v_item->>'codigo' end;
    if not time_agentes._codigo_valido(v_cod) then
      raise exception 'catalogo_agentes: item %: código fora do formato (minúsculas sem acento, números e hífen; 2 a 40)', v_i;
    end if;
    v_faltou := case
      when jsonb_typeof(v_item->'nome') is distinct from 'string'
           or not time_agentes._texto_catalogo_valido(v_item->>'nome', 40) then 'nome'
      when jsonb_typeof(v_item->'apoio') is distinct from 'string'
           or not time_agentes._texto_catalogo_valido(v_item->>'apoio', 60) then 'apoio'
      when jsonb_typeof(v_item->'ciclo') is distinct from 'string'
           or v_item->>'ciclo' not in ('piloto', 'aprovado', 'aposentado') then 'ciclo'
      when jsonb_typeof(v_item->'fator') = 'number'
           and (v_item->>'fator')::numeric > 0 and (v_item->>'fator')::numeric <= 1000
           and (v_item->>'fator')::numeric = round((v_item->>'fator')::numeric, 2) then null
      when jsonb_typeof(v_item->'fator') <> 'null' then 'fator'
    end;
    if v_faltou is null then
      v_faltou := case
        when jsonb_typeof(v_item->'dono') = 'null' then null
        when jsonb_typeof(v_item->'dono') <> 'string' or not time_agentes._texto_catalogo_valido(v_item->>'dono', 40) then 'dono'
      end;
    end if;
    if v_faltou is null and jsonb_typeof(v_item->'versao') <> 'null'
       and (jsonb_typeof(v_item->'versao') <> 'string' or v_item->>'versao' !~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$') then
      v_faltou := 'versao';
    end if;
    if v_faltou is not null then
      raise exception 'catalogo_agentes: item % (%): campo "%" fora da regra', v_i, v_cod, v_faltou;
    end if;
  end loop;

  select string_agg(c, ', ') into v_faltou
    from (select e->>'codigo' c from jsonb_array_elements(p_lista) e group by 1 having count(*) > 1) d;
  if v_faltou is not null then
    raise exception 'catalogo_agentes: código repetido: %', v_faltou;
  end if;
  -- quem já foi registrado não sai da lista (o histórico ficaria sem nome);
  -- para tirar das telas: "ciclo": "aposentado"
  select string_agg(a.codigo, ', ' order by a.codigo) into v_faltou
    from time_agentes.agentes a
   where a.situacao <> 'pendente'
     and not exists (select 1 from jsonb_array_elements(p_lista) e where e->>'codigo' = a.codigo);
  if v_faltou is not null then
    raise exception 'catalogo_agentes: agente registrado ausente da lista (use "ciclo": "aposentado"): %', v_faltou;
  end if;

  -- pendente que entra na lista passa à situação do ciclo e mantém as execuções
  insert into time_agentes.agentes as a (codigo, situacao, nome, apoio, ordem, fator, dono, versao)
  select e->>'codigo', e->>'ciclo', e->>'nome', e->>'apoio', o::int,
         case when jsonb_typeof(e->'fator') = 'number' then (e->>'fator')::numeric end,
         e->>'dono', e->>'versao'
    from jsonb_array_elements(p_lista) with ordinality x(e, o)
  on conflict (codigo) do update
     set situacao = excluded.situacao, nome = excluded.nome, apoio = excluded.apoio, ordem = excluded.ordem,
         fator = excluded.fator, dono = excluded.dono, versao = excluded.versao;

  v_n := jsonb_array_length(p_lista);
  v_resumo := encode(sha256(convert_to(p_lista::text, 'UTF8')), 'hex');
  insert into time_agentes.catalogo_aplicacoes(aplicado_em, itens, resumo) values (now(), v_n, v_resumo);
  return jsonb_build_object('itens', v_n, 'resumo', v_resumo);
end $$;

-- Descarta um código pendente (contrato 2.3; ADR 0002): apaga as execuções
-- dele (detalhe e total mensal) e a linha, numa transação só. Não age em
-- código que não é pendente (ou não existe): devolve falso. Sem security
-- definer (R2). A trava da linha faz um início do mesmo código que chegue
-- agora esperar e depois ser recusado pela chave estrangeira (o aviso
-- inteiro é desfeito; a ta-aviso responde 500 sem detalhe).
create or replace function time_agentes._pendente_descartar(p_codigo text)
returns boolean language plpgsql volatile set search_path = '' as $$
begin
  perform 1 from time_agentes.agentes a where a.codigo = p_codigo and a.situacao = 'pendente' for update;
  if not found then return false; end if;
  delete from time_agentes.execucoes where agente = p_codigo;
  delete from time_agentes.execucoes_mensal where agente = p_codigo;
  delete from time_agentes.agentes where codigo = p_codigo and situacao = 'pendente';
  return true;
end $$;

-- ---------------------------------------------------------------------
-- 3. Foto dos números públicos (contrato 2.6, 3.5 e 3.6)
-- ---------------------------------------------------------------------

-- Somas de 30 dias como eram no corte (contrato 3.5). Todas as execuções,
-- de qualquer agente. Situação no corte: terminou antes dele, a gravada;
-- senão, "sem sinal" se começou há mais de 3 h do corte, ou em andamento.
-- Mínimo: com menos de 10 concluídas (ok), duração e estimativa vazias e
-- sem_fator falso. Durações arredondadas para o minuto (só o total).
create or replace function time_agentes._foto_periodo(p_corte timestamptz)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'execucoes', t.n, 'ok', t.ok, 'falhou', t.falhou, 'interrompido', t.interrompido, 'sem_sinal', t.sem_sinal,
    'com_duracao', t.com_dur,
    'duracao_seg', case when t.ok >= 10 then (round(t.dur / 60.0) * 60)::bigint end,
    'estimativa_seg', case when t.ok >= 10 then (round(t.est / 60.0) * 60)::bigint end,
    'sem_fator', t.ok >= 10 and t.sem_fator)
  from (select count(*) n,
               count(*) filter (where x.s = 'ok') ok, count(*) filter (where x.s = 'falhou') falhou,
               count(*) filter (where x.s = 'interrompido') interrompido,
               count(*) filter (where x.s = 'sem_sinal') sem_sinal,
               count(*) filter (where x.s in ('ok', 'falhou', 'interrompido')) com_dur,
               coalesce(sum(x.duracao_s) filter (where x.s in ('ok', 'falhou', 'interrompido')), 0) dur,
               coalesce(sum(x.duracao_s * x.fator) filter (where x.s = 'ok'), 0) est,
               coalesce(bool_or(x.s = 'ok' and x.fator is null and x.duracao_s > 0), false) sem_fator
          from (select e.duracao_s, a.fator,
                       case when e.fim is not null and e.fim < p_corte then e.situacao
                            when e.inicio < p_corte - time_agentes._prazo_sem_sinal() then 'sem_sinal'
                            else 'andamento' end s
                  from time_agentes.execucoes e
                  join time_agentes.agentes a on a.codigo = e.agente
                 where e.inicio >= p_corte - interval '30 days' and e.inicio < p_corte) x) t
$$;

-- Ordem de uso no corte (contrato 3.6): TODOS os códigos da tabela, do mais
-- usado no período ao menos usado; empate pela ordem do fluxo, pendentes por
-- último em ordem alfabética. Sem contagens. Fica só na tabela fechada: a
-- vitrine filtra na leitura (_vitrine_ordem).
create or replace function time_agentes._foto_ordem(p_corte timestamptz)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(a.codigo order by coalesce(c.n, 0) desc, a.situacao = 'pendente', a.ordem, a.codigo), '[]'::jsonb)
    from time_agentes.agentes a
    left join (select e.agente, count(*) n from time_agentes.execucoes e
                where e.inicio >= p_corte - interval '30 days' and e.inicio < p_corte group by e.agente) c
           on c.agente = a.codigo
$$;

-- Avança a foto (contrato 2.6). Confere uma vez por hora cheia; grava a foto
-- nova se não há foto ou se pelo menos 3 execuções terminaram COM DURAÇÃO
-- (ok, falhou, interrompido) entre o corte anterior e o novo. Com menos, a
-- anterior fica e as mudanças se acumulam. Devolve verdadeiro quando gravou.
-- "Sem sinal" não conta (QA R1, 18/12/2026): não tem duração, e contá-la
-- deixava 1 concluída + 2 sem sinal avançarem a foto, isolando a duração e o
-- resultado daquela concluída. As que viram "sem sinal" entram na foto
-- seguinte que avançar.
-- p_agora existe para os testes escolherem a hora; o padrão é agora.
-- Chamada por receber_aviso, _limpar, pela migration e, se houver, pelo
-- pg_cron. A vitrine NUNCA chama (ela só lê).
create or replace function time_agentes._foto_avancar(p_agora timestamptz default now())
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  v_corte timestamptz := date_trunc('hour', p_agora);
  f time_agentes.vitrine_foto%rowtype;
  v_n int := 0;
begin
  -- leitura sem trava primeiro: é o caminho de quase todo aviso
  if exists (select 1 from time_agentes.vitrine_foto x where x.id and x.conferido_ate >= v_corte) then
    return false;
  end if;
  select * into f from time_agentes.vitrine_foto x where x.id for update skip locked;
  if not found or f.conferido_ate >= v_corte then return false; end if;
  if f.corte is not null then
    select count(*) into v_n from time_agentes.execucoes e
     where e.fim >= f.corte and e.fim < v_corte
       and e.situacao in ('ok', 'falhou', 'interrompido');
  end if;
  if f.corte is null or v_n >= 3 then
    update time_agentes.vitrine_foto
       set corte = v_corte, conferido_ate = v_corte, periodo_30d = time_agentes._foto_periodo(v_corte),
           ordem_30d = time_agentes._foto_ordem(v_corte), gravada_em = now()
     where id;
    return true;
  end if;
  update time_agentes.vitrine_foto set conferido_ate = v_corte where id;
  return false;
end $$;

-- ---------------------------------------------------------------------
-- 4. Guarda e limpeza
-- ---------------------------------------------------------------------

-- _guardar_atividade (f): igual à da e, mais: apaga o pendente que ficou sem
-- nenhuma execução (detalhe nem total mensal) (contrato 2.5, item 6).
create or replace function time_agentes._guardar_atividade()
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform time_agentes._expirar_rodando();
  with velhas as (
    delete from time_agentes.execucoes where inicio < now() - interval '90 days'
    returning agente, situacao, inicio, fim, duracao_s),
  soma as (
    insert into time_agentes.execucoes_mensal as m (mes, agente, situacao, quantidade, duracao_total_s)
    select date_trunc('month', v.inicio at time zone 'America/Sao_Paulo')::date, v.agente, v.situacao,
           count(*), coalesce(sum(v.duracao_s), 0)
      from velhas v group by 1, 2, 3
    on conflict (mes, agente, situacao) do update
       set quantidade = m.quantidade + excluded.quantidade,
           duracao_total_s = m.duracao_total_s + excluded.duracao_total_s)
  update time_agentes.atividade_estado s
     set primeiro_aviso_em = least(s.primeiro_aviso_em, (select min(v.inicio) from velhas v)),
         ultimo_aviso_em = greatest(s.ultimo_aviso_em, (select max(greatest(v.inicio, v.fim)) from velhas v))
   where s.id and exists (select 1 from velhas);
  delete from time_agentes.execucoes_mensal
   where mes < (date_trunc('month', now() at time zone 'America/Sao_Paulo') - interval '24 months')::date;
  delete from time_agentes.contadores
   where (chave not like 'estouro:%' and janela < now() - interval '2 days')
      or janela < now() - interval '7 days';
  -- pendente sem execução. Se um início do mesmo código gravar ao mesmo
  -- tempo, a chave estrangeira recusa o apagar: o pendente fica e a guarda segue.
  begin
    delete from time_agentes.agentes a
     where a.situacao = 'pendente'
       and not exists (select 1 from time_agentes.execucoes e where e.agente = a.codigo)
       and not exists (select 1 from time_agentes.execucoes_mensal m where m.agente = a.codigo);
  exception when foreign_key_violation then null;
  end;
end $$;

-- _limpar (f): igual à da e, mais o avanço da foto (cobre a hora em que as
-- execuções terminaram e não chegou mais aviso)
create or replace function time_agentes._limpar()
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from time_agentes.acessos where em < now() - interval '180 days';
  delete from time_agentes.jti_usados where expira_em < now();
  delete from time_agentes.backlog_historico where em < now() - interval '12 months';
  delete from time_agentes.backlog_sincronizacoes s
   where s.recebida_em < now() - interval '12 months'
     and not exists (select 1 from time_agentes.backlog_historico h where h.sinc_id = s.id);
  perform time_agentes._guarda_do_dia();
  perform time_agentes._foto_avancar();
end $$;

-- ---------------------------------------------------------------------
-- 5. Recebimento do aviso: igual à da e (assinatura, respostas, limites e
-- ordem), com quatro mudanças (contrato 2.5):
--   * agente conferido pelo FORMATO (_codigo_valido), não pela lista;
--   * logo depois do formato, junto da guarda do dia, _foto_avancar();
--   * no início, depois dos limites: código fora do catálogo vira pendente,
--     até 5; com 5, {"resultado":"recusado","motivo":"limite"}, sem gravar
--     execução, pendente nem o teto do dia, e soma em estouro:pendente (os
--     contadores por apelido, origem e global já somaram, como toda recusa
--     por limite). Aposentado continua aceito, sem alerta;
--   * fim e falha de código desconhecido continuam "ignorado" e nunca criam
--     pendente.
-- Descarte do pendente no meio do início (R2): a chave estrangeira recusa a
-- gravação, o erro sobe e o aviso inteiro é desfeito (não é tratado aqui).
-- ---------------------------------------------------------------------
create or replace function time_agentes_api.receber_aviso(p_aviso jsonb, p_origem text, p_resumo_apelido text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_hora timestamptz := date_trunc('hour', now());
  v_campos text[];
  v_tipo text; v_agente text; v_pasta text; v_apelido text; v_versao text; v_sessao text; v_exec text; v_res text;
  v_projeto text; v_n int; v_id bigint;
begin
  if jsonb_typeof(p_aviso) is distinct from 'object' or length(p_aviso::text) > 1000
     or coalesce(p_origem, '') !~ '^[0-9a-f]{64}$' or coalesce(p_resumo_apelido, '') !~ '^[0-9a-f]{64}$' then
    return '{"resultado":"recusado","motivo":"formato"}'::jsonb;
  end if;
  v_campos := case p_aviso->>'tipo'
    when 'inicio' then array['tipo', 'agente', 'pasta', 'apelido', 'versao', 'sessao', 'execucao']
    when 'fim' then array['tipo', 'agente', 'pasta', 'apelido', 'versao', 'sessao', 'execucao', 'resultado']
    when 'falha' then array['tipo', 'agente', 'apelido', 'versao', 'sessao', 'resultado']
    when 'fim_sessao' then array['tipo', 'apelido', 'versao', 'sessao'] end;
  if v_campos is null
     or (select count(*) from jsonb_object_keys(p_aviso)) <> cardinality(v_campos)
     or exists (select 1 from jsonb_object_keys(p_aviso) k where k <> all (v_campos))
     or exists (select 1 from unnest(v_campos) k where jsonb_typeof(p_aviso->k) is distinct from 'string') then
    return '{"resultado":"recusado","motivo":"formato"}'::jsonb;
  end if;
  v_tipo := p_aviso->>'tipo'; v_agente := p_aviso->>'agente'; v_pasta := p_aviso->>'pasta';
  v_apelido := p_aviso->>'apelido'; v_versao := p_aviso->>'versao';
  v_sessao := p_aviso->>'sessao'; v_exec := p_aviso->>'execucao'; v_res := p_aviso->>'resultado';
  if v_apelido !~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$'
     or v_versao !~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$'
     or v_sessao !~ '^[0-9a-f]{32}$'
     or (v_tipo <> 'fim_sessao' and not time_agentes._codigo_valido(v_agente))
     or (v_tipo in ('inicio', 'fim') and (v_exec !~ '^[0-9a-f]{32}$' or length(v_pasta) not between 1 and 100))
     or (v_tipo = 'fim' and v_res not in ('ok', 'falhou', 'interrompido'))
     or (v_tipo = 'falha' and v_res not in ('falhou', 'interrompido')) then
    return '{"resultado":"recusado","motivo":"formato"}'::jsonb;
  end if;

  perform time_agentes._guarda_do_dia();
  perform time_agentes._foto_avancar();
  perform time_agentes._expirar_rodando();

  select coalesce(sum(c.quantidade), 0) into v_n from time_agentes.contadores c
   where c.chave = 'global' and c.janela = v_hora;
  if v_n >= time_agentes._limite('global') then
    insert into time_agentes.contadores as c (chave, janela, quantidade) values ('estouro:global', v_hora, 1)
    on conflict (chave, janela) do update set quantidade = c.quantidade + 1;
    return '{"resultado":"recusado","motivo":"limite"}'::jsonb;
  end if;
  if v_tipo = 'inicio' then
    select coalesce(sum(c.quantidade), 0) into v_n from time_agentes.contadores c
     where c.chave = 'diario' and c.janela = time_agentes._dia_sp();
    if v_n >= time_agentes._limite('diario') then
      insert into time_agentes.contadores as c (chave, janela, quantidade) values ('estouro:diario', v_hora, 1)
      on conflict (chave, janela) do update set quantidade = c.quantidade + 1;
      return '{"resultado":"recusado","motivo":"limite"}'::jsonb;
    end if;
  end if;
  insert into time_agentes.contadores as c (chave, janela, quantidade)
  values ('apelido:' || p_resumo_apelido, v_hora, 1)
  on conflict (chave, janela) do update set quantidade = c.quantidade + 1
  returning c.quantidade into v_n;
  if v_n > time_agentes._limite('apelido') then
    insert into time_agentes.contadores as c (chave, janela, quantidade) values ('estouro:apelido', v_hora, 1)
    on conflict (chave, janela) do update set quantidade = c.quantidade + 1;
    return '{"resultado":"recusado","motivo":"limite"}'::jsonb;
  end if;
  insert into time_agentes.contadores as c (chave, janela, quantidade)
  values ('origem:' || p_origem, v_hora, 1)
  on conflict (chave, janela) do update set quantidade = c.quantidade + 1
  returning c.quantidade into v_n;
  if v_n > time_agentes._limite('origem') then
    insert into time_agentes.contadores as c (chave, janela, quantidade) values ('estouro:origem', v_hora, 1)
    on conflict (chave, janela) do update set quantidade = c.quantidade + 1;
    return '{"resultado":"recusado","motivo":"limite"}'::jsonb;
  end if;
  insert into time_agentes.contadores as c (chave, janela, quantidade)
  values ('global', v_hora, 1)
  on conflict (chave, janela) do update set quantidade = c.quantidade + 1
  returning c.quantidade into v_n;
  if v_n > time_agentes._limite('global') then
    insert into time_agentes.contadores as c (chave, janela, quantidade) values ('estouro:global', v_hora, 1)
    on conflict (chave, janela) do update set quantidade = c.quantidade + 1;
    return '{"resultado":"recusado","motivo":"limite"}'::jsonb;
  end if;

  if v_tipo = 'inicio' then
    -- código fora do catálogo: vira pendente, até 5 ao mesmo tempo. A trava
    -- de transação faz dois inícios de códigos novos contarem um depois do
    -- outro (nunca passam de 5). Só este caminho raro trava.
    if not exists (select 1 from time_agentes.agentes a where a.codigo = v_agente) then
      perform pg_advisory_xact_lock(hashtext('time_agentes.pendentes'));
      if not exists (select 1 from time_agentes.agentes a where a.codigo = v_agente) then
        select count(*) into v_n from time_agentes.agentes a where a.situacao = 'pendente';
        if v_n >= 5 then
          insert into time_agentes.contadores as c (chave, janela, quantidade) values ('estouro:pendente', v_hora, 1)
          on conflict (chave, janela) do update set quantidade = c.quantidade + 1;
          return '{"resultado":"recusado","motivo":"limite"}'::jsonb;
        end if;
        insert into time_agentes.agentes(codigo, situacao) values (v_agente, 'pendente');
      end if;
    end if;
    v_projeto := case when v_pasta = '(sem projeto)' then '(sem projeto)'
                      else coalesce((select pp.projeto_id from time_agentes.projeto_pastas pp
                                      where pp.pasta = lower(btrim(v_pasta))), '(outro)') end;
    insert into time_agentes.execucoes(agente, projeto, apelido, versao_plugin, sessao, execucao)
    values (v_agente, v_projeto, v_apelido, v_versao, v_sessao, v_exec)
    on conflict (sessao, execucao) where situacao = 'rodando' do nothing
    returning id into v_id;
    if v_id is null then return '{"resultado":"ignorado"}'::jsonb; end if;
    insert into time_agentes.contadores as c (chave, janela, quantidade) values ('diario', time_agentes._dia_sp(), 1)
    on conflict (chave, janela) do update set quantidade = c.quantidade + 1;

  elsif v_tipo = 'fim' then
    update time_agentes.execucoes e
       set situacao = v_res, fim = now(), duracao_s = greatest(0, floor(extract(epoch from now() - e.inicio)))::int
     where e.id = (select x.id from time_agentes.execucoes x
                    where x.sessao = v_sessao and x.execucao = v_exec and x.agente = v_agente
                      and lower(x.apelido) = lower(v_apelido) and x.situacao in ('rodando', 'sem_sinal')
                    order by x.inicio desc, x.id desc limit 1
                    for update);
    if not found then return '{"resultado":"ignorado"}'::jsonb; end if;

  elsif v_tipo = 'falha' then
    update time_agentes.execucoes e
       set situacao = v_res, fim = coalesce(e.fim, now()),
           duracao_s = coalesce(e.duracao_s, greatest(0, floor(extract(epoch from now() - e.inicio)))::int)
     where e.id = (select x.id from time_agentes.execucoes x
                    where x.sessao = v_sessao and x.agente = v_agente and lower(x.apelido) = lower(v_apelido)
                      and (x.situacao in ('rodando', 'sem_sinal')
                           or (x.situacao = 'ok' and x.fim >= now() - interval '2 minutes'))
                    order by (x.situacao = 'ok'), x.inicio desc, x.id desc limit 1
                    for update);
    if not found then return '{"resultado":"ignorado"}'::jsonb; end if;

  else
    update time_agentes.execucoes e
       set situacao = 'interrompido', fim = now(), duracao_s = greatest(0, floor(extract(epoch from now() - e.inicio)))::int
     where e.sessao = v_sessao and lower(e.apelido) = lower(v_apelido) and e.situacao = 'rodando';
    if not found then return '{"resultado":"ignorado"}'::jsonb; end if;
  end if;

  update time_agentes.atividade_estado s
     set primeiro_aviso_em = coalesce(s.primeiro_aviso_em, now()), ultimo_aviso_em = now()
   where s.id;
  return '{"resultado":"aceito"}'::jsonb;
end $$;

-- ---------------------------------------------------------------------
-- 6. Gestão (contrato 4). A estimativa vem pronta do banco (ADR 0003); a
-- gestão não usa a foto: calcula até agora, como antes.
-- ---------------------------------------------------------------------

-- Catálogo para a gestão: piloto, aprovado e aposentado, na ordem do fluxo,
-- com o fator. ciclo, dono e versao vêm para uso futuro (nenhuma tela os
-- mostra nesta entrega). Pendentes não entram.
create or replace function time_agentes._catalogo_gestao()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('codigo', a.codigo, 'nome', a.nome, 'apoio', a.apoio, 'fator', a.fator,
                                               'ativo', time_agentes._agente_ativo(a.situacao), 'ciclo', a.situacao,
                                               'dono', a.dono, 'versao', a.versao) order by a.ordem), '[]'::jsonb)
    from time_agentes.agentes a where a.situacao <> 'pendente'
$$;

-- Pendentes (R1): do que apareceu por último ao mais antigo, com o total de
-- execuções guardadas (detalhe e total mensal), qualquer que seja o período.
-- Sem apelido nem projeto. No máximo 5 (regra do recebimento).
create or replace function time_agentes._pendentes()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('agente', a.codigo, 'apareceu_em', a.criado_em,
           'execucoes', (select count(*) from time_agentes.execucoes e where e.agente = a.codigo)
                        + coalesce((select sum(m.quantidade) from time_agentes.execucoes_mensal m where m.agente = a.codigo), 0))
           order by a.criado_em desc, a.codigo), '[]'::jsonb)
    from time_agentes.agentes a where a.situacao = 'pendente'
$$;

-- atividade_resumo (f): igual à da e, mais (contrato 4.1):
--   catalogo     _catalogo_gestao()
--   agentes[]    + estimativa_seg: duração das ok × fator, arredondada para o
--                segundo; nula sem fator ou pendente. duracao_ok_seg continua.
--   estimativa   segundos: soma das parcelas sem arredondar, arredondada uma
--                vez; sem_fator: códigos sem fator com duracao_ok_seg > 0
--                (cadastrados na ordem do fluxo, depois pendentes por código)
--   pendentes    _pendentes()
-- alertas.limite já traz o tipo 'pendente' (contador estouro:pendente).
create or replace function time_agentes_api.atividade_resumo(p_dias int default 30, p_atualizacao boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' set timezone = 'America/Sao_Paulo' as $$
declare v_ok boolean := p_dias in (7, 30, 90); v_desde timestamptz; v_agentes jsonb; v_est jsonb;
begin
  if time_agentes._porta_atividade('atividade_resumo',
       jsonb_build_object('dias', p_dias) || case when coalesce(p_atualizacao, false)
                                                  then '{"atualizacao":true}'::jsonb else '{}'::jsonb end,
       case when not coalesce(v_ok, false) then 'dados_invalidos' end) is null then
    return '{"erro":"acesso_negado"}'::jsonb;
  end if;
  if not coalesce(v_ok, false) then return '{"erro":"dados_invalidos"}'::jsonb; end if;
  v_desde := now() - make_interval(days => p_dias);
  with t as (
    select x.agente, count(*) n,
           count(*) filter (where x.s = 'ok') ok, count(*) filter (where x.s = 'falhou') falhou,
           count(*) filter (where x.s = 'interrompido') interrompido,
           count(*) filter (where x.s = 'sem_sinal') sem_sinal,
           count(*) filter (where x.s = 'rodando') rodando,
           coalesce(sum(x.duracao_s) filter (where x.s in ('ok', 'falhou', 'interrompido')), 0) dur,
           count(x.duracao_s) filter (where x.s in ('ok', 'falhou', 'interrompido')) com_dur,
           coalesce(sum(x.duracao_s) filter (where x.s = 'ok'), 0) dur_ok,
           max(x.inicio) ultima, a.fator, a.situacao, a.ordem
      from (select e.*, time_agentes._situacao_efetiva(e.situacao, e.inicio) s
              from time_agentes.execucoes e where e.inicio >= v_desde) x
      join time_agentes.agentes a on a.codigo = x.agente
     group by x.agente, a.fator, a.situacao, a.ordem)
  select coalesce(jsonb_agg(jsonb_build_object('agente', t.agente, 'execucoes', t.n, 'ok', t.ok,
             'falhou', t.falhou, 'interrompido', t.interrompido, 'sem_sinal', t.sem_sinal,
             'rodando', t.rodando, 'duracao_seg', t.dur, 'com_duracao', t.com_dur,
             'duracao_ok_seg', t.dur_ok, 'estimativa_seg', round(t.dur_ok * t.fator)::bigint,
             'ultima_inicio', t.ultima) order by t.agente), '[]'::jsonb),
         jsonb_build_object('segundos', coalesce(round(sum(t.dur_ok * t.fator)), 0)::bigint,
           'sem_fator', coalesce(jsonb_agg(t.agente order by t.situacao = 'pendente', t.ordem, t.agente)
                                   filter (where t.fator is null and t.dur_ok > 0), '[]'::jsonb))
    into v_agentes, v_est
    from t;
  return jsonb_build_object(
    'periodo', jsonb_build_object('dias', p_dias, 'desde', v_desde, 'ate', now()),
    'gerado_em', now(),
    'agora', (select coalesce(jsonb_agg(jsonb_build_object('agente', e.agente, 'projeto', e.projeto,
                                         'projeto_nome', time_agentes._projeto_nome(e.projeto), 'inicio', e.inicio)
                                       order by e.inicio, e.id), '[]'::jsonb)
                from time_agentes.execucoes e
               where e.situacao = 'rodando' and e.inicio >= now() - time_agentes._prazo_sem_sinal()),
    'agentes', v_agentes,
    'projetos', (select coalesce(jsonb_agg(jsonb_build_object('projeto', t.projeto, 'projeto_nome', t.nome,
                                    'execucoes', t.n, 'ok', t.ok, 'nao_concluidas', t.nao, 'rodando', t.rodando,
                                    'duracao_seg', t.dur, 'ultima_inicio', t.ultima)
                                  order by t.grupo, t.nome, t.projeto), '[]'::jsonb)
                   from (select x.projeto, time_agentes._projeto_nome(x.projeto) nome,
                                case x.projeto when '(outro)' then 2 when '(sem projeto)' then 3 else 1 end grupo,
                                count(*) n, count(*) filter (where x.s = 'ok') ok,
                                count(*) filter (where x.s in ('falhou', 'interrompido', 'sem_sinal')) nao,
                                count(*) filter (where x.s = 'rodando') rodando,
                                coalesce(sum(x.duracao_s) filter (where x.s in ('ok', 'falhou', 'interrompido')), 0) dur,
                                max(x.inicio) ultima
                           from (select e.*, time_agentes._situacao_efetiva(e.situacao, e.inicio) s
                                   from time_agentes.execucoes e where e.inicio >= v_desde) x
                          group by x.projeto) t),
    'projetos_90_dias', time_agentes._projetos_90_dias(),
    'envio', time_agentes._envio(),
    'alertas', time_agentes._alertas_atividade(),
    'catalogo', time_agentes._catalogo_gestao(),
    'estimativa', v_est,
    'pendentes', time_agentes._pendentes());
end $$;

-- atividade_execucoes (f): igual à da e, com p_agente conferido pelo formato
-- (código no formato que não existe devolve lista vazia) e, na primeira
-- página, também 'catalogo' (contrato 4.2).
create or replace function time_agentes_api.atividade_execucoes(p_dias int default 30, p_agente text default null,
  p_projeto text default null, p_situacoes text[] default null, p_apelido text default null, p_cursor text default null,
  p_limite int default 100)
returns jsonb language plpgsql volatile security definer set search_path = '' set timezone = 'America/Sao_Paulo' as $$
declare
  v_lim int := coalesce(p_limite, 100);
  v_apelido text := lower(btrim(p_apelido));
  v_ok boolean;
  v_desde timestamptz;
  v_c_id bigint; v_c_inicio timestamptz;
  v_linhas jsonb; v_n int; v_ult bigint; v_total bigint;
begin
  v_ok := coalesce(p_dias in (7, 30, 90), false)
      and (p_agente is null or time_agentes._codigo_valido(p_agente))
      and (p_projeto is null or p_projeto in ('(outro)', '(sem projeto)') or p_projeto ~ '^[a-z0-9][a-z0-9-]{1,39}$')
      and (p_situacoes is null or (cardinality(p_situacoes) between 1 and 5
           and p_situacoes <@ array['rodando', 'ok', 'falhou', 'interrompido', 'sem_sinal']))
      and (p_apelido is null or coalesce(v_apelido ~ '^[a-z0-9][a-z0-9._-]{0,39}$', false))
      and (p_cursor is null or p_cursor ~ '^c[0-9a-f]{1,15}$')
      and v_lim between 1 and 100;
  if p_apelido is not null then v_lim := 100; end if;
  if time_agentes._porta_atividade('atividade_execucoes',
       jsonb_strip_nulls(jsonb_build_object('dias', p_dias, 'agente', left(p_agente, 40), 'projeto', left(p_projeto, 40),
         'situacoes', case when cardinality(p_situacoes) <= 5 then to_jsonb(p_situacoes) end,
         'apelido', case when p_apelido is not null then true end,
         'pagina', case when p_cursor is not null then true end)),
       case when not v_ok then 'dados_invalidos' end) is null then
    return '{"erro":"acesso_negado"}'::jsonb;
  end if;
  if not v_ok then return '{"erro":"dados_invalidos"}'::jsonb; end if;
  v_desde := now() - make_interval(days => p_dias);
  if p_cursor is not null then
    v_c_id := ('x' || lpad(substr(p_cursor, 2), 16, '0'))::bit(64)::bigint;
    select e.inicio into v_c_inicio from time_agentes.execucoes e where e.id = v_c_id;
    if v_c_inicio is null then
      return jsonb_build_object('execucoes', '[]'::jsonb, 'tem_mais', false, 'proximo', null)
             || case when p_apelido is null then '{"total":null}'::jsonb else '{}'::jsonb end;
    end if;
  end if;
  select coalesce(jsonb_agg(q.j order by q.rn) filter (where q.rn <= v_lim), '[]'::jsonb), count(*),
         max(q.id) filter (where q.rn = v_lim)
    into v_linhas, v_n, v_ult
    from (select x.id, row_number() over (order by x.inicio desc, x.id desc) rn,
                 jsonb_build_object('agente', x.agente, 'projeto', x.projeto,
                   'projeto_nome', time_agentes._projeto_nome(x.projeto), 'situacao', x.s, 'inicio', x.inicio,
                   'fim', x.fim, 'duracao_seg', x.duracao_s)
                   || case when p_apelido is not null then jsonb_build_object('apelido', x.apelido) else '{}'::jsonb end j
            from (select e.*, time_agentes._situacao_efetiva(e.situacao, e.inicio) s from time_agentes.execucoes e
                   where e.inicio >= v_desde
                     and (p_agente is null or e.agente = p_agente)
                     and (p_projeto is null or e.projeto = p_projeto)
                     and (p_apelido is null or lower(e.apelido) = v_apelido)
                     and (v_c_id is null or (e.inicio, e.id) < (v_c_inicio, v_c_id))) x
           where p_situacoes is null or x.s = any (p_situacoes)
           order by x.inicio desc, x.id desc
           limit v_lim + 1) q;
  if p_apelido is null then
    select count(*) into v_total
      from (select time_agentes._situacao_efetiva(e.situacao, e.inicio) s from time_agentes.execucoes e
             where e.inicio >= v_desde and (p_agente is null or e.agente = p_agente)
               and (p_projeto is null or e.projeto = p_projeto)) x
     where p_situacoes is null or x.s = any (p_situacoes);
  end if;
  return jsonb_build_object('execucoes', v_linhas, 'tem_mais', v_n > v_lim,
           'proximo', case when v_n > v_lim then 'c' || to_hex(v_ult) end)
         || case when p_apelido is null then jsonb_build_object('total', v_total) else '{}'::jsonb end
         || case when p_cursor is null then jsonb_build_object('projetos_90_dias', time_agentes._projetos_90_dias(),
                                                               'catalogo', time_agentes._catalogo_gestao())
                 else '{}'::jsonb end;
end $$;

-- meus_projetos (f): igual à da e; atividade_alerta também com pendente
-- (contrato 4.4). Chama _limpar, que agora também avança a foto.
create or replace function time_agentes_api.meus_projetos()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid; v_admin boolean; v_ve boolean; v_res jsonb; v_al jsonb;
begin
  perform time_agentes._limpar();
  v_uid := time_agentes._gate('meus_projetos');
  if v_uid is null then return '{"erro":"acesso_negado"}'::jsonb; end if;
  select m.admin_painel, m.ve_atividade or m.admin_painel into v_admin, v_ve
    from time_agentes.membros m where m.user_id = v_uid;
  v_res := jsonb_build_object(
    'admin_painel', v_admin,
    've_atividade', v_ve,
    'projetos', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome, 'vitrine_publica', x.vitrine_publica,
                                          've_seguranca', x.seg,
                                          'copia', time_agentes._situacao_copia(x.id, x.seg),
                                          'numeros', time_agentes._numeros(x.id, x.seg))
                         order by x.nome)
        from (select p.id, p.nome, p.vitrine_publica, time_agentes._ve_seguranca(v_uid, p.id) as seg
                from time_agentes.projetos p
               where (v_admin or (p.ativo and exists (select 1 from time_agentes.membro_projeto mp
                                                       where mp.user_id = v_uid and mp.projeto_id = p.id)))) x),
      '[]'::jsonb));
  if v_ve then
    v_al := time_agentes._alertas_atividade();
    v_res := v_res || jsonb_build_object('atividade_alerta',
               jsonb_array_length(v_al->'limite') > 0 or coalesce((v_al->>'dias_sem_aviso')::int >= 3, false)
               or exists (select 1 from time_agentes.agentes a where a.situacao = 'pendente'));
  end if;
  if v_admin then
    v_res := v_res || jsonb_build_object('alerta_autenticador', time_agentes._alerta_autenticador());
  end if;
  return v_res;
end $$;

-- ---------------------------------------------------------------------
-- 7. Público (contrato 3 e 7.1).
-- Público: catálogo ativo (código, nome, apoio); por agente, só rodando
-- agora, total do dia e a posição na ordem de uso; do time, somas de 30 dias
-- (contagens, duração e estimativa) lidas da foto, que só avança na hora
-- cheia e com 3 ou mais execuções mudando. Sem pessoa, sem projeto, sem
-- horário de execução, sem duração por execução nem por agente, sem fator,
-- sem código pendente. Quem lê 'agora' várias vezes consegue deduzir quanto
-- durou uma execução; por isso a orientação geral é manter a atividade
-- desligada enquanto houver poucas máquinas enviando. Decisão do dono em
-- 18/12/2026: ligada desde esta publicação, com o risco aceito no ADR 0003
-- (docs/adr/0003-estimativa-no-banco-e-numeros-publicos-na-hora-cheia.md).
-- Nunca sai: dono, versão, situação do ciclo de vida (piloto, aprovado,
-- aposentado), fator, código pendente ou aposentado, hora da foto.
-- ---------------------------------------------------------------------

-- Agentes ativos (piloto e aprovado, sem distinção), na ordem do fluxo, só
-- com código, nome e apoio. Lido da tabela na hora.
create or replace function time_agentes._vitrine_catalogo()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('codigo', a.codigo, 'nome', a.nome, 'apoio', a.apoio) order by a.ordem),
                  '[]'::jsonb)
    from time_agentes.agentes a where time_agentes._agente_ativo(a.situacao)
$$;

-- Ordem de uso filtrada na leitura (contrato 3.6): na ordem da foto, só os
-- ativos AGORA; depois, na ordem do fluxo, os ativos que não estavam na foto.
-- Resultado: sempre uma permutação do catálogo público.
create or replace function time_agentes._vitrine_ordem(p_ordem jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.codigo order by x.grupo, x.pos), '[]'::jsonb)
    from (select a.codigo, case when o.pos is null then 2 else 1 end grupo, coalesce(o.pos, a.ordem) pos
            from time_agentes.agentes a
            left join jsonb_array_elements_text(coalesce(p_ordem, '[]'::jsonb)) with ordinality o(codigo, pos)
                   on o.codigo = a.codigo
           where time_agentes._agente_ativo(a.situacao)) x
$$;

-- Atividade pública, só com a atividade ligada (contrato 3.3 a 3.7):
--   agora, hoje   em tempo real, só agentes ativos
--   outros        {rodando, execucoes} de quem não é ativo (pendente e
--                 aposentado), somados, sem código
--   periodo_30d   e ordem_30d: da foto; sem foto, as duas chaves não vêm
create or replace function time_agentes._vitrine_atividade()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when coalesce((select c.vitrine_ligada from time_agentes.atividade_config c where c.id), false) then
    jsonb_build_object('atividade', jsonb_build_object(
      'agora', (select coalesce(jsonb_agg(jsonb_build_object('agente', x.agente, 'rodando', x.n) order by x.agente), '[]'::jsonb)
                  from (select e.agente, count(*) n from time_agentes.execucoes e
                          join time_agentes.agentes a on a.codigo = e.agente and time_agentes._agente_ativo(a.situacao)
                         where e.situacao = 'rodando' and e.inicio >= now() - time_agentes._prazo_sem_sinal()
                         group by e.agente) x),
      'hoje', (select coalesce(jsonb_agg(jsonb_build_object('agente', x.agente, 'execucoes', x.n) order by x.agente), '[]'::jsonb)
                 from (select e.agente, count(*) n from time_agentes.execucoes e
                         join time_agentes.agentes a on a.codigo = e.agente and time_agentes._agente_ativo(a.situacao)
                        where e.inicio >= (date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')
                        group by e.agente) x),
      'outros', jsonb_build_object(
        'rodando', (select count(*) from time_agentes.execucoes e
                      join time_agentes.agentes a on a.codigo = e.agente and not time_agentes._agente_ativo(a.situacao)
                     where e.situacao = 'rodando' and e.inicio >= now() - time_agentes._prazo_sem_sinal()),
        'execucoes', (select count(*) from time_agentes.execucoes e
                        join time_agentes.agentes a on a.codigo = e.agente and not time_agentes._agente_ativo(a.situacao)
                       where e.inicio >= (date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'))))
      || coalesce((select jsonb_build_object('periodo_30d', f.periodo_30d, 'ordem_30d', time_agentes._vitrine_ordem(f.ordem_30d))
                     from time_agentes.vitrine_foto f where f.id and f.corte is not null), '{}'::jsonb))
  else '{}'::jsonb end
$$;

-- vitrine() (f): igual à da e, mais 'catalogo' (sempre, também com a
-- atividade desligada) e a atividade nova. Continua stable: só lê.
create or replace function time_agentes_api.vitrine()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('projetos', coalesce(jsonb_agg(x.j order by x.nome), '[]'::jsonb),
                            'catalogo', time_agentes._vitrine_catalogo())
         || time_agentes._vitrine_atividade()
    from (
      select p.nome, jsonb_build_object(
        'id', p.id, 'nome', p.nome,
        'copia_em', (select max(s.recebida_em) from time_agentes.backlog_sincronizacoes s
                      where s.projeto_id = p.id and s.resultado in ('aceita', 'sem_mudanca')),
        'numeros', (select jsonb_build_object(
                       'abertos', count(*) filter (where i.situacao not in ('concluido', 'vigiar')),
                       'prioridade_1', count(*) filter (where i.situacao not in ('concluido', 'vigiar') and i.prioridade = 1),
                       'prioridade_2', count(*) filter (where i.situacao not in ('concluido', 'vigiar') and i.prioridade = 2),
                       'prioridade_3', count(*) filter (where i.situacao not in ('concluido', 'vigiar') and i.prioridade = 3),
                       'com_prazo', count(*) filter (where i.situacao not in ('concluido', 'vigiar') and i.prazo is not null),
                       'concluidos', count(*) filter (where i.situacao = 'concluido'))
                      from time_agentes.backlog_itens i
                     where i.projeto_id = p.id and i.classe = 'normal' and not i.sumiu),
        -- sem o identificador: os buracos na numeração contariam os itens de segurança
        'itens', (select coalesce(jsonb_agg(jsonb_build_object(
                           'grupo', i.grupo, 'titulo', i.titulo, 'prioridade', i.prioridade,
                           'prazo', time_agentes._prazo_reduzido(i.prazo), 'situacao', i.situacao) order by i.ordem), '[]'::jsonb)
                    from time_agentes.backlog_itens i
                   where i.projeto_id = p.id and i.classe = 'normal' and not i.sumiu)) as j
        from time_agentes.projetos p
       where p.vitrine_publica and p.ativo) x
$$;

-- ---------------------------------------------------------------------
-- 8. A lista fixa sai (todos os usos já foram trocados acima)
-- ---------------------------------------------------------------------
drop function if exists time_agentes._agentes();

-- Primeira foto, para a chave periodo_30d já existir (contrato 2.6)
select time_agentes._foto_avancar();

-- ---------------------------------------------------------------------
-- Fecha tudo e libera uma a uma (N2). Mesma lista da migration e: nenhuma
-- função nova na API; as internas novas ficam fechadas.
-- ---------------------------------------------------------------------
select time_agentes._fechar();

grant execute on function time_agentes_api.vitrine() to anon, authenticated;

grant execute on function
  time_agentes_api.meus_projetos(),
  time_agentes_api.backlog(text, boolean),
  time_agentes_api.historico_item(text, text),
  time_agentes_api.sincronizacoes(text),
  time_agentes_api.adm_projetos(),
  time_agentes_api.adm_projeto_salvar(text, text, text, bigint, bigint, text, text, boolean, text[]),
  time_agentes_api.adm_vitrine(text, boolean),
  time_agentes_api.adm_membro_incluir(text, boolean, boolean),
  time_agentes_api.adm_membro_ativar(uuid),
  time_agentes_api.adm_membro_desativar(uuid),
  time_agentes_api.adm_membro_resetar_autenticador(uuid),
  time_agentes_api.adm_membro_projeto(uuid, text, boolean, boolean),
  time_agentes_api.adm_membros(),
  time_agentes_api.adm_acessos(int),
  time_agentes_api.atividade_resumo(int, boolean),
  time_agentes_api.atividade_execucoes(int, text, text, text[], text, text, int),
  time_agentes_api.atividade_mensal(),
  time_agentes_api.adm_atividade_apagar_apelido(text),
  time_agentes_api.adm_vitrine_atividade(boolean)
to authenticated;

grant execute on function time_agentes_api.receber_backlog(jsonb, jsonb) to service_role;
grant execute on function time_agentes_api.receber_aviso(jsonb, text, text) to service_role;

commit;
