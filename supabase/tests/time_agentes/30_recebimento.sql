-- =====================================================================
-- Recebimento da cópia do backlog (receber_backlog, só service_role):
--   N4 conferência do token (aud, iss, exp, evento, ids numéricos de
--      repositório e dono, ramo, jti não reaproveitado, commit igual);
--   N3 o servidor reclassifica e tira o detalhe de segurança, passo de
--      segurança sem texto, motivo de recusa sem conteúdo, item de segurança
--      não passa em repositório público;
--   recusa do arquivo inteiro, "sem mudança", item que some vira alerta,
--   histórico sem texto livre, registros só de inclusão.
-- =====================================================================
create temp table _base as select :'copia'::jsonb as c;
create temp table _r(caso text primary key, r jsonb);
grant all on _base, _r to public;
-- cópia de base com resumo novo (para não cair em "sem mudança") e itens trocados
create function pg_temp.nova(p_itens jsonb default null, p_extra jsonb default '{}') returns jsonb language sql volatile as $$
  select (select c from _base)
      || jsonb_build_object('resumo', encode(sha256(convert_to(gen_random_uuid()::text, 'UTF8')), 'hex'))
      || case when p_itens is null then '{}'::jsonb else jsonb_build_object('itens', p_itens) end
      || p_extra
$$;
-- itens da base com o item p_id (padrão: o id do próprio item) trocado no mesmo lugar
create function pg_temp.itens_com(p_item jsonb, p_id text default null) returns jsonb language sql volatile as $$
  select jsonb_agg(case when e->>'id' = coalesce(p_id, p_item->>'id') then p_item else e end order by o)
    from jsonb_array_elements((select c->'itens' from _base)) with ordinality t(e, o)
$$;
grant execute on function pg_temp.nova(jsonb, jsonb), pg_temp.itens_com(jsonb, text) to public;

-- ---------- a carga do _comum ----------
insert into _chk(teste, obtido, esperado) values
 ('primeira cópia aceita: 9 lidos, 9 novos', (select concat_ws('/', r->>'resultado', r->>'lidos', r->>'novos') from _carga), 'aceita/9/9'),
 ('itens de segurança gravados (BL-010, BL-020, BL-022, BL-030, BL-041)',
  (select string_agg(item_id, ',' order by item_id) from time_agentes.backlog_itens
    where projeto_id = 'proj-a' and classe = 'seguranca'), 'BL-010,BL-020,BL-022,BL-030,BL-041'),
 ('item de segurança sem descrição, origem, referência, texto da situação e motivo',
  (select count(*)::text from time_agentes.backlog_itens where classe = 'seguranca'
      and (descricao is not null or origem is not null or referencia is not null or situacao_texto is not null
           or prioridade_motivo is not null)), '0'),
 ('título neutro válido mantido; os demais viram "Item de segurança"',
  (select string_agg(item_id || '=' || titulo, ';' order by item_id) from time_agentes.backlog_itens
    where projeto_id = 'proj-a' and classe = 'seguranca' and item_id in ('BL-010', 'BL-020')),
  'BL-010=Item de segurança;BL-020=Segurança: ajuste no módulo de anexos'),
 ('prazo de item de segurança só com a data; depende de só com papéis',
  (select concat_ws('/', prazo, depende_de) from time_agentes.backlog_itens where projeto_id = 'proj-a' and item_id = 'BL-010'),
  '31/01/2027/usuário, Dev Backend'),
 ('nenhuma marca de detalhe de segurança em nenhuma tabela',
  (select count(*)::text from (
     select t::text s from time_agentes.backlog_itens t union all select t::text from time_agentes.backlog_passos t
     union all select t::text from time_agentes.backlog_historico t union all select t::text from time_agentes.backlog_sincronizacoes t
     union all select t::text from time_agentes.projetos t union all select t::text from time_agentes.acessos t) x
    where s ~ 'ZZ(MARCA|ORIGEM|MOTIVO|PRAZO|SITUACAO|PASSO|FAZER|REF)'), '0'),
 ('a varredura acha o texto de item normal (prova de que ela enxerga)',
  (select count(*)::text from time_agentes.backlog_itens t where t::text ~ 'ZZNORMAL1'), '1'),
 ('passos: 1 normal com texto; 2 e 3 de segurança sem texto (2 aponta BL-010)',
  (select string_agg(ordem || ':' || classe || ':' || coalesce(left(texto, 9), '-') || ':' || coalesce(item_ref, '-'), ';' order by ordem)
     from time_agentes.backlog_passos where projeto_id = 'proj-a'),
  '1:normal:**Conferi:BL-002;2:seguranca:-:BL-010;3:seguranca:-:-'),
 ('critérios do topo guardados', (select jsonb_array_length(criterios)::text from time_agentes.projetos where id = 'proj-a'), '3'),
 ('diário: aceita, com commit e versão do leitor, sem motivo',
  (select concat_ws('/', resultado, commit_sha, versao_leitor, coalesce(motivo, '-'), lidos, novos)
     from time_agentes.backlog_sincronizacoes where projeto_id = 'proj-a' order by id limit 1),
  'aceita/1111111111111111111111111111111111111111/1.0.0/-/9/9');

