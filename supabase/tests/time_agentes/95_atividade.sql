-- =====================================================================
-- Atividade dos agentes (migration 20261215e, fase 2; contrato da tela:
-- painel-gestao-tela-spec-v3-atividade.md, seções 1.1 e 9).
--   A. recebimento: lista fechada de campos e caracteres, projeto só por
--      pasta cadastrada, casamento início/fim, "sem sinal" (3 h)
--   B. três limites independentes (C6)
--   C. portas: anon, login comum, membro sem ve_atividade, aal1, suspenso
--   D. conteúdo: nada por apelido (C2), nada com mais de 90 dias (C8),
--      paginação, exportação, registro em acessos
--   E. guarda de 90 dias e recuperação de atraso (C8); contadores; mensal
--   F. administração: apagar por apelido, ve_atividade, pastas, vitrine
-- Apelidos e pastas fictícios marcados com ZZ.
-- …05 (leitor de proj-b) recebe ve_atividade: é o "gestor da ferramenta".
-- …03 e …04 são membros sem ve_atividade. …01 e …02 são administradores.
-- =====================================================================
create temp table _r(caso text primary key, r jsonb);
create temp table _lim(caso text, k int, r jsonb);
grant all on _r, _lim to public;

-- aviso como a função ta-aviso manda (ids e origem já resumidos)
create function pg_temp.av(p_tipo text, p_agente text, p_pasta text, p_apelido text, p_ses text, p_exe text,
  p_origem text default 'o1', p_extra jsonb default '{}') returns jsonb language sql volatile as $$
  select time_agentes_api.receber_aviso(
    jsonb_build_object('tipo', p_tipo, 'agente', p_agente, 'pasta', p_pasta, 'apelido', p_apelido, 'versao', '1.4.0',
                       'sessao', md5('s' || p_ses), 'execucao', md5('e' || p_exe)) || p_extra,
    encode(sha256(convert_to(p_origem, 'UTF8')), 'hex'))
$$;
create function pg_temp.ex(p_ses text, p_exe text) returns bigint language sql stable as $$
  select count(*) from time_agentes.execucoes where sessao = md5('s' || p_ses) and execucao = md5('e' || p_exe)
$$;
create function pg_temp.cont(p_chave text) returns int language sql stable as $$
  select coalesce(sum(quantidade), 0)::int from time_agentes.contadores where chave = p_chave and janela = date_trunc('hour', now())
$$;
create function pg_temp.ori(p text) returns text language sql immutable as $$
  select 'origem:' || encode(sha256(convert_to(p, 'UTF8')), 'hex')
$$;
grant execute on function pg_temp.av(text, text, text, text, text, text, text, jsonb), pg_temp.ex(text, text),
  pg_temp.cont(text), pg_temp.ori(text) to public;

insert into time_agentes.projeto_pastas(pasta, projeto_id) values ('pasta-a', 'proj-a');
update time_agentes.membros set ve_atividade = true where user_id = 'a0000000-0000-0000-0000-000000000005';

-- =====================================================================
-- A. Recebimento
-- =====================================================================
select pg_temp.servico();
insert into _r select 'f_ok', pg_temp.av('inicio', 'arquiteto', 'Pasta-A', 'ZZApelidoUm', '1', '1');
insert into _r select 'f_repetido', pg_temp.av('inicio', 'arquiteto', 'Pasta-A', 'ZZApelidoUm', '1', '1');
insert into _r select 'f_outro', pg_temp.av('inicio', 'qa-revisor', 'cliente-ZZSECRETO', 'ZZApelidoUm', '1', '2');
insert into _r select 'f_sem_projeto', pg_temp.av('inicio', 'devops', '(sem projeto)', 'ZZApelidoDois', '2', '1');
insert into _r select 'f_pasta_acento', pg_temp.av('inicio', 'ux-ui', 'Relatório ZZACENTO', 'ZZApelidoDois', '2', '2');
insert into _r select 'f_campo_a_mais', pg_temp.av('inicio', 'arquiteto', 'x', 'ZZApelidoUm', '9', '9', 'o1',
                                                   '{"pedido":"ZZPEDIDO"}');
insert into _r select 'f_campo_a_menos', time_agentes_api.receber_aviso('{"tipo":"inicio"}', repeat('a', 64));
insert into _r select 'f_agente_fora', pg_temp.av('inicio', 'general-purpose', 'x', 'ZZApelidoUm', '9', '9');
insert into _r select 'f_agente_qa', pg_temp.av('inicio', 'qa', 'x', 'ZZApelidoUm', '9', '9');
insert into _r select 'f_apelido_html', pg_temp.av('inicio', 'arquiteto', 'x', '<b>ZZ</b>', '9', '9');
insert into _r select 'f_apelido_formula', pg_temp.av('inicio', 'arquiteto', 'x', '=1+1', '9', '9');
insert into _r select 'f_apelido_email', pg_temp.av('inicio', 'arquiteto', 'x', 'alguem@example.com', '9', '9');
insert into _r select 'f_apelido_acento', pg_temp.av('inicio', 'arquiteto', 'x', 'ZZJoão', '9', '9');
insert into _r select 'f_apelido_espaco', pg_temp.av('inicio', 'arquiteto', 'x', 'ZZ Dois', '9', '9');
insert into _r select 'f_tipo', pg_temp.av('rodando', 'arquiteto', 'x', 'ZZApelidoUm', '9', '9');
insert into _r select 'f_versao_numero', pg_temp.av('inicio', 'arquiteto', 'x', 'ZZApelidoUm', '9', '9', 'o1', '{"versao":1}');
insert into _r select 'f_id_fora_inicio', pg_temp.av('inicio', 'arquiteto', 'x', 'ZZApelidoUm', '9', '9', 'o1',
                                                     '{"sessao":"agent-abc123"}');
insert into _r select 'f_id_fora_fim', pg_temp.av('fim', 'arquiteto', 'x', 'ZZApelidoUm', '1', '1', 'o1',
                                                  '{"execucao":"ABCDEF0123456789ABCDEF0123456789"}');
insert into _r select 'f_pasta_longa', pg_temp.av('inicio', 'arquiteto', repeat('p', 101), 'ZZApelidoUm', '9', '9');
insert into _r select 'f_origem_clara', time_agentes_api.receber_aviso(
  jsonb_build_object('tipo', 'inicio', 'agente', 'arquiteto', 'pasta', 'x', 'apelido', 'ZZApelidoUm', 'versao', '1.4.0',
                     'sessao', md5('s9'), 'execucao', md5('e9')), '203.0.113.7');
insert into _r select 'f_nao_objeto', time_agentes_api.receber_aviso('[1]', repeat('a', 64));
select pg_temp.dono();

