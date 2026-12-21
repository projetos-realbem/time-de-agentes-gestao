-- =====================================================================
-- QA (revisão independente, 18/12/2026) do catálogo, dos pendentes e da foto
-- (migration 20261215f). Casos que o 97_catalogo.sql não cobre:
--   Q1  CA-46: execução que só começou não conta para o mínimo de 3
--   Q2  CA-47: 1 concluída + 2 "sem sinal" NÃO avançam a foto (R1, regra mudada em 18/12/2026);
--       com mais 2 concluídas avança, e a duração pública sobe pelas 3 juntas
--   Q3  contrato 2.3: descartar um pendente não mexe na foto
--   Q4  contrato 2.6: ligar ou desligar a atividade não mexe na foto
--   Q5  CA-50: a parte pública da atividade não traz data nem hora
--   Q6  pendente cadastrado direto como aposentado nunca aparece na vitrine
--   Q7  CA-44: pendente que entra na lista passa a contar no nome dele na vitrine
--   Q8  CA-68: o sexto código recusado não grava execução, pendente nem o teto do dia
--   Q9  quem não vê a atividade não recebe pendentes nem o alerta
-- Dados fictícios (marcas ZZ). …01 administrador; …03 leitor sem atividade.
-- =====================================================================
create temp table _r(caso text primary key, r jsonb);
grant all on _r to public;

create function pg_temp.ex(p_agente text, p_sit text, p_inicio timestamptz, p_dur int, p_k text, p_apelido text default 'ZZQa')
returns void language sql volatile as $$
  insert into time_agentes.execucoes(agente, projeto, apelido, situacao, inicio, fim, duracao_s, versao_plugin, sessao, execucao)
  values (p_agente, '(outro)', p_apelido, p_sit, p_inicio,
          case when p_sit in ('rodando', 'sem_sinal') then null else p_inicio + make_interval(secs => p_dur) end,
          case when p_sit in ('rodando', 'sem_sinal') then null else p_dur end, '1.4.0', md5('qs' || p_k), md5('qe' || p_k))
$$;
create function pg_temp.av(p_tipo text, p_agente text, p_k text, p_apelido text default 'ZZQa', p_origem text default 'oq')
returns jsonb language sql volatile as $$
  select time_agentes_api.receber_aviso(
    jsonb_build_object('tipo', p_tipo, 'agente', p_agente, 'pasta', 'x', 'apelido', p_apelido, 'versao', '1.4.0',
                       'sessao', md5('qs' || p_k), 'execucao', md5('qe' || p_k))
    || case when p_tipo = 'fim' then '{"resultado":"ok"}'::jsonb else '{}'::jsonb end,
    encode(sha256(convert_to(p_origem, 'UTF8')), 'hex'), encode(sha256(convert_to('apelido:' || lower(p_apelido), 'UTF8')), 'hex'))
$$;
grant execute on function pg_temp.av(text, text, text, text, text) to public;
create function pg_temp.limpa() returns void language sql volatile as $$
  delete from time_agentes.execucoes;
  delete from time_agentes.execucoes_mensal;
  delete from time_agentes.agentes where situacao = 'pendente';
  delete from time_agentes.contadores;
$$;
create function pg_temp.foto_txt() returns text language sql stable as $$
  select row(f.*)::text from time_agentes.vitrine_foto f
$$;
create function pg_temp.sem_foto() returns void language sql volatile as $$
  update time_agentes.vitrine_foto set corte = null, conferido_ate = null, periodo_30d = null, ordem_30d = null
$$;
-- a vitrine como o visitante sem login a recebe
create function pg_temp.vit() returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform pg_temp.anon();
  j := time_agentes_api.vitrine();
  perform pg_temp.dono();
  return j;
end $$;
-- só a parte da foto (periodo_30d e ordem_30d)
create function pg_temp.vit_foto() returns jsonb language sql as $$
  select (pg_temp.vit()->'atividade') - 'agora' - 'hoje' - 'outros'