-- ---------- o servidor reclassifica por conta própria (N3.4) ----------
select pg_temp.servico();
insert into _r select 'reclass', time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova(
  (select c->'itens' from _base) || '[
    {"id":"BL-090","grupo":"Segurança e LGPD","titulo":"Rotulado normal no grupo de segurança","descricao":"ZZMARCA6","origem":"ZZORIGEM2","situacao":"aberto","classe":"normal"},
    {"id":"BL-091","grupo":"Construção","titulo":"Trocar a senha do banco","descricao":"ZZMARCA7","situacao":"aberto","classe":"normal"},
    {"id":"BL-092","grupo":"Construção","titulo":"Segurança: corrigir XSS no campo nome","descricao":"ZZMARCA8","situacao":"aberto","classe":"seguranca"},
    {"id":"BL-093","grupo":"Construção","titulo":"Segurança: revisão do módulo de cadastro","situacao":"aberto","classe":"seguranca","prazo":"até 10/01/2027 ZZPRAZO2","depende_de":"Dev Backend e ZZMARCA9","concluido_em":"hoje ZZMARCA10"}
  ]'::jsonb,
  jsonb_build_object('passos', (select c->'passos' from _base) || '[{"ordem":4,"texto":"Rever BL-093 com calma ZZPASSO3","classe":"normal","item_ref":null}]'::jsonb)));
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('cópia com rótulos errados é aceita, mas reclassificada', (select r->>'resultado' from _r where caso = 'reclass'), 'aceita'),
 ('servidor: grupo de segurança rotulado normal vira segurança, sem detalhe',
  (select concat_ws('/', classe, titulo, coalesce(descricao, '-'), coalesce(origem, '-')) from time_agentes.backlog_itens
    where projeto_id = 'proj-a' and item_id = 'BL-090'), 'seguranca/Item de segurança/-/-'),
 ('servidor: palavra da lista no título rotulado normal vira segurança',
  (select concat_ws('/', classe, titulo) from time_agentes.backlog_itens where projeto_id = 'proj-a' and item_id = 'BL-091'),
  'seguranca/Item de segurança'),
 ('servidor: título "neutro" que cita o tipo de falha e o campo é trocado',
  (select titulo from time_agentes.backlog_itens where projeto_id = 'proj-a' and item_id = 'BL-092'), 'Item de segurança'),
 ('servidor: prazo, depende de e data de conclusão de segurança reduzidos',
  (select concat_ws('/', titulo, prazo, coalesce(depende_de, '-'), coalesce(concluido_em, '-')) from time_agentes.backlog_itens
    where projeto_id = 'proj-a' and item_id = 'BL-093'), 'Segurança: revisão do módulo de cadastro/10/01/2027/Dev Backend/-'),
 ('servidor: passo rotulado normal que cita item de segurança fica sem texto',
  (select concat_ws('/', classe, coalesce(texto, '-'), item_ref) from time_agentes.backlog_passos
    where projeto_id = 'proj-a' and ordem = 4), 'seguranca/-/BL-093'),
 ('nenhuma marca de detalhe enviada pelo leitor "errado" ficou gravada',
  (select count(*)::text from (
     select t::text s from time_agentes.backlog_itens t union all select t::text from time_agentes.backlog_passos t
     union all select t::text from time_agentes.backlog_historico t) x
    where s ~ 'ZZ(MARCA|ORIGEM|PRAZO|PASSO)'), '0');

