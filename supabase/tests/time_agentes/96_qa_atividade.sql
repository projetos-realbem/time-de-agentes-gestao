-- =====================================================================
-- QA da fase 2 (atividade dos agentes): casos que o 95 não cobre.
--   1. totais por mês com zero concluídas: 'ok' vem número (0), não nulo
--   2. membro gestor DESATIVADO pelo administrador: acesso_negado nas três
--   3. vitrine pública: "hoje" vira o dia à meia-noite de São Paulo
--   4. com p_apelido nunca vem 'total' (nem no caminho do cursor sumido);
--      apelido vazio ou só espaços não vira "sem filtro com total"
--   5. apelido inválido: o texto não fica em acessos (nem na recusa)
--   6. apagar por apelido não mexe em execucoes_mensal nem em contadores
--   7. [lacuna] só execuções com mais de 90 dias (já no total do mês):
--      envio e dias_sem_aviso
-- Dados fictícios (apelidos e marcas com QZ).
-- …05 recebe ve_atividade (gestor); …01 é administrador.
-- =====================================================================
create temp table _q(caso text primary key, r jsonb);
grant all on _q to public;
update time_agentes.membros set ve_atividade = true where user_id = 'a0000000-0000-0000-0000-000000000005';

create function pg_temp.ins(p_agente text, p_apelido text, p_situacao text, p_inicio timestamptz, p_k text)
returns void language sql volatile as $$
  insert into time_agentes.execucoes(agente, projeto, apelido, situacao, inicio, fim, duracao_s, versao_plugin, sessao, execucao)
  values (p_agente, 'proj-a', p_apelido, p_situacao, p_inicio,
          case when p_situacao in ('rodando', 'sem_sinal') then null else p_inicio + interval '1 minute' end,
          case when p_situacao in ('rodando', 'sem_sinal') then null else 60 end,
          '1.4.0', md5('qs' || p_k), md5('qe' || p_k))
$$;

-- ---------- 1. mensal: agente sem nenhuma concluída no mês ----------
select pg_temp.ins('devops', 'QZFalha', 'sem_sinal', now() - interval '5 hours', '1');
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _q select 'mensal', time_agentes_api.atividade_mensal();
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('mensal: agente só com não concluídas no mês traz ok = 0 (número), não nulo',
  (select jsonb_typeof(m->'ok') || ':' || coalesce(m->>'ok', 'nulo') from _q, jsonb_array_elements(r->'meses') m
    where caso = 'mensal' and m->>'agente' = 'devops'), 'number:0');