$$;
-- a lista do arquivo do catálogo, mais itens
create function pg_temp.base() returns jsonb language sql immutable as $$ select $j$[
  {"codigo": "product-owner", "nome": "Product Owner", "apoio": "Escreve os requisitos", "fator": 60, "familia": "documento", "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "cientista-de-dados", "nome": "Cientista de dados", "apoio": "Métricas e análises", "fator": 50, "familia": "misto", "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "go-to-market", "nome": "Go-to-market", "apoio": "Cliente, preço e funil", "fator": 60, "familia": "documento", "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "arquiteto", "nome": "Arquiteto", "apoio": "Propõe opções e registra ADRs", "fator": 60, "familia": "documento", "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "ux-ui", "nome": "UX/UI", "apoio": "Desenha as telas e o visual", "fator": 60, "familia": "documento", "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "dev-backend", "nome": "Dev Backend/DBA", "apoio": "Banco, regras de acesso, testes", "fator": 40, "familia": "codigo", "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "dev-frontend", "nome": "Dev Frontend", "apoio": "Constrói as telas", "fator": 40, "familia": "codigo", "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "qa-revisor", "nome": "QA", "apoio": "Confere contra os requisitos", "fator": 50, "familia": "misto", "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "seguranca-lgpd", "nome": "Segurança/LGPD", "apoio": "Revisa riscos e dados pessoais", "fator": 60, "familia": "documento", "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "devops", "nome": "DevOps", "apoio": "Esteira: verifica o PR e publica", "fator": 40, "familia": "codigo", "ciclo": "aprovado", "dono": null, "versao": null}
]$j$::jsonb $$;

update time_agentes.atividade_config set vitrine_ligada = true;
create temp table _t as select date_trunc('hour', now()) + interval '3 days' t0;

-- =====================================================================
-- Q1. CA-46: 1 terminada e 4 que só começaram não avançam a foto
-- =====================================================================
select pg_temp.limpa();
select pg_temp.sem_foto();
select time_agentes._foto_avancar((select t0 from _t) + interval '5 minutes');
create temp table _q1 as select pg_temp.vit_foto() v;
select pg_temp.ex('arquiteto', 'ok', (select t0 from _t) + interval '10 minutes', 60, 'q1a');
select pg_temp.ex('arquiteto', 'rodando', (select t0 from _t) + interval '20 minutes', null, 'q1b');
select pg_temp.ex('ux-ui', 'rodando', (select t0 from _t) + interval '21 minutes', null, 'q1c');
select pg_temp.ex('devops', 'rodando', (select t0 from _t) + interval '22 minutes', null, 'q1d');
select pg_temp.ex('qa-revisor', 'rodando', (select t0 from _t) + interval '23 minutes', null, 'q1e');
insert into _chk(teste, obtido, esperado) values
 ('CA-46: 1 terminada e 4 que só começaram: a foto não avança e a vitrine fica idêntica',
  concat_ws('/', time_agentes._foto_avancar((select t0 from _t) + interval '1 hour 1 minute'),
                 pg_temp.vit_foto() = (select v from _q1)), 'f/t');

-- =====================================================================
-- Q2. CA-47 com "sem sinal" (R1 do parecer do QA): só contam as terminadas
-- com duração (ok, falhou, interrompido). 1 concluída + 2 que viram sem sinal
-- não avançam; a concluída só aparece junto de outras 2 com duração.
-- =====================================================================
select pg_temp.limpa();
select pg_temp.sem_foto();
-- 10 concluídas antes, para as horas saírem com valor (mínimo de 10)
select pg_temp.ex('arquiteto', 'ok', (select t0 from _t) - interval '1 day' + make_interval(mins => k), 60, 'q2base' || k)
  from generate_series(1, 10) k;
-- duas que começaram antes do corte e vencem o prazo de 3 h dentro da hora seguinte
select pg_temp.ex('dev-backend', 'rodando', (select t0 from _t) - interval '2 hours 30 minutes', null, 'q2s1');
select pg_temp.ex('dev-backend', 'rodando', (select t0 from _t) - interval '2 hours 20 minutes', null, 'q2s2');
select time_agentes._foto_avancar((select t0 from _t) + interval '5 minutes');
create temp table _q2a as select pg_temp.vit_foto() v;
select pg_temp.ex('devops', 'ok', (select t0 from _t) + interval '10 minutes', 1234, 'q2ok');
create temp table _q2g as select time_agentes._foto_avancar((select t0 from _t) + interval '1 hour 1 minute') g;
create temp table _q2b as select pg_temp.vit_foto() v;
-- mais 2 concluídas na hora seguinte: agora são 3 com duração
select pg_temp.ex('devops', 'ok', (select t0 from _t) + interval '1 hour 10 minutes', 600, 'q2ok2');
select pg_temp.ex('ux-ui', 'falhou', (select t0 from _t) + interval '1 hour 20 minutes', 900, 'q2ok3');
create temp table _q2g2 as select time_agentes._foto_avancar((select t0 from _t) + interval '2 hours 1 minute') g;
create temp table _q2c as select pg_temp.vit_foto() v;
insert into _chk(teste, obtido, esperado) values
 ('CA-47 (R1): 1 concluída + 2 viradas "sem sinal" na mesma hora NÃO avançam a foto; a vitrine fica idêntica',
  concat_ws('/', (select g from _q2g), (select v from _q2b) = (select v from _q2a)), 'f/t'),
 ('CA-47 (R1): com mais 2 terminadas com duração, avança e traz as 3 e as 2 "sem sinal" juntas (ok +2, falhou +1, sem_sinal +2)',
  concat_ws('/', (select g from _q2g2),
    ((select v->'periodo_30d'->>'ok' from _q2c)::int - (select v->'periodo_30d'->>'ok' from _q2a)::int),
    ((select v->'periodo_30d'->>'falhou' from _q2c)::int - (select v->'periodo_30d'->>'falhou' from _q2a)::int),
    ((select v->'periodo_30d'->>'sem_sinal' from _q2c)::int - (select v->'periodo_30d'->>'sem_sinal' from _q2a)::int)),
  't/2/1/2'),
 -- base 10×60 = 600 s; depois 600 + 1234 + 600 + 900 = 3334 s, arredondado 3360
 ('CA-47 (R1): a duração pública sobe pela soma das 3 (+2760 s), não pela concluída isolada (1234 s)',
  ((select v->'periodo_30d'->>'duracao_seg' from _q2c)::int - (select v->'periodo_30d'->>'duracao_seg' from _q2a)::int)::text,
  '2760');

-- =====================================================================
-- Q3. Descartar um pendente não mexe na foto (contrato 2.3)
-- Q4. Ligar ou desligar a atividade não mexe na foto (contrato 2.6)
-- =====================================================================
select pg_temp.limpa();
select pg_temp.servico();
insert into _r select 'q3_cria', pg_temp.av('inicio', 'zz-descarte-qa', 'q3a');
select pg_temp.dono();
select pg_temp.ex('zz-descarte-qa', 'ok', now() - interval '2 days', 300, 'q3b');
select pg_temp.ex('zz-descarte-qa', 'ok', now() - interval '3 days', 300, 'q3c');
select pg_temp.sem_foto();
select time_agentes._foto_avancar(now());
create temp table _q3 as select pg_temp.foto_txt() f, pg_temp.vit_foto() v;
create temp table _q3d as select time_agentes._pendente_descartar('zz-descarte-qa') d;
create temp table _q3f as select pg_temp.foto_txt() f, pg_temp.vit_foto() v;
update time_agentes.atividade_config set vitrine_ligada = false;
create temp table _q4_desl as select pg_temp.foto_txt() f, pg_temp.vit() v;
update time_agentes.atividade_config set vitrine_ligada = true;
create temp table _q4_lig as select pg_temp.foto_txt() f, pg_temp.vit_foto() v;
insert into _chk(teste, obtido, esperado) values
 ('contrato 2.3: descartar um pendente apaga as execuções e não mexe na foto (linha e vitrine iguais)',
  concat_ws('/', (select d from _q3d), (select count(*) from time_agentes.execucoes where agente = 'zz-descarte-qa'),
                 (select f from _q3f) = (select f from _q3), (select v from _q3f) = (select v from _q3),
                 (select v->'periodo_30d'->>'execucoes' from _q3f)),
  -- 2 dos dias anteriores (o início de agora é depois do corte e fica fora)
  't/0/t/t/2'),
 ('contrato 2.6: desligar e ligar a atividade não mexe na foto; desligada, a vitrine não traz atividade',
  concat_ws('/', (select f from _q4_desl) = (select f from _q3f), (select v ? 'atividade' from _q4_desl),
                 (select f from _q4_lig) = (select f from _q3f), (select v from _q4_lig) = (select v from _q3f)),
  't/f/t/t');

-- =====================================================================
-- Q5. CA-50: nenhuma data nem hora na parte pública da atividade e do catálogo
-- (a foto tem corte, conferido_ate e gravada_em; nenhum sai)
-- =====================================================================
select pg_temp.ex('arquiteto', 'rodando', now(), null, 'q5a');
select pg_temp.ex('arquiteto', 'ok', now() - interval '1 hour', 60, 'q5b');
insert into _chk(teste, obtido, esperado) values
 ('CA-50: atividade e catálogo da vitrine sem data nem hora (nem a do corte da foto)',
  (select concat_ws('/', ((j->'atividade')::text || (j->'catalogo')::text) ~ '[0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]{2}:[0-9]{2}',
                         j::text ~* 'corte|conferido|gravada')
     from (select pg_temp.vit() j) x), 'f/f');

-- =====================================================================
-- Q6. Pendente cadastrado direto como aposentado: o código nunca sai
-- =====================================================================
select pg_temp.limpa();
select pg_temp.servico();
insert into _r select 'q6_cria', pg_temp.av('inicio', 'zz-direto-aposentado', 'q6a');
select pg_temp.dono();
select pg_temp.ex('zz-direto-aposentado', 'ok', now() - interval '1 day', 60, 'q6b');
select time_agentes._catalogo_gravar(pg_temp.base() || jsonb_build_array(
  '{"codigo": "zz-direto-aposentado", "nome": "ZZ Nome Aposentado", "apoio": "ZZ Apoio Aposentado", "fator": 50, "familia": "misto", "ciclo": "aposentado", "dono": "ZZ Area Q6", "versao": "6.6.6"}'::jsonb));
select pg_temp.sem_foto();
select time_agentes._foto_avancar(now());
update time_agentes.atividade_config set vitrine_ligada = false;
insert into _r select 'q6_desl', pg_temp.vit();
update time_agentes.atividade_config set vitrine_ligada = true;
insert into _r select 'q6_lig', pg_temp.vit();
insert into _chk(teste, obtido, esperado) values
 ('pendente cadastrado direto como aposentado: código, nome, apoio, dono e versão fora da vitrine (ligada e desligada); execuções em outros',
  concat_ws('/', (select r->>'resultado' from _r where caso = 'q6_cria'),
    (select string_agg(caso, ',' order by caso) from _r where caso in ('q6_lig', 'q6_desl')
        and r::text ~* 'zz-direto-aposentado|ZZ Nome Aposentado|ZZ Apoio Aposentado|ZZ Area Q6|6\.6\.6'),
    (select r->'atividade'->'outros'->>'execucoes' from _r where caso = 'q6_lig'),
    (select r->'atividade'->'outros'->>'rodando' from _r where caso = 'q6_lig')),
  'aceito/1/1');

-- =====================================================================
-- Q7. CA-44: pendente que entra na lista passa a contar no nome dele na vitrine
-- =====================================================================
select pg_temp.limpa();
select pg_temp.servico();
insert into _r select 'q7_cria', pg_temp.av('inicio', 'zz-vira-agente', 'q7a');
select pg_temp.dono();
select pg_temp.ex('zz-vira-agente', 'ok', now(), 30, 'q7b');
insert into _r select 'q7_antes', pg_temp.vit();
select time_agentes._catalogo_gravar(pg_temp.base() || jsonb_build_array(
  '{"codigo": "zz-direto-aposentado", "nome": "ZZ Nome Aposentado", "apoio": "ZZ Apoio Aposentado", "fator": 50, "familia": "misto", "ciclo": "aposentado", "dono": "ZZ Area Q6", "versao": "6.6.6"}'::jsonb,
  '{"codigo": "zz-vira-agente", "nome": "Agente Cadastrado", "apoio": "Era pendente", "fator": null, "familia": null, "ciclo": "piloto", "dono": null, "versao": null}'::jsonb));
insert into _r select 'q7_depois', pg_temp.vit();
insert into _chk(teste, obtido, esperado) values
 ('CA-44: antes, só em outros e sem o código; depois de cadastrado, as execuções guardadas aparecem no nome dele (agora e hoje)',
  concat_ws('/',
    (select concat_ws(':', r::text ~ 'zz-vira-agente', r->'atividade'->'outros'->>'rodando', r->'atividade'->'outros'->>'execucoes')
       from _r where caso = 'q7_antes'),
    (select concat_ws(':', r->'atividade'->'outros'->>'rodando', r->'atividade'->'outros'->>'execucoes',
                      (select a->>'rodando' from jsonb_array_elements(r->'atividade'->'agora') a where a->>'agente' = 'zz-vira-agente'),
                      (select a->>'execucoes' from jsonb_array_elements(r->'atividade'->'hoje') a where a->>'agente' = 'zz-vira-agente'),
                      r->'catalogo' @> '[{"codigo": "zz-vira-agente", "nome": "Agente Cadastrado"}]')
       from _r where caso = 'q7_depois')),
  'f:1:2/0:0:1:2:t');

-- =====================================================================
-- Q8. CA-68: o sexto código desconhecido é recusado e NADA dele é guardado
-- =====================================================================
select pg_temp.limpa();
select pg_temp.servico();
select pg_temp.av('inicio', 'zz-q8-' || k, 'q8' || k, 'ZZQ8' || k, 'oq8' || k) from generate_series(1, 5) k;
select pg_temp.dono();
create temp table _q8a as select
  (select count(*) from time_agentes.execucoes) ex, (select count(*) from time_agentes.agentes) ag,
  (select coalesce(sum(quantidade), 0) from time_agentes.contadores where chave = 'diario') dia;
select pg_temp.servico();
insert into _r select 'q8_sexto', pg_temp.av('inicio', 'zz-q8-sexto', 'q8x', 'ZZQ8x', 'oq8x');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('CA-68: sexto código recusado por limite; nenhuma execução, nenhum pendente e o teto do dia não sobe; estouro:pendente soma',
  concat_ws('/', (select r->>'resultado' || ':' || (r->>'motivo') from _r where caso = 'q8_sexto'),
    (select count(*) from time_agentes.execucoes) - (select ex from _q8a),
    (select count(*) from time_agentes.agentes) - (select ag from _q8a),
    (select coalesce(sum(quantidade), 0) from time_agentes.contadores where chave = 'diario') - (select dia from _q8a),
    (select sum(quantidade) from time_agentes.contadores where chave = 'estouro:pendente'),
    (select count(*) from time_agentes.agentes where codigo = 'zz-q8-sexto')),
  'recusado:limite/0/0/0/1/0');
-- registro para o parecer: o contador por apelido do aviso recusado
create temp table _q8_apelido as select coalesce(sum(quantidade), 0) n from time_agentes.contadores
 where chave = 'apelido:' || encode(sha256(convert_to('apelido:zzq8x', 'UTF8')), 'hex');

-- =====================================================================
-- Q9. Quem não vê a atividade não recebe pendentes nem o alerta
-- =====================================================================
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'q9_resumo', time_agentes_api.atividade_resumo(30);
insert into _r select 'q9_meus', time_agentes_api.meus_projetos();
select pg_temp.dono();
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'q9_meus_adm', time_agentes_api.meus_projetos();
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('leitor sem atividade: atividade_resumo negado, sem pendentes nem código; meus_projetos sem atividade_alerta; o administrador recebe o alerta',
  concat_ws('/', (select r->>'erro' from _r where caso = 'q9_resumo'), (select r::text ~ 'zz-q8' from _r where caso = 'q9_resumo'),
                 (select r ? 'atividade_alerta' from _r where caso = 'q9_meus'), (select r->>'atividade_alerta' from _r where caso = 'q9_meus_adm')),
  'acesso_negado/f/f/true');

-- registro (aparece na saída como caso informativo, sempre ok)
insert into _chk(teste, obtido, esperado) values
 ('INFO parecer: contador por apelido somado pelo aviso recusado em Q8 (desvio declarado)',
  (select n::text from _q8_apelido), (select n::text from _q8_apelido));