-- ---------- token (N4); cada tentativa com jti novo ----------
select pg_temp.servico();
insert into _r select 'aud', time_agentes_api.receber_backlog(pg_temp.claims(p_extra => '{"aud":"https://outro.exemplo.invalid"}'), pg_temp.nova());
insert into _r select 'aud_padrao', time_agentes_api.receber_backlog(pg_temp.claims(p_extra => '{"aud":"https://github.com/dono-ficticio"}'), pg_temp.nova());
insert into _r select 'iss', time_agentes_api.receber_backlog(pg_temp.claims(p_extra => '{"iss":"https://emissor.invalid"}'), pg_temp.nova());
insert into _r select 'exp', time_agentes_api.receber_backlog(pg_temp.claims(p_extra => jsonb_build_object('exp', extract(epoch from now())::bigint - 10)), pg_temp.nova());
insert into _r select 'evento', time_agentes_api.receber_backlog(pg_temp.claims(p_extra => '{"event_name":"pull_request"}'), pg_temp.nova());
insert into _r select 'evento_alvo', time_agentes_api.receber_backlog(pg_temp.claims(p_extra => '{"event_name":"pull_request_target"}'), pg_temp.nova());
insert into _r select 'ramo', time_agentes_api.receber_backlog(pg_temp.claims(p_ref => 'refs/heads/branch-qualquer'), pg_temp.nova());
insert into _r select 'tag', time_agentes_api.receber_backlog(pg_temp.claims(p_ref => 'refs/tags/main'), pg_temp.nova());
insert into _r select 'repo', time_agentes_api.receber_backlog(pg_temp.claims(p_repo => 9999, p_jti => 'jti-repo-desconhecido'), pg_temp.nova());
insert into _r select 'dono', time_agentes_api.receber_backlog(pg_temp.claims(p_dono => 9999), pg_temp.nova());
insert into _r select 'repo_nome', time_agentes_api.receber_backlog(pg_temp.claims() || '{"repository_id":"dono/repo"}', pg_temp.nova());
insert into _r select 'outro_projeto', time_agentes_api.receber_backlog(pg_temp.claims(1002, 2001, 'refs/heads/main'), pg_temp.nova());
insert into _r select 'sem_jti', time_agentes_api.receber_backlog(pg_temp.claims() - 'jti', pg_temp.nova());
insert into _r select 'jti_1', time_agentes_api.receber_backlog(pg_temp.claims(p_jti => 'jti-de-teste-0001'), pg_temp.nova());
insert into _r select 'jti_2', time_agentes_api.receber_backlog(pg_temp.claims(p_jti => 'jti-de-teste-0001'), pg_temp.nova());
insert into _r select 'commit', time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova(null, '{"commit":"3333333333333333333333333333333333333333"}'));
insert into _r select 'sem_commit', time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova() - 'commit');
select pg_temp.dono();
delete from time_agentes.config;
select pg_temp.servico();
insert into _r select 'sem_config', time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova());
select pg_temp.dono();
insert into time_agentes.config(chave, valor) values ('aud', 'https://exemplo.supabase.co/functions/v1/ta-backlog');
update time_agentes.projetos set ativo = false where id = 'proj-a';
select pg_temp.servico();
insert into _r select 'inativo', time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova());
select pg_temp.dono();
update time_agentes.projetos set ativo = true where id = 'proj-a';
insert into _chk(teste, obtido, esperado) values
 ('aud de outro serviço: recusado', (select r->>'motivo' from _r where caso = 'aud'), 'token_invalido'),
 ('aud padrão do GitHub (endereço do dono): recusado', (select r->>'motivo' from _r where caso = 'aud_padrao'), 'token_invalido'),
 ('emissor diferente: recusado', (select r->>'motivo' from _r where caso = 'iss'), 'token_invalido'),
 ('token vencido: recusado', (select r->>'motivo' from _r where caso = 'exp'), 'token_invalido'),
 ('evento pull_request: recusado', (select r->>'motivo' from _r where caso = 'evento'), 'token_invalido'),
 ('evento pull_request_target: recusado', (select r->>'motivo' from _r where caso = 'evento_alvo'), 'token_invalido'),
 ('outro ramo: recusado', (select r->>'motivo' from _r where caso = 'ramo'), 'repositorio_nao_cadastrado'),
 ('etiqueta com o nome do ramo: recusada', (select r->>'motivo' from _r where caso = 'tag'), 'token_invalido'),
 ('outro repositório (id numérico): recusado', (select r->>'motivo' from _r where caso = 'repo'), 'repositorio_nao_cadastrado'),
 ('mesmo repositório com outro dono (id numérico; repositório transferido ou recriado): recusado',
  (select r->>'motivo' from _r where caso = 'dono'), 'repositorio_nao_cadastrado'),
 ('repositório por nome em vez de id: recusado', (select r->>'motivo' from _r where caso = 'repo_nome'), 'token_invalido'),
 ('repositório de proj-b no ramo de proj-a: recusado (não escreve backlog alheio)',
  (select r->>'motivo' from _r where caso = 'outro_projeto'), 'repositorio_nao_cadastrado'),
 ('sem jti: recusado', (select r->>'motivo' from _r where caso = 'sem_jti'), 'token_invalido'),
 ('jti novo: aceito; o mesmo jti outra vez: recusado',
  (select concat_ws('/', (select r->>'resultado' from _r where caso = 'jti_1'), (select r->>'motivo' from _r where caso = 'jti_2'))),
  'aceita/token_repetido'),
 ('commit do corpo diferente do token: recusado', (select r->>'motivo' from _r where caso = 'commit'), 'commit_diferente'),
 ('corpo sem commit: recusado', (select r->>'motivo' from _r where caso = 'sem_commit'), 'commit_diferente'),
 ('sem aud configurado: tudo recusado', (select r->>'motivo' from _r where caso = 'sem_config'), 'configuracao_ausente'),
 ('projeto desativado: recusado', (select r->>'motivo' from _r where caso = 'inativo'), 'repositorio_nao_cadastrado'),
 ('recusa antes de reconhecer o projeto não grava nada no diário (gate, M1)',
  (select count(*)::text from time_agentes.backlog_sincronizacoes where projeto_id is null), '0'),
 ('repositório não cadastrado não gasta jti (nada gravado por quem é de fora)',
  (select count(*)::text from time_agentes.jti_usados where jti = 'jti-repo-desconhecido'), '0'),
 ('jti repetido de projeto cadastrado fica no diário do projeto',
  (select count(*)::text from time_agentes.backlog_sincronizacoes where projeto_id = 'proj-a' and motivo = 'token_repetido'), '1');

