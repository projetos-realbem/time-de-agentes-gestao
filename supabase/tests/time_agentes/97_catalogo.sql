-- =====================================================================
-- Catálogo de agentes, pendentes, estimativa no banco e foto dos números
-- públicos (migration 20261215f; contrato.md versão 2, seção 8).
--   A. estado depois da migration f e do arquivo; reaplicar não muda nada (R3)
--   B. formato do código (O4)
--   C. _catalogo_gravar falha sem gravar (2.3, O3, governança); regra da
--      tabela num insert direto
--   D. governança: ciclo, dono e versão; piloto aparece, aposentado sai;
--      dono, versão e ciclo não vazam; o código pendente e o aposentado não
--      vazam (O2); trocas de situação
--   E. estimativa no banco igual à conta da tela; atividade_resumo,
--      atividade_execucoes, meus_projetos
--   F. recebimento: pendente, limite de 5, estouro:pendente, descarte, guarda
--   G. foto (O1a): regra dos 3 (só com duração), acúmulo, sem sinal, mesma hora, quem avança;
--      periodo_30d no corte e mínimo de 10 concluídas; ordem_30d
-- Dados fictícios (marcas ZZ). …05 recebe ve_atividade (gestor); …01 é administrador.
-- =====================================================================
create temp table _r(caso text primary key, r jsonb);
grant all on _r to public;
update time_agentes.membros set ve_atividade = true where user_id = 'a0000000-0000-0000-0000-000000000005';

-- a lista do arquivo time_agentes/catalogo_agentes.sql (o teste A prova que é igual, pelo resumo)
create function pg_temp.base() returns jsonb language sql immutable as $$ select $j$[
  {"codigo": "product-owner", "nome": "Product Owner", "apoio": "Escreve os requisitos", "fator": 22, "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "cientista-de-dados", "nome": "Cientista de dados", "apoio": "Métricas e análises", "fator": null, "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "go-to-market", "nome": "Go-to-market", "apoio": "Cliente, preço e funil", "fator": 115, "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "arquiteto", "nome": "Arquiteto", "apoio": "Propõe opções e registra ADRs", "fator": 63, "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "ux-ui", "nome": "UX/UI", "apoio": "Desenha as telas e o visual", "fator": 80, "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "dev-backend", "nome": "Dev Backend/DBA", "apoio": "Banco, regras de acesso, testes", "fator": 36, "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "dev-frontend", "nome": "Dev Frontend", "apoio": "Constrói as telas", "fator": 52, "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "qa-revisor", "nome": "QA", "apoio": "Confere contra os requisitos", "fator": 31, "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "seguranca-lgpd", "nome": "Segurança/LGPD", "apoio": "Revisa riscos e dados pessoais", "fator": 60, "ciclo": "aprovado", "dono": null, "versao": null},
  {"codigo": "devops", "nome": "DevOps", "apoio": "Esteira: verifica o PR e publica", "fator": 75, "ciclo": "aprovado", "dono": null, "versao": null}
]$j$::jsonb $$;
-- item i (1 = primeiro) da lista com os campos trocados
create function pg_temp.troca(p_lista jsonb, p_i int, p_patch jsonb) returns jsonb language sql immutable as $$
  select jsonb_agg(case when o = p_i then e || p_patch else e end order by o) from jsonb_array_elements(p_lista) with ordinality x(e, o)
$$;
-- item novo, válido, no fim da lista (com campos trocados ou sem um campo)
create function pg_temp.item(p_patch jsonb default '{}') returns jsonb language sql immutable as $$
  select '{"codigo": "zz-novo-teste", "nome": "Agente Novo", "apoio": "Faz testes", "fator": null, "ciclo": "piloto",
           "dono": null, "versao": null}'::jsonb || p_patch
$$;
create function pg_temp.novo(p_patch jsonb default '{}') returns jsonb language sql immutable as $$
  select pg_temp.base() || jsonb_build_array(pg_temp.item(p_patch))
$$;
create function pg_temp.novo_sem(p_chave text) returns jsonb language sql immutable as $$
  select pg_temp.base() || jsonb_build_array(pg_temp.item() - p_chave)
$$;
-- aplica a lista; 'ok' (gravado) ou 'erro' (nada gravado)
create function pg_temp.tenta(p jsonb) returns text language plpgsql as $$
begin perform time_agentes._catalogo_gravar(p); return 'ok';
exception when others then return 'erro'; end $$;
create function pg_temp.agentes_txt() returns text language sql stable as $$
  select string_agg(row(a.codigo, a.situacao, a.nome, a.apoio, a.ordem, a.fator, a.dono, a.versao, a.criado_em)::text, ';' order by a.codigo)
    from time_agentes.agentes a
$$;
-- execução direta (fim = início + duração, nas terminadas)
create function pg_temp.ex(p_agente text, p_sit text, p_inicio timestamptz, p_dur int, p_k text, p_apelido text default 'ZZCat')
returns void language sql volatile as $$
  insert into time_agentes.execucoes(agente, projeto, apelido, situacao, inicio, fim, duracao_s, versao_plugin, sessao, execucao)
  values (p_agente, '(outro)', p_apelido, p_sit, p_inicio,
          case when p_sit in ('rodando', 'sem_sinal') then null else p_inicio + make_interval(secs => p_dur) end,
          case when p_sit in ('rodando', 'sem_sinal') then null else p_dur end, '1.4.0', md5('cs' || p_k), md5('ce' || p_k))
$$;
-- aviso como a ta-aviso manda (fim leva ok)
create function pg_temp.av(p_tipo text, p_agente text, p_k text, p_apelido text default 'ZZCat', p_origem text default 'oc')
returns jsonb language sql volatile as $$
  select time_agentes_api.receber_aviso(
    case when p_tipo = 'falha'
         then jsonb_build_object('tipo', 'falha', 'agente', p_agente, 'apelido', p_apelido, 'versao', '1.4.0',
                                 'sessao', md5('cs' || p_k), 'resultado', 'falhou')
         else jsonb_build_object('tipo', p_tipo, 'agente', p_agente, 'pasta', 'x', 'apelido', p_apelido, 'versao', '1.4.0',
                                 'sessao', md5('cs' || p_k), 'execucao', md5('ce' || p_k))
              || case when p_tipo = 'fim' then '{"resultado":"ok"}'::jsonb else '{}'::jsonb end end,
    encode(sha256(convert_to(p_origem, 'UTF8')), 'hex'), encode(sha256(convert_to('apelido:' || lower(p_apelido), 'UTF8')), 'hex'))
$$;
create function pg_temp.foto_txt() returns text language sql stable as $$
  select row(f.*)::text from time_agentes.vitrine_foto f
$$;
-- zera a foto (nenhuma foto, nunca conferida)
create function pg_temp.sem_foto() returns void language sql volatile as $$
  update time_agentes.vitrine_foto set corte = null, conferido_ate = null, periodo_30d = null, ordem_30d = null
$$;
-- limpa execuções e pendentes (para contas exatas)
create function pg_temp.limpa() returns void language sql volatile as $$
  delete from time_agentes.execucoes;
  delete from time_agentes.execucoes_mensal;
  delete from time_agentes.agentes where situacao = 'pendente';
  delete from time_agentes.contadores where chave like 'estouro:%';
$$;
grant execute on function pg_temp.av(text, text, text, text, text) to public;

-- =====================================================================
-- A. Depois da migration f e do arquivo (rodar.sh aplica o arquivo uma vez)
-- =====================================================================
insert into _chk(teste, obtido, esperado) values
 ('migration f + arquivo: os dez agentes aprovados, na ordem e com os fatores do app.js, dono e versão vazios',
  (select string_agg(concat_ws(':', ordem, codigo, situacao, coalesce(fator::text, '-'), coalesce(dono, '-'), coalesce(versao, '-')),
                     ',' order by ordem) from time_agentes.agentes),
  '1:product-owner:aprovado:22:-:-,2:cientista-de-dados:aprovado:-:-:-,3:go-to-market:aprovado:115:-:-,4:arquiteto:aprovado:63:-:-,'
  || '5:ux-ui:aprovado:80:-:-,6:dev-backend:aprovado:36:-:-,7:dev-frontend:aprovado:52:-:-,8:qa-revisor:aprovado:31:-:-,'
  || '9:seguranca-lgpd:aprovado:60:-:-,10:devops:aprovado:75:-:-'),
 ('migration f: já existe foto (corte, periodo_30d e ordem_30d gravados)',
  (select concat_ws('/', corte is not null, jsonb_typeof(periodo_30d), jsonb_array_length(ordem_30d)) from time_agentes.vitrine_foto), 't/object/10'),
 ('arquivo aplicado uma vez: uma linha em catalogo_aplicacoes, com 10 itens e resumo SHA-256; colunas sem pessoa',
  (select concat_ws('/', count(*), max(itens), bool_and(resumo ~ '^[0-9a-f]{64}$'),
     (select string_agg(attname, ',' order by attnum) from pg_attribute
       where attrelid = 'time_agentes.catalogo_aplicacoes'::regclass and attnum > 0 and not attisdropped))
     from time_agentes.catalogo_aplicacoes), '1/10/t/id,aplicado_em,itens,resumo'),
 ('os dez nomes e linhas de apoio de hoje passam na regra de texto (inclusive a de 32 caracteres)',
  (select concat_ws('/', bool_and(time_agentes._texto_catalogo_valido(nome, 40) and time_agentes._texto_catalogo_valido(apoio, 60)),
                    max(char_length(apoio))) from time_agentes.agentes), 't/32');