insert into _chk(teste, obtido, esperado) values
 ('início válido: aceito; repetido com os mesmos ids: ignorado (uma linha só)',
  concat_ws('/', (select r->>'resultado' from _r where caso = 'f_ok'), (select r->>'resultado' from _r where caso = 'f_repetido'),
            pg_temp.ex('1', '1')), 'aceito/ignorado/1'),
 ('projeto: pasta cadastrada (sem diferenciar maiúsculas) vira o id; outra vira (outro); (sem projeto) fica; acento vira (outro)',
  (select string_agg(agente || '=' || projeto, ',' order by agente) from time_agentes.execucoes
    where apelido like 'ZZApelido%'), 'arquiteto=proj-a,devops=(sem projeto),qa-revisor=(outro),ux-ui=(outro)'),
 ('o nome da pasta não cadastrada não fica gravado em lugar nenhum',
  (select count(*)::text from (
     select row(e.*)::text t from time_agentes.execucoes e union all select row(c.*)::text from time_agentes.contadores c
     union all select row(a.*)::text from time_agentes.acessos a) x where t ~* 'zzsecreto|zzacento|relat'), '0'),
 ('linha gravada: rodando, horário do servidor, versão, ids resumidos; sem fim nem duração',
  (select concat_ws('/', situacao, inicio = now(), versao_plugin, sessao = md5('s1'), fim is null, duracao_s is null)
     from time_agentes.execucoes where sessao = md5('s1') and execucao = md5('e1')), 'rodando/t/1.4.0/t/t/t'),
 ('formato: campo a mais, a menos, agente fora da lista (inclusive "qa"), apelido com HTML, fórmula, e-mail, acento ou '
  || 'espaço, tipo, versão número, id fora do formato (início e fim), pasta longa, origem em claro e não objeto: recusados',
  (select string_agg(caso, ',' order by caso) from _r where caso like 'f\_%' escape '\'
      and r is distinct from '{"motivo": "formato", "resultado": "recusado"}'::jsonb),
  'f_ok,f_outro,f_pasta_acento,f_repetido,f_sem_projeto'),
 ('formato recusado não grava nada (nem execução, nem contador)',
  concat_ws('/', pg_temp.ex('9', '9'), pg_temp.cont('apelido:' || time_agentes._resumo('zzapelidoum'))), '0/3'),
 ('nenhum texto recebido fora da lista chega ao banco (pedido)',
  (select count(*)::text from time_agentes.execucoes e where row(e.*)::text ~ 'ZZPEDIDO'), '0');

-- meus_projetos antes de qualquer alerta: aviso recente e nenhum limite
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _r select 'meus_gestor_sem_alerta', time_agentes_api.meus_projetos();
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'meus_leitor', time_agentes_api.meus_projetos();
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'meus_adm', time_agentes_api.meus_projetos();
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('meus_projetos: gestor com ve_atividade e atividade_alerta falso (sem limite, aviso recente)',
  (select concat_ws('/', r->>'ve_atividade', r->>'atividade_alerta') from _r where caso = 'meus_gestor_sem_alerta'), 'true/false'),
 ('meus_projetos: administrador vê a atividade', (select r->>'ve_atividade' from _r where caso = 'meus_adm'), 'true'),
 ('meus_projetos: leitor sem o papel recebe ve_atividade falso e nenhuma chave atividade_alerta',
  (select concat_ws('/', r->>'ve_atividade', r ? 'atividade_alerta') from _r where caso = 'meus_leitor'), 'false/f');

-- ---------- fim ----------
update time_agentes.execucoes set inicio = now() - interval '120 seconds' where sessao = md5('s1') and execucao = md5('e1');
select pg_temp.servico();
insert into _r select 'fim_outro_apelido', pg_temp.av('fim', 'arquiteto', 'Pasta-A', 'ZZOutraPessoa', '1', '1');
insert into _r select 'fim_outro_agente', pg_temp.av('fim', 'devops', 'Pasta-A', 'ZZApelidoUm', '1', '1');
insert into _r select 'fim_ok', pg_temp.av('fim', 'arquiteto', 'qualquer', 'zzapelidoum', '1', '1');
insert into _r select 'fim_de_novo', pg_temp.av('fim', 'arquiteto', 'Pasta-A', 'ZZApelidoUm', '1', '1');
insert into _r select 'fim_sem_inicio', pg_temp.av('fim', 'arquiteto', 'Pasta-A', 'ZZApelidoUm', '7', '7');
insert into _r select 'retomada', pg_temp.av('inicio', 'arquiteto', 'Pasta-A', 'ZZApelidoUm', '1', '1');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('fim com outro apelido ou outro agente: ignorado (não fecha a execução)',
  concat_ws('/', (select r->>'resultado' from _r where caso = 'fim_outro_apelido'),
                 (select r->>'resultado' from _r where caso = 'fim_outro_agente')), 'ignorado/ignorado'),
 ('fim casado (apelido sem diferenciar maiúsculas): ok, com fim e duração pelo relógio do servidor',
  concat_ws('/', (select r->>'resultado' from _r where caso = 'fim_ok'),
    (select concat_ws('/', situacao, fim = now(), duracao_s) from time_agentes.execucoes
      where sessao = md5('s1') and execucao = md5('e1') and situacao <> 'rodando')), 'aceito/ok/t/120'),
 ('fim repetido: ignorado', (select r->>'resultado' from _r where caso = 'fim_de_novo'), 'ignorado'),
 ('fim sem início casado: ignorado e nenhuma linha criada',
  concat_ws('/', (select r->>'resultado' from _r where caso = 'fim_sem_inicio'), pg_temp.ex('7', '7')), 'ignorado/0'),
 ('início depois do fim (retomada): nova linha rodando; a fechada continua',
  concat_ws('/', (select r->>'resultado' from _r where caso = 'retomada'),
    (select string_agg(situacao, ',' order by situacao) from time_agentes.execucoes
      where sessao = md5('s1') and execucao = md5('e1'))), 'aceito/ok,rodando');

-- ---------- "rodando" velho (mais de 3 h) vira "sem sinal" ----------
insert into time_agentes.execucoes(agente, projeto, apelido, inicio, versao_plugin, sessao, execucao)
values ('ux-ui', 'proj-a', 'ZZVelho', now() - interval '4 hours', '1.4.0', md5('s8'), md5('e8'));
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _r select 'velho_lista', time_agentes_api.atividade_execucoes(p_apelido => 'ZZVelho');
insert into _r select 'velho_resumo', time_agentes_api.atividade_resumo(30);
insert into _r select 'velho_filtro', time_agentes_api.atividade_execucoes(p_situacoes => array['sem_sinal']);
select pg_temp.dono();
create temp table _velho_antes as select situacao from time_agentes.execucoes where sessao = md5('s8');
select pg_temp.servico();
insert into _r select 'qualquer_aviso', pg_temp.av('inicio', 'devops', 'x', 'ZZApelidoDois', '3', '3');
select pg_temp.dono();
create temp table _velho_depois as select situacao from time_agentes.execucoes where sessao = md5('s8');
update time_agentes.execucoes set inicio = now() - interval '4 hours 30 seconds' where sessao = md5('s8');
select pg_temp.servico();
insert into _r select 'velho_fim', pg_temp.av('fim', 'ux-ui', 'x', 'ZZVelho', '8', '8');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('rodando há mais de 3 h aparece como sem_sinal na lista, no filtro, nos números e fora do "agora", antes de a guarda gravar',
  concat_ws('/', (select r->'execucoes'->0->>'situacao' from _r where caso = 'velho_lista'),
    (select count(*) from _r, jsonb_array_elements(r->'execucoes') e where caso = 'velho_filtro' and e->>'apelido' = 'ZZVelho'),
    (select count(*) from _r, jsonb_array_elements(r->'agora') e where caso = 'velho_resumo' and e->>'agente' = 'ux-ui'
        and e->>'projeto' = 'proj-a'),
    (select a->>'sem_sinal' from _r, jsonb_array_elements(r->'agentes') a where caso = 'velho_resumo' and a->>'agente' = 'ux-ui'),
    (select situacao from _velho_antes)), 'sem_sinal/1/0/1/rodando'),
 ('o próximo aviso grava sem_sinal; um fim que chega depois fecha como ok',
  concat_ws('/', (select situacao from _velho_depois), (select r->>'resultado' from _r where caso = 'velho_fim'),
    (select situacao || ':' || duracao_s from time_agentes.execucoes where sessao = md5('s8'))), 'sem_sinal/aceito/ok:14430');