-- ---------- conteúdo: recusa o arquivo inteiro, motivo sem conteúdo (N3.2) ----------
create temp table _antes as select md5(string_agg(concat_ws('|', item_id, grupo, titulo, descricao, classe, situacao, prioridade, prazo, sumiu), ',' order by item_id)) h
  from time_agentes.backlog_itens t where projeto_id = 'proj-a';
select pg_temp.servico();
insert into _r select 'email', time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova(pg_temp.itens_com(
  '{"id":"BL-002","grupo":"G","titulo":"T","descricao":"escrever para pessoa.real@empresa.com.br","situacao":"aberto","classe":"normal"}')));
insert into _r select 'chave', time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova(pg_temp.itens_com(
  '{"id":"BL-002","grupo":"G","titulo":"T","descricao":"usar sb_secret_ABCDEFabcdef123456","situacao":"aberto","classe":"normal"}')));
insert into _r select 'chave_seg', time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova(pg_temp.itens_com(
  '{"id":"BL-010","grupo":"Segurança","titulo":"Item de segurança","descricao":"eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0","situacao":"aberto","classe":"seguranca"}')));
insert into _r select 'aleatorio', time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova(pg_temp.itens_com(
  '{"id":"BL-002","grupo":"G","titulo":"T","descricao":"Xk29fjQ8LmZp2Rw7TbNc4VyH6sDa1EgUo3IqKr5W","situacao":"aberto","classe":"normal"}')));
insert into _r select 'campo', time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova(pg_temp.itens_com(
  '{"id":"BL-002","grupo":"G","titulo":"T","situacao":"aberto","classe":"normal","detalhe_extra":"x"}')));