create temp table _ag0 as select pg_temp.agentes_txt() t;
select time_agentes._catalogo_gravar(pg_temp.base());
select time_agentes._catalogo_gravar(pg_temp.base());
insert into _chk(teste, obtido, esperado) values
 ('reaplicar a mesma lista duas vezes não muda nada na tabela agentes',
  (pg_temp.agentes_txt() = (select t from _ag0))::text, 'true'),
 ('cada aplicação deixa uma linha; a mesma lista tem o mesmo resumo (e a lista deste teste é a do arquivo)',
  (select concat_ws('/', count(*), count(distinct resumo)) from time_agentes.catalogo_aplicacoes), '3/1'),
 ('registro das aplicações só aceita inclusão (nem o dono altera ou apaga)',
  concat_ws('/', pg_temp.mexe('update time_agentes.catalogo_aplicacoes set itens = 1'),
                 pg_temp.mexe('delete from time_agentes.catalogo_aplicacoes')), 'erro/erro');

-- =====================================================================
-- B. Formato do código (O4): os mesmos casos da ta-aviso (validar.test.ts)
-- =====================================================================
create temp table _cod(caso text, c text, esperado boolean);
insert into _cod values
 ('maiúscula', 'Arquiteto', false), ('espaço', 'arqui teto', false), ('acento', 'arquitéto', false),
 ('dois-pontos', 'time-de-produto:arquiteto', false), ('hífen no começo', '-arquiteto', false),
 ('hífen no fim', 'arquiteto-', false), ('hífen dobrado', 'dev--backend', false), ('1 caractere', 'a', false),
 ('41 caracteres', 'a' || repeat('b', 40), false), ('começa por número', '1abc', false), ('só números', '123', false),
 ('quebra de linha no fim', E'arquiteto\n', false), ('largura cheia', 'ａｒｑ', false),
 ('acento separado', 'arquitete' || U&'\0301', false), ('nulo', null, false), ('vazio', '', false),
 ('sublinhado', 'dev_backend', false),
 ('2 caracteres', 'ab', true), ('40 caracteres', 'a' || repeat('b', 39), true), ('com número', 'agente2-v3', true),
 ('product-owner', 'product-owner', true), ('ux-ui', 'ux-ui', true), ('arquiteto', 'arquiteto', true),
 ('dev-backend', 'dev-backend', true), ('dev-frontend', 'dev-frontend', true), ('devops', 'devops', true),
 ('qa-revisor', 'qa-revisor', true), ('seguranca-lgpd', 'seguranca-lgpd', true), ('go-to-market', 'go-to-market', true),
 ('cientista-de-dados', 'cientista-de-dados', true), ('qa (engano comum)', 'qa', true), ('general-purpose', 'general-purpose', true);
select pg_temp.servico();
insert into _r select 'cod_fullwidth', pg_temp.av('inicio', 'ａｒｑ', 'cod1');
insert into _r select 'cod_newline', pg_temp.av('inicio', E'arquiteto\n', 'cod2');
insert into _r select 'cod_combinado', pg_temp.av('falha', 'arquitete' || U&'\0301', 'cod3');
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _r select 'cod_filtro_newline', time_agentes_api.atividade_execucoes(p_agente => E'arquiteto\n');
insert into _r select 'cod_filtro_qa', time_agentes_api.atividade_execucoes(p_agente => 'qa');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('_codigo_valido: recusa maiúscula, espaço, acento, dois-pontos, hífen na ponta ou dobrado, 1 e 41 caracteres, começo por '
  || 'número, só números, quebra de linha, largura cheia, acento separado, nulo e vazio; aceita 2 e 40 e os dez de hoje',
  (select string_agg(caso, ',') from _cod where time_agentes._codigo_valido(c) is distinct from esperado), null),
 ('a mesma regra no recebimento (início e falha), no filtro p_agente e na coluna agentes.codigo',
  concat_ws('/', (select string_agg(r->>'motivo', ',' order by caso) from _r where caso in ('cod_fullwidth', 'cod_newline', 'cod_combinado')),
    (select r->>'erro' from _r where caso = 'cod_filtro_newline'),
    pg_temp.mexe($q$insert into time_agentes.agentes(codigo, situacao) values ('ab-', 'pendente')$q$),
    pg_temp.mexe($q$insert into time_agentes.agentes(codigo, situacao) values ('ａｒｑ', 'pendente')$q$)),
  'formato,formato,formato/dados_invalidos/erro/erro'),
 ('p_agente no formato que não existe ("qa"): lista vazia, não erro',
  (select concat_ws('/', jsonb_array_length(r->'execucoes'), r ? 'erro') from _r where caso = 'cod_filtro_qa'), '0/f');

-- =====================================================================
-- C. _catalogo_gravar falha sem gravar (2.3, O3, governança)
-- =====================================================================
create temp table _ag1 as select pg_temp.agentes_txt() t, (select count(*) from time_agentes.catalogo_aplicacoes) n;
create temp table _falha(caso text, lista jsonb);
insert into _falha values
 ('lista vazia', '[]'), ('não é lista', '{}'), ('nula', null), ('item não objeto', pg_temp.base() || '["x"]'),
 ('código repetido', pg_temp.base() || jsonb_build_array(pg_temp.base()->0)),
 ('código fora do formato', pg_temp.novo('{"codigo": "Zz-Novo"}')), ('código número', pg_temp.novo('{"codigo": 12}')),
 ('agente registrado fora da lista', pg_temp.base() - 9),
 ('nome ausente', pg_temp.novo_sem('nome')), ('nome nulo', pg_temp.novo('{"nome": null}')), ('nome vazio', pg_temp.novo('{"nome": ""}')),
 ('apoio ausente', pg_temp.novo_sem('apoio')), ('apoio nulo', pg_temp.novo('{"apoio": null}')),
 ('nome com U+202E', pg_temp.novo(jsonb_build_object('nome', 'Agente' || U&'\202E' || 'Novo'))),
 ('nome com U+2066', pg_temp.novo(jsonb_build_object('nome', 'Agente' || U&'\2066' || 'Novo'))),
 ('apoio com U+200B', pg_temp.novo(jsonb_build_object('apoio', 'Faz' || U&'\200B' || 'testes'))),
 ('apoio com U+FEFF', pg_temp.novo(jsonb_build_object('apoio', U&'\FEFF' || 'Faz testes'))),
 ('apoio com U+00AD', pg_temp.novo(jsonb_build_object('apoio', 'Faz tes' || U&'\00AD' || 'tes'))),
 ('nome com U+2028', pg_temp.novo(jsonb_build_object('nome', 'Agente' || U&'\2028' || 'Novo'))),
 ('nome com espaço duplo', pg_temp.novo('{"nome": "Agente  Novo"}')),
 ('nome com espaço na ponta', pg_temp.novo('{"nome": " Agente Novo"}')),
 ('apoio com espaço no fim', pg_temp.novo('{"apoio": "Faz testes "}')),
 ('apoio com quebra de linha', pg_temp.novo(jsonb_build_object('apoio', E'Faz\ntestes'))),
 ('nome com tabulação', pg_temp.novo(jsonb_build_object('nome', E'Agente\tNovo'))),
 ('nome com caractere de controle U+0085', pg_temp.novo(jsonb_build_object('nome', 'Agente' || U&'\0085' || 'Novo'))),
 ('nome acima de U+FFFF', pg_temp.novo(jsonb_build_object('nome', 'Agente ' || U&'\+01F600'))),
 ('nome com 41 letras acentuadas', pg_temp.novo(jsonb_build_object('nome', repeat('á', 41)))),
 ('apoio com 61', pg_temp.novo(jsonb_build_object('apoio', repeat('a', 61)))),
 ('nome número', pg_temp.novo('{"nome": 5}')),
 ('dono com 41', pg_temp.novo(jsonb_build_object('dono', repeat('a', 41)))),
 ('dono com espaço duplo', pg_temp.novo('{"dono": "Area  Teste"}')),
 ('dono com U+202E', pg_temp.novo(jsonb_build_object('dono', 'Area' || U&'\202E' || 'Teste'))),
 ('dono com U+200B', pg_temp.novo(jsonb_build_object('dono', 'Area' || U&'\200B' || 'Teste'))),
 ('dono vazio', pg_temp.novo('{"dono": ""}')), ('dono número', pg_temp.novo('{"dono": 5}')),
 ('versão 1.2', pg_temp.novo('{"versao": "1.2"}')), ('versão v1.2.3', pg_temp.novo('{"versao": "v1.2.3"}')),
 ('versão 1.2.3.4', pg_temp.novo('{"versao": "1.2.3.4"}')), ('versão texto', pg_temp.novo('{"versao": "texto"}')),
 ('versão número', pg_temp.novo('{"versao": 1}')),
 ('ciclo ausente', pg_temp.novo_sem('ciclo')), ('ciclo pendente', pg_temp.novo('{"ciclo": "pendente"}')),
 ('ciclo ativo', pg_temp.novo('{"ciclo": "ativo"}')), ('ciclo outro', pg_temp.novo('{"ciclo": "inativo"}')),
 ('ciclo nulo', pg_temp.novo('{"ciclo": null}')),
 ('campo antigo ativo', pg_temp.novo('{"ativo": true}')), ('campo desconhecido', pg_temp.novo('{"cor": "azul"}')),
 ('sem a chave dono', pg_temp.novo_sem('dono')), ('sem a chave versao', pg_temp.novo_sem('versao')),
 ('sem a chave fator', pg_temp.novo_sem('fator')),
 ('fator 0', pg_temp.novo('{"fator": 0}')), ('fator negativo', pg_temp.novo('{"fator": -1}')),
 ('fator 1000.01', pg_temp.novo('{"fator": 1000.01}')), ('fator com 3 casas', pg_temp.novo('{"fator": 1.234}')),
 ('fator texto', pg_temp.novo('{"fator": "22"}')),
 ('código válido mas um item quebrado no meio', pg_temp.troca(pg_temp.novo(), 3, '{"nome": "Go  to market"}'));
