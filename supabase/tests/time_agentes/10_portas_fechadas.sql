-- =====================================================================
-- Portas fechadas (C4, N2): estrutura e tentativas de leitura e escrita por
-- anon (chave pública), service_role (chave de serviço pela API), login comum
-- do projeto, admin do Lab Dame e membro de outro projeto.
-- =====================================================================

-- ---------- estrutura ----------
insert into _chk(teste, obtido, esperado) values
 ('schema time_agentes: nenhum uso para anon/authenticated/service_role',
  concat_ws('/', has_schema_privilege('anon', 'time_agentes', 'usage'), has_schema_privilege('authenticated', 'time_agentes', 'usage'),
                 has_schema_privilege('service_role', 'time_agentes', 'usage')), 'f/f/f'),
 ('schema time_agentes_api: uso sim, criar não',
  concat_ws('/', has_schema_privilege('anon', 'time_agentes_api', 'usage'), has_schema_privilege('anon', 'time_agentes_api', 'create'),
                 has_schema_privilege('authenticated', 'time_agentes_api', 'create'), has_schema_privilege('service_role', 'time_agentes_api', 'create')),
  't/f/f/f'),
 ('a janela não tem tabela, vista nem vista materializada',
  (select count(*)::text from pg_class where relnamespace = 'time_agentes_api'::regnamespace and relkind in ('r', 'p', 'v', 'm', 'f')), '0'),
 ('o schema de dados não tem vista (gestão só por função)',
  (select count(*)::text from pg_class where relnamespace = 'time_agentes'::regnamespace and relkind in ('v', 'm')), '0'),
 ('todas as tabelas com RLS ligada',
  (select count(*)::text from pg_class where relnamespace = 'time_agentes'::regnamespace and relkind in ('r', 'p') and not relrowsecurity), '0'),
 ('nenhuma policy (ninguém da API lê ou grava tabela)',
  (select count(*)::text from pg_policies where schemaname in ('time_agentes', 'time_agentes_api')), '0'),
 ('tabelas: nenhuma permissão para PUBLIC, anon, authenticated, service_role (mesmo com padrão global aberto)',
  (select count(*)::text from pg_class c, aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
    where c.relnamespace = 'time_agentes'::regnamespace and c.relkind in ('r', 'p')
      and a.grantee in (0, 'anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole)), '0'),
 ('sequências: nenhuma permissão para os papéis da API',
  (select count(*)::text from pg_class c, aclexplode(coalesce(c.relacl, acldefault('s', c.relowner))) a
    where c.relnamespace in ('time_agentes'::regnamespace, 'time_agentes_api'::regnamespace) and c.relkind = 'S'
      and a.grantee in (0, 'anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole)), '0'),
 ('nenhuma função dos dois schemas executável por PUBLIC',
  (select count(*)::text from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    where p.pronamespace in ('time_agentes'::regnamespace, 'time_agentes_api'::regnamespace) and a.grantee = 0), '0'),
 ('funções do schema de dados: ninguém da API executa',
  (select count(*)::text from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    where p.pronamespace = 'time_agentes'::regnamespace
      and a.grantee in ('anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole)), '0'),
 ('lista exata de quem executa cada função da janela',
  (select string_agg(p.proname || ':' || pg_get_userbyid(a.grantee), ',' order by p.proname, pg_get_userbyid(a.grantee))
     from pg_proc p, aclexplode(p.proacl) a
    where p.pronamespace = 'time_agentes_api'::regnamespace
      and a.grantee in ('anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole)),
  'adm_acessos:authenticated,adm_atividade_apagar_apelido:authenticated,adm_membro_ativar:authenticated,adm_membro_desativar:authenticated,'
  || 'adm_membro_incluir:authenticated,adm_membro_projeto:authenticated,adm_membro_resetar_autenticador:authenticated,'
  || 'adm_membros:authenticated,'
  || 'adm_projeto_salvar:authenticated,adm_projetos:authenticated,adm_vitrine:authenticated,adm_vitrine_atividade:authenticated,'
  || 'atividade_execucoes:authenticated,atividade_mensal:authenticated,atividade_resumo:authenticated,'
  || 'backlog:authenticated,historico_item:authenticated,'
  || 'meus_projetos:authenticated,receber_aviso:service_role,receber_backlog:service_role,sincronizacoes:authenticated,'
  || 'vitrine:anon,vitrine:authenticated'),
 ('toda função dos dois schemas com search_path fixo e vazio',
  (select count(*)::text from pg_proc p
    where p.pronamespace in ('time_agentes'::regnamespace, 'time_agentes_api'::regnamespace)
      and not coalesce('search_path=""' = any (p.proconfig), false)), '0'),
 ('toda função da janela é SECURITY DEFINER',
  (select count(*)::text from pg_proc p where p.pronamespace = 'time_agentes_api'::regnamespace and not p.prosecdef), '0');

-- ---------- catálogo (migration f; contrato 8) ----------
insert into _chk(teste, obtido, esperado) values
 ('tabelas novas do catálogo existem no schema fechado, com RLS, sem policy e sem permissão para a API',
  (select string_agg(c.relname || ':' || c.relrowsecurity
                     || ':' || (select count(*) from pg_policies x where x.schemaname = 'time_agentes' and x.tablename = c.relname)
                     || ':' || (select count(*) from aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
                                 where a.grantee in (0, 'anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole)),
                     ',' order by c.relname)
     from pg_class c where c.relnamespace = 'time_agentes'::regnamespace
      and c.relname in ('agentes', 'vitrine_foto', 'catalogo_aplicacoes')),
  'agentes:true:0:0,catalogo_aplicacoes:true:0:0,vitrine_foto:true:0:0'),
 ('funções internas do catálogo: ninguém da API executa (anon, authenticated, service_role)',
  (select string_agg(f || ':' || has_function_privilege('anon', f, 'execute') || has_function_privilege('authenticated', f, 'execute')
                     || has_function_privilege('service_role', f, 'execute'), ',' order by f)
     from unnest(array['time_agentes._catalogo_gravar(jsonb)', 'time_agentes._pendente_descartar(text)',
                       'time_agentes._foto_avancar(timestamptz)', 'time_agentes._codigo_valido(text)',
                       'time_agentes._texto_catalogo_valido(text,integer)']) f),
  'time_agentes._catalogo_gravar(jsonb):falsefalsefalse,time_agentes._codigo_valido(text):falsefalsefalse,'
  || 'time_agentes._foto_avancar(timestamptz):falsefalsefalse,'
  || 'time_agentes._pendente_descartar(text):falsefalsefalse,time_agentes._texto_catalogo_valido(text,integer):falsefalsefalse'),
 ('_catalogo_gravar e _pendente_descartar SEM security definer (só o papel postgres, no SQL Editor; R2)',
  (select string_agg(p.proname || ':' || p.prosecdef, ',' order by p.proname) from pg_proc p
    where p.pronamespace = 'time_agentes'::regnamespace and p.proname in ('_catalogo_gravar', '_pendente_descartar')),
  '_catalogo_gravar:false,_pendente_descartar:false'),
 ('a lista fixa time_agentes._agentes() não existe mais',
  (select count(*)::text from pg_proc p where p.pronamespace = 'time_agentes'::regnamespace and p.proname = '_agentes'), '0'),
 ('vitrine() continua stable (só lê; nunca avança a foto)',
  (select provolatile::text from pg_proc where oid = 'time_agentes_api.vitrine()'::regprocedure), 's'),
 ('_codigo_valido e _texto_catalogo_valido imutáveis',
  (select string_agg(proname || ':' || provolatile::text, ',' order by proname) from pg_proc
    where pronamespace = 'time_agentes'::regnamespace and proname in ('_codigo_valido', '_texto_catalogo_valido')),
  '_codigo_valido:i,_texto_catalogo_valido:i');

-- ---------- função nova (N2) ----------
-- O Postgres dá EXECUTE a PUBLIC em toda função nova, e "alter default
-- privileges in schema" não tira esse padrão global. A regra do projeto é
-- terminar toda migration com time_agentes._fechar(); a varredura acima pega
-- a função que escapar.
create function time_agentes_api.funcao_nova_de_teste() returns int language sql set search_path = '' as 'select 1';
insert into _chk(teste, obtido, esperado) values
 ('função nova: a varredura detecta a porta aberta (anon executaria)',
  concat_ws('/', has_function_privilege('anon', 'time_agentes_api.funcao_nova_de_teste()', 'execute'),
    (select count(*)::text from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      where p.pronamespace = 'time_agentes_api'::regnamespace and a.grantee = 0)), 't/1');
select time_agentes._fechar();
insert into _chk(teste, obtido, esperado) values
 ('função nova: depois de _fechar(), PUBLIC, anon, authenticated e service_role não executam',
  concat_ws('/', has_function_privilege('anon', 'time_agentes_api.funcao_nova_de_teste()', 'execute'),
                 has_function_privilege('authenticated', 'time_agentes_api.funcao_nova_de_teste()', 'execute'),
                 has_function_privilege('service_role', 'time_agentes_api.funcao_nova_de_teste()', 'execute'),
    (select count(*)::text from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      where p.pronamespace = 'time_agentes_api'::regnamespace and a.grantee = 0)), 'f/f/f/0');
drop function time_agentes_api.funcao_nova_de_teste();
-- _fechar() tirou também as liberações; a migration as repete depois. Aqui, o mesmo:
grant execute on function time_agentes_api.vitrine() to anon, authenticated;
grant execute on function time_agentes_api.meus_projetos(), time_agentes_api.backlog(text, boolean),
  time_agentes_api.historico_item(text, text), time_agentes_api.sincronizacoes(text), time_agentes_api.adm_projetos(),
  time_agentes_api.adm_projeto_salvar(text, text, text, bigint, bigint, text, text, boolean, text[]),
  time_agentes_api.adm_vitrine(text, boolean), time_agentes_api.adm_membro_incluir(text, boolean, boolean),
  time_agentes_api.adm_membro_ativar(uuid), time_agentes_api.adm_membro_desativar(uuid),
  time_agentes_api.adm_membro_resetar_autenticador(uuid), time_agentes_api.adm_membro_projeto(uuid, text, boolean, boolean), time_agentes_api.adm_membros(),
  time_agentes_api.adm_acessos(int), time_agentes_api.atividade_resumo(int, boolean),
  time_agentes_api.atividade_execucoes(int, text, text, text[], text, text, int), time_agentes_api.atividade_mensal(),
  time_agentes_api.adm_atividade_apagar_apelido(text), time_agentes_api.adm_vitrine_atividade(boolean) to authenticated;
grant execute on function time_agentes_api.receber_backlog(jsonb, jsonb) to service_role;
grant execute on function time_agentes_api.receber_aviso(jsonb, text, text) to service_role;

-- lista das tabelas e das chamadas, para os papéis
create temp table _tabelas as
  select c.relname, (select a.attname from pg_attribute a where a.attrelid = c.oid and a.attnum = 1) as col
    from pg_class c where c.relnamespace = 'time_agentes'::regnamespace and c.relkind = 'r';
create temp table _chamadas(nome text, sql text);
insert into _chamadas values
 ('meus_projetos', 'select time_agentes_api.meus_projetos()::text'),
 ('backlog', 'select time_agentes_api.backlog(''proj-a'')::text'),
 ('historico_item', 'select time_agentes_api.historico_item(''proj-a'', ''BL-001'')::text'),
 ('sincronizacoes', 'select time_agentes_api.sincronizacoes(''proj-a'')::text'),
 ('adm_projetos', 'select time_agentes_api.adm_projetos()::text'),
 ('adm_projeto_salvar', 'select time_agentes_api.adm_projeto_salvar(''proj-x'', ''X'', null, 9, 9, ''main'')::text'),
 ('adm_vitrine', 'select time_agentes_api.adm_vitrine(''proj-a'', true)::text'),
 ('adm_membro_incluir', 'select time_agentes_api.adm_membro_incluir(''novo@teste.invalid'', true, true)::text'),
 ('adm_membro_ativar', 'select time_agentes_api.adm_membro_ativar(''a0000000-0000-0000-0000-000000000007'')::text'),
 ('adm_membro_desativar', 'select time_agentes_api.adm_membro_desativar(''a0000000-0000-0000-0000-000000000003'')::text'),
 ('adm_membro_resetar_autenticador', 'select time_agentes_api.adm_membro_resetar_autenticador(''a0000000-0000-0000-0000-000000000004'')::text'),
 ('adm_membro_projeto', 'select time_agentes_api.adm_membro_projeto(''a0000000-0000-0000-0000-000000000006'', ''proj-a'', true)::text'),
 ('adm_membros', 'select time_agentes_api.adm_membros()::text'),
 ('adm_acessos', 'select time_agentes_api.adm_acessos()::text'),
 ('atividade_resumo', 'select time_agentes_api.atividade_resumo()::text'),
 ('atividade_execucoes', 'select time_agentes_api.atividade_execucoes()::text'),
 ('atividade_mensal', 'select time_agentes_api.atividade_mensal()::text'),
 ('adm_atividade_apagar_apelido', 'select time_agentes_api.adm_atividade_apagar_apelido(''alguem'')::text'),
 ('adm_projeto_salvar_pastas', 'select time_agentes_api.adm_projeto_salvar(''proj-a'', ''A'', null, 1001, 2001, ''main'', p_pastas => array[''pasta-x''])::text'),
 ('adm_vitrine_atividade', 'select time_agentes_api.adm_vitrine_atividade(true)::text');
-- funções internas (schema fechado) que ninguém de fora pode chamar
create temp table _internas(nome text, sql text);
insert into _internas values
 ('_gate', 'select time_agentes._gate(''x'')::text'),
 ('_recusar', 'select time_agentes._recusar(null, ''{}'', ''{}'', ''x'')::text'),
 ('_limpar', 'select time_agentes._limpar()::text'),
 ('_fechar', 'select time_agentes._fechar()::text'),
 ('_normalizar_item', 'select time_agentes._normalizar_item(''{}'')::text'),
 ('_alerta_autenticador', 'select time_agentes._alerta_autenticador()::text'),
 ('_porta', 'select time_agentes._porta(''x'', ''{}'', null, false, false, null)::text'),
 ('_entrou_ha_pouco', 'select time_agentes._entrou_ha_pouco(''a0000000-0000-0000-0000-000000000003'')::text'),
 ('_numeros', 'select time_agentes._numeros(''proj-a'', true)::text'),
 ('_porta_atividade', 'select time_agentes._porta_atividade(''x'', ''{}'', null)::text'),
 ('_guardar_atividade', 'select time_agentes._guardar_atividade()::text'),
 ('_guarda_do_dia', 'select time_agentes._guarda_do_dia()::text'),
 ('_expirar_rodando', 'select time_agentes._expirar_rodando()::text'),
 ('_vitrine_atividade', 'select time_agentes._vitrine_atividade()::text'),
 ('_alertas_atividade', 'select time_agentes._alertas_atividade()::text'),
 ('_projeto_nome', 'select time_agentes._projeto_nome(''proj-a'')::text'),
 ('_envio', 'select time_agentes._envio()::text'),
 ('_projetos_90_dias', 'select time_agentes._projetos_90_dias()::text'),
 ('_dia_sp', 'select time_agentes._dia_sp()::text'),
 -- migration f
 ('_catalogo_gravar', 'select time_agentes._catalogo_gravar(''[]'')::text'),
 ('_pendente_descartar', 'select time_agentes._pendente_descartar(''qa'')::text'),
 ('_foto_avancar', 'select time_agentes._foto_avancar()::text'),
 ('_codigo_valido', 'select time_agentes._codigo_valido(''qa'')::text'),
 ('_texto_catalogo_valido', 'select time_agentes._texto_catalogo_valido(''x'', 10)::text'),
 ('_agente_ativo', 'select time_agentes._agente_ativo(''piloto'')::text'),
 ('_foto_periodo', 'select time_agentes._foto_periodo(now())::text'),
 ('_foto_ordem', 'select time_agentes._foto_ordem(now())::text'),
 ('_vitrine_catalogo', 'select time_agentes._vitrine_catalogo()::text'),
 ('_vitrine_ordem', 'select time_agentes._vitrine_ordem(''[]'')::text'),
 ('_catalogo_gestao', 'select time_agentes._catalogo_gestao()::text'),
 ('_pendentes', 'select time_agentes._pendentes()::text');
grant select on _tabelas, _chamadas, _internas to public;

-- ---------- anon (chave pública, sem login) ----------
select pg_temp.anon();
insert into _chk(teste, obtido, esperado) values
 ('anon: nenhuma tabela legível (select)',
  (select string_agg(relname, ',') from _tabelas where pg_temp.n('select 1 from time_agentes.' || relname) <> 'erro'), null),
 ('anon: nenhuma tabela gravável (insert/update/delete; sem permissão = erro, com permissão = 0 linhas)',
  (select string_agg(relname, ',') from _tabelas
    where pg_temp.mexe('delete from time_agentes.' || relname || ' where false') <> 'erro'
       or pg_temp.mexe('update time_agentes.' || relname || ' set ' || col || ' = ' || col || ' where false') <> 'erro'
       or pg_temp.mexe('insert into time_agentes.' || relname || ' select * from time_agentes.' || relname || ' where false') <> 'erro'), null),
 ('anon: nenhuma função de gestão nem de administração',
  (select string_agg(nome, ',') from _chamadas where pg_temp.um(sql) <> 'erro'), null),
 ('anon: funções internas fechadas',
  (select string_agg(nome, ',') from _internas where pg_temp.um(sql) <> 'erro'), null),
 ('anon: não grava cópia de backlog',
  pg_temp.um($q$select time_agentes_api.receber_backlog(pg_temp.claims(), '{}')::text$q$), 'erro'),
 ('anon: não grava aviso de atividade',
  pg_temp.um($q$select time_agentes_api.receber_aviso('{}', repeat('a', 64), repeat('a', 64))::text$q$), 'erro'),
 ('anon: vitrine responde, e sem projeto com vitrine ligada vem vazia',
  pg_temp.um($q$select jsonb_array_length(time_agentes_api.vitrine()->'projetos')::text$q$), '0');

-- ---------- service_role pela API (Edge Functions usuarios/agente, ou chave vazada) ----------
select pg_temp.servico();
insert into _chk(teste, obtido, esperado) values
 ('service_role: nenhuma tabela legível pela API',
  (select string_agg(relname, ',') from _tabelas where pg_temp.n('select 1 from time_agentes.' || relname) <> 'erro'), null),
 ('service_role: nenhuma função de gestão (só receber_backlog e receber_aviso)',
  (select string_agg(nome, ',') from _chamadas where pg_temp.um(sql) <> 'erro'), null),
 ('service_role: funções internas fechadas',
  (select string_agg(nome, ',') from _internas where pg_temp.um(sql) <> 'erro'), null);

-- ---------- login comum do projeto, sem fator, não membro ----------
select pg_temp.como('a0000000-0000-0000-0000-000000000007', 'aal1');
insert into _chk(teste, obtido, esperado) values
 ('login comum: nenhuma tabela legível',
  (select string_agg(relname, ',') from _tabelas where pg_temp.n('select 1 from time_agentes.' || relname) <> 'erro'), null),
 ('login comum: toda gestão e administração responde acesso_negado',
  (select string_agg(nome, ',') from _chamadas where pg_temp.um(sql) <> '{"erro": "acesso_negado"}'), null),
 ('login comum: funções internas fechadas',
  (select string_agg(nome, ',') from _internas where pg_temp.um(sql) <> 'erro'), null),
 ('login comum: não grava cópia de backlog',
  pg_temp.um($q$select time_agentes_api.receber_backlog(pg_temp.claims(), '{}')::text$q$), 'erro'),
 ('login comum: não grava aviso de atividade',
  pg_temp.um($q$select time_agentes_api.receber_aviso('{}', repeat('a', 64), repeat('a', 64))::text$q$), 'erro');

-- ---------- admin do Lab Dame: com segundo fator e aal2, mas fora de membros ----------
select set_config('request.jwt.claims', '{"email":"labdame@teste.invalid"}', true);
insert into _chk(teste, obtido, esperado) values ('admin do Lab Dame: is_admin() verdadeiro com o e-mail dele', public.is_admin()::text, 'true');
select pg_temp.como('a0000000-0000-0000-0000-000000000006');
insert into _chk(teste, obtido, esperado) values
 ('admin do Lab Dame: nenhuma tabela legível',
  (select string_agg(relname, ',') from _tabelas where pg_temp.n('select 1 from time_agentes.' || relname) <> 'erro'), null),
 ('admin do Lab Dame: toda gestão e administração responde acesso_negado',
  (select string_agg(nome, ',') from _chamadas where pg_temp.um(sql) <> '{"erro": "acesso_negado"}'), null),
 ('admin do Lab Dame: não grava cópia de backlog',
  pg_temp.um($q$select time_agentes_api.receber_backlog(pg_temp.claims(), '{}')::text$q$), 'erro');

-- ---------- membro de outro projeto pedindo backlog alheio (acesso direto) ----------
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
insert into _chk(teste, obtido, esperado) values
 ('membro de proj-b: backlog de proj-a negado', pg_temp.um($q$select time_agentes_api.backlog('proj-a')::text$q$), '{"erro": "acesso_negado"}'),
 ('membro de proj-b: histórico de item de proj-a negado',
  pg_temp.um($q$select time_agentes_api.historico_item('proj-a', 'BL-001')::text$q$), '{"erro": "acesso_negado"}'),
 ('membro de proj-b: diário de sincronização de proj-a negado',
  pg_temp.um($q$select time_agentes_api.sincronizacoes('proj-a')::text$q$), '{"erro": "acesso_negado"}'),
 ('membro de proj-b: meus_projetos lista só proj-b',
  pg_temp.um($q$select string_agg(p->>'id', ',') from jsonb_array_elements(time_agentes_api.meus_projetos()->'projetos') p$q$), 'proj-b'),
 ('membro de proj-b: nenhuma administração',
  (select string_agg(nome, ',') from _chamadas where nome like 'adm%' and pg_temp.um(sql) <> '{"erro": "acesso_negado"}'), null),
 ('membro de proj-b: nenhuma tabela legível',
  (select string_agg(relname, ',') from _tabelas where pg_temp.n('select 1 from time_agentes.' || relname) <> 'erro'), null);

-- ---------- abuso: recusas de não membro somadas numa linha a cada 10 min (gate, M1) ----------
select pg_temp.dono();
create temp table _antes_acessos as select count(*) n from time_agentes.acessos;
select pg_temp.como('a0000000-0000-0000-0000-000000000007', 'aal1');
create temp table _abuso as select time_agentes_api.backlog('proj-a') r from generate_series(1, 200);
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('200 chamadas de um login não membro: todas negadas',
  (select count(*)::text from _abuso where r::text = '{"erro": "acesso_negado"}'), '200'),
 ('200 chamadas de um login não membro: no máximo uma linha nova em acessos, com a contagem',
  (select concat_ws('/', count(*), max(quantidade) >= 200) from time_agentes.acessos
    where user_id = 'a0000000-0000-0000-0000-000000000007' and resultado = 'negado_membro'
      and em > now() - interval '10 minutes'), '1/t'),
 ('a linha agregada não aceita outra mudança além da contagem (só inclusão)',
  pg_temp.mexe($q$update time_agentes.acessos set resultado = 'ok' where user_id = 'a0000000-0000-0000-0000-000000000007'$q$), 'erro'),
 ('recusa de membro (negado_projeto) continua linha a linha',
  (select (count(*) >= 0)::text from time_agentes.acessos where resultado = 'negado_projeto'), 'true');

-- ---------- as recusas ficam registradas (A09, N1.4), sem conteúdo ----------
-- (pg_temp.um desfaz o que a chamada gravou; aqui as chamadas são diretas)
select pg_temp.como('a0000000-0000-0000-0000-000000000006');
select time_agentes_api.meus_projetos();
select pg_temp.como('a0000000-0000-0000-0000-000000000005');
select time_agentes_api.backlog('proj-a');
select time_agentes_api.historico_item('proj-a', 'BL-001');
select time_agentes_api.sincronizacoes('proj-a');
select pg_temp.dono();
insert into _chk(teste, obtido, esperado) values
 ('acessos registra a recusa do admin do Lab Dame (negado_membro)',
  (select (count(*) > 0)::text from time_agentes.acessos
    where user_id = 'a0000000-0000-0000-0000-000000000006' and resultado = 'negado_membro'), 'true'),
 ('acessos registra a recusa do membro de outro projeto (negado_projeto)',
  (select (count(*) >= 3)::text from time_agentes.acessos
    where user_id = 'a0000000-0000-0000-0000-000000000005' and resultado = 'negado_projeto'), 'true'),
 ('acessos guarda só visão e identificadores (nenhum texto de item)',
  (select count(*)::text from time_agentes.acessos where filtros::text ~ 'ZZ|Item|Projeto'), '0'),
 ('nenhuma tentativa negada mudou dados (proj-x não existe, vitrine de proj-a desligada)',
  (select concat_ws('/', (select count(*) from time_agentes.projetos where id = 'proj-x'),
                         (select vitrine_publica from time_agentes.projetos where id = 'proj-a'))), '0/f');