insert into _r select 'repetido', time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova(
  (select c->'itens' from _base) || '[{"id":"BL-001","grupo":"G","titulo":"T","situacao":"aberto","classe":"normal"}]'::jsonb));
insert into _r select 'situacao', time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova(pg_temp.itens_com(
  '{"id":"BL-002","grupo":"G","titulo":"T","situacao":"talvez","classe":"normal"}')));
insert into _r select 'prioridade', time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova(pg_temp.itens_com(
  '{"id":"BL-002","grupo":"G","titulo":"T","situacao":"aberto","classe":"normal","prioridade":7}')));
insert into _r select 'id', time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova(pg_temp.itens_com(
  '{"id":"bl 2; drop","grupo":"G","titulo":"T","situacao":"aberto","classe":"normal"}', 'BL-002')));
insert into _r select 'longo', time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova(pg_temp.itens_com(
  jsonb_build_object('id', 'BL-002', 'grupo', 'G', 'titulo', repeat('a', 501), 'situacao', 'aberto', 'classe', 'normal'))));
insert into _r select 'vazio', time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova('[]'));
insert into _r select 'topo', time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova(null, '{"projeto_alvo":"proj-b"}'));
insert into _r select 'passo_email', time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova(null,
  '{"passos":[{"ordem":1,"texto":"falar com pessoa.real@empresa.com.br","classe":"normal","item_ref":null}]}'));
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('nenhuma recusa gravou item (o arquivo inteiro é recusado)',
  (select (md5(string_agg(concat_ws('|', item_id, grupo, titulo, descricao, classe, situacao, prioridade, prazo, sumiu), ',' order by item_id))
           = (select h from _antes))::text from time_agentes.backlog_itens t where projeto_id = 'proj-a'), 'true');
select pg_temp.servico();
insert into _r select 'email_tld', time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova(pg_temp.itens_com(
  '{"id":"BL-002","grupo":"G","titulo":"T","descricao":"formato algo@dominio.tld","situacao":"aberto","classe":"normal"}')));
insert into _r select 'email_br', time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova(pg_temp.itens_com(
  '{"id":"BL-002","grupo":"G","titulo":"T","descricao":"formato algo@exemplo.com.br","situacao":"aberto","classe":"normal"}')));
insert into _r select 'email_exemplo', time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova(pg_temp.itens_com(
  '{"id":"BL-002","grupo":"G","titulo":"T","descricao":"formato algo@example.com, b@x.test, c@y.invalid, d@z.example, e@w.localhost","situacao":"aberto","classe":"normal"}')));
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('e-mail real num item: arquivo recusado', (select r->>'motivo' from _r where caso = 'email'), 'dado_sensivel item 2'),
 ('e-mail só com domínios reservados da RFC 2606: aceito', (select r->>'resultado' from _r where caso = 'email_exemplo'), 'aceita'),
 ('e-mail com .tld ou exemplo.com.br: recusado (não são reservados)',
  (select concat_ws('/', (select r->>'motivo' from _r where caso = 'email_tld'), (select r->>'motivo' from _r where caso = 'email_br'))),
  'dado_sensivel item 2/dado_sensivel item 2'),
 ('chave secreta num item: recusado', (select r->>'motivo' from _r where caso = 'chave'), 'dado_sensivel item 2'),
 ('chave mesmo na descrição de item de segurança (que seria descartada): recusado',
  (select r->>'motivo' from _r where caso = 'chave_seg'), 'dado_sensivel item 3'),
 ('sequência aleatória longa com cara de chave: recusada', (select r->>'motivo' from _r where caso = 'aleatorio'), 'dado_sensivel item 2'),
 ('campo desconhecido: recusado', (select r->>'motivo' from _r where caso = 'campo'), 'campo_desconhecido item 2'),
 ('identificador repetido: recusado', (select r->>'motivo' from _r where caso = 'repetido'), 'id_repetido item 10'),
 ('situação fora da lista: recusada', (select r->>'motivo' from _r where caso = 'situacao'), 'valor_fora_da_lista item 2'),
 ('prioridade fora de 1 a 3: recusada', (select r->>'motivo' from _r where caso = 'prioridade'), 'prioridade_invalida item 2'),
 ('identificador fora do formato: recusado', (select r->>'motivo' from _r where caso = 'id'), 'id_invalido item 2'),
 ('texto longo demais: recusado', (select r->>'motivo' from _r where caso = 'longo'), 'texto_longo item 2'),
 ('cópia sem itens: recusada', (select r->>'motivo' from _r where caso = 'vazio'), 'formato_invalido'),
 ('campo estranho no topo da cópia: recusado', (select r->>'motivo' from _r where caso = 'topo'), 'formato_invalido'),
 ('e-mail num passo: recusado', (select r->>'motivo' from _r where caso = 'passo_email'), 'dado_sensivel passo 1'),
 ('motivo das recusas: só a regra e o número, nunca o conteúdo',
  (select count(*)::text from time_agentes.backlog_sincronizacoes
    where resultado = 'recusada' and (motivo !~ '^[a-z_]+( (item|passo) [0-9]+)?$' or motivo ~ 'empresa|sb_secret|eyJ|drop')), '0'),
 ('o diário não aceita motivo com conteúdo (checagem no banco)',
  pg_temp.mexe($q$insert into time_agentes.backlog_sincronizacoes(resultado, motivo) values ('recusada', 'dado_sensivel: pessoa@empresa.com')$q$), 'erro');