-- =====================================================================
-- B. Limites (C6): por apelido 120/h, por origem 600/h, global 6000/h
-- =====================================================================
select pg_temp.servico();
insert into _lim select 'apelido', k, pg_temp.av('inicio', 'devops', 'x', 'ZZAbuso', 'L' || k, 'L' || k, 'o2')
  from generate_series(1, 121) k;
insert into _r select 'lim_outro_apelido_mesma_origem', pg_temp.av('inicio', 'devops', 'x', 'ZZNormal', 'N1', 'N1', 'o2');
insert into _lim select 'origem', k, pg_temp.av('inicio', 'devops', 'x', 'ZZOrigem' || (k % 6), 'O' || k, 'O' || k, 'o3')
  from generate_series(1, 600) k;
insert into _r select 'lim_origem_601', pg_temp.av('inicio', 'devops', 'x', 'ZZOrigemExtra', 'O601', 'O601', 'o3');
insert into _r select 'lim_outra_origem', pg_temp.av('inicio', 'devops', 'x', 'ZZOrigemExtra', 'O602', 'O602', 'o4');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('apelido: 120 aceitos na hora, o 121º recusado por limite',
  concat_ws('/', (select count(*) from _lim where caso = 'apelido' and r->>'resultado' = 'aceito'),
    (select string_agg(k::text || ':' || (r->>'motivo'), ',') from _lim where caso = 'apelido' and r->>'resultado' = 'recusado')),
  '120/121:limite'),
 ('apelido estourado não derruba outro apelido da mesma origem',
  (select r->>'resultado' from _r where caso = 'lim_outro_apelido_mesma_origem'), 'aceito'),
 ('aviso recusado pelo limite do apelido não conta na origem nem no global',
  pg_temp.cont(pg_temp.ori('o2'))::text, '121'),
 ('origem: 600 aceitos (vários apelidos), o 601º recusado mesmo com apelido novo; outra origem passa',
  concat_ws('/', (select count(*) from _lim where caso = 'origem' and r->>'resultado' = 'aceito'),
    (select r->>'motivo' from _r where caso = 'lim_origem_601'), (select r->>'resultado' from _r where caso = 'lim_outra_origem')),
  '600/limite/aceito'),
 ('origem só embaralhada: nenhum endereço em claro nos contadores',
  (select count(*)::text from time_agentes.contadores where chave !~ '^(global|guarda|(apelido|origem):[0-9a-f]{64}|estouro:[a-z]+)$'), '0'),
 ('estouros registrados por tipo de limite (alerta BAIXO 3)',
  concat_ws('/', pg_temp.cont('estouro:apelido'), pg_temp.cont('estouro:origem'), pg_temp.cont('estouro:global')), '1/1/0');

-- global: leva o contador ao limite e confere que só ele recusa quem passou nos outros
update time_agentes.contadores set quantidade = 6000 where chave = 'global' and janela = date_trunc('hour', now());
select pg_temp.servico();
insert into _r select 'lim_global', pg_temp.av('inicio', 'devops', 'x', 'ZZGlobal', 'G1', 'G1', 'o5');
insert into _r select 'lim_global_apelido_estourado', pg_temp.av('inicio', 'devops', 'x', 'ZZAbuso', 'G2', 'G2', 'o6');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('global: acima de 6000 na hora, recusa (contou apelido e origem antes)',
  concat_ws('/', (select r->>'motivo' from _r where caso = 'lim_global'), pg_temp.cont('global'),
    pg_temp.cont('apelido:' || time_agentes._resumo('zzglobal')), pg_temp.cont('estouro:global')), 'limite/6001/1/1'),
 ('global: aviso de apelido estourado não soma no global (o global não vira interruptor pelas mãos de um só)',
  concat_ws('/', (select r->>'motivo' from _r where caso = 'lim_global_apelido_estourado'), pg_temp.cont('global'),
    pg_temp.cont(pg_temp.ori('o6'))), 'limite/6001/0');
update time_agentes.contadores set quantidade = 0 where chave = 'global' and janela = date_trunc('hour', now());

-- =====================================================================
-- C. Portas
-- =====================================================================
create temp table _cons(nome text, sql text);
insert into _cons values
 ('atividade_resumo', 'select time_agentes_api.atividade_resumo()::text'),
 ('atividade_execucoes', 'select time_agentes_api.atividade_execucoes()::text'),
 ('atividade_mensal', 'select time_agentes_api.atividade_mensal()::text');
grant select on _cons to public;

select pg_temp.anon();
insert into _chk(teste, obtido, esperado) values
 ('anon: nenhuma consulta de atividade (sem permissão)', (select string_agg(nome, ',') from _cons where pg_temp.um(sql) <> 'erro'), null);
select pg_temp.como('a0000000-0000-0000-0000-000000000007', 'aal1');
insert into _chk(teste, obtido, esperado) values
 ('login comum do projeto: acesso_negado',
  (select string_agg(nome, ',') from _cons where pg_temp.um(sql) <> '{"erro": "acesso_negado"}'), null);
select pg_temp.como('a0000000-0000-0000-0000-000000000006');
insert into _chk(teste, obtido, esperado) values
 ('admin do Lab Dame (aal2, fora de membros): acesso_negado',
  (select string_agg(nome, ',') from _cons where pg_temp.um(sql) <> '{"erro": "acesso_negado"}'), null);
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _chk(teste, obtido, esperado) values
 ('membro ativo com aal2 SEM ve_atividade: acesso_negado',
  (select string_agg(nome, ',') from _cons where pg_temp.um(sql) <> '{"erro": "acesso_negado"}'), null),
 ('membro sem ve_atividade: nem com parâmetro inválido recebe outro erro (não revela a regra)',
  pg_temp.um($q$select time_agentes_api.atividade_resumo(5)::text$q$), '{"erro": "acesso_negado"}');
select pg_temp.como('a0000000-0000-0000-0000-000000000005', 'aal1');
insert into _chk(teste, obtido, esperado) values
 ('membro com ve_atividade mas token aal1: acesso_negado',
  (select string_agg(nome, ',') from _cons where pg_temp.um(sql) <> '{"erro": "acesso_negado"}'), null);
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _chk(teste, obtido, esperado) values
 ('membro com ve_atividade e aal2: todas respondem sem erro',
  (select string_agg(nome, ',') from _cons where pg_temp.um(sql) ~ '"erro"|^erro$'), null),
 ('membro com ve_atividade não chama administração',
  concat_ws('/', pg_temp.um($q$select time_agentes_api.adm_atividade_apagar_apelido('ZZApelidoUm')::text$q$),
                 pg_temp.um($q$select time_agentes_api.adm_vitrine_atividade(true)::text$q$),
                 pg_temp.um($q$select time_agentes_api.adm_projeto_salvar('proj-b', 'B', null, 1002, 2001, 'oficial',
                                 p_pastas => array['zz-pasta'])::text$q$)),
  '{"erro": "acesso_negado"}/{"erro": "acesso_negado"}/{"erro": "acesso_negado"}'),
 ('membro com ve_atividade não grava aviso (só service_role)',
  pg_temp.um($q$select time_agentes_api.receber_aviso('{}', repeat('a', 64))::text$q$), 'erro');
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _chk(teste, obtido, esperado) values
 ('administrador do painel (ve_atividade desligado) vê a atividade',
  (select string_agg(nome, ',') from _cons where pg_temp.um(sql) ~ '"erro"|^erro$'), null);