create temp table _falha_res as select caso, pg_temp.tenta(lista) res from _falha;
create temp table _passa(caso text, lista jsonb);
insert into _passa values
 ('item novo válido (controle)', pg_temp.novo()), ('fator 1000', pg_temp.novo('{"fator": 1000}')),
 ('fator 0.01', pg_temp.novo('{"fator": 0.01}')), ('fator 1.5', pg_temp.novo('{"fator": 1.5}')),
 ('nome com 40 letras acentuadas', pg_temp.novo(jsonb_build_object('nome', repeat('á', 40)))),
 ('apoio com 60', pg_temp.novo(jsonb_build_object('apoio', repeat('a', 60)))),
 ('nome com <b> e &', pg_temp.novo('{"nome": "<b>Agente</b> & Cia"}')),
 ('dono e versão preenchidos', pg_temp.novo('{"dono": "Produto", "versao": "1.4.0"}')),
 ('ciclo aposentado', pg_temp.novo('{"ciclo": "aposentado"}')), ('ciclo aprovado', pg_temp.novo('{"ciclo": "aprovado"}'));
insert into _chk(teste, obtido, esperado) values
 ('_catalogo_gravar falha em todos os casos de 2.3, O3 e governança',
  (select string_agg(caso, ', ') from _falha_res where res <> 'erro'), null),
 ('falhas não gravam nada: tabela e registro de aplicações iguais',
  concat_ws('/', pg_temp.agentes_txt() = (select t from _ag1), (select count(*) from time_agentes.catalogo_aplicacoes) = (select n from _ag1)),
  't/t'),
 ('casos válidos passam (40 acentuadas conta caracteres, não bytes; fator 1000 e 0.01; HTML não é barrado)',
  (select string_agg(caso, ', ') from _passa where pg_temp.um(format('select time_agentes._catalogo_gravar(%L::jsonb)::text', lista)) = 'erro'),
  null);

-- regra da tabela num insert direto (mesmos casos)
create function pg_temp.ins_ag(p_codigo text, p_sit text, p_nome text, p_apoio text, p_ordem int, p_fator numeric, p_dono text, p_versao text)
returns text language sql volatile as $$
  select pg_temp.mexe(format('insert into time_agentes.agentes(codigo, situacao, nome, apoio, ordem, fator, dono, versao) '
                             || 'values (%L, %L, %L, %L, %L, %L, %L, %L)', p_codigo, p_sit, p_nome, p_apoio, p_ordem, p_fator, p_dono, p_versao))
$$;
create temp table _ins(caso text, res text, esperado text);
insert into _ins values
 ('válido (controle)', pg_temp.ins_ag('zz-ins', 'piloto', 'Agente', 'Apoio', 50, 2, 'Produto', '1.0.0'), '1'),
 ('nome 40 acentuadas', pg_temp.ins_ag('zz-ins', 'piloto', repeat('é', 40), 'Apoio', 50, null, null, null), '1'),
 ('pendente vazio (controle)', pg_temp.ins_ag('zz-ins', 'pendente', null, null, null, null, null, null), '1'),
 ('nome U+202E', pg_temp.ins_ag('zz-ins', 'piloto', 'Agen' || U&'\202E' || 'te', 'Apoio', 50, null, null, null), 'erro'),
 ('apoio U+200B', pg_temp.ins_ag('zz-ins', 'piloto', 'Agente', 'Apo' || U&'\200B' || 'io', 50, null, null, null), 'erro'),
 ('nome espaço duplo', pg_temp.ins_ag('zz-ins', 'piloto', 'Agen  te', 'Apoio', 50, null, null, null), 'erro'),
 ('nome espaço na ponta', pg_temp.ins_ag('zz-ins', 'piloto', 'Agente ', 'Apoio', 50, null, null, null), 'erro'),
 ('apoio quebra de linha', pg_temp.ins_ag('zz-ins', 'piloto', 'Agente', E'Apo\nio', 50, null, null, null), 'erro'),
 ('nome acima de U+FFFF', pg_temp.ins_ag('zz-ins', 'piloto', 'Agente ' || U&'\+01F600', 'Apoio', 50, null, null, null), 'erro'),
 ('nome 41 acentuadas', pg_temp.ins_ag('zz-ins', 'piloto', repeat('é', 41), 'Apoio', 50, null, null, null), 'erro'),
 ('dono 41', pg_temp.ins_ag('zz-ins', 'piloto', 'Agente', 'Apoio', 50, null, repeat('a', 41), null), 'erro'),
 ('dono espaço duplo', pg_temp.ins_ag('zz-ins', 'piloto', 'Agente', 'Apoio', 50, null, 'Area  X', null), 'erro'),
 ('dono U+202E', pg_temp.ins_ag('zz-ins', 'piloto', 'Agente', 'Apoio', 50, null, 'Area' || U&'\202E', null), 'erro'),
 ('dono U+200B', pg_temp.ins_ag('zz-ins', 'piloto', 'Agente', 'Apoio', 50, null, U&'\200B' || 'Area', null), 'erro'),
 ('versão 1.2', pg_temp.ins_ag('zz-ins', 'piloto', 'Agente', 'Apoio', 50, null, null, '1.2'), 'erro'),
 ('versão v1.2.3', pg_temp.ins_ag('zz-ins', 'piloto', 'Agente', 'Apoio', 50, null, null, 'v1.2.3'), 'erro'),
 ('versão 1.2.3.4', pg_temp.ins_ag('zz-ins', 'piloto', 'Agente', 'Apoio', 50, null, null, '1.2.3.4'), 'erro'),
 ('versão texto', pg_temp.ins_ag('zz-ins', 'piloto', 'Agente', 'Apoio', 50, null, null, 'texto'), 'erro'),
 ('situação ativo', pg_temp.ins_ag('zz-ins', 'ativo', 'Agente', 'Apoio', 50, null, null, null), 'erro'),
 ('situação inativo', pg_temp.ins_ag('zz-ins', 'inativo', 'Agente', 'Apoio', 50, null, null, null), 'erro'),
 ('pendente com dono', pg_temp.ins_ag('zz-ins', 'pendente', null, null, null, null, 'Produto', null), 'erro'),
 ('pendente com versão', pg_temp.ins_ag('zz-ins', 'pendente', null, null, null, null, null, '1.0.0'), 'erro'),
 ('pendente com nome', pg_temp.ins_ag('zz-ins', 'pendente', 'Agente', null, null, null, null, null), 'erro'),
 ('pendente com fator', pg_temp.ins_ag('zz-ins', 'pendente', null, null, null, 5, null, null), 'erro'),
 ('aprovado sem nome', pg_temp.ins_ag('zz-ins', 'aprovado', null, 'Apoio', 50, null, null, null), 'erro'),
 ('aprovado sem ordem', pg_temp.ins_ag('zz-ins', 'aprovado', 'Agente', 'Apoio', null, null, null, null), 'erro'),
 ('fator 0', pg_temp.ins_ag('zz-ins', 'piloto', 'Agente', 'Apoio', 50, 0, null, null), 'erro'),
 ('fator 1.234', pg_temp.ins_ag('zz-ins', 'piloto', 'Agente', 'Apoio', 50, 1.234, null, null), 'erro'),
 ('fator 1000.5', pg_temp.ins_ag('zz-ins', 'piloto', 'Agente', 'Apoio', 50, 1000.5, null, null), 'erro'),
 ('código fora do formato', pg_temp.ins_ag('Zz-Ins', 'pendente', null, null, null, null, null, null), 'erro');
insert into _chk(teste, obtido, esperado) values
 ('regra da tabela recusa os mesmos casos num insert direto (e pendente com dono, versão, nome ou fator)',
  (select string_agg(caso || '=' || res, ', ') from _ins where res is distinct from esperado), null);

-- =====================================================================
-- D. Governança, piloto e aposentado na vitrine, O2 (nada vaza)
-- =====================================================================
select pg_temp.limpa();
-- arquiteto ganha dono e versão inconfundíveis; um piloto e um aposentado novos
create temp table _l1 as select pg_temp.troca(pg_temp.base(), 4, '{"dono": "ZZ Dono Teste", "versao": "9.87.65"}')
  || jsonb_build_array(
       pg_temp.item('{"dono": "ZZ Area Piloto", "versao": "8.76.54", "fator": 10}'),
       '{"codigo": "zz-inativo-teste", "nome": "Agente Fora", "apoio": "Saiu das telas", "fator": null, "ciclo": "aposentado",
         "dono": "ZZ Area Inativa", "versao": "7.65.43"}'::jsonb) l;
select time_agentes._catalogo_gravar((select l from _l1));
insert into _chk(teste, obtido, esperado) values
 ('_catalogo_gravar grava ciclo em situacao, dono e versão como vieram (null passa), ordem = posição',
  (select string_agg(concat_ws(':', ordem, codigo, situacao, coalesce(dono, '-'), coalesce(versao, '-')), ',' order by ordem)
     from time_agentes.agentes where codigo in ('arquiteto', 'devops', 'zz-novo-teste', 'zz-inativo-teste')),
  '4:arquiteto:aprovado:ZZ Dono Teste:9.87.65,10:devops:aprovado:-:-,11:zz-novo-teste:piloto:ZZ Area Piloto:8.76.54,'
  || '12:zz-inativo-teste:aposentado:ZZ Area Inativa:7.65.43');

-- cada um (piloto, aposentado e um pendente) com uma rodando, uma de hoje e uma dos 30 dias
select pg_temp.ex('zz-novo-teste', 'rodando', now(), null, 'n1');
select pg_temp.ex('zz-novo-teste', 'ok', now(), 0, 'n2');
select pg_temp.ex('zz-novo-teste', 'ok', now() - interval '10 days', 60, 'n3');
select pg_temp.ex('zz-inativo-teste', 'rodando', now(), null, 'i1');
select pg_temp.ex('zz-inativo-teste', 'ok', now(), 0, 'i2');
select pg_temp.ex('zz-inativo-teste', 'ok', now() - interval '10 days', 60, 'i3');
select pg_temp.servico();
insert into _r select 'pend_cria', pg_temp.av('inicio', 'zz-pendente-teste', 'p1');
select pg_temp.dono();
select pg_temp.ex('zz-pendente-teste', 'ok', now(), 0, 'p2');
select pg_temp.ex('zz-pendente-teste', 'ok', now() - interval '10 days', 60, 'p3');
select pg_temp.ex('arquiteto', 'ok', now() - interval '2 days', 60, 'a1');
-- foto com tudo isso (corte no futuro: as chamadas em tempo real ficam paradas)
select pg_temp.sem_foto();
select time_agentes._foto_avancar(date_trunc('hour', now()) + interval '1 day');
update time_agentes.atividade_config set vitrine_ligada = true;
select pg_temp.anon();
insert into _r select 'vit_ligada', time_agentes_api.vitrine();
select pg_temp.dono();
update time_agentes.atividade_config set vitrine_ligada = false;
select pg_temp.anon();
insert into _r select 'vit_desligada', time_agentes_api.vitrine();
select pg_temp.dono();
update time_agentes.atividade_config set vitrine_ligada = true;