-- ---------- repositório público (N4, bônus) ----------
select pg_temp.servico();
insert into _r select 'publico_seg', time_agentes_api.receber_backlog(pg_temp.claims(p_extra => '{"repository_visibility":"public"}'), pg_temp.nova());
insert into _r select 'publico_sem_seg', time_agentes_api.receber_backlog(pg_temp.claims(p_extra => '{"repository_visibility":"public"}'),
  pg_temp.nova('[{"id":"BL-001","grupo":"G","titulo":"Criar o plano de vendas","situacao":"aberto","classe":"normal"}]', '{"passos":[]}'));
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('repositório público com item de segurança: recusado', (select r->>'motivo' from _r where caso = 'publico_seg'),
  'repositorio_publico_com_item_de_seguranca'),
 ('repositório público sem item de segurança: aceito', (select r->>'resultado' from _r where caso = 'publico_sem_seg'), 'aceita');

-- ---------- sem mudança, sumiu, voltou, histórico ----------
select pg_temp.servico();
create temp table _s1 as select time_agentes_api.receber_backlog(pg_temp.claims(), (select c from _base)) r;
create temp table _s2 as select time_agentes_api.receber_backlog(pg_temp.claims(), (select c from _base)) r;
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('base de novo (depois de cópias diferentes): aceita', (select r->>'resultado' from _s1), 'aceita'),
 ('item que reaparece no arquivo volta (histórico true>false)',
  (select concat_ws('/', (select sumiu from time_agentes.backlog_itens where projeto_id = 'proj-a' and item_id = 'BL-010'),
     (select count(*) from time_agentes.backlog_historico where projeto_id = 'proj-a' and item_id = 'BL-010'
        and campo = 'sumiu' and anterior = 'true' and novo = 'false'))), 'f/1'),
 ('o mesmo arquivo outra vez: só registra "sem mudança"', (select r->>'resultado' from _s2), 'sem_mudanca'),
 ('item que sumiu do arquivo não é apagado: fica marcado',
  (select concat_ws('/', count(*), bool_and(sumiu)) from time_agentes.backlog_itens
    where projeto_id = 'proj-a' and item_id in ('BL-090', 'BL-091', 'BL-092', 'BL-093')), '4/t'),
 ('histórico registra o sumiço sem texto', (select string_agg(distinct anterior || '>' || novo, ',') from time_agentes.backlog_historico
    where projeto_id = 'proj-a' and item_id = 'BL-090' and campo = 'sumiu'), 'false>true');