select pg_temp.servico();
insert into _chk(teste, obtido, esperado) values
 ('service_role: nenhuma consulta de atividade', (select string_agg(nome, ',') from _cons where pg_temp.um(sql) <> 'erro'), null);
-- suspenso
select pg_temp.dono();
update time_agentes.membros set ativo = false, suspenso_em = now(), motivo_suspensao = 'manual'
 where user_id = 'a0000000-0000-0000-0000-000000000005';
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _chk(teste, obtido, esperado) values
 ('membro com ve_atividade suspenso: acesso_negado',
  (select string_agg(nome, ',') from _cons where pg_temp.um(sql) <> '{"erro": "acesso_negado"}'), null);
select pg_temp.dono();
update time_agentes.membros set ativo = true, suspenso_em = null, motivo_suspensao = null
 where user_id = 'a0000000-0000-0000-0000-000000000005';
-- registro das recusas (chamadas diretas: pg_temp.um desfaz)
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
select time_agentes_api.atividade_resumo(5);
select pg_temp.como('a0000000-0000-0000-0000-000000000005', 'aal1');
select time_agentes_api.atividade_resumo();
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('recusa por falta de ve_atividade fica em acessos como negado_atividade (sem motivo de parâmetro)',
  (select resultado || ':' || coalesce(filtros->>'motivo', '-') from time_agentes.acessos
    where visao = 'atividade_resumo' and user_id = 'a0000000-0000-0000-0000-000000000003' order by id desc limit 1),
  'negado_atividade:-'),
 ('recusa por aal1 fica em acessos (negado_aal)',
  (select resultado from time_agentes.acessos
    where visao = 'atividade_resumo' and user_id = 'a0000000-0000-0000-0000-000000000005' order by id desc limit 1), 'negado_aal');

-- =====================================================================
-- D. Conteúdo: nada por apelido (C2), nada com mais de 90 dias (C8)
-- =====================================================================
-- linhas antigas (a guarda do dia já rodou na carga do _comum, então ficam
-- na tabela até a próxima guarda)
insert into time_agentes.execucoes(agente, projeto, apelido, situacao, inicio, fim, duracao_s, versao_plugin, sessao, execucao) values
 ('go-to-market', 'proj-a', 'ZZAntigo', 'ok', now() - interval '200 days', now() - interval '200 days', 60, '1.4.0', md5('sA1'), md5('eA1')),
 ('go-to-market', 'proj-a', 'ZZAntigo', 'ok', now() - interval '91 days', now() - interval '91 days', 30, '1.4.0', md5('sA2'), md5('eA2')),
 ('go-to-market', 'proj-a', 'ZZQuase90', 'ok', now() - interval '89 days', now() - interval '89 days', 10, '1.4.0', md5('sA3'), md5('eA3'));
insert into time_agentes.execucoes(agente, projeto, apelido, situacao, inicio, versao_plugin, sessao, execucao) values
 ('go-to-market', '(outro)', 'ZZAntigo', 'rodando', now() - interval '95 days', '1.4.0', md5('sA4'), md5('eA4'));

select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _r select 'resumo', time_agentes_api.atividade_resumo(30);
insert into _r select 'resumo_90', time_agentes_api.atividade_resumo(90);
insert into _r select 'lista_um', time_agentes_api.atividade_execucoes(p_apelido => ' zzAPELIDOum ');
insert into _r select 'lista_antigo', time_agentes_api.atividade_execucoes(90, p_apelido => 'ZZAntigo');
insert into _r select 'lista_quase', time_agentes_api.atividade_execucoes(90, p_apelido => 'ZZQuase90');
insert into _r select 'lista_sem', time_agentes_api.atividade_execucoes(90);
insert into _r select 'lista_proj', time_agentes_api.atividade_execucoes(90, p_projeto => 'proj-a', p_situacoes => array['ok']);
insert into _r select 'pag1', time_agentes_api.atividade_execucoes(p_agente => 'devops', p_limite => 5);
insert into _r select 'pag2', time_agentes_api.atividade_execucoes(p_agente => 'devops', p_limite => 5,
                                                                   p_cursor => (select r->>'proximo' from _r where caso = 'pag1'));
do $$
declare c text; r jsonb; n int := 0; p int := 0;
begin
  loop
    r := time_agentes_api.atividade_execucoes(p_agente => 'devops', p_cursor => c);
    p := p + 1;
    n := n + jsonb_array_length(r->'execucoes');
    c := r->>'proximo';
    exit when c is null or p > 50;
  end loop;
  insert into _r values ('pag_total', jsonb_build_object('n', n, 'total', (r->>'total')::int, 'paginas', p));
end $$;
insert into _r select 'pag_cursor_sumido', time_agentes_api.atividade_execucoes(p_cursor => 'cfffffff');
insert into _r select 'p_dias', time_agentes_api.atividade_resumo(5);
insert into _r select 'p_dias_nulo', time_agentes_api.atividade_resumo(null);
insert into _r select 'p_lista_dias', time_agentes_api.atividade_execucoes(p_dias => 91);
insert into _r select 'p_agente', time_agentes_api.atividade_execucoes(p_agente => 'qa');
insert into _r select 'p_projeto', time_agentes_api.atividade_execucoes(p_projeto => 'Proj A');
insert into _r select 'p_situacao', time_agentes_api.atividade_execucoes(p_situacoes => array['ok', 'quebrado']);
insert into _r select 'p_apelido', time_agentes_api.atividade_execucoes(p_apelido => '<b>');
insert into _r select 'p_cursor', time_agentes_api.atividade_execucoes(p_cursor => '2026-12-01');
insert into _r select 'p_limite_tela', time_agentes_api.atividade_execucoes(p_limite => 101);
insert into _r select 'p_limite_5000', time_agentes_api.atividade_execucoes(p_limite => 5000);
select pg_temp.anon();
insert into _r select 'vitrine_desligada', time_agentes_api.vitrine();
select pg_temp.dono();