insert into _chk(teste, obtido, esperado) values
 ('pendente criado pelo início: aceito, linha pendente só com o código',
  concat_ws('/', (select r->>'resultado' from _r where caso = 'pend_cria'),
    (select concat_ws(':', situacao, nome is null and apoio is null and ordem is null and fator is null and dono is null and versao is null)
       from time_agentes.agentes where codigo = 'zz-pendente-teste')), 'aceito/pendente:t'),
 ('O2: o código pendente e o aposentado não aparecem no texto da vitrine, ligada e desligada',
  (select string_agg(caso, ',' order by caso) from _r where caso like 'vit\_%' escape '\'
      and r::text ~ 'zz-pendente-teste|zz-inativo-teste'), null),
 ('governança: dono, versão e ciclo não aparecem no texto da vitrine, ligada e desligada (nem as palavras)',
  (select string_agg(caso, ',' order by caso) from _r where caso like 'vit\_%' escape '\'
      and r::text ~* 'ZZ Dono Teste|9\.87\.65|ZZ Area|8\.76\.54|7\.65\.43|dono|versao|ciclo|piloto|aprovado|aposentado'), null),
 ('catalogo: só ativos (o piloto entra, o aposentado não), na ordem, cada item com exatamente codigo, nome e apoio',
  (select concat_ws('/', (select string_agg(c->>'codigo', ',') from jsonb_array_elements(r->'catalogo') c),
     (select string_agg(distinct (select string_agg(k, ',' order by k) from jsonb_object_keys(c) k), '|')
        from jsonb_array_elements(r->'catalogo') c)) from _r where caso = 'vit_ligada'),
  'product-owner,cientista-de-dados,go-to-market,arquiteto,ux-ui,dev-backend,dev-frontend,qa-revisor,seguranca-lgpd,devops,zz-novo-teste'
  || '/apoio,codigo,nome'),
 ('catalogo vem também com a atividade desligada, igual; atividade não vem',
  (select concat_ws('/', d.r->'catalogo' = l.r->'catalogo', d.r ? 'atividade') from _r d, _r l
    where d.caso = 'vit_desligada' and l.caso = 'vit_ligada'), 't/f'),
 ('vitrine: chaves exatas do topo e da atividade, e do periodo_30d',
  (select concat_ws('/', (select string_agg(k, ',' order by k) from jsonb_object_keys(r) k),
                         (select string_agg(k, ',' order by k) from jsonb_object_keys(r->'atividade') k),
                         (select string_agg(k, ',' order by k) from jsonb_object_keys(r->'atividade'->'periodo_30d') k))
     from _r where caso = 'vit_ligada'),
  'atividade,catalogo,projetos/agora,hoje,ordem_30d,outros,periodo_30d/'
  || 'com_duracao,duracao_seg,estimativa_seg,execucoes,falhou,interrompido,ok,sem_fator,sem_sinal'),
 ('piloto aparece igual ao aprovado em agora e hoje; pendente e aposentado não',
  (select concat_ws('/', (select string_agg(a->>'agente' || ':' || (a->>'rodando'), ',') from jsonb_array_elements(r->'atividade'->'agora') a),
                         (select string_agg(a->>'agente' || ':' || (a->>'execucoes'), ',') from jsonb_array_elements(r->'atividade'->'hoje') a))
     from _r where caso = 'vit_ligada'), 'zz-novo-teste:1/zz-novo-teste:2'),
 ('outros: só rodando e execucoes, com a soma do pendente e do aposentado',
  (select concat_ws('/', (select string_agg(k, ',' order by k) from jsonb_object_keys(r->'atividade'->'outros') k),
                         r->'atividade'->'outros'->>'rodando', r->'atividade'->'outros'->>'execucoes')
     from _r where caso = 'vit_ligada'), 'execucoes,rodando/2/4'),
 ('periodo_30d (da foto) soma todos: piloto, aposentado, pendente e o arquiteto',
  (select r->'atividade'->'periodo_30d'->>'execucoes' from _r where caso = 'vit_ligada'), '10'),
 ('ordem_30d: permutação do catalogo, sem pendente nem aposentado',
  (select concat_ws('/', (select string_agg(x, ',' order by x) from jsonb_array_elements_text(r->'atividade'->'ordem_30d') x)
                         = (select string_agg(c->>'codigo', ',' order by c->>'codigo') from jsonb_array_elements(r->'catalogo') c),
                         jsonb_array_length(r->'atividade'->'ordem_30d'))
     from _r where caso = 'vit_ligada'), 't/11'),
 ('a foto guarda a ordem completa (inclusive pendente e aposentado), só na tabela fechada',
  (select concat_ws('/', ordem_30d ? 'zz-pendente-teste', ordem_30d ? 'zz-inativo-teste') from time_agentes.vitrine_foto), 't/t');

-- desativar o piloto SEM avançar a foto: some da ordem na leitura seguinte, vai para outros
create temp table _foto_d as select pg_temp.foto_txt() t;
select time_agentes._catalogo_gravar(pg_temp.troca((select l from _l1), 11, '{"ciclo": "aposentado"}'));
select pg_temp.anon();
insert into _r select 'vit_desativado', time_agentes_api.vitrine();
select pg_temp.dono();
select pg_temp.servico();
insert into _r select 'aposentado_aceito', pg_temp.av('inicio', 'zz-inativo-teste', 'i4');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('desativado depois da foto: some de catalogo, agora, hoje e ordem_30d na hora; vai para outros; periodo_30d igual (foto)',
  (select concat_ws('/', r::text ~ 'zz-novo-teste', jsonb_array_length(r->'atividade'->'ordem_30d'),
                    r->'atividade'->'outros'->>'rodando', r->'atividade'->'outros'->>'execucoes',
                    r->'atividade'->'periodo_30d' = (select v.r->'atividade'->'periodo_30d' from _r v where v.caso = 'vit_ligada'),
                    pg_temp.foto_txt() = (select t from _foto_d))
     from _r where caso = 'vit_desativado'), 'f/10/3/6/t/t'),
 ('aposentado continua aceito no recebimento (sem alerta)', (select r->>'resultado' from _r where caso = 'aposentado_aceito'), 'aceito');

-- trocas de situação por nova aplicação, sempre mantendo as execuções
create temp table _trocas(passo int, sit text, n bigint);
select time_agentes._catalogo_gravar(pg_temp.troca((select l from _l1), 11, '{"ciclo": "piloto"}'));
insert into _trocas select 1, situacao, (select count(*) from time_agentes.execucoes where agente = 'zz-novo-teste') from time_agentes.agentes where codigo = 'zz-novo-teste';
select time_agentes._catalogo_gravar(pg_temp.troca((select l from _l1), 11, '{"ciclo": "aprovado"}'));
insert into _trocas select 2, situacao, (select count(*) from time_agentes.execucoes where agente = 'zz-novo-teste') from time_agentes.agentes where codigo = 'zz-novo-teste';
select time_agentes._catalogo_gravar(pg_temp.troca((select l from _l1), 11, '{"ciclo": "aposentado"}'));
insert into _trocas select 3, situacao, (select count(*) from time_agentes.execucoes where agente = 'zz-novo-teste') from time_agentes.agentes where codigo = 'zz-novo-teste';
select time_agentes._catalogo_gravar(pg_temp.troca((select l from _l1), 11, '{"ciclo": "piloto"}'));
insert into _trocas select 4, situacao, (select count(*) from time_agentes.execucoes where agente = 'zz-novo-teste') from time_agentes.agentes where codigo = 'zz-novo-teste';
insert into _chk(teste, obtido, esperado) values
 ('trocas piloto -> aprovado -> aposentado -> piloto, sempre com as 3 execuções',
  (select string_agg(sit || ':' || n, ',' order by passo) from _trocas), 'piloto:3,aprovado:3,aposentado:3,piloto:3');

-- =====================================================================
-- E. Estimativa no banco = conta da tela (app.js: duração ok × fator)
-- =====================================================================
select pg_temp.limpa();
select time_agentes._catalogo_gravar(pg_temp.base() || jsonb_build_array(
  pg_temp.item('{"fator": 1.5, "ciclo": "piloto"}'),
  '{"codigo": "zz-inativo-teste", "nome": "Agente Fora", "apoio": "Saiu das telas", "fator": 2.5, "ciclo": "aposentado",
    "dono": null, "versao": null}'::jsonb,
  '{"codigo": "zz-sem-fator", "nome": "Sem Fator", "apoio": "Ainda sem análise", "fator": null, "ciclo": "aprovado",
    "dono": null, "versao": null}'::jsonb));
-- só os dez de hoje primeiro: a conta tem de ser a mesma do app.js
select pg_temp.ex('product-owner', 'ok', now() - interval '1 day', 100, 'e1');
select pg_temp.ex('product-owner', 'ok', now() - interval '1 day', 107, 'e2');
select pg_temp.ex('product-owner', 'rodando', now(), null, 'e3');
select pg_temp.ex('cientista-de-dados', 'ok', now() - interval '1 day', 50, 'e4');
select pg_temp.ex('arquiteto', 'ok', now() - interval '1 day', 77, 'e5');
select pg_temp.ex('arquiteto', 'falhou', now() - interval '1 day', 30, 'e6');
select pg_temp.ex('devops', 'ok', now() - interval '2 days', 1001, 'e7');
select pg_temp.ex('ux-ui', 'interrompido', now() - interval '1 day', 40, 'e8');
select pg_temp.ex('qa-revisor', 'ok', now() - interval '40 days', 500, 'e9');   -- fora dos 30 dias
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _r select 'res_dez', time_agentes_api.atividade_resumo(30);
select pg_temp.dono();
create temp table _app(codigo text, fator numeric);
insert into _app values ('product-owner', 22), ('cientista-de-dados', null), ('go-to-market', 115), ('arquiteto', 63), ('ux-ui', 80),
  ('dev-backend', 36), ('dev-frontend', 52), ('qa-revisor', 31), ('seguranca-lgpd', 60), ('devops', 75);