select pg_temp.servico();
create temp table _s3 as select time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova(
  pg_temp.itens_com('{"id":"BL-002","grupo":"Depende só do usuário","titulo":"Conferir o painel de vendas (novo título)","situacao":"concluido","concluido_em":"16/12/2026","classe":"normal","prioridade":2}'))) r;
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('mudança de situação e prioridade contadas', (select concat_ws('/', r->>'alterados', r->>'concluidos') from _s3), '1/1'),
 ('histórico: situação e prioridade com valores; título só "mudou"',
  (select string_agg(campo || ':' || coalesce(anterior, '-') || '>' || coalesce(novo, '-'), ',' order by campo)
     from time_agentes.backlog_historico h where projeto_id = 'proj-a' and item_id = 'BL-002'
      and sinc_id = (select max(id) from time_agentes.backlog_sincronizacoes where projeto_id = 'proj-a' and resultado = 'aceita')),
  'prioridade:1>2,situacao:aguardando>concluido,titulo:->-'),
 ('histórico não aceita texto livre em título ou prazo (checagem no banco)',
  pg_temp.mexe($q$insert into time_agentes.backlog_historico(projeto_id, item_id, sinc_id, campo, anterior, novo)
     values ('proj-a', 'BL-002', (select max(id) from time_agentes.backlog_sincronizacoes), 'titulo', 'antigo', 'novo')$q$), 'erro'),
 ('tabela de itens não aceita item de segurança com descrição (checagem no banco)',
  pg_temp.mexe($q$update time_agentes.backlog_itens set descricao = 'detalhe' where projeto_id = 'proj-a' and item_id = 'BL-010'$q$), 'erro'),
 ('tabela de itens não aceita título de segurança fora da regra (checagem no banco)',
  pg_temp.mexe($q$update time_agentes.backlog_itens set titulo = 'Segurança: corrigir a senha' where projeto_id = 'proj-a' and item_id = 'BL-010'$q$), 'erro'),
 ('tabela de passos não aceita passo de segurança com texto (checagem no banco)',
  pg_temp.mexe($q$update time_agentes.backlog_passos set texto = 'x' where projeto_id = 'proj-a' and classe = 'seguranca'$q$), 'erro');

-- ---------- palavra de segurança em QUALQUER campo de texto (gate, M2) ----------
select pg_temp.servico();
insert into _r select 'campos', time_agentes_api.receber_backlog(pg_temp.claims(), pg_temp.nova(
  (select c->'itens' from _base) || '[
    {"id":"CP-001","grupo":"G","titulo":"Tela A","situacao":"aguardando","situacao_texto":"Aguardando: falha deixa ver dado de outra pessoa ZZCAMPO1","classe":"normal"},
    {"id":"CP-002","grupo":"G","titulo":"Tela B","situacao":"aberto","prioridade":1,"prioridade_motivo":"risco de injeção ZZCAMPO2","classe":"normal"},
    {"id":"CP-003","grupo":"G","titulo":"Tela C","situacao":"aberto","depende_de":"Segurança e LGPD ZZCAMPO3","classe":"normal"},
    {"id":"CP-004","grupo":"G","titulo":"Tela D","situacao":"concluido","referencia":"PR 9, corrige o bypass ZZCAMPO4","classe":"normal"},
    {"id":"CP-005","grupo":"G","titulo":"Tela E","situacao":"aberto","prazo":"antes da auditoria OWASP ZZCAMPO5","classe":"normal"},
    {"id":"CP-006","grupo":"G","titulo":"Tela F","situacao":"aberto","prazo":"até 10/01/2027, sem mais","classe":"normal"}
  ]'::jsonb,
  '{"criterios":[{"nivel":1,"texto":"reduz risco de segurança na produção ZZCRIT1"},{"nivel":2,"texto":"comercial"}]}'));
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('palavra da lista só na situação, no motivo, no depende de, na referência ou no prazo: segurança',
  (select string_agg(item_id || '=' || classe, ',' order by item_id) from time_agentes.backlog_itens
    where projeto_id = 'proj-a' and item_id like 'CP-%'),
  'CP-001=seguranca,CP-002=seguranca,CP-003=seguranca,CP-004=seguranca,CP-005=seguranca,CP-006=normal'),
 ('nenhum desses textos ficou gravado',
  (select count(*)::text from time_agentes.backlog_itens t where t::text ~ 'ZZCAMPO'), '0'),
 ('critério que fala de segurança não é guardado; o genérico é',
  (select string_agg(c->>'texto', ',') from time_agentes.projetos, jsonb_array_elements(criterios) c where id = 'proj-a'), 'comercial');

