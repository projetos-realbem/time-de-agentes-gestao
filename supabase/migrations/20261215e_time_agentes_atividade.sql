-- =====================================================================
-- Time de agentes, fase 2: atividade dos agentes do plugin time-de-produto.
--
-- Depois de 20261215a, b, c e d. Desenho: painel-automatico-v2.md (3.3, 4.2,
-- 5.1, 7 com C2, C5, C6, C7, C8, 9.3) e painel-automatico.md (2, 5.4, 9);
-- parecer de Segurança da v2 e do v1 (MÉDIO 2, BAIXO 3, BAIXO 4); contrato
-- da tela: painel-gestao-tela-spec-v3-atividade.md, seções 1.1 e 9.
--
-- Tabelas novas (schema fechado time_agentes, RLS ligada, nenhuma policy,
-- nenhuma permissão para os papéis da API):
--   projeto_pastas    nome de pasta -> projeto (só pasta cadastrada vira projeto)
--   execucoes         uma linha por execução de agente; guarda de 90 dias
--   execucoes_mensal  o que sobra depois de 90 dias: mês, agente, situação,
--                     quantidade, duração total. Sem apelido, projeto ou ids.
--                     Guardado 24 meses (decisão do dono, 15/12/2026; B5).
--   contadores        limites de volume por hora e teto do dia (apelido e
--                     origem só embaralhados com HMAC na função; nunca o
--                     endereço de rede nem o apelido); guarda de 2 dias (as
--                     linhas "estouro", sem apelido nem origem: 7 dias, para o
--                     alerta da tela)
--   atividade_config  uma linha: atividade na vitrine pública (nasce desligada)
--   atividade_estado  uma linha, sem pessoa: primeiro e último aviso aceitos
--                     (continua valendo depois que a guarda leva o detalhe)
--
-- Funções novas:
--   recebimento   receber_aviso(aviso, origem, resumo_apelido)  só service_role
--                 (função ta-aviso); avisos inicio, fim (com resultado), falha
--                 e fim_sessao
--   gestão        atividade_resumo, atividade_execucoes, atividade_mensal
--                 (membro ativo + aal2 + fator preso + ve_atividade, ou administrador)
--   administração adm_atividade_apagar_apelido, adm_vitrine_atividade
--   refeitas      _porta (resultado negado_atividade; atualização automática
--                 grava em acessos no máximo 1 linha por pessoa a cada 15 min),
--                 _limpar (guarda do dia),
--                 vitrine (atividade pública, se ligada), meus_projetos
--                 (ve_atividade e atividade_alerta), adm_projetos (pastas),
--                 adm_projeto_salvar (p_pastas, na mesma operação; a versão de
--                 8 parâmetros sai)
-- Tabela existente que muda: acessos ganha o resultado 'negado_atividade'
-- (só a regra da coluna; nenhum dado muda).
-- ve_atividade de um membro: já existia (migration a) e já é gravado por
-- adm_membro_incluir e lido por adm_membros; nada novo para isso.
--
-- Regras de C2 que este arquivo garante: nenhuma consulta devolve taxa,
-- total, ordenação ou agrupamento por apelido. O apelido só aparece na lista
-- de execuções (atividade_execucoes) QUANDO ela é filtrada por apelido (M2 do
-- gate OWASP da fase 2); sem o filtro, as linhas vêm sem apelido.
-- Mesmo padrão das anteriores: SECURITY DEFINER, search_path vazio, porta
-- time_agentes._porta (registra cada consulta em acessos), _fechar() no fim e
-- liberações repetidas uma a uma.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 0. Regras puras
-- ---------------------------------------------------------------------

-- Os dez agentes do plugin (nome sem o prefixo "time-de-produto:").
create or replace function time_agentes._agentes()
returns text[] language sql immutable set search_path = '' as $$
  select array['product-owner', 'ux-ui', 'arquiteto', 'dev-backend', 'dev-frontend', 'devops', 'qa-revisor',
               'seguranca-lgpd', 'go-to-market', 'cientista-de-dados']
$$;

-- Prazo para "rodando" virar "sem sinal": 3 h, o da v1 (seção 2.3) e o que a
-- tela explica ao gestor (spec v3, 5.3 e 5.8). O menor dos prazos citados.
create or replace function time_agentes._prazo_sem_sinal()
returns interval language sql immutable set search_path = '' as $$ select interval '3 hours' $$;

-- Limites (C6; gate OWASP da fase 2, M1). Por hora: apelido 60, origem 120,
-- global 600; por dia (de São Paulo): 1.500 execuções novas. Do tamanho de um
-- time de até 20 pessoas e várias vezes abaixo do que enche o banco dividido
-- com o Lab Dame e o My Notes em semanas.
-- Ordem: o global e o teto do dia são conferidos ANTES de criar qualquer
-- contador (só leitura); depois apelido, origem e global são somados. Aviso
-- recusado por um limite não conta nos seguintes, então um apelido (ou uma
-- origem) que abusa não esgota o global dos outros.
create or replace function time_agentes._limite(p_tipo text)
returns int language sql immutable set search_path = '' as $$
  select case p_tipo when 'apelido' then 60 when 'origem' then 120 when 'global' then 600 when 'diario' then 1500 end
$$;

-- Dia de São Paulo (janela do teto diário)
create or replace function time_agentes._dia_sp()
returns timestamptz language sql stable set search_path = '' as $$
  select date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'
$$;

-- Situação como deve ser mostrada: "rodando" velho é "sem sinal", mesmo que a
-- guarda ainda não tenha gravado isso.
create or replace function time_agentes._situacao_efetiva(p_situacao text, p_inicio timestamptz)
returns text language sql stable set search_path = '' as $$
  select case when p_situacao = 'rodando' and p_inicio < now() - time_agentes._prazo_sem_sinal()
              then 'sem_sinal' else p_situacao end