insert into _chk(teste, obtido, esperado) values
 ('prova de que a conta não mudou: estimativa.segundos = soma de duracao_ok_seg × fatores do app.js',
  (select concat_ws('/', r->'estimativa'->>'segundos',
     (select sum((a->>'duracao_ok_seg')::numeric * p.fator)::bigint from jsonb_array_elements(r->'agentes') a join _app p on p.codigo = a->>'agente'))
     from _r where caso = 'res_dez'),
  (select concat_ws('/', round(207 * 22 + 77 * 63 + 1001 * 75)::bigint, round(207 * 22 + 77 * 63 + 1001 * 75)::bigint))),
 ('estimativa_seg por agente = duração ok × fator do app.js; nula sem fator; duracao_ok_seg continua',
  (select string_agg(concat_ws(':', a->>'agente', a->>'duracao_ok_seg', coalesce(a->>'estimativa_seg', 'nulo'),
                               coalesce(round((a->>'duracao_ok_seg')::numeric * p.fator)::text, 'nulo')), ',' order by a->>'agente')
     from _r, jsonb_array_elements(r->'agentes') a join _app p on p.codigo = a->>'agente' where caso = 'res_dez'),
  'arquiteto:77:4851:4851,cientista-de-dados:50:nulo:nulo,devops:1001:75075:75075,product-owner:207:4554:4554,ux-ui:0:0:0');

-- frações, papéis sem fator e pendentes
insert into time_agentes.agentes(codigo, situacao, criado_em) values
 ('zz-a-pend', 'pendente', now() - interval '2 hours'), ('zz-b-pend', 'pendente', now() - interval '1 hour'),
 ('zz-c-pend', 'pendente', now() - interval '3 hours');
select pg_temp.ex('zz-novo-teste', 'ok', now() - interval '1 day', 33, 'f1');      -- 33 × 1,5 = 49,5
select pg_temp.ex('zz-inativo-teste', 'ok', now() - interval '1 day', 1, 'f2');    -- 1 × 2,5 = 2,5
select pg_temp.ex('zz-sem-fator', 'ok', now() - interval '1 day', 10, 'f3');
select pg_temp.ex('zz-b-pend', 'ok', now() - interval '1 day', 10, 'f4');
select pg_temp.ex('zz-a-pend', 'ok', now() - interval '1 day', 10, 'f5');
select pg_temp.ex('zz-c-pend', 'falhou', now() - interval '1 day', 10, 'f6');      -- sem ok: fora de sem_fator
insert into time_agentes.execucoes_mensal(mes, agente, situacao, quantidade, duracao_total_s)
values (date_trunc('month', now() - interval '200 days')::date, 'zz-a-pend', 'ok', 2, 20);
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _r select 'res_gestor', time_agentes_api.atividade_resumo(30);
insert into _r select 'exec_p1', time_agentes_api.atividade_execucoes(p_limite => 2);
insert into _r select 'exec_p2', time_agentes_api.atividade_execucoes(p_limite => 2,
  p_cursor => (select r->>'proximo' from _r where caso = 'exec_p1'));