insert into _chk(teste, obtido, esperado) values
 ('C2: o resumo (agora, agentes, projetos, envio, alertas) não traz apelido nem chave "apelido" fora do tipo de limite',
  (select (r::text ~* 'zz' or (r - 'alertas')::text ~* 'apelido')::text from _r where caso = 'resumo'), 'false'),
 ('C2: nenhuma função da janela tem parâmetro de ordenação ou agrupamento',
  (select count(*)::text from pg_proc p, unnest(p.proargnames) a
    where p.pronamespace = 'time_agentes_api'::regnamespace and a ~* 'ordem|orden|agrup|group|order|rank|top'), '0'),
 ('C2: apelido só aparece como parâmetro de filtro na lista e no apagar a pedido do titular',
  (select string_agg(p.proname, ',' order by p.proname) from pg_proc p, unnest(p.proargnames) a
    where p.pronamespace = 'time_agentes_api'::regnamespace and a ~* 'apelido'), 'adm_atividade_apagar_apelido,atividade_execucoes'),
 ('resumo: chaves do topo e do período',
  (select concat_ws('/', (select string_agg(k, ',' order by k) from jsonb_object_keys(r) k),
                         (select string_agg(k, ',' order by k) from jsonb_object_keys(r->'periodo') k), r->'periodo'->>'dias')
     from _r where caso = 'resumo'),
  'agentes,agora,alertas,envio,gerado_em,periodo,projetos,projetos_90_dias/ate,desde,dias/30'),
 ('resumo: datas em ISO com o fuso de São Paulo',
  (select (r->>'gerado_em' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+-03:00$')::text from _r where caso = 'resumo'), 'true'),
 ('agora: só as rodando, sem apelido nem id, com agente, projeto, nome do projeto e início, do mais antigo ao mais novo',
  (select concat_ws('/', (select string_agg(distinct k, ',' order by k) from jsonb_array_elements(r->'agora') e, jsonb_object_keys(e) k),
     (select bool_and(a.v <= b.v) from (select o, (e->>'inicio')::timestamptz v from jsonb_array_elements(r->'agora') with ordinality x(e, o)) a
        join (select o, (e->>'inicio')::timestamptz v from jsonb_array_elements(r->'agora') with ordinality x(e, o)) b on b.o = a.o + 1))
     from _r where caso = 'resumo'), 'agente,inicio,projeto,projeto_nome/t'),
 ('agentes: só os com execução no período, em ordem alfabética do código, com os campos do contrato',
  (select concat_ws('/', (select string_agg(a->>'agente', ',') from jsonb_array_elements(r->'agentes') a),
     (select string_agg(distinct k, ',' order by k) from jsonb_array_elements(r->'agentes') a, jsonb_object_keys(a) k))
     from _r where caso = 'resumo'),
  'arquiteto,devops,qa-revisor,ux-ui/agente,com_duracao,duracao_ok_seg,duracao_seg,execucoes,falhou,interrompido,ok,rodando,sem_sinal,ultima_inicio'),
 ('agentes: arquiteto com 1 ok (120 s) e 1 rodando (a retomada); ux-ui com o sem_sinal fechado; duração total e só de ok',
  (select string_agg(concat_ws(':', a->>'agente', a->>'execucoes', a->>'ok', a->>'rodando', a->>'duracao_seg', a->>'com_duracao',
                               a->>'duracao_ok_seg'), ',')
     from _r, jsonb_array_elements(r->'agentes') a where caso = 'resumo' and a->>'agente' in ('arquiteto', 'ux-ui')),
  'arquiteto:2:1:1:120:1:120,ux-ui:2:1:1:14430:1:14430'),
 ('C8: período de 90 dias conta a de 89 dias e nunca as de 91, 95 e 200 dias',
  (select a->>'execucoes' from _r, jsonb_array_elements(r->'agentes') a where caso = 'resumo_90' and a->>'agente' = 'go-to-market'),
  '1'),
 ('C8: lista nunca devolve linha com mais de 90 dias (as antigas ainda estão na tabela)',
  concat_ws('/', (select jsonb_array_length(r->'execucoes') from _r where caso = 'lista_antigo'),
                 (select jsonb_array_length(r->'execucoes') from _r where caso = 'lista_quase'),
                 (select count(*) from time_agentes.execucoes where apelido = 'ZZAntigo')), '0/1/3'),
 ('projetos: cadastrados por nome, depois (outro), por último (sem projeto); nome nulo nos dois',
  (select string_agg(p->>'projeto' || '=' || coalesce(p->>'projeto_nome', 'nulo'), ',') from _r, jsonb_array_elements(r->'projetos') p
    where caso = 'resumo'), 'proj-a=Projeto A,(outro)=nulo,(sem projeto)=nulo'),
 ('projetos: campos do contrato',
  (select string_agg(distinct k, ',' order by k) from _r, jsonb_array_elements(r->'projetos') p, jsonb_object_keys(p) k where caso = 'resumo'),
  'duracao_seg,execucoes,nao_concluidas,ok,projeto,projeto_nome,rodando,ultima_inicio'),
 ('projetos_90_dias: só projeto e nome, inclui o de 89 dias',
  (select string_agg(p->>'projeto', ',') from _r, jsonb_array_elements(r->'projetos_90_dias') p where caso = 'resumo'),
  'proj-a,(outro),(sem projeto)'),
 ('alertas: limite agrupado só por tipo, sem apelido nem origem; dias_sem_aviso 0',
  (select concat_ws('/', (select string_agg(l->>'tipo' || ':' || (l->>'vezes'), ',') from jsonb_array_elements(r->'alertas'->'limite') l),
     (select string_agg(distinct k, ',' order by k) from jsonb_array_elements(r->'alertas'->'limite') l, jsonb_object_keys(l) k),
     r->'alertas'->>'dias_sem_aviso') from _r where caso = 'resumo'),
  'apelido:2,global:1,origem:1/primeira_em,tipo,ultima_em,vezes/0'),
 ('lista: filtro por apelido sem espaços nas pontas e sem diferença de maiúsculas; só as linhas dele; sem total',
  (select concat_ws('/', jsonb_array_length(r->'execucoes'),
     (select string_agg(distinct e->>'apelido', ',') from jsonb_array_elements(r->'execucoes') e), r ? 'total')
     from _r where caso = 'lista_um'), '3/ZZApelidoUm/f'),
 ('lista: campos de cada linha (tela)',
  (select string_agg(distinct k, ',' order by k) from _r, jsonb_array_elements(r->'execucoes') e, jsonb_object_keys(e) k
    where caso = 'lista_um'), 'agente,apelido,duracao_seg,fim,inicio,projeto,projeto_nome,situacao'),
 ('lista sem apelido: traz total (número)',
  (select concat_ws('/', jsonb_typeof(r->'total'), (r->>'total')::int = jsonb_array_length(r->'execucoes') + 0 or (r->>'tem_mais')::boolean)
     from _r where caso = 'lista_sem'), 'number/t'),
 ('lista: nunca devolve ids de sessão ou de execução',
  (select count(*)::text from _r where (caso like 'lista%' or caso like 'pag%' or caso like 'exp%') and r::text ~ '[0-9a-f]{32}'), '0'),
 ('paginação: 5 por página, cursor opaco, a 2ª página começa onde a 1ª parou, mesmo total',
  (select concat_ws('/', jsonb_array_length(p1.r->'execucoes'), p1.r->>'tem_mais', p1.r->>'proximo' ~ '^c[0-9a-f]+$',
     jsonb_array_length(p2.r->'execucoes'),
     ((p1.r->'execucoes'->4->>'inicio')::timestamptz >= (p2.r->'execucoes'->0->>'inicio')::timestamptz)::text,
     p1.r->>'total' = p2.r->>'total')
     from _r p1, _r p2 where p1.caso = 'pag1' and p2.caso = 'pag2'), '5/true/t/5/true/t'),
 ('paginação: percorrer tudo de 100 em 100 pelo cursor soma exatamente o total, em mais de uma página',
  (select concat_ws('/', r->>'n' = r->>'total', (r->>'paginas')::int > 1, r->>'n') from _r where caso = 'pag_total'),
  (select concat_ws('/', 't', 't', count(*)) from time_agentes.execucoes where agente = 'devops' and inicio >= now() - interval '30 days')),
 ('paginação: ordem decrescente dentro da página',
  (select bool_and(a.v >= b.v)::text from _r,
     lateral (select o, (e->>'inicio')::timestamptz v from jsonb_array_elements(r->'execucoes') with ordinality x(e, o)) a,
     lateral (select o, (e->>'inicio')::timestamptz v from jsonb_array_elements(r->'execucoes') with ordinality x(e, o)) b
    where caso = 'pag1' and b.o = a.o + 1), 'true'),
 ('paginação: cursor de linha que já não existe devolve página vazia',
  (select concat_ws('/', jsonb_array_length(r->'execucoes'), r->>'tem_mais') from _r where caso = 'pag_cursor_sumido'), '0/false'),
 ('sem exportação nesta versão: nenhum parâmetro de exportação na lista',
  (select count(*)::text from pg_proc p, unnest(p.proargnames) a
    where p.pronamespace = 'time_agentes_api'::regnamespace and p.proname like 'atividade%' and a ~* 'export'), '0'),
 ('parâmetros inválidos: dados_invalidos para quem vê a atividade',
  (select string_agg(caso, ',' order by caso) from _r where caso like 'p\_%' escape '\'
      and r is distinct from '{"erro": "dados_invalidos"}'::jsonb), null),
 ('vitrine com a atividade desligada (padrão): nenhuma chave de atividade',
  (select (r ? 'atividade')::text from _r where caso = 'vitrine_desligada'), 'false');

-- registro em acessos
insert into _chk(teste, obtido, esperado) values
 ('acessos: as consultas do gestor ficam registradas como ok',
  (select string_agg(distinct visao, ',' order by visao) from time_agentes.acessos
    where user_id = 'a0000000-0000-0000-0000-000000000005' and resultado = 'ok' and visao like 'atividade%'),
  'atividade_execucoes,atividade_resumo'),
 ('acessos: nenhuma linha de atividade marcada como exportação', (select count(*)::text from time_agentes.acessos
    where visao like 'atividade%' and exportou), '0'),
 ('acessos: filtro de apelido gravado só como true, nunca o texto (nem resumo)',
  (select concat_ws('/', count(*) filter (where filtros->'apelido' = 'true'::jsonb),
                         count(*) filter (where filtros::text ~* 'zz|[0-9a-f]{16}'))
     from time_agentes.acessos where visao = 'atividade_execucoes'), '5/0'),
 ('acessos: filtros da lista com dias, agente, projeto e situações',
  (select string_agg(distinct k, ',' order by k) from time_agentes.acessos a, jsonb_object_keys(a.filtros) k
    where visao = 'atividade_execucoes' and resultado = 'ok'), 'agente,apelido,dias,pagina,projeto,situacoes'),
 ('acessos: parâmetro inválido registrado como negado_parametro (dados_invalidos)',
  (select concat_ws('/', count(*), min(filtros->>'motivo')) from time_agentes.acessos
    where user_id = 'a0000000-0000-0000-0000-000000000005' and resultado = 'negado_parametro'), '10/dados_invalidos');

-- nenhum aviso há dias (sem execução recente) e o alerta em meus_projetos
create temp table _exec_backup as select * from time_agentes.execucoes;
create temp table _cont_backup as select * from time_agentes.contadores;
delete from time_agentes.execucoes where inicio >= now() - interval '3 days';
delete from time_agentes.contadores where chave like 'estouro:%';
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _r select 'resumo_sem', time_agentes_api.atividade_resumo(7);
insert into _r select 'meus_sem', time_agentes_api.meus_projetos();
select pg_temp.dono();
insert into time_agentes.execucoes overriding system value select * from _exec_backup b
 where not exists (select 1 from time_agentes.execucoes e where e.id = b.id);
insert into time_agentes.contadores select * from _cont_backup b where b.chave like 'estouro:%';
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _r select 'meus_limite', time_agentes_api.meus_projetos();
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('sem aviso há dias: dias_sem_aviso (a última é de 89 dias), limite vazio, envio com o último aviso',
  (select concat_ws('/', r->'alertas'->>'dias_sem_aviso', jsonb_array_length(r->'alertas'->'limite'),
     (r->'envio'->>'ultimo_aviso_em')::timestamptz < now() - interval '88 days') from _r where caso = 'resumo_sem'), '89/0/t'),
 ('meus_projetos: atividade_alerta liga com 3 ou mais dias sem aviso e com limite estourado',
  concat_ws('/', (select r->>'atividade_alerta' from _r where caso = 'meus_sem'),
                 (select r->>'atividade_alerta' from _r where caso = 'meus_limite')), 'true/true');

-- ---------- atualização automática (a cada 30 s na tela) ----------
create temp table _ac0 as select max(id) id from time_agentes.acessos;
-- adm2: já houve uma atualização automática há 16 minutos (fora da janela)
insert into time_agentes.acessos(user_id, em, visao, filtros, resultado)
values ('a0000000-0000-0000-0000-000000000002', now() - interval '16 minutes', 'atividade_resumo',
        '{"dias":30,"atualizacao":true}', 'ok');
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _r select 'auto1', time_agentes_api.atividade_resumo(30, true);
insert into _r select 'auto2', time_agentes_api.atividade_resumo(30, true);
insert into _r select 'auto3', time_agentes_api.atividade_resumo(7, true);
insert into _r select 'manual1', time_agentes_api.atividade_resumo(30);
insert into _r select 'manual2', time_agentes_api.atividade_resumo(30, false);
select pg_temp.como('a0000000-0000-0000-0000-000000000005', 'aal1');
insert into _r select 'auto_aal1', time_agentes_api.atividade_resumo(30, true);
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 'auto_leitor1', time_agentes_api.atividade_resumo(30, true);
insert into _r select 'auto_leitor2', time_agentes_api.atividade_resumo(30, true);
select pg_temp.como('a0000000-0000-0000-0000-000000000002');
insert into _r select 'auto_adm2_a', time_agentes_api.atividade_resumo(30, true);
insert into _r select 'auto_adm2_b', time_agentes_api.atividade_resumo(30, true);
select pg_temp.dono();
update time_agentes.membros set ve_atividade = false where user_id = 'a0000000-0000-0000-0000-000000000005';
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _r select 'auto_perdeu_papel', time_agentes_api.atividade_resumo(30, true);
select pg_temp.dono();
update time_agentes.membros set ve_atividade = true where user_id = 'a0000000-0000-0000-0000-000000000005';
insert into _chk(teste, obtido, esperado) values
 ('atualização automática: três chamadas aceitas, uma linha só em acessos (marcada atualizacao)',
  concat_ws('/', (select count(*) from _r where caso like 'auto_' || '%' and caso in ('auto1', 'auto2', 'auto3') and r ? 'agora'),
    (select count(*) from time_agentes.acessos where id > (select id from _ac0) and user_id = 'a0000000-0000-0000-0000-000000000005'
        and visao = 'atividade_resumo' and resultado = 'ok' and filtros->'atualizacao' = 'true'::jsonb)), '3/1'),
 ('chamada manual (sem p_atualizacao ou falso) grava sempre',
  (select count(*)::text from time_agentes.acessos where id > (select id from _ac0)
      and user_id = 'a0000000-0000-0000-0000-000000000005' and visao = 'atividade_resumo' and resultado = 'ok'
      and not filtros ? 'atualizacao'), '2'),
 ('atualização automática continua conferindo: aal1, sem papel e papel retirado recebem acesso_negado',
  concat_ws('/', (select r->>'erro' from _r where caso = 'auto_aal1'), (select r->>'erro' from _r where caso = 'auto_leitor1'),
                 (select r->>'erro' from _r where caso = 'auto_perdeu_papel')), 'acesso_negado/acesso_negado/acesso_negado'),
 ('atualização automática recusada grava sempre (negado_atividade duas vezes)',
  (select count(*)::text from time_agentes.acessos where id > (select id from _ac0)
      and user_id = 'a0000000-0000-0000-0000-000000000003' and resultado = 'negado_atividade'), '2'),
 ('atualização automática: depois de 15 minutos grava de novo (uma vez; a de 16 min é a preparada)',
  (select count(*)::text from time_agentes.acessos where id > (select id from _ac0)
      and user_id = 'a0000000-0000-0000-0000-000000000002' and visao = 'atividade_resumo' and em > now() - interval '1 minute'), '1');

-- =====================================================================
-- E. Guarda de 90 dias (C8)
-- =====================================================================
insert into time_agentes.contadores(chave, janela, quantidade) values
 ('global', date_trunc('hour', now()) - interval '3 days', 5),
 ('global', date_trunc('hour', now()) - interval '1 day', 7),
 ('estouro:origem', date_trunc('hour', now()) - interval '3 days', 1),
 ('estouro:origem', date_trunc('hour', now()) - interval '8 days', 1);
-- a guarda do dia já rodou: um aviso hoje não limpa
select pg_temp.servico();
insert into _r select 'guarda_nao_roda', pg_temp.av('inicio', 'devops', 'x', 'ZZGuarda', 'H1', 'H1', 'o7');
select pg_temp.dono();
create temp table _g0 as select count(*) n from time_agentes.execucoes where inicio < now() - interval '90 days';
-- dia novo (ou dias parados): apaga a marca do dia; o primeiro aviso roda a guarda
delete from time_agentes.contadores where chave = 'guarda';
select pg_temp.servico();
insert into _r select 'guarda_roda', pg_temp.av('inicio', 'devops', 'x', 'ZZGuarda', 'H2', 'H2', 'o7');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('guarda: com a marca do dia, o aviso não limpa (as 3 linhas antigas continuam)', (select n::text from _g0), '3'),
 ('guarda: no primeiro aviso do dia apaga tudo com mais de 90 dias (recupera atraso) e mantém a de 89',
  concat_ws('/', (select count(*) from time_agentes.execucoes where inicio < now() - interval '90 days'),
                 (select count(*) from time_agentes.execucoes where apelido = 'ZZQuase90'),
                 (select count(*) from time_agentes.contadores where chave = 'guarda')), '0/1/1'),
 ('guarda: soma em execucoes_mensal por mês, agente e situação (o rodando velho entra como sem_sinal)',
  (select string_agg(concat_ws(':', mes = date_trunc('month', (now() - interval '200 days') at time zone 'America/Sao_Paulo')::date,
                               agente, situacao, quantidade, duracao_total_s), ',' order by mes, situacao)
     from time_agentes.execucoes_mensal),
  't:go-to-market:ok:1:60,f:go-to-market:ok:1:30,f:go-to-market:sem_sinal:1:0'),
 ('execucoes_mensal: só mês, agente, situação, quantidade e duração (sem apelido, projeto ou ids)',
  (select string_agg(attname, ',' order by attnum) from pg_attribute
    where attrelid = 'time_agentes.execucoes_mensal'::regclass and attnum > 0 and not attisdropped),
  'mes,agente,situacao,quantidade,duracao_total_s'),
 ('contadores: limites guardados 2 dias (o de 3 dias sai, o de 1 dia fica); estouros 7 dias (3 dias fica, 8 sai)',
  concat_ws('/', (select string_agg(quantidade::text, ',' order by janela) from time_agentes.contadores
                   where chave = 'global' and janela < date_trunc('hour', now())),
                 (select count(*) from time_agentes.contadores where chave = 'estouro:origem' and janela < now() - interval '2 days')),
  '7/1');
-- rodar de novo (agendamento opcional pelo pg_cron) soma só o que venceu desde então
insert into time_agentes.execucoes(agente, projeto, apelido, situacao, inicio, fim, duracao_s, versao_plugin, sessao, execucao) values
 ('go-to-market', 'proj-a', 'ZZAntigo', 'ok', now() - interval '92 days', now() - interval '92 days', 5, '1.4.0', md5('sA5'), md5('eA5'));
select time_agentes._guardar_atividade();
select time_agentes._guardar_atividade();
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _r select 'mensal', time_agentes_api.atividade_mensal();
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('guarda chamada direto (como o pg_cron faria), duas vezes: soma uma vez só',
  concat_ws('/', (select count(*) from time_agentes.execucoes where apelido = 'ZZAntigo'),
                 (select sum(quantidade) from time_agentes.execucoes_mensal), (select sum(duracao_total_s) from time_agentes.execucoes_mensal)),
  '0/4/95'),
 ('mensal: por agente e mês, sem projeto nem apelido; campos do contrato',
  (select concat_ws('/', (select string_agg(distinct k, ',' order by k) from jsonb_array_elements(r->'meses') m, jsonb_object_keys(m) k),
                         r::text ~* 'zz|proj|outro|apelido') from _r where caso = 'mensal'),
  'agente,duracao_seg,execucoes,mes,nao_concluidas,ok,parcial/f'),
 ('mensal: go-to-market soma resumo antigo e detalhe recente (5 execuções, 105 s), uma linha por mês',
  (select concat_ws('/', sum((m->>'execucoes')::int), sum((m->>'duracao_seg')::int), count(*) = count(distinct m->>'mes'))
     from _r, jsonb_array_elements(r->'meses') m where caso = 'mensal' and m->>'agente' = 'go-to-market'), '5/105/t'),
 ('mensal: o mês corrente é parcial; até 12 meses; do mais recente ao mais antigo',
  (select concat_ws('/', bool_and((m->>'parcial')::boolean = (m->>'mes' = to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM'))),
                         min(m->>'mes') >= to_char((now() at time zone 'America/Sao_Paulo') - interval '11 months', 'YYYY-MM'),
                         (r->'meses'->0->>'mes') = max(m->>'mes'))
     from _r, jsonb_array_elements(r->'meses') m where caso = 'mensal' group by r), 't/t/t');

-- =====================================================================
-- F. Administração
-- =====================================================================
-- apagar por apelido (a pedido do titular)
create temp table _antes_ap as select count(*) n from time_agentes.execucoes where lower(apelido) = 'zzapelidoum';
create temp table _acessos_antes as select max(id) id from time_agentes.acessos;
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'apagar', time_agentes_api.adm_atividade_apagar_apelido(' zzAPELIDOum ');
insert into _r select 'apagar_de_novo', time_agentes_api.adm_atividade_apagar_apelido('ZZApelidoUm');
insert into _r select 'apagar_invalido', time_agentes_api.adm_atividade_apagar_apelido('<b>');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('apagar por apelido: {"ok": true}, sem quantidade; apaga todas as dele e só as dele',
  concat_ws('/', (select r::text from _r where caso = 'apagar'), (select n from _antes_ap),
    (select count(*) from time_agentes.execucoes where lower(apelido) = 'zzapelidoum'),
    (select count(*) > 0 from time_agentes.execucoes where apelido = 'ZZApelidoDois')), '{"ok": true}/3/0/t'),
 ('apagar de novo: {"ok": false}; apelido inválido: dados_invalidos',
  concat_ws('/', (select r::text from _r where caso = 'apagar_de_novo'), (select r->>'erro' from _r where caso = 'apagar_invalido')),
  '{"ok": false}/dados_invalidos'),
 ('apagar por apelido: registro em acessos sem o apelido (nem resumo)',
  (select string_agg(resultado || ':' || filtros::text, ',' order by id) from time_agentes.acessos
    where visao = 'adm_atividade_apagar_apelido' and id > (select id from _acessos_antes)),
  'ok:{},ok:{},negado_parametro:{"motivo": "dados_invalidos"}');

-- ve_atividade de um membro: pelo adm_membro_incluir (já existia)
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 've_liga', time_agentes_api.adm_membro_incluir('leitor@teste.invalid', true, false);
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 've_leitor_ligado', time_agentes_api.atividade_resumo(7);
insert into _r select 've_meus_ligado', time_agentes_api.meus_projetos();
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 've_desliga', time_agentes_api.adm_membro_incluir('leitor@teste.invalid', false, false);
insert into _r select 've_membros', time_agentes_api.adm_membros();
select pg_temp.como('a0000000-0000-0000-0000-000000000003');
insert into _r select 've_leitor_desligado', time_agentes_api.atividade_resumo(7);
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('ve_atividade: administrador liga pela inclusão, o membro passa a ver; desliga, volta a acesso_negado; continua ativo',
  concat_ws('/', (select r->>'ok' from _r where caso = 've_liga'), (select (r ? 'agora')::text from _r where caso = 've_leitor_ligado'),
    (select r->>'ve_atividade' from _r where caso = 've_meus_ligado'),
    (select r->>'ok' from _r where caso = 've_desliga'), (select r::text from _r where caso = 've_leitor_desligado'),
    (select ativo from time_agentes.membros where user_id = 'a0000000-0000-0000-0000-000000000003')),
  'true/true/true/true/{"erro": "acesso_negado"}/t'),
 ('adm_membros traz ve_atividade de cada membro',
  (select count(*)::text from _r, jsonb_array_elements(r->'membros') m where caso = 've_membros' and not (m ? 've_atividade')), '0');

-- pastas no cadastro do projeto (uma operação)
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'pasta_ok', time_agentes_api.adm_projeto_salvar('proj-b', 'Projeto B', null, 1002, 2001, 'oficial',
  p_pastas => array[' Meus Projetos ', 'zz-b', 'ZZ-B', '']);
insert into _r select 'pasta_conflito', time_agentes_api.adm_projeto_salvar('proj-b', 'ZZ Nome Novo', null, 1002, 2001, 'oficial',
  p_pastas => array['zz-b', 'pasta-a']);
insert into _r select 'pasta_invalida', time_agentes_api.adm_projeto_salvar('proj-b', 'Projeto B', null, 1002, 2001, 'oficial',
  p_pastas => array['../etc']);
insert into _r select 'pasta_muitas', time_agentes_api.adm_projeto_salvar('proj-b', 'Projeto B', null, 1002, 2001, 'oficial',
  p_pastas => (select array_agg('zz-' || k) from generate_series(1, 21) k));
insert into _r select 'pasta_nulo', time_agentes_api.adm_projeto_salvar('proj-b', 'Projeto B', null, 1002, 2001, 'oficial');
insert into _r select 'pastas_lista', time_agentes_api.adm_projetos();
select pg_temp.servico();
insert into _r select 'pasta_aviso', pg_temp.av('inicio', 'devops', 'Meus Projetos', 'ZZApelidoDois', 'P1', 'P1', 'o8');
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'pasta_vazia', time_agentes_api.adm_projeto_salvar('proj-b', 'Projeto B', null, 1002, 2001, 'oficial',
  p_pastas => '{}');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('pastas: salvar com a lista (pontas, maiúsculas, vazias e repetidas tratadas)',
  concat_ws('/', (select r::text from _r where caso = 'pasta_ok'),
    (select p->>'pastas' from _r, jsonb_array_elements(r->'projetos') p where caso = 'pastas_lista' and p->>'id' = 'proj-b')),
  '{"ok": true}/["meus projetos", "zz-b"]'),
 ('pastas: pasta de outro projeto recusa tudo (nem o nome muda)',
  concat_ws('/', (select r::text from _r where caso = 'pasta_conflito'),
    (select nome from time_agentes.projetos where id = 'proj-b')),
  '{"erro": "pasta_em_outro_projeto", "pasta": "pasta-a", "projeto": "proj-a"}/Projeto B'),
 ('pastas: inválida ou mais de 20: dados_invalidos',
  concat_ws('/', (select r->>'erro' from _r where caso = 'pasta_invalida'), (select r->>'erro' from _r where caso = 'pasta_muitas')),
  'dados_invalidos/dados_invalidos'),
 ('pastas: sem p_pastas, nada muda; adm_projetos traz a lista',
  concat_ws('/', (select r::text from _r where caso = 'pasta_nulo'),
    (select p->'pastas' from _r, jsonb_array_elements(r->'projetos') p where caso = 'pastas_lista' and p->>'id' = 'proj-b')),
  '{"ok": true}/["meus projetos", "zz-b"]'),
 ('pastas: aviso da pasta cadastrada (com espaço e maiúsculas) cai no projeto dela',
  (select projeto from time_agentes.execucoes where sessao = md5('sP1')), 'proj-b'),
 ('pastas: lista vazia remove todas as do projeto (as dos outros ficam)',
  concat_ws('/', (select r::text from _r where caso = 'pasta_vazia'),
    (select count(*) from time_agentes.projeto_pastas where projeto_id = 'proj-b'),
    (select count(*) from time_agentes.projeto_pastas where projeto_id = 'proj-a')), '{"ok": true}/0/1');

-- vitrine pública da atividade
select pg_temp.como('a0000000-0000-0000-0000-000000000001');
insert into _r select 'vit_liga', time_agentes_api.adm_vitrine_atividade(true);
select pg_temp.anon();
insert into _r select 'vit_ligada', time_agentes_api.vitrine();
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('vitrine: administrador liga a atividade pública', (select r::text from _r where caso = 'vit_liga'), '{"ok": true}'),
 ('vitrine: só "agora" e "hoje", por agente, só com números',
  concat_ws('/', (select string_agg(k, ',' order by k) from _r, jsonb_object_keys(r->'atividade') k where caso = 'vit_ligada'),
    (select string_agg(distinct k, ',' order by k) from _r, jsonb_array_elements(r->'atividade'->'agora') a, jsonb_object_keys(a) k
      where caso = 'vit_ligada'),
    (select string_agg(distinct k, ',' order by k) from _r, jsonb_array_elements(r->'atividade'->'hoje') a, jsonb_object_keys(a) k
      where caso = 'vit_ligada')), 'agora,hoje/agente,rodando/agente,execucoes'),
 ('vitrine: sem pessoa, projeto, horário nem duração',
  (select (r->'atividade')::text ~* 'zz|proj|outro|sem projeto|apelido|inicio|fim|duracao|[0-9]{4}-[0-9]{2}' from _r where caso = 'vit_ligada')::text,
  'false'),
 ('vitrine: rodando agora por agente (devops tem várias; ux-ui só a da pasta com acento)',
  (select concat_ws('/', (select (a->>'rodando')::int > 100 from jsonb_array_elements(r->'atividade'->'agora') a where a->>'agente' = 'devops'),
                         (select count(*) from jsonb_array_elements(r->'atividade'->'agora') a where a->>'agente' = 'ux-ui'))
     from _r where caso = 'vit_ligada'), 't/1');