-- ---------- registros só de inclusão (vale até para o dono) ----------
insert into time_agentes.acessos(user_id, em, visao, resultado) values (null, now() - interval '200 days', 'teste_antigo', 'ok'),
 (null, now() - interval '1 hour', 'teste_recente', 'ok');
insert into time_agentes.jti_usados values ('jti-vencido-0001', now() - interval '1 hour');
insert into _chk(teste, obtido, esperado) values
 ('acessos: não altera', pg_temp.mexe('update time_agentes.acessos set resultado = ''ok'''), 'erro'),
 ('acessos: não apaga registro recente', pg_temp.mexe('delete from time_agentes.acessos where em > now() - interval ''1 day'''), 'erro'),
 ('acessos: apaga só o que passou de 180 dias', pg_temp.mexe('delete from time_agentes.acessos where visao = ''teste_antigo'''), '1'),
 ('acessos: não esvazia (truncate)', pg_temp.mexe('truncate time_agentes.acessos'), 'erro'),
 ('diário de sincronização: não altera', pg_temp.mexe('update time_agentes.backlog_sincronizacoes set resultado = ''aceita'''), 'erro'),
 ('diário de sincronização: não apaga', pg_temp.mexe('delete from time_agentes.backlog_sincronizacoes'), 'erro'),
 ('diário de sincronização: não esvazia', pg_temp.mexe('truncate time_agentes.backlog_sincronizacoes cascade'), 'erro'),
 ('histórico: não altera', pg_temp.mexe('update time_agentes.backlog_historico set novo = null'), 'erro'),
 ('histórico: não apaga', pg_temp.mexe('delete from time_agentes.backlog_historico'), 'erro');
-- retenção de 12 meses do diário e do histórico (decisão de 15/12/2026)
insert into time_agentes.backlog_sincronizacoes(projeto_id, recebida_em, resultado, motivo)
values ('proj-a', now() - interval '13 months', 'recusada', 'teste_antigo'),
       ('proj-a', now() - interval '11 months', 'recusada', 'teste_recente');
insert into time_agentes.backlog_historico(projeto_id, item_id, sinc_id, campo, anterior, novo, em)
select 'proj-a', 'BL-001', id, 'situacao', 'aberto', 'vigiar', now() - interval '13 months'
  from time_agentes.backlog_sincronizacoes where motivo = 'teste_antigo';
insert into time_agentes.backlog_historico(projeto_id, item_id, sinc_id, campo, anterior, novo, em)
select 'proj-a', 'BL-001', id, 'situacao', 'vigiar', 'aberto', now() - interval '11 months'
  from time_agentes.backlog_sincronizacoes where motivo = 'teste_recente';
insert into _chk(teste, obtido, esperado) values
 ('diário: não apaga linha de 11 meses', pg_temp.mexe($q$delete from time_agentes.backlog_sincronizacoes where motivo = 'teste_recente'$q$), 'erro'),
 ('histórico: não apaga linha de 11 meses', pg_temp.mexe($q$delete from time_agentes.backlog_historico where em < now() - interval '10 months' and em > now() - interval '12 months'$q$), 'erro');
select time_agentes._limpar();
insert into _chk(teste, obtido, esperado) values
 ('limpeza: diário e histórico com mais de 12 meses saem; os de 11 meses ficam',
  (select concat_ws('/', (select count(*) from time_agentes.backlog_sincronizacoes where motivo = 'teste_antigo'),
                         (select count(*) from time_agentes.backlog_sincronizacoes where motivo = 'teste_recente'),
                         (select count(*) from time_agentes.backlog_historico where em < now() - interval '12 months'),
                         (select count(*) from time_agentes.backlog_historico where em < now() - interval '10 months'))),
  '0/1/0/1'),
 ('limpeza por data: acessos com mais de 180 dias e jti vencido saem',
  (select concat_ws('/', (select count(*) from time_agentes.acessos where visao = 'teste_antigo'),
                         (select count(*) from time_agentes.jti_usados where jti = 'jti-vencido-0001'))), '0/0'),
 ('limpeza mantém jti ainda válido (não reaproveitável)',
  (select count(*)::text from time_agentes.jti_usados where jti = 'jti-de-teste-0001'), '1');