insert into _r select 'exec_pend', time_agentes_api.atividade_execucoes(p_agente => 'zz-a-pend');
insert into _r select 'exec_apelido', time_agentes_api.atividade_execucoes(p_apelido => 'ZZCat');
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'res_adm', time_agentes_api.atividade_resumo(30);
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('estimativa_seg arredonda cada parcela; estimativa.segundos soma sem arredondar e arredonda uma vez',
  (select concat_ws('/',
     (select string_agg(a->>'agente' || ':' || coalesce(a->>'estimativa_seg', 'nulo'), ',' order by a->>'agente')
        from jsonb_array_elements(r->'agentes') a where a->>'agente' in ('zz-novo-teste', 'zz-inativo-teste', 'zz-sem-fator', 'zz-a-pend')),
     r->'estimativa'->>'segundos') from _r where caso = 'res_gestor'),
  'zz-a-pend:nulo,zz-inativo-teste:3,zz-novo-teste:50,zz-sem-fator:nulo/' || (207 * 22 + 77 * 63 + 1001 * 75 + 52)::text),
 ('estimativa.sem_fator: cadastrados na ordem do fluxo, depois pendentes por código; sem quem não tem duração ok',
  (select string_agg(x, ',' order by o) from _r, jsonb_array_elements_text(r->'estimativa'->'sem_fator') with ordinality s(x, o)
    where caso = 'res_gestor'), 'cientista-de-dados,zz-sem-fator,zz-a-pend,zz-b-pend'),
 ('catalogo da gestão: piloto, aprovado e aposentado na ordem, com fator, ativo coerente com ciclo, dono e versao; sem pendente',
  (select concat_ws('/', jsonb_array_length(r->'catalogo'),
     (select string_agg(distinct (select string_agg(k, ',' order by k) from jsonb_object_keys(c) k), '|') from jsonb_array_elements(r->'catalogo') c),
     (select string_agg(concat_ws(':', c->>'codigo', coalesce(c->>'fator', '-'), c->>'ativo', c->>'ciclo'), ',')
        from jsonb_array_elements(r->'catalogo') c where (c->>'codigo') like 'zz-%' or c->>'codigo' = 'devops'),
     r->'catalogo' @> '[{"codigo": "zz-a-pend"}]') from _r where caso = 'res_gestor'),
  '13/apoio,ativo,ciclo,codigo,dono,fator,nome,versao/devops:75:true:aprovado,zz-novo-teste:1.5:true:piloto,'
  || 'zz-inativo-teste:2.5:false:aposentado,zz-sem-fator:-:true:aprovado/f'),
 ('pendentes: do mais novo ao mais antigo, apareceu_em em ISO de São Paulo, execuções somando o total mensal, sem pessoa',
  (select concat_ws('/', (select string_agg(p->>'agente' || ':' || (p->>'execucoes'), ',' order by o)
                            from jsonb_array_elements(r->'pendentes') with ordinality x(p, o)),
     (select bool_and(p->>'apareceu_em' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+-03:00$') from jsonb_array_elements(r->'pendentes') p),
     (select string_agg(distinct k, ',' order by k) from jsonb_array_elements(r->'pendentes') p, jsonb_object_keys(p) k))
     from _r where caso = 'res_gestor'),
  'zz-b-pend:1,zz-a-pend:3,zz-c-pend:1/t/agente,apareceu_em,execucoes'),
 ('resposta igual para o gestor da ferramenta e para o administrador do painel',
  (select (g.r = a.r)::text from _r g, _r a where g.caso = 'res_gestor' and a.caso = 'res_adm'), 'true'),
 ('atividade_execucoes: catalogo (igual ao do resumo) só na primeira página, com e sem apelido',
  concat_ws('/', (select (r->'catalogo' = (select r->'catalogo' from _r where caso = 'res_gestor'))::text from _r where caso = 'exec_p1'),
                 (select (r ? 'catalogo')::text from _r where caso = 'exec_apelido'),
                 (select (r ? 'catalogo')::text from _r where caso = 'exec_p2')), 'true/true/false'),
 ('atividade_execucoes: filtro por código pendente funciona (formato, não lista)',
  (select string_agg(distinct e->>'agente', ',') from _r, jsonb_array_elements(r->'execucoes') e where caso = 'exec_pend'), 'zz-a-pend');

-- meus_projetos: atividade_alerta com pendente (e sem nenhum outro alerta)
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _r select 'meus_com_pend', time_agentes_api.meus_projetos();
select pg_temp.dono();
delete from time_agentes.execucoes where agente like 'zz-%-pend';
delete from time_agentes.execucoes_mensal where agente like 'zz-%-pend';
delete from time_agentes.agentes where situacao = 'pendente';
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _r select 'meus_sem_pend', time_agentes_api.meus_projetos();
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('meus_projetos: atividade_alerta verdadeiro com pendente, falso sem (sem limite estourado, aviso recente)',
  concat_ws('/', (select r->>'atividade_alerta' from _r where caso = 'meus_com_pend'),
                 (select r->>'atividade_alerta' from _r where caso = 'meus_sem_pend')), 'true/false');

-- =====================================================================
-- F. Recebimento: pendente, limite de 5, descarte, guarda
-- =====================================================================
select pg_temp.limpa();
select pg_temp.servico();
insert into _r select 'r_qa', pg_temp.av('inicio', 'qa', 'r1', 'ZZRecA', 'o1');
insert into _r select 'r_gp', pg_temp.av('inicio', 'general-purpose', 'r2', 'ZZRecA', 'o1');
insert into _r select 'r_fim_desc', pg_temp.av('fim', 'zz-fim-desconhecido', 'r3', 'ZZRecA', 'o1');
insert into _r select 'r_falha_desc', pg_temp.av('falha', 'zz-falha-desconhecido', 'r4', 'ZZRecA', 'o1');
insert into _r select 'r_p3', pg_temp.av('inicio', 'zz-p3', 'r5', 'ZZRecB', 'o2');
insert into _r select 'r_p4', pg_temp.av('inicio', 'zz-p4', 'r6', 'ZZRecB', 'o2');
insert into _r select 'r_p5', pg_temp.av('inicio', 'zz-p5', 'r7', 'ZZRecB', 'o2');
insert into _r select 'r_p3_de_novo', pg_temp.av('inicio', 'zz-p3', 'r8', 'ZZRecC', 'o3');
insert into _r select 'r_p6', pg_temp.av('inicio', 'zz-p6', 'r9', 'ZZRecC', 'o3');
insert into _r select 'r_p7', pg_temp.av('inicio', 'zz-p7', 'r10', 'ZZRecC', 'o3');
insert into _r select 'r_aposentado', pg_temp.av('inicio', 'zz-inativo-teste', 'r11', 'ZZRecC', 'o3');
insert into _r select 'r_fim_p3', pg_temp.av('fim', 'zz-p3', 'r5', 'ZZRecB', 'o2');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('"qa" e "general-purpose" (no formato) são aceitos como pendente',
  concat_ws('/', (select r->>'resultado' from _r where caso = 'r_qa'), (select r->>'resultado' from _r where caso = 'r_gp'),
    (select string_agg(codigo || ':' || situacao, ',' order by codigo) from time_agentes.agentes where codigo in ('qa', 'general-purpose'))),
  'aceito/aceito/general-purpose:pendente,qa:pendente'),
 ('fim e falha de código desconhecido: ignorado, nunca criam pendente',
  concat_ws('/', (select r->>'resultado' from _r where caso = 'r_fim_desc'), (select r->>'resultado' from _r where caso = 'r_falha_desc'),
    (select count(*) from time_agentes.agentes where codigo like 'zz-%desconhecido')), 'ignorado/ignorado/0'),
 ('até 5 pendentes; início de pendente que já existe não conta como novo; fim dele fecha normalmente',
  concat_ws('/', (select string_agg(r->>'resultado', ',' order by caso) from _r where caso in ('r_p3', 'r_p4', 'r_p5', 'r_p3_de_novo', 'r_fim_p3')),
    (select count(*) from time_agentes.agentes where situacao = 'pendente')), 'aceito,aceito,aceito,aceito,aceito/5'),
 ('o sexto código é recusado por limite, nada gravado, e soma em estouro:pendente',
  concat_ws('/', (select string_agg(r::text, ',' order by caso) from _r where caso in ('r_p6', 'r_p7')),
    (select count(*) from time_agentes.agentes where codigo in ('zz-p6', 'zz-p7')),
    (select count(*) from time_agentes.execucoes where agente in ('zz-p6', 'zz-p7')),
    (select sum(quantidade) from time_agentes.contadores where chave = 'estouro:pendente')),
  '{"motivo": "limite", "resultado": "recusado"},{"motivo": "limite", "resultado": "recusado"}/0/0/2'),
 ('aposentado continua aceito com 5 pendentes (está no catálogo)', (select r->>'resultado' from _r where caso = 'r_aposentado'), 'aceito'),
 ('regra de contadores.chave aceita estouro:pendente e recusa outro tipo',
  concat_ws('/', pg_temp.mexe($q$insert into time_agentes.contadores(chave, janela, quantidade) values ('estouro:pendente', '2026-01-01', 1)$q$),
                 pg_temp.mexe($q$insert into time_agentes.contadores(chave, janela, quantidade) values ('estouro:outro', '2026-01-01', 1)$q$)),
  '1/erro');

select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _r select 'res_limite', time_agentes_api.atividade_resumo(30);
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('alertas.limite traz o tipo pendente (quantas vezes, sem o código recusado)',
  (select concat_ws('/', (select l->>'vezes' from jsonb_array_elements(r->'alertas'->'limite') l where l->>'tipo' = 'pendente'),
                         (r->'alertas')::text ~ 'zz-p6|zz-p7', jsonb_array_length(r->'pendentes'))
     from _r where caso = 'res_limite'), '2/f/5');

-- descarte
insert into time_agentes.execucoes_mensal(mes, agente, situacao, quantidade, duracao_total_s)
values (date_trunc('month', now() - interval '200 days')::date, 'qa', 'ok', 4, 40);
create temp table _antes_desc as select (select count(*) from time_agentes.execucoes where agente = 'arquiteto') arq,
  (select count(*) from time_agentes.execucoes where agente = 'zz-inativo-teste') ina;
select pg_temp.ex('arquiteto', 'ok', now() - interval '1 day', 60, 'd1');
create temp table _desc as select
  time_agentes._pendente_descartar('qa') qa, time_agentes._pendente_descartar('arquiteto') arq,
  time_agentes._pendente_descartar('zz-inativo-teste') ina, time_agentes._pendente_descartar('nao-existe') nao,
  time_agentes._pendente_descartar(null) nulo;
select pg_temp.servico();
insert into _r select 'r_p6_depois', pg_temp.av('inicio', 'zz-p6', 'r12', 'ZZRecD', 'o4');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('_pendente_descartar: só age em pendente (true) e apaga detalhe e total mensal; ativo, aposentado, inexistente e nulo: false',
  (select concat_ws('/', qa, arq, ina, nao, coalesce(nulo::text, 'nulo'),
     (select count(*) from time_agentes.execucoes where agente = 'qa'), (select count(*) from time_agentes.execucoes_mensal where agente = 'qa'),
     (select count(*) from time_agentes.agentes where codigo = 'qa')) from _desc), 't/f/f/f/false/0/0/0'),
 ('descarte de ativo ou aposentado não apaga nada; o lugar liberado aceita outro código',
  concat_ws('/', (select count(*) from time_agentes.execucoes where agente = 'arquiteto') = (select arq + 1 from _antes_desc),
    (select count(*) from time_agentes.execucoes where agente = 'zz-inativo-teste') = (select ina from _antes_desc),
    (select r->>'resultado' from _r where caso = 'r_p6_depois')), 't/t/aceito'),
 ('chave estrangeira: execução de código que não está na tabela é recusada (descarte no meio de um início desfaz o aviso)',
  pg_temp.mexe($q$insert into time_agentes.execucoes(agente, projeto, apelido, versao_plugin, sessao, execucao)
                  values ('zz-sumiu', '(outro)', 'ZZ', '1.4.0', md5('x'), md5('y'))$q$), 'erro');

-- pendente incluído na lista vira ativo e mantém as execuções (e a data em que apareceu)
create temp table _p4 as select (select count(*) from time_agentes.execucoes where agente = 'zz-p4') n,
  (select criado_em from time_agentes.agentes where codigo = 'zz-p4') c;
select time_agentes._catalogo_gravar(pg_temp.base() || jsonb_build_array(pg_temp.item(),
  '{"codigo": "zz-inativo-teste", "nome": "Agente Fora", "apoio": "Saiu das telas", "fator": null, "ciclo": "aposentado", "dono": null, "versao": null}'::jsonb,
  '{"codigo": "zz-sem-fator", "nome": "Sem Fator", "apoio": "Ainda sem análise", "fator": null, "ciclo": "aprovado", "dono": null, "versao": null}'::jsonb,
  '{"codigo": "zz-p4", "nome": "Agente Quatro", "apoio": "Era pendente", "fator": 5, "ciclo": "aprovado", "dono": null, "versao": null}'::jsonb));
insert into _chk(teste, obtido, esperado) values
 ('pendente incluído na lista vira a situação do ciclo, com as execuções e a data em que apareceu; os outros continuam pendentes',
  (select concat_ws('/', a.situacao, a.ordem, (select count(*) from time_agentes.execucoes where agente = 'zz-p4') = p.n and p.n > 0, a.criado_em = p.c,
     (select count(*) from time_agentes.agentes where situacao = 'pendente'))
     from time_agentes.agentes a, _p4 p where a.codigo = 'zz-p4'), 'aprovado/14/t/t/4');

-- guarda: apaga pendente sem execução (nem total mensal)
insert into time_agentes.agentes(codigo, situacao) values ('zz-vazio', 'pendente');
insert into time_agentes.agentes(codigo, situacao) values ('zz-so-mensal', 'pendente');
insert into time_agentes.execucoes_mensal(mes, agente, situacao, quantidade, duracao_total_s)
values (date_trunc('month', now() - interval '200 days')::date, 'zz-so-mensal', 'ok', 1, 10);
select time_agentes._guardar_atividade();
insert into _chk(teste, obtido, esperado) values
 ('guarda: pendente sem nenhuma execução sai; com total mensal ou detalhe fica',
  (select string_agg(codigo, ',' order by codigo) from time_agentes.agentes where situacao = 'pendente'),
  'general-purpose,zz-p3,zz-p5,zz-p6,zz-so-mensal');

-- =====================================================================
-- G. Foto (O1a)
-- =====================================================================
select pg_temp.limpa();
select time_agentes._catalogo_gravar(pg_temp.base() || jsonb_build_array(pg_temp.item(),
  '{"codigo": "zz-inativo-teste", "nome": "Agente Fora", "apoio": "Saiu das telas", "fator": null, "ciclo": "aposentado", "dono": null, "versao": null}'::jsonb,
  '{"codigo": "zz-sem-fator", "nome": "Sem Fator", "apoio": "Ainda sem análise", "fator": null, "ciclo": "aprovado", "dono": null, "versao": null}'::jsonb,
  '{"codigo": "zz-p4", "nome": "Agente Quatro", "apoio": "Era pendente", "fator": 5, "ciclo": "aprovado", "dono": null, "versao": null}'::jsonb));
create temp table _t as select date_trunc('hour', now()) + interval '3 days' t0;
create temp table _fv(passo text primary key, gravou boolean, foto text, vit jsonb);
grant all on _fv to public;
-- avança a foto na hora escolhida e guarda a linha da foto e o que a vitrine (anon) publica dela
create function pg_temp.passo(p_nome text, p_agora timestamptz) returns void language plpgsql as $$
declare v boolean; f text; j jsonb;
begin
  v := time_agentes._foto_avancar(p_agora);
  f := pg_temp.foto_txt();
  perform pg_temp.anon();
  j := time_agentes_api.vitrine();
  perform pg_temp.dono();
  insert into _fv values (p_nome, v, f, (j->'atividade') - 'agora' - 'hoje' - 'outros');
end $$;
select pg_temp.sem_foto();
select pg_temp.passo('primeira', (select t0 from _t) + interval '5 minutes');
-- 1 execução termina na hora seguinte; a foto não muda; depois a 2ª; depois a 3ª
select pg_temp.ex('devops', 'ok', (select t0 from _t) + interval '10 minutes', 600, 'g1');
select pg_temp.passo('h1_uma', (select t0 from _t) + interval '1 hour 1 minute');
select pg_temp.ex('devops', 'ok', (select t0 from _t) + interval '1 hour 10 minutes', 600, 'g2');
select pg_temp.passo('h2_duas', (select t0 from _t) + interval '2 hours 1 minute');
select pg_temp.ex('devops', 'ok', (select t0 from _t) + interval '2 hours 10 minutes', 600, 'g3');
select pg_temp.passo('h3_tres', (select t0 from _t) + interval '3 hours 1 minute');
-- acúmulo: 1 numa hora, 2 na outra
select pg_temp.ex('ux-ui', 'ok', (select t0 from _t) + interval '3 hours 10 minutes', 60, 'g4');
select pg_temp.passo('h4_uma', (select t0 from _t) + interval '4 hours 1 minute');
select pg_temp.ex('ux-ui', 'falhou', (select t0 from _t) + interval '4 hours 10 minutes', 60, 'g5');
select pg_temp.ex('ux-ui', 'interrompido', (select t0 from _t) + interval '4 hours 20 minutes', 60, 'g6');
select pg_temp.passo('h5_mais_duas', (select t0 from _t) + interval '5 hours 1 minute');
-- mesma hora: 3 terminam e a foto não muda até a hora seguinte
select pg_temp.ex('arquiteto', 'ok', (select t0 from _t) + interval '5 hours 2 minutes', 60, 'g7');
select pg_temp.ex('arquiteto', 'ok', (select t0 from _t) + interval '5 hours 3 minutes', 60, 'g8');
select pg_temp.ex('arquiteto', 'ok', (select t0 from _t) + interval '5 hours 4 minutes', 60, 'g9');
select pg_temp.passo('h5_mesma_hora', (select t0 from _t) + interval '5 hours 40 minutes');
select pg_temp.passo('h6', (select t0 from _t) + interval '6 hours 1 minute');
-- "virou sem sinal" NÃO conta (QA R1): 3 sem fim, cujo prazo de 3 h vence entre h6 e h7
select pg_temp.ex('dev-backend', 'rodando', (select t0 from _t) + interval '3 hours 10 minutes', null, 's1');
select pg_temp.ex('dev-backend', 'rodando', (select t0 from _t) + interval '3 hours 20 minutes', null, 's2');
select pg_temp.ex('dev-backend', 'rodando', (select t0 from _t) + interval '3 hours 30 minutes', null, 's3');
select pg_temp.passo('h7_sem_sinal', (select t0 from _t) + interval '7 hours 1 minute');
insert into _chk(teste, obtido, esperado) values
 ('sem foto anterior, a primeira chamada grava (corte = hora cheia)',
  (select concat_ws('/', gravou, (vit->'periodo_30d'->>'execucoes')) from _fv where passo = 'primeira'), 't/0'),
 ('uma execução isolada não muda nenhum número público nem a ordem na hora seguinte; duas também não',
  (select concat_ws('/', a.gravou, b.gravou, a.vit = p.vit, b.vit = p.vit) from _fv p, _fv a, _fv b
    where p.passo = 'primeira' and a.passo = 'h1_uma' and b.passo = 'h2_duas'), 'f/f/t/t'),
 ('com a terceira, a foto avança na hora cheia seguinte e traz as três (e a ordem muda)',
  (select concat_ws('/', gravou, vit->'periodo_30d'->>'execucoes', vit->'periodo_30d'->>'ok', vit->'ordem_30d'->>0) from _fv where passo = 'h3_tres'),
  't/3/3/devops'),
 ('as mudanças se acumulam entre horas: 1 numa hora (não avança), 2 na outra (avança com as três)',
  (select concat_ws('/', a.gravou, b.gravou, b.vit->'periodo_30d'->>'execucoes', b.vit->'periodo_30d'->>'falhou',
                    b.vit->'periodo_30d'->>'interrompido') from _fv a, _fv b where a.passo = 'h4_uma' and b.passo = 'h5_mais_duas'),
  'f/t/6/1/1'),
 ('dentro da mesma hora, chamar de novo não muda nada, mesmo com 3 terminando; na hora seguinte avança',
  (select concat_ws('/', a.gravou, a.foto = b.foto, c.gravou, c.vit->'periodo_30d'->>'execucoes') from _fv a, _fv b, _fv c
    where a.passo = 'h5_mesma_hora' and b.passo = 'h5_mais_duas' and c.passo = 'h6'), 'f/t/t/9'),
 ('3 que viram "sem sinal" sozinhas não avançam a foto (sem duração não conta); a vitrine fica igual à de h6',
  (select concat_ws('/', a.gravou, a.vit = b.vit, a.vit->'periodo_30d'->>'sem_sinal') from _fv a, _fv b
    where a.passo = 'h7_sem_sinal' and b.passo = 'h6'),
  'f/t/0');

-- exclusão por apelido, troca de fator e aplicação do catálogo não mudam a vitrine até a foto avançar
select pg_temp.ex('arquiteto', 'ok', (select t0 from _t) + interval '7 hours 10 minutes', 120, 'g10', 'ZZApagar');
select pg_temp.ex('arquiteto', 'ok', (select t0 from _t) + interval '7 hours 20 minutes', 120, 'g11', 'ZZApagar');
select pg_temp.ex('arquiteto', 'ok', (select t0 from _t) + interval '7 hours 30 minutes', 120, 'g12', 'ZZApagar');
select pg_temp.passo('h8_dez', (select t0 from _t) + interval '8 hours 1 minute');
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
select time_agentes_api.adm_atividade_apagar_apelido('ZZApagar');
select pg_temp.dono();
select time_agentes._catalogo_gravar(pg_temp.troca(pg_temp.base(), 4, '{"fator": 99}') || jsonb_build_array(pg_temp.item(),
  '{"codigo": "zz-inativo-teste", "nome": "Agente Fora", "apoio": "Saiu das telas", "fator": null, "ciclo": "aposentado", "dono": null, "versao": null}'::jsonb,
  '{"codigo": "zz-sem-fator", "nome": "Sem Fator", "apoio": "Ainda sem análise", "fator": null, "ciclo": "aprovado", "dono": null, "versao": null}'::jsonb,
  '{"codigo": "zz-p4", "nome": "Agente Quatro", "apoio": "Era pendente", "fator": 5, "ciclo": "aprovado", "dono": null, "versao": null}'::jsonb));
select pg_temp.anon();
insert into _r select 'vit_depois_mudancas', time_agentes_api.vitrine();
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('as 3 "sem sinal" de h7 entram na foto seguinte que avança (sem_sinal 3, execuções 15)',
  (select concat_ws('/', gravou, vit->'periodo_30d'->>'sem_sinal', vit->'periodo_30d'->>'execucoes') from _fv where passo = 'h8_dez'),
  't/3/15'),
 ('com 12 concluídas a foto traz duração e estimativa (arredondadas ao minuto)',
  (select concat_ws('/', gravou, vit->'periodo_30d'->>'ok', vit->'periodo_30d'->>'duracao_seg', vit->'periodo_30d'->>'estimativa_seg')
     from _fv where passo = 'h8_dez'),
  -- duração (ok, falhou, interrompido): 3×600 + 60 + 3×60 + 3×120 + 60 + 60 = 2520 s;
  -- estimativa (só ok): 1800×75 + 60×80 + 540×63 = 173820
  't/10/2520/173820'),
 ('exclusão por apelido, troca de fator e aplicação do catálogo não mudam periodo_30d nem ordem_30d enquanto a foto não avança',
  (select (((r->'atividade') - 'agora' - 'hoje' - 'outros') = (select vit from _fv where passo = 'h8_dez'))::text
     from _r where caso = 'vit_depois_mudancas'), 'true'),
 ('(a mudança existe: a conta refeita agora daria outro número)',
  ((time_agentes._foto_periodo((select t0 from _t) + interval '8 hours')->>'estimativa_seg')
     is distinct from (select vit->'periodo_30d'->>'estimativa_seg' from _fv where passo = 'h8_dez'))::text, 'true');

-- quem avança: receber_aviso e _limpar sim; vitrine não
select pg_temp.sem_foto();
create temp table _f0 as select pg_temp.foto_txt() t;
select pg_temp.anon();
select time_agentes_api.vitrine();
select time_agentes_api.vitrine();
select pg_temp.dono();
create temp table _f1 as select pg_temp.foto_txt() t;
select pg_temp.servico();
insert into _r select 'avanca_aviso', pg_temp.av('inicio', 'arquiteto', 'q1', 'ZZFoto', 'oq');
select pg_temp.dono();
create temp table _f2 as select corte, conferido_ate from time_agentes.vitrine_foto;
select pg_temp.sem_foto();
select time_agentes._limpar();
create temp table _f3 as select corte from time_agentes.vitrine_foto;
select pg_temp.sem_foto();
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
select time_agentes_api.meus_projetos();
select pg_temp.dono();
create temp table _f4 as select corte from time_agentes.vitrine_foto;
insert into _chk(teste, obtido, esperado) values
 ('chamar vitrine() não avança a foto (a linha fica igual)', ((select t from _f0) = (select t from _f1))::text, 'true'),
 ('receber_aviso avança a foto (hora cheia de agora)',
  (select concat_ws('/', corte = date_trunc('hour', now()), conferido_ate = date_trunc('hour', now())) from _f2), 't/t'),
 ('_limpar avança a foto; meus_projetos (que chama _limpar) também',
  concat_ws('/', (select corte = date_trunc('hour', now()) from _f3), (select corte = date_trunc('hour', now()) from _f4)), 't/t');

-- periodo_30d no corte e mínimo de 10 concluídas (cortes longe uns dos outros: janelas de 30 dias separadas)
select pg_temp.limpa();
select time_agentes._catalogo_gravar(pg_temp.base() || jsonb_build_array(pg_temp.item(),
  '{"codigo": "zz-inativo-teste", "nome": "Agente Fora", "apoio": "Saiu das telas", "fator": null, "ciclo": "aposentado", "dono": null, "versao": null}'::jsonb,
  '{"codigo": "zz-sem-fator", "nome": "Sem Fator", "apoio": "Ainda sem análise", "fator": null, "ciclo": "aprovado", "dono": null, "versao": null}'::jsonb,
  '{"codigo": "zz-p4", "nome": "Agente Quatro", "apoio": "Era pendente", "fator": 5, "ciclo": "aprovado", "dono": null, "versao": null}'::jsonb));
create temp table _k as select date_trunc('hour', now()) + interval '10 days' k;
-- situação no corte
select pg_temp.ex('arquiteto', 'ok', (select k from _k) - interval '1 hour', 600, 'k1');                 -- terminou antes: ok
select pg_temp.ex('arquiteto', 'ok', (select k from _k) - interval '30 minutes', 2400, 'k2');           -- termina depois: em andamento
select pg_temp.ex('arquiteto', 'ok', (select k from _k) - interval '4 hours', 14700, 'k3');             -- termina depois, começou há 4 h: sem_sinal
select pg_temp.ex('arquiteto', 'ok', (select k from _k) + interval '5 minutes', 60, 'k4');              -- começa depois: fora
select pg_temp.ex('arquiteto', 'rodando', (select k from _k) - interval '5 hours', null, 'k5');         -- sem_sinal
select pg_temp.ex('arquiteto', 'rodando', (select k from _k) - interval '1 hour', null, 'k6');          -- em andamento
select pg_temp.ex('arquiteto', 'ok', (select k from _k) - interval '31 days', 60, 'k7');                -- fora dos 30 dias
-- 9 concluídas (com uma sem fator): horas nulas e sem_fator falso
select pg_temp.ex(case when g = 1 then 'cientista-de-dados' else 'arquiteto' end, 'ok',
                  (select k from _k) + interval '40 days' - interval '2 hours', 60, 'm9-' || g) from generate_series(1, 9) g;
-- 10 concluídas (9 × 61 s arquiteto + 1 × 61 s sem fator): arredonda ao minuto
select pg_temp.ex(case when g = 1 then 'cientista-de-dados' else 'arquiteto' end, 'ok',
                  (select k from _k) + interval '80 days' - interval '2 hours', 61, 'm10-' || g) from generate_series(1, 10) g;
-- 12 terminadas: 8 concluídas e 4 sem sinal
select pg_temp.ex('arquiteto', case when g <= 8 then 'ok' else 'sem_sinal' end,
                  (select k from _k) + interval '120 days' - interval '5 hours', 60, 'm12-' || g) from generate_series(1, 12) g;
-- 9 concluídas e 5 que falharam (14 com duração)
select pg_temp.ex('arquiteto', case when g <= 9 then 'ok' else 'falhou' end,
                  (select k from _k) + interval '160 days' - interval '2 hours', 60, 'm14-' || g) from generate_series(1, 14) g;
-- 10 concluídas de 100 s, sem papel sem fator: arredonda para cima, sem_fator falso
select pg_temp.ex('arquiteto', 'ok', (select k from _k) + interval '200 days' - interval '2 hours', 100, 'mb-' || g) from generate_series(1, 10) g;
insert into _chk(teste, obtido, esperado) values
 ('periodo no corte: começa depois fica fora; termina depois conta como em andamento ou sem_sinal; mais de 30 dias fora',
  (select concat_ws('/', p->>'execucoes', p->>'ok', p->>'sem_sinal', p->>'com_duracao', coalesce(p->>'duracao_seg', 'nulo'))
     from (select time_agentes._foto_periodo((select k from _k)) p) x), '5/1/2/1/nulo'),
 ('mínimo pelo ok: 9 concluídas, horas nulas e sem_fator falso (mesmo com papel sem fator)',
  (select concat_ws('/', p->>'ok', coalesce(p->>'duracao_seg', 'nulo'), coalesce(p->>'estimativa_seg', 'nulo'), p->>'sem_fator')
     from (select time_agentes._foto_periodo((select k from _k) + interval '40 days') p) x), '9/nulo/nulo/false'),
 ('10 concluídas: horas com valor, arredondadas ao minuto (610 -> 600; 34587 -> 34560), sem_fator verdadeiro',
  (select concat_ws('/', p->>'ok', p->>'duracao_seg', p->>'estimativa_seg', p->>'sem_fator')
     from (select time_agentes._foto_periodo((select k from _k) + interval '80 days') p) x), '10/600/34560/true'),
 ('12 terminadas com 8 concluídas e 4 sem sinal: horas nulas',
  (select concat_ws('/', p->>'ok', p->>'sem_sinal', coalesce(p->>'duracao_seg', 'nulo'), coalesce(p->>'estimativa_seg', 'nulo'))
     from (select time_agentes._foto_periodo((select k from _k) + interval '120 days') p) x), '8/4/nulo/nulo'),
 ('9 concluídas e 5 que falharam (14 com duração): horas nulas',
  (select concat_ws('/', p->>'com_duracao', coalesce(p->>'duracao_seg', 'nulo'), coalesce(p->>'estimativa_seg', 'nulo'))
     from (select time_agentes._foto_periodo((select k from _k) + interval '160 days') p) x), '14/nulo/nulo'),
 ('arredonda para cima (1000 -> 1020) e sem_fator falso sem papel sem fator',
  (select concat_ws('/', p->>'duracao_seg', p->>'estimativa_seg', p->>'sem_fator')
     from (select time_agentes._foto_periodo((select k from _k) + interval '200 days') p) x), '1020/63000/false');

-- ordem_30d: empate pela ordem do fluxo; pendentes por último em ordem alfabética; vitrine filtra
select pg_temp.limpa();
create temp table _o as select date_trunc('hour', now()) + interval '300 days' k;
insert into time_agentes.agentes(codigo, situacao) values ('zz-b-pend', 'pendente'), ('zz-a-pend', 'pendente');
select pg_temp.ex('devops', 'ok', (select k from _o) - interval '1 day', 60, 'o1');
select pg_temp.ex('devops', 'ok', (select k from _o) - interval '1 day', 60, 'o2');
select pg_temp.ex('arquiteto', 'ok', (select k from _o) - interval '1 day', 60, 'o3');
select pg_temp.ex('arquiteto', 'ok', (select k from _o) - interval '1 day', 60, 'o4');
select pg_temp.ex('ux-ui', 'ok', (select k from _o) - interval '1 day', 60, 'o5');
select pg_temp.ex('zz-inativo-teste', 'ok', (select k from _o) - interval '1 day', 60, 'o6');
select pg_temp.ex('zz-inativo-teste', 'ok', (select k from _o) - interval '1 day', 60, 'o7');
select pg_temp.ex('zz-inativo-teste', 'ok', (select k from _o) - interval '1 day', 60, 'o8');
select pg_temp.sem_foto();
select time_agentes._foto_avancar((select k from _o));
-- agente ativo novo depois da foto
select time_agentes._catalogo_gravar(pg_temp.base() || jsonb_build_array(pg_temp.item(),
  '{"codigo": "zz-inativo-teste", "nome": "Agente Fora", "apoio": "Saiu das telas", "fator": null, "ciclo": "aposentado", "dono": null, "versao": null}'::jsonb,
  '{"codigo": "zz-sem-fator", "nome": "Sem Fator", "apoio": "Ainda sem análise", "fator": null, "ciclo": "aprovado", "dono": null, "versao": null}'::jsonb,
  '{"codigo": "zz-p4", "nome": "Agente Quatro", "apoio": "Era pendente", "fator": 5, "ciclo": "aprovado", "dono": null, "versao": null}'::jsonb,
  '{"codigo": "zz-depois", "nome": "Chegou Depois", "apoio": "Entrou após a foto", "fator": null, "ciclo": "aprovado", "dono": null, "versao": null}'::jsonb));
select pg_temp.anon();
insert into _r select 'vit_ordem', time_agentes_api.vitrine();
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('foto: ordem de todos os códigos por uso; empate pela ordem do fluxo; pendentes por último em ordem alfabética',
  (select string_agg(x, ',' order by o) from time_agentes.vitrine_foto, jsonb_array_elements_text(ordem_30d) with ordinality s(x, o)),
  'zz-inativo-teste,arquiteto,devops,ux-ui,product-owner,cientista-de-dados,go-to-market,dev-backend,dev-frontend,qa-revisor,'
  || 'seguranca-lgpd,zz-novo-teste,zz-sem-fator,zz-p4,zz-a-pend,zz-b-pend'),
 ('vitrine: na ordem da foto só os ativos; o ativo criado depois da foto vem no fim; é permutação do catalogo',
  (select concat_ws('/', (select string_agg(x, ',' order by o) from jsonb_array_elements_text(r->'atividade'->'ordem_30d') with ordinality s(x, o)),
     (select string_agg(x, ',' order by x) from jsonb_array_elements_text(r->'atividade'->'ordem_30d') x)
       = (select string_agg(c->>'codigo', ',' order by c->>'codigo') from jsonb_array_elements(r->'catalogo') c))
     from _r where caso = 'vit_ordem'),
  'arquiteto,devops,ux-ui,product-owner,cientista-de-dados,go-to-market,dev-backend,dev-frontend,qa-revisor,'
  || 'seguranca-lgpd,zz-novo-teste,zz-sem-fator,zz-p4,zz-depois/t');
-- sem foto
select pg_temp.sem_foto();
insert into _chk(teste, obtido, esperado) values
 ('sem foto, periodo_30d e ordem_30d não vêm (o resto da atividade vem)',
  (select concat_ws('/', v ? 'periodo_30d', v ? 'ordem_30d', v ? 'outros')
     from (select time_agentes._vitrine_atividade()->'atividade' v) x), 'f/f/t');