-- ---------- 2. gestor desativado pelo administrador ----------
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _q select 'desativar', time_agentes_api.adm_membro_desativar('a0000000-0000-0000-0000-000000000005');
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _q select 'desat_resumo', time_agentes_api.atividade_resumo(30);
insert into _q select 'desat_lista', time_agentes_api.atividade_execucoes(30);
insert into _q select 'desat_mensal', time_agentes_api.atividade_mensal();
insert into _q select 'desat_auto', time_agentes_api.atividade_resumo(30, true);
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('gestor desativado pelo administrador: acesso_negado no resumo, na lista, no mensal e na atualização automática',
  concat_ws('/', (select r->>'ok' from _q where caso = 'desativar'),
    (select string_agg(coalesce(r->>'erro', 'VAZOU'), ',' order by caso) from _q where caso like 'desat\_%' escape '\')),
  'true/acesso_negado,acesso_negado,acesso_negado,acesso_negado');
update time_agentes.membros set ativo = true, suspenso_em = null, motivo_suspensao = null
 where user_id = 'a0000000-0000-0000-0000-000000000005';

-- ---------- 3. vitrine: dia de São Paulo ----------
-- product-owner: uma execução 1 min antes da meia-noite de hoje em São Paulo e outra 1 min depois
select pg_temp.ins('product-owner', 'QZVitrine', 'ok',
  (date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo') - interval '1 minute', 'v1');
select pg_temp.ins('product-owner', 'QZVitrine', 'ok',
  (date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo') + interval '1 minute', 'v2');
update time_agentes.atividade_config set vitrine_ligada = true;
select pg_temp.anon();
insert into _q select 'vitrine', time_agentes_api.vitrine();
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('vitrine: "hoje" conta do início do dia de São Paulo (a de 23h59 de ontem fica fora)',
  (select coalesce((select h->>'execucoes' from jsonb_array_elements(r->'atividade'->'hoje') h where h->>'agente' = 'product-owner')
     ::text, 'ausente') from _q where caso = 'vitrine'),
  -- a de depois da meia-noite só existe se o teste roda depois das 00h01 de São Paulo; a de antes nunca entra
  case when now() >= (date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo') + interval '1 minute'
       then '1' else 'ausente' end),
 ('vitrine: nenhum apelido nem projeto, mesmo ligada', (select (r::text ~* 'qz|proj-a|apelido')::text from _q where caso = 'vitrine'), 'false');
update time_agentes.atividade_config set vitrine_ligada = false;

-- ---------- 4. total nunca com apelido ----------
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _q select 'ap_cursor_sumido', time_agentes_api.atividade_execucoes(p_apelido => 'QZFalha', p_cursor => 'cfffffff');
insert into _q select 'ap_limite_1', time_agentes_api.atividade_execucoes(p_apelido => 'QZVitrine', p_limite => 1);
insert into _q select 'ap_pagina_2', time_agentes_api.atividade_execucoes(p_apelido => 'QZVitrine', p_limite => 1,
  p_cursor => (select r->>'proximo' from _q where caso = 'ap_limite_1'));
insert into _q select 'ap_vazio', time_agentes_api.atividade_execucoes(p_apelido => '');
insert into _q select 'ap_espacos', time_agentes_api.atividade_execucoes(p_apelido => '   ');
insert into _q select 'ap_formula', time_agentes_api.atividade_execucoes(p_apelido => '=HYPERLINK("QZ")');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('com p_apelido nunca vem total: cursor sumido, primeira e segunda página',
  (select string_agg(caso || ':' || (r ? 'total')::text, ',' order by caso) from _q
    where caso in ('ap_cursor_sumido', 'ap_limite_1', 'ap_pagina_2')),
  'ap_cursor_sumido:false,ap_limite_1:false,ap_pagina_2:false'),
 ('apelido vazio, só espaços ou com fórmula: dados_invalidos (nunca vira lista sem filtro com total)',
  (select string_agg(caso || ':' || coalesce(r->>'erro', 'LISTA'), ',' order by caso) from _q
    where caso in ('ap_vazio', 'ap_espacos', 'ap_formula')),
  'ap_espacos:dados_invalidos,ap_formula:dados_invalidos,ap_vazio:dados_invalidos');

-- ---------- 5. o texto do apelido nunca em acessos ----------
insert into _chk(teste, obtido, esperado) values
 ('acessos: nem a recusa de apelido inválido guarda o texto (só apelido: true)',
  (select count(*)::text from time_agentes.acessos where filtros::text ~* 'qz|hyperlink|='), '0');

-- ---------- 6. apagar por apelido não mexe no total do mês nem nos contadores ----------
insert into time_agentes.execucoes_mensal(mes, agente, situacao, quantidade, duracao_total_s)
values (date_trunc('month', now() - interval '200 days')::date, 'ux-ui', 'ok', 7, 700)
on conflict (mes, agente, situacao) do update set quantidade = 7, duracao_total_s = 700;
insert into time_agentes.contadores(chave, janela, quantidade)
-- (o resumo do apelido vem pronto da função, com HMAC; aqui qualquer 64 hex serve)
values ('apelido:' || encode(sha256(convert_to('apelido:qzvitrine', 'UTF8')), 'hex'), date_trunc('hour', now()), 3);
create temp table _antes6 as
  select (select string_agg(row(m.*)::text, ',' order by mes, agente, situacao) from time_agentes.execucoes_mensal m) mensal,
         (select string_agg(row(c.*)::text, ',' order by chave, janela) from time_agentes.contadores c) cont;
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _q select 'apagar', time_agentes_api.adm_atividade_apagar_apelido('qzvitrine');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('apagar por apelido: apaga as execuções e não mexe em execucoes_mensal nem em contadores',
  concat_ws('/', (select r::text from _q where caso = 'apagar'),
    (select count(*) from time_agentes.execucoes where lower(apelido) = 'qzvitrine'),
    (select (string_agg(row(m.*)::text, ',' order by mes, agente, situacao) = (select mensal from _antes6))::text
       from time_agentes.execucoes_mensal m),
    (select (string_agg(row(c.*)::text, ',' order by chave, janela) = (select cont from _antes6))::text
       from time_agentes.contadores c)),
  '{"ok": true}/0/true/true');

-- ---------- 7. [lacuna] só execuções antigas, já somadas no mês ----------
delete from time_agentes.execucoes;
insert into time_agentes.execucoes(agente, projeto, apelido, situacao, inicio, fim, duracao_s, versao_plugin, sessao, execucao)
values ('qa-revisor', 'proj-a', 'QZAntigo', 'ok', now() - interval '100 days', now() - interval '100 days', 60, '1.4.0',
        md5('qsA'), md5('qeA'));
select time_agentes._guardar_atividade();
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _q select 'so_antigas', time_agentes_api.atividade_resumo(90);
select pg_temp.dono();
-- Spec v3 9.2 regra 8: dias_sem_aviso "nulo se nunca chegou aviso"; 5.9: estado "nenhum dado, nunca"
-- quando envio.ultimo_aviso_em é nulo. Aqui JÁ chegou aviso (há um total no mês), mas o resumo
-- responde como se nunca tivesse chegado: a tela mostra "Ainda não chegou nenhuma execução" e
-- nenhum alerta de "nenhum aviso há dias". Esperado pela leitura da spec: um último aviso conhecido.
insert into _chk(teste, obtido, esperado) values
 ('[lacuna] só execuções com mais de 90 dias: envio.ultimo_aviso_em e dias_sem_aviso continuam conhecidos',
  (select concat_ws('/', coalesce(r->'envio'->>'ultimo_aviso_em', 'nulo') <> 'nulo',
     coalesce(r->'alertas'->>'dias_sem_aviso', 'nulo') <> 'nulo') from _q where caso = 'so_antigas'),
  't/t');