$$;

-- ---------------------------------------------------------------------
-- 1. Tabelas
-- ---------------------------------------------------------------------

-- Nome de pasta (último trecho do caminho, em minúsculas, sem acento: o gancho
-- tira o acento) -> projeto. Só a pasta cadastrada aqui vira projeto; qualquer
-- outra vira "(outro)" (MÉDIO 3). Uma pasta, um projeto.
create table if not exists time_agentes.projeto_pastas (
  pasta      text primary key check (pasta ~ '^[a-z0-9][a-z0-9._ -]{0,39}$' and pasta = btrim(pasta)),
  projeto_id text not null references time_agentes.projetos(id)
);

create table if not exists time_agentes.execucoes (
  id            bigint generated always as identity primary key,
  agente        text not null check (agente = any (time_agentes._agentes())),
  -- id de projeto cadastrado, "(outro)" (pasta não cadastrada) ou
  -- "(sem projeto)" (pasta pessoal, raiz ou temporária, decidido na máquina)
  projeto       text not null check (projeto in ('(outro)', '(sem projeto)') or projeto ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  -- apelido escolhido pela pessoa; começa por letra ou número (sem fórmula em
  -- planilha, BAIXO 2); sem espaço
  apelido       text not null check (apelido ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$'),
  situacao      text not null default 'rodando'
                check (situacao in ('rodando', 'ok', 'falhou', 'interrompido', 'sem_sinal')),
  inicio        timestamptz not null default now(),   -- horário do servidor
  fim           timestamptz,
  duracao_s     int check (duracao_s >= 0),
  versao_plugin text check (versao_plugin ~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$'),
  -- resumos (SHA-256, 32 primeiros dígitos) dos identificadores aleatórios da
  -- sessão e da execução do Claude Code, só para casar início e fim
  sessao        text not null check (sessao ~ '^[0-9a-f]{32}$'),
  execucao      text not null check (execucao ~ '^[0-9a-f]{32}$'),
  constraint fim_coerente check (
    (situacao in ('rodando', 'sem_sinal')) = (fim is null) and (fim is null) = (duracao_s is null))
);
create index if not exists execucoes_inicio on time_agentes.execucoes (inicio);
-- "agora" (o Fluxo se atualiza a cada 30 s): só as rodando, por início
create index if not exists execucoes_rodando on time_agentes.execucoes (inicio) where situacao = 'rodando';
create index if not exists execucoes_ids on time_agentes.execucoes (sessao, execucao);
create index if not exists execucoes_apelido on time_agentes.execucoes (lower(apelido));
-- uma só execução "rodando" por par de identificadores (repetição do início é ignorada)
create unique index if not exists execucoes_uma_rodando on time_agentes.execucoes (sessao, execucao)
  where situacao = 'rodando';

create table if not exists time_agentes.execucoes_mensal (
  mes             date not null check (extract(day from mes) = 1),
  agente          text not null check (agente = any (time_agentes._agentes())),
  situacao        text not null check (situacao in ('rodando', 'ok', 'falhou', 'interrompido', 'sem_sinal')),
  quantidade      int not null check (quantidade >= 0),
  duracao_total_s bigint not null default 0 check (duracao_total_s >= 0),
  primary key (mes, agente, situacao)
);

-- chave: "apelido:" ou "origem:" + resumo HMAC-SHA-256 feito na função com o
-- segredo TA_AVISO_SAL (B2: nada de resumo sem sal, que se desfaz por
-- dicionário); "global"; "diario" (execuções novas do dia); "guarda" (marca a
-- guarda do dia); "estouro:<limite>" (quantas recusas por limite, BAIXO 3).
create table if not exists time_agentes.contadores (
  chave      text not null check (chave ~ '^(global|guarda|diario|(apelido|origem):[0-9a-f]{64}|estouro:(apelido|origem|global|diario))$'),
  janela     timestamptz not null,
  quantidade int not null default 0 check (quantidade >= 0),
  primary key (chave, janela)
);
create index if not exists contadores_janela on time_agentes.contadores (janela);

create table if not exists time_agentes.atividade_config (
  id             boolean primary key default true check (id),
  vitrine_ligada boolean not null default false
);
insert into time_agentes.atividade_config(id, vitrine_ligada) values (true, false) on conflict (id) do nothing;

-- Estado do envio, sem pessoa (QA, baixo 4): primeiro e último aviso aceitos.
-- Gravado pelo recebimento e completado pela guarda com o que ela leva para o
-- total mensal, então "último aviso" e "dias sem aviso" continuam valendo
-- depois de 90 dias. Nulo só se nunca chegou aviso.
create table if not exists time_agentes.atividade_estado (
  id                boolean primary key default true check (id),
  primeiro_aviso_em timestamptz,
  ultimo_aviso_em   timestamptz
);
insert into time_agentes.atividade_estado(id) values (true) on conflict (id) do nothing;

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
-- 2. Guarda (C8): compara datas, então recupera qualquer atraso
-- ---------------------------------------------------------------------

-- "rodando" há mais que o prazo vira "sem sinal" (gravado)
create or replace function time_agentes._expirar_rodando()
returns void language sql volatile security definer set search_path = '' as $$
  update time_agentes.execucoes set situacao = 'sem_sinal'
   where situacao = 'rodando' and inicio < now() - time_agentes._prazo_sem_sinal()
$$;

-- Tudo o que tem mais de 90 dias é somado em execucoes_mensal (sem apelido,
-- projeto nem ids) e apagado; o primeiro e o último horário do que sai ficam
-- em atividade_estado (sem pessoa). Total mensal: 24 meses (B5). Contadores:
-- 2 dias. Pode rodar quantas vezes quiser; depois de uma pausa longa, limpa o
-- atraso inteiro de uma vez.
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
  -- total mensal: fica o mês corrente e os 24 anteriores; o resto sai
  delete from time_agentes.execucoes_mensal
   where mes < (date_trunc('month', now() at time zone 'America/Sao_Paulo') - interval '24 months')::date;
  -- limites: 2 dias; estouros (sem apelido nem origem): 7 dias, o alerta da tela
  delete from time_agentes.contadores
   where (chave not like 'estouro:%' and janela < now() - interval '2 days')
      or janela < now() - interval '7 days';
end $$;

-- Gatilho "primeiro aviso de cada dia": a marca 'guarda' do dia em contadores.
-- Se já existe, não faz nada. Chamada pelo recebimento de aviso e por _limpar
-- (meus_projetos e receber_backlog). Agendamento opcional pelo pg_cron: LEIAME.
create or replace function time_agentes._guarda_do_dia()
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  insert into time_agentes.contadores(chave, janela, quantidade)
  values ('guarda', date_trunc('day', now()), 1)
  on conflict (chave, janela) do nothing;
  if found then perform time_agentes._guardar_atividade(); end if;
end $$;

-- _limpar (b): igual, mais a guarda do dia da atividade
create or replace function time_agentes._limpar()
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  -- retenção decidida em 15/12/2026: acessos 180 dias; diário e histórico 12 meses
  delete from time_agentes.acessos where em < now() - interval '180 days';
  delete from time_agentes.jti_usados where expira_em < now();
  delete from time_agentes.backlog_historico where em < now() - interval '12 months';
  delete from time_agentes.backlog_sincronizacoes s
   where s.recebida_em < now() - interval '12 months'
     and not exists (select 1 from time_agentes.backlog_historico h where h.sinc_id = s.id);
  -- fase 2: execuções com mais de 90 dias e contadores com mais de 2 dias
  perform time_agentes._guarda_do_dia();
end $$;

-- ---------------------------------------------------------------------
-- 3. Recebimento do aviso (só a função ta-aviso, com a chave de serviço).
-- A função já conferiu a chave de envio e o formato; aqui tudo se repete.
--   p_aviso            lista fechada de campos, que depende do tipo:
--     inicio      tipo, agente, pasta, apelido, versao, sessao, execucao
--     fim         os mesmos e resultado (ok | falhou | interrompido)
--     falha       tipo, agente, apelido, versao, sessao, resultado (falhou |
--                 interrompido). Vem do PostToolUseFailure da ferramenta de
--                 agente, que não traz o identificador da execução.
--     fim_sessao  tipo, apelido, versao, sessao. Vem do SessionEnd.
--   p_origem           resumo HMAC-SHA-256 (hex) do endereço de rede, feito na
--                      função com um segredo; o endereço em claro nunca chega
--   p_resumo_apelido   resumo HMAC-SHA-256 (hex) do apelido em minúsculas, com
--                      o mesmo segredo; só para o limite por apelido (B2)
-- Resposta: {"resultado": "aceito" | "ignorado" | "recusado", "motivo"?}
--   recusado/formato  campo a mais, a menos, de outro tipo ou fora do formato
--   recusado/limite   passou um dos limites (hora ou teto do dia)
--   ignorado          início repetido de uma execução ainda "rodando"; fim ou
--                     falha sem execução casada; fim_sessao sem nada rodando
-- ---------------------------------------------------------------------
drop function if exists time_agentes_api.receber_aviso(jsonb, text);
create or replace function time_agentes_api.receber_aviso(p_aviso jsonb, p_origem text, p_resumo_apelido text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_hora timestamptz := date_trunc('hour', now());
  v_campos text[];
  v_tipo text; v_agente text; v_pasta text; v_apelido text; v_versao text; v_sessao text; v_exec text; v_res text;
  v_projeto text; v_n int; v_id bigint;
begin
  -- formato (recusa barata: nada é gravado)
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
  -- campos ausentes no tipo ficam nulos e não são conferidos
  if v_apelido !~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$'
     or v_versao !~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$'
     or v_sessao !~ '^[0-9a-f]{32}$'
     or (v_agente is not null and not (v_agente = any (time_agentes._agentes())))
     or (v_tipo in ('inicio', 'fim') and (v_exec !~ '^[0-9a-f]{32}$' or length(v_pasta) not between 1 and 100))
     or (v_tipo = 'fim' and v_res not in ('ok', 'falhou', 'interrompido'))
     or (v_tipo = 'falha' and v_res not in ('falhou', 'interrompido')) then
    return '{"resultado":"recusado","motivo":"formato"}'::jsonb;
  end if;

  perform time_agentes._guarda_do_dia();
  perform time_agentes._expirar_rodando();

  -- limites (C6, M1). Primeiro só leitura: global da hora e, no início, o teto
  -- do dia; acima deles, recusa sem criar contador de apelido nem de origem.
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
  -- depois somam: apelido, origem e global; quem passa de um não conta nos seguintes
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
  -- avisos simultâneos podem ter passado juntos pela leitura acima
  if v_n > time_agentes._limite('global') then
    insert into time_agentes.contadores as c (chave, janela, quantidade) values ('estouro:global', v_hora, 1)
    on conflict (chave, janela) do update set quantidade = c.quantidade + 1;
    return '{"resultado":"recusado","motivo":"limite"}'::jsonb;
  end if;

  if v_tipo = 'inicio' then
    -- só pasta cadastrada vira projeto; o nome recebido nunca é gravado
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
    -- fecha a execução aberta mais recente com os mesmos identificadores,
    -- agente e apelido ("rodando" ou já "sem sinal": o agente terminou de fato)
    update time_agentes.execucoes e
       set situacao = v_res, fim = now(), duracao_s = greatest(0, floor(extract(epoch from now() - e.inicio)))::int
     where e.id = (select x.id from time_agentes.execucoes x
                    where x.sessao = v_sessao and x.execucao = v_exec and x.agente = v_agente
                      and lower(x.apelido) = lower(v_apelido) and x.situacao in ('rodando', 'sem_sinal')
                    order by x.inicio desc, x.id desc limit 1
                    for update);
    if not found then return '{"resultado":"ignorado"}'::jsonb; end if;

  elsif v_tipo = 'falha' then
    -- Sem o identificador da execução: fecha a mais recente da mesma sessão,
    -- agente e apelido que ainda está aberta. Se não houver, a que fechou como
    -- ok há até 2 minutos (o SubagentStop pode chegar antes da falha; os dois
    -- avisos saem em segundo plano). Fim e duração de quem já fechou ficam.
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
    -- fim_sessao: o que ainda roda nesta sessão (deste apelido) foi interrompido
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
-- 4. Porta da atividade. Resultado novo em acessos: negado_atividade (spec
-- v3, 7.4 e 9). A _porta (c) é refeita igual, com um caso a mais: quando a
-- identidade passa e quem chama manda p_recusa = 'sem_ve_atividade', a linha
-- sai como negado_atividade e a porta devolve nulo.
-- ---------------------------------------------------------------------
alter table time_agentes.acessos drop constraint if exists acessos_resultado_check;
alter table time_agentes.acessos add constraint acessos_resultado_check check (resultado in ('ok', 'negado_sem_login',
  'negado_aal', 'negado_membro', 'negado_inativo', 'negado_fator', 'negado_projeto', 'negado_admin', 'negado_parametro',
  'negado_atividade'));

create or replace function time_agentes._porta(p_visao text, p_filtros jsonb, p_projeto text, p_admin boolean,
  p_exportou boolean, p_recusa text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_jwt jsonb := coalesce(auth.jwt(), '{}'::jsonb);
  v_sid text := v_jwt->>'session_id';
  v_filtros jsonb := coalesce(p_filtros, '{}'::jsonb);
  m time_agentes.membros%rowtype;
  v_res text;
  v_qtd int;
  v_fator uuid;
  v_totp boolean;
  v_sessao_fator uuid;
  v_sessao_achada boolean := false;
begin
  if v_uid is null then
    v_res := 'negado_sem_login';
  else
    select * into m from time_agentes.membros where user_id = v_uid;
    if not found then
      v_res := 'negado_membro';
    elsif coalesce(v_jwt->>'aal', '') <> 'aal2' then
      v_res := 'negado_aal';
    elsif not m.ativo or not exists (select 1 from auth.users u where u.id = v_uid and u.deleted_at is null
                                         and (u.banned_until is null or u.banned_until <= now())) then
      -- negado_inativo só com sessão aal2 viva: é a prova de presença que a
      -- ativação exige (M1). Token de sessão já encerrada (por exemplo, depois
      -- de "apagar autenticador") fica como negado_aal e não serve de prova.
      if v_sid ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         and exists (select 1 from auth.sessions s
                      where s.id = v_sid::uuid and s.user_id = v_uid and s.aal::text = 'aal2'
                        and (s.not_after is null or s.not_after > now())) then
        v_res := 'negado_inativo';
      else
        v_res := 'negado_aal';
      end if;
    else
      select count(*), (array_agg(f.id))[1], coalesce(bool_and(f.factor_type::text = 'totp'), false)
        into v_qtd, v_fator, v_totp
        from auth.mfa_factors f
       where f.user_id = v_uid and f.status::text = 'verified';
      if v_sid ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        select true, s.factor_id into v_sessao_achada, v_sessao_fator
          from auth.sessions s
         where s.id = v_sid::uuid and s.user_id = v_uid and s.aal::text = 'aal2'
           and (s.not_after is null or s.not_after > now());
      end if;
      if v_qtd <> 1 or not v_totp or v_fator is distinct from m.fator_id
         or (coalesce(v_sessao_achada, false) and v_sessao_fator is distinct from m.fator_id) then
        update time_agentes.membros
           set ativo = false, suspenso_em = now(), motivo_suspensao = 'fator'
         where user_id = v_uid;
        v_res := 'negado_fator';
      elsif not coalesce(v_sessao_achada, false) then
        -- sessão encerrada ou que não passou pelo segundo fator: nega sem suspender
        v_res := 'negado_aal';
      elsif p_admin and not m.admin_painel then
        v_res := 'negado_admin';
      elsif p_projeto is not null and not (
              (m.admin_painel and exists (select 1 from time_agentes.projetos p where p.id = p_projeto))
           or exists (select 1 from time_agentes.membro_projeto mp join time_agentes.projetos p on p.id = mp.projeto_id
                       where mp.user_id = v_uid and mp.projeto_id = p_projeto and p.ativo)) then
        v_res := 'negado_projeto';
      elsif p_recusa = 'sem_ve_atividade' then
        -- fase 2: membro sem "vê a atividade" (e não administrador)
        v_res := 'negado_atividade';
      elsif p_recusa is not null then
        -- identidade ok, pedido recusado pela própria função
        v_res := 'negado_parametro';
        v_filtros := v_filtros || jsonb_build_object('motivo',
                       case when p_recusa ~ '^[a-z_]{1,60}$' then p_recusa else 'outro' end);
      else
        v_res := 'ok';
      end if;
    end if;
  end if;
  -- Quem não é membro (ou não tem login) soma numa linha por login a cada 10
  -- minutos: chamadas repetidas não enchem a tabela (gate, M1).
  if v_res in ('negado_membro', 'negado_sem_login') then
    update time_agentes.acessos a set quantidade = a.quantidade + 1, ultima_em = now()
     where a.id = (select x.id from time_agentes.acessos x
                    where x.user_id is not distinct from v_uid and x.resultado = v_res
                      and x.em > now() - interval '10 minutes'
                    order by x.em desc limit 1);
    if found then return null; end if;
  end if;
  -- Fase 2: atualização automática da tela (filtros.atualizacao = true, só o
  -- atividade_resumo manda): aceita grava no máximo uma linha por pessoa e
  -- visão a cada 15 minutos. Toda a conferência acima roda em toda chamada;
  -- recusa sempre grava.
  if v_res = 'ok' and v_filtros->'atualizacao' = 'true'::jsonb
     and exists (select 1 from time_agentes.acessos x
                  where x.user_id = v_uid and x.resultado = 'ok' and x.em > now() - interval '15 minutes'
                    and x.visao = p_visao and x.filtros->'atualizacao' = 'true'::jsonb) then
    return v_uid;
  end if;
  insert into time_agentes.acessos(user_id, visao, filtros, exportou, resultado)
  values (v_uid, p_visao,
          case when length(v_filtros::text) <= 500 then v_filtros else '{"truncado":true}'::jsonb end,
          coalesce(p_exportou, false), v_res);
  return case when v_res in ('ok', 'negado_parametro') then v_uid end;
end $$;

-- Porta da atividade: _porta mais "ve_atividade ou administrador do painel".
-- Sem o papel: negado_atividade e nulo, qualquer que seja o parâmetro (a
-- recusa de parâmetro não conta a quem não vê que a atividade existe).
create or replace function time_agentes._porta_atividade(p_visao text, p_filtros jsonb, p_recusa text,
  p_exportou boolean default false)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare v_ve boolean;
begin
  v_ve := exists (select 1 from time_agentes.membros m
                   where m.user_id = auth.uid() and (m.ve_atividade or m.admin_painel));
  return time_agentes._porta(p_visao, p_filtros, null, false, p_exportou,
                             case when not v_ve then 'sem_ve_atividade' else p_recusa end);
end $$;

-- Nome do projeto para a atividade: nulo para "(outro)" e "(sem projeto)".
-- O gestor recebe o nome de todo projeto que aparece na atividade (spec v3, 9.2 regra 5).
create or replace function time_agentes._projeto_nome(p_projeto text)
returns text language sql stable security definer set search_path = '' as $$
  select p.nome from time_agentes.projetos p where p.id = p_projeto
$$;

-- Primeiro e último aviso conhecidos, sem pessoa: o estado gravado pelo
-- recebimento e pela guarda, completado pelo detalhe dos 90 dias. Nulos só se
-- nunca chegou aviso (QA, baixo 4).
create or replace function time_agentes._envio()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('primeiro_aviso_em', least(s.primeiro_aviso_em, d.primeiro),
                            'ultimo_aviso_em', greatest(s.ultimo_aviso_em, d.ultimo))
    from (select min(e.inicio) primeiro, max(greatest(e.inicio, e.fim)) ultimo
            from time_agentes.execucoes e where e.inicio >= now() - interval '90 days') d
    left join time_agentes.atividade_estado s on s.id
$$;

-- Projetos com execução nos 90 dias (filtro do Registro): cadastrados por
-- nome, depois "(outro)", por último "(sem projeto)".
create or replace function time_agentes._projetos_90_dias()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('projeto', t.projeto, 'projeto_nome', t.nome)
                            order by t.grupo, t.nome, t.projeto), '[]'::jsonb)
    from (select distinct e.projeto, time_agentes._projeto_nome(e.projeto) nome,
                 case e.projeto when '(outro)' then 2 when '(sem projeto)' then 3 else 1 end grupo
            from time_agentes.execucoes e where e.inicio >= now() - interval '90 days') t
$$;

-- Alertas de envio (BAIXO 3; spec v3, 5.6 e 9.2): eventos de limite dos
-- últimos 7 dias, agrupados só pelo TIPO de limite (apelido, origem, global,
-- diario; sem apelido nem origem), e dias desde o último aviso (nulo só se
-- nunca chegou aviso). Horas cheias: o contador é por hora.
--   vezes        avisos recusados por aquele limite
--   primeira_em  início da primeira hora com recusa
--   ultima_em    fim da última hora com recusa (nunca depois de agora)
create or replace function time_agentes._alertas_atividade()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'limite', (select coalesce(jsonb_agg(jsonb_build_object('tipo', t.tipo, 'vezes', t.vezes, 'primeira_em', t.primeira,
                                                            'ultima_em', t.ultima) order by t.tipo), '[]'::jsonb)
                 from (select substr(c.chave, 9) tipo, sum(c.quantidade) vezes, min(c.janela) primeira,
                              least(max(c.janela) + interval '1 hour', now()) ultima
                         from time_agentes.contadores c
                        where c.chave like 'estouro:%' and c.janela >= date_trunc('hour', now() - interval '7 days')
                        group by 1) t),
    'dias_sem_aviso', floor(extract(epoch from now() - (time_agentes._envio()->>'ultimo_aviso_em')::timestamptz)
                            / 86400)::int)
$$;

-- ---------------------------------------------------------------------
-- 5. Consultas de gestão (spec v3, seção 9). Nenhuma devolve linha com mais
-- de 90 dias (C8), mesmo que a guarda atrase. Nenhum campo, total, ordem ou
-- agrupamento por apelido (C2). Datas em ISO com o fuso de São Paulo.
-- ---------------------------------------------------------------------

-- Aba Fluxo. p_dias: 7, 30 ou 90 (período contado pelo início, até agora).
-- p_atualizacao = true na atualização automática da tela (a cada 30 s): a
-- conferência roda sempre, mas acessos ganha no máximo uma linha por pessoa
-- a cada 15 minutos (ver _porta). Consulta leve: índices por início e o
-- parcial das rodando.
-- 'duracao_ok_seg' por agente (só as concluídas com ok) alimenta a
-- estimativa de horas que a tela calcula com os fatores dela.
create or replace function time_agentes_api.atividade_resumo(p_dias int default 30, p_atualizacao boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' set timezone = 'America/Sao_Paulo' as $$
declare v_ok boolean := p_dias in (7, 30, 90); v_desde timestamptz;
begin
  if time_agentes._porta_atividade('atividade_resumo',
       jsonb_build_object('dias', p_dias) || case when coalesce(p_atualizacao, false)
                                                  then '{"atualizacao":true}'::jsonb else '{}'::jsonb end,
       case when not coalesce(v_ok, false) then 'dados_invalidos' end) is null then
    return '{"erro":"acesso_negado"}'::jsonb;
  end if;
  if not coalesce(v_ok, false) then return '{"erro":"dados_invalidos"}'::jsonb; end if;
  v_desde := now() - make_interval(days => p_dias);
  return jsonb_build_object(
    'periodo', jsonb_build_object('dias', p_dias, 'desde', v_desde, 'ate', now()),
    'gerado_em', now(),
    -- sem apelido e sem identificador; da mais antiga para a mais nova
    'agora', (select coalesce(jsonb_agg(jsonb_build_object('agente', e.agente, 'projeto', e.projeto,
                                         'projeto_nome', time_agentes._projeto_nome(e.projeto), 'inicio', e.inicio)
                                       order by e.inicio, e.id), '[]'::jsonb)
                from time_agentes.execucoes e
               where e.situacao = 'rodando' and e.inicio >= now() - time_agentes._prazo_sem_sinal()),
    -- uma linha por agente com execução no período (a página completa os dez)
    'agentes', (select coalesce(jsonb_agg(jsonb_build_object('agente', t.agente, 'execucoes', t.n, 'ok', t.ok,
                                   'falhou', t.falhou, 'interrompido', t.interrompido, 'sem_sinal', t.sem_sinal,
                                   'rodando', t.rodando, 'duracao_seg', t.dur, 'com_duracao', t.com_dur,
                                   'duracao_ok_seg', t.dur_ok,
                                   'ultima_inicio', t.ultima) order by t.agente), '[]'::jsonb)
                  from (select x.agente, count(*) n,
                               count(*) filter (where x.s = 'ok') ok, count(*) filter (where x.s = 'falhou') falhou,
                               count(*) filter (where x.s = 'interrompido') interrompido,
                               count(*) filter (where x.s = 'sem_sinal') sem_sinal,
                               count(*) filter (where x.s = 'rodando') rodando,
                               coalesce(sum(x.duracao_s) filter (where x.s in ('ok', 'falhou', 'interrompido')), 0) dur,
                               count(x.duracao_s) filter (where x.s in ('ok', 'falhou', 'interrompido')) com_dur,
                               coalesce(sum(x.duracao_s) filter (where x.s = 'ok'), 0) dur_ok,
                               max(x.inicio) ultima
                          from (select e.*, time_agentes._situacao_efetiva(e.situacao, e.inicio) s
                                  from time_agentes.execucoes e where e.inicio >= v_desde) x
                         group by x.agente) t),
    -- projetos cadastrados por nome; depois "(outro)"; por último "(sem projeto)"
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
    'alertas', time_agentes._alertas_atividade());
end $$;

-- Aba Registro. Sempre da mais recente para a mais antiga
-- (início, depois id), até 100 por página. Cursor opaco: "c" + id da última
-- linha em hexadecimal; a próxima página continua depois dela (se ela já
-- tiver sido apagada, a resposta vem vazia). Em acessos: apelido só como
-- true, nunca o texto. Comparação do apelido: sem espaços nas pontas e sem
-- diferença de maiúsculas e minúsculas. Sem exportação nesta versão (decisão
-- do dono, 15/12/2026): nenhum parâmetro para isso.
-- Gate OWASP da fase 2, M2 (C2 no servidor, não só na tela):
--   sem p_apelido   as linhas NÃO trazem o apelido (ninguém monta a linha do
--                   tempo de uma pessoa só paginando)
--   com p_apelido   as linhas trazem o apelido; sem 'total'; página sempre de
--                   100 (p_limite menor é ignorado, para não contar de 1 em 1)
-- Primeira página (sem cursor): também 'projetos_90_dias', para o filtro de
-- projetos do Registro aberto direto (QA).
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
      and (p_agente is null or p_agente = any (time_agentes._agentes()))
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
         || case when p_cursor is null then jsonb_build_object('projetos_90_dias', time_agentes._projetos_90_dias())
                 else '{}'::jsonb end;
end $$;

-- Totais por mês, por agente, sem projeto e sem apelido (spec v3, 9.4).
-- Últimos 12 meses (o corrente com parcial = true). Mês dentro dos 90 dias:
-- soma o detalhe; antes: execucoes_mensal; o mês dividido vem numa linha só.
create or replace function time_agentes_api.atividade_mensal()
returns jsonb language plpgsql volatile security definer set search_path = '' set timezone = 'America/Sao_Paulo' as $$
declare v_mes_atual date := date_trunc('month', now() at time zone 'America/Sao_Paulo')::date;
begin
  if time_agentes._porta_atividade('atividade_mensal', '{}'::jsonb, null) is null then
    return '{"erro":"acesso_negado"}'::jsonb;
  end if;
  return jsonb_build_object('meses', (
    select coalesce(jsonb_agg(jsonb_build_object('mes', to_char(t.mes, 'YYYY-MM'), 'parcial', t.mes = v_mes_atual,
             'agente', t.agente, 'execucoes', t.n, 'ok', t.ok, 'nao_concluidas', t.nao, 'duracao_seg', t.dur)
             order by t.mes desc, t.agente), '[]'::jsonb)
      from (select u.mes, u.agente, sum(u.q) n, coalesce(sum(u.q) filter (where u.s = 'ok'), 0) ok,
                   coalesce(sum(u.q) filter (where u.s in ('falhou', 'interrompido', 'sem_sinal')), 0) nao,
                   coalesce(sum(u.d), 0) dur
              from (select date_trunc('month', e.inicio at time zone 'America/Sao_Paulo')::date mes, e.agente,
                           time_agentes._situacao_efetiva(e.situacao, e.inicio) s, 1 q, e.duracao_s d
                      from time_agentes.execucoes e where e.inicio >= now() - interval '90 days'
                    union all
                    select m.mes, m.agente, m.situacao, m.quantidade, m.duracao_total_s
                      from time_agentes.execucoes_mensal m) u
             where u.mes >= v_mes_atual - interval '11 months'
             group by u.mes, u.agente) t));
end $$;

-- ---------------------------------------------------------------------
-- 6. Administração (só administrador do painel)
-- ---------------------------------------------------------------------

-- Apaga TODAS as execuções de um apelido (mesma comparação da lista), a
-- pedido do titular. Não devolve a quantidade (seria um total por pessoa):
-- {"ok": true} se apagou alguma, {"ok": false} se não havia. Em acessos, só a
-- visão, sem o apelido. Não mexe em execucoes_mensal (sem apelido) nem em
-- contadores (resumo do apelido, guardado 2 dias, segura o limite).
create or replace function time_agentes_api.adm_atividade_apagar_apelido(p_apelido text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_apelido text := lower(btrim(p_apelido)); v_recusa text; v_n int;
begin
  if coalesce(v_apelido, '') !~ '^[a-z0-9][a-z0-9._-]{0,39}$' then v_recusa := 'dados_invalidos'; end if;
  if time_agentes._porta('adm_atividade_apagar_apelido', '{}'::jsonb, null, true, false, v_recusa) is null then
    return '{"erro":"acesso_negado"}'::jsonb;
  end if;
  if v_recusa is not null then return jsonb_build_object('erro', v_recusa); end if;
  delete from time_agentes.execucoes where lower(apelido) = v_apelido;
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', v_n > 0);
end $$;

create or replace function time_agentes_api.adm_vitrine_atividade(p_ligada boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if time_agentes._porta('adm_vitrine_atividade', jsonb_build_object('ligada', p_ligada), null, true, false,
                         case when p_ligada is null then 'dados_invalidos' end) is null then
    return '{"erro":"acesso_negado"}'::jsonb;
  end if;
  if p_ligada is null then return '{"erro":"dados_invalidos"}'::jsonb; end if;
  update time_agentes.atividade_config set vitrine_ligada = p_ligada where id;
  return '{"ok":true}'::jsonb;
end $$;

-- adm_projetos (c): igual, mais 'pastas' em cada projeto (lista em ordem
-- alfabética) e 'vitrine_atividade' no topo (estado do botão da vitrine da
-- atividade, QA baixo 5)
create or replace function time_agentes_api.adm_projetos()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if time_agentes._gate('adm_projetos', '{}'::jsonb, null, true) is null then
    return '{"erro":"acesso_negado"}'::jsonb;
  end if;
  return jsonb_build_object('projetos', coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'repositorio_nome', p.repositorio_nome,
             'repositorio_id', p.repositorio_id, 'repositorio_dono_id', p.repositorio_dono_id,
             'ramo', p.ramo, 'caminho', p.caminho, 'ativo', p.ativo, 'vitrine_publica', p.vitrine_publica,
             'pastas', coalesce((select jsonb_agg(pp.pasta order by pp.pasta) from time_agentes.projeto_pastas pp
                                  where pp.projeto_id = p.id), '[]'::jsonb))
             order by p.nome, p.id)
      from time_agentes.projetos p), '[]'::jsonb),
    'vitrine_atividade', coalesce((select c.vitrine_ligada from time_agentes.atividade_config c where c.id), false));
end $$;

-- adm_projeto_salvar (b) com p_pastas, numa operação só (spec v3, 9.6):
--   p_pastas nulo        não mexe nas pastas (chamadas antigas continuam iguais)
--   p_pastas lista       substitui as pastas do projeto: cada uma sem espaços
--                        nas pontas e em minúsculas; vazias e repetidas ignoradas;
--                        até 20; formato fora da regra: dados_invalidos
--   pasta de outro projeto: {"erro":"pasta_em_outro_projeto","pasta":..,"projeto":..}
--                        e nada muda (nem o cadastro do projeto)
-- A versão de 8 parâmetros sai: com o padrão de p_pastas, as duas seriam
-- ambíguas para a API.
drop function if exists time_agentes_api.adm_projeto_salvar(text, text, text, bigint, bigint, text, text, boolean);
create or replace function time_agentes_api.adm_projeto_salvar(p_id text, p_nome text, p_repositorio_nome text,
  p_repositorio_id bigint, p_repositorio_dono_id bigint, p_ramo text, p_caminho text default 'docs/backlog.md',
  p_ativo boolean default true, p_pastas text[] default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_pastas text[]; v_conflito record;
begin
  if time_agentes._gate('adm_projeto_salvar', jsonb_build_object('projeto', left(p_id, 40),
                        'pastas', cardinality(p_pastas)), null, true) is null then
    return '{"erro":"acesso_negado"}'::jsonb;
  end if;
  if p_pastas is not null then
    select coalesce(array_agg(distinct x), '{}') into v_pastas
      from (select lower(btrim(u)) x from unnest(p_pastas) u) t where x <> '';
    if cardinality(v_pastas) > 20
       or exists (select 1 from unnest(v_pastas) x where x !~ '^[a-z0-9][a-z0-9._ -]{0,39}$') then
      return '{"erro":"dados_invalidos"}'::jsonb;
    end if;
    select pp.pasta, pp.projeto_id into v_conflito from time_agentes.projeto_pastas pp
     where pp.pasta = any (v_pastas) and pp.projeto_id is distinct from p_id order by pp.pasta limit 1;
    if found then
      return jsonb_build_object('erro', 'pasta_em_outro_projeto', 'pasta', v_conflito.pasta, 'projeto', v_conflito.projeto_id);
    end if;
  end if;
  begin
    insert into time_agentes.projetos(id, nome, repositorio_nome, repositorio_id, repositorio_dono_id, ramo, caminho, ativo)
    values (p_id, p_nome, p_repositorio_nome, p_repositorio_id, p_repositorio_dono_id, p_ramo,
            coalesce(p_caminho, 'docs/backlog.md'), coalesce(p_ativo, true))
    on conflict (id) do update
       set nome = excluded.nome, repositorio_nome = excluded.repositorio_nome, repositorio_id = excluded.repositorio_id,
           repositorio_dono_id = excluded.repositorio_dono_id, ramo = excluded.ramo, caminho = excluded.caminho,
           ativo = excluded.ativo;
    if p_pastas is not null then
      delete from time_agentes.projeto_pastas where projeto_id = p_id and pasta <> all (v_pastas);
      insert into time_agentes.projeto_pastas(pasta, projeto_id) select x, p_id from unnest(v_pastas) x
      on conflict (pasta) do nothing;
    end if;
  exception when check_violation or not_null_violation or unique_violation or foreign_key_violation then
    return '{"erro":"dados_invalidos"}'::jsonb;
  end;
  return '{"ok":true}'::jsonb;
end $$;

-- ---------------------------------------------------------------------
-- 7. Público (5.1, BAIXO 4): só "rodando agora" por agente e o total do dia
-- por agente (dia de São Paulo). Sem pessoa, sem projeto, sem horário, sem
-- duração. Desligado (o padrão): a chave 'atividade' nem aparece.
-- ---------------------------------------------------------------------
create or replace function time_agentes._vitrine_atividade()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when coalesce((select c.vitrine_ligada from time_agentes.atividade_config c where c.id), false) then
    jsonb_build_object('atividade', jsonb_build_object(
      'agora', (select coalesce(jsonb_agg(jsonb_build_object('agente', x.agente, 'rodando', x.n) order by x.agente), '[]'::jsonb)
                  from (select e.agente, count(*) n from time_agentes.execucoes e
                         where e.situacao = 'rodando' and e.inicio >= now() - time_agentes._prazo_sem_sinal()
                         group by e.agente) x),
      'hoje', (select coalesce(jsonb_agg(jsonb_build_object('agente', x.agente, 'execucoes', x.n) order by x.agente), '[]'::jsonb)
                 from (select e.agente, count(*) n from time_agentes.execucoes e
                        where e.inicio >= (date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')
                        group by e.agente) x)))
  else '{}'::jsonb end
$$;

-- vitrine(): igual à 20261215b, mais a atividade pública quando ligada
create or replace function time_agentes_api.vitrine()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('projetos', coalesce(jsonb_agg(x.j order by x.nome), '[]'::jsonb))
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
-- 8. meus_projetos(): igual à 20261215d, mais 've_atividade' (verdadeiro
-- também para administrador) e, SÓ para quem vê a atividade,
-- 'atividade_alerta' (spec v3, 9.1): limite estourado nos últimos 7 dias, ou
-- 3 dias ou mais sem aviso depois de algum aviso. Nenhuma linha extra em acessos.
-- ---------------------------------------------------------------------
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
               jsonb_array_length(v_al->'limite') > 0 or coalesce((v_al->>'dias_sem_aviso')::int >= 3, false));
  end if;
  if v_admin then
    v_res := v_res || jsonb_build_object('alerta_autenticador', time_agentes._alerta_autenticador());
  end if;
  return v_res;
end $$;

-- Nota da Segurança (revisão da migration d): _numeros não confere quem
-- chama; confia no p_seg recebido.
comment on function time_agentes._numeros(text, boolean) is
  'Confia no p_seg recebido: quem chama tem de passar time_agentes._ve_seguranca(usuário, projeto) já conferido pela porta. '
  'Nunca liberar esta função para papéis da API nem chamá-la com p_seg vindo de parâmetro do usuário.';

-- ---------------------------------------------------------------------
-- Fecha tudo e libera uma a uma (N2). Lista da 20261215d mais as novas;
-- adm_projeto_salvar com a assinatura nova.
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
  -- fase 2
  time_agentes_api.atividade_resumo(int, boolean),
  time_agentes_api.atividade_execucoes(int, text, text, text[], text, text, int),
  time_agentes_api.atividade_mensal(),
  time_agentes_api.adm_atividade_apagar_apelido(text),
  time_agentes_api.adm_vitrine_atividade(boolean)
to authenticated;

grant execute on function time_agentes_api.receber_backlog(jsonb, jsonb) to service_role;
grant execute on function time_agentes_api.receber_aviso(jsonb, text, text) to service_role;

commit;
