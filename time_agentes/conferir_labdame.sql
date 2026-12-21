-- =====================================================================
-- Conferência SÓ DE LEITURA no projeto labdame, antes de aplicar a fase 1.
-- Não cria, não altera e não apaga nada. Rodar no SQL Editor (papel postgres).
-- Cada bloco diz o que se espera.
-- =====================================================================

-- 1. Colunas do Auth que a porta da gestão e a ativação usam.
--    Esperado: 15 linhas (aal e factor_status/factor_type são enums: udt_name aal_level etc.).
select table_name, column_name, udt_name
  from information_schema.columns
 where table_schema = 'auth'
   and (table_name, column_name) in (
     ('sessions', 'id'), ('sessions', 'user_id'), ('sessions', 'aal'), ('sessions', 'factor_id'), ('sessions', 'not_after'),
     ('mfa_factors', 'id'), ('mfa_factors', 'user_id'), ('mfa_factors', 'factor_type'), ('mfa_factors', 'status'), ('mfa_factors', 'created_at'), ('mfa_factors', 'friendly_name'),
     ('users', 'id'), ('users', 'email'), ('users', 'banned_until'), ('users', 'deleted_at'))
 order by 1, 2;

-- 2. Valores dos enums. Esperado: aal1/aal2/aal3; totp aparece em factor_type; verified em factor_status.
select 'aal_level' as tipo, enum_range(null::auth.aal_level)::text as valores
union all select 'factor_type', enum_range(null::auth.factor_type)::text
union all select 'factor_status', enum_range(null::auth.factor_status)::text;

-- 3. O papel postgres (dono das funções SECURITY DEFINER) lê o que precisa do Auth.
--    Esperado: tudo true. Se der false, a gestão falha fechada (ninguém entra).
select o as objeto, has_table_privilege('postgres', o, 'select') as le
  from unnest(array['auth.users', 'auth.mfa_factors', 'auth.sessions']) o
union all
select 'auth.uid()', has_function_privilege('postgres', 'auth.uid()', 'execute')
union all
select 'auth.jwt()', has_function_privilege('postgres', 'auth.jwt()', 'execute')
union all
select 'referenciar auth.users (FK de membros)', has_table_privilege('postgres', 'auth.users', 'references');

-- 3b. Para adm_membro_resetar_autenticador (migration c): o papel postgres apaga
--     fatores, sessões e refresh tokens de um login, e as colunas existem.
--     Esperado: tudo true e 2 linhas de colunas. Se der false, a função falha
--     inteira (nada é apagado nem suspenso) e o celular perdido volta a ser
--     tratado no painel do Supabase.
select o as objeto, has_table_privilege('postgres', o, 'delete') as apaga
  from unnest(array['auth.mfa_factors', 'auth.sessions', 'auth.refresh_tokens']) o;
select table_name, column_name, udt_name from information_schema.columns
 where table_schema = 'auth' and (table_name, column_name) in (('refresh_tokens', 'user_id'), ('refresh_tokens', 'session_id'))
 order by 1, 2;

-- 4. Nada do Time de agentes existe ainda. Esperado: 0 linhas.
select nspname from pg_namespace where nspname like 'time\_agentes%';

-- 5. Privilégios padrão do projeto (só para registro: as migrations fecham tudo de
--    qualquer forma, e o teste 10 prova isso com o pior caso).
select pg_get_userbyid(defaclrole) as papel, defaclnamespace::regnamespace as schema, defaclobjtype as tipo,
       defaclacl::text as acl
  from pg_default_acl order by 1, 2, 3;

-- 6. Papéis da API. Esperado: anon, authenticated e service_role existem; postgres não é superusuário.
select rolname, rolsuper, rolbypassrls from pg_roles
 where rolname in ('postgres', 'anon', 'authenticated', 'service_role') order by 1;

-- 7. Chaves: NÃO dá para conferir por SQL. No painel, Settings > API Keys:
--    se as chaves antigas (anon/service_role JWT) estiverem desativadas, a função precisa
--    receber a chave nova (sb_secret_) numa variável própria (ver LEIAME, passo 7).
--    Também no painel: Authentication > MFA com TOTP ligado; cadastro livre de login desligado;
--    Settings > API > Exposed schemas (anotar a lista atual).

-- =====================================================================
-- 8. Antes da migration e (fase 2, atividade dos agentes). Rodar DEPOIS de
--    a, b, c e d aplicadas; continua só de leitura.
-- =====================================================================

-- 8a. O que a migration e usa das anteriores. Esperado: 6 linhas, todas true.
select o as objeto, to_regprocedure(o) is not null as existe
  from unnest(array['time_agentes._porta(text,jsonb,text,boolean,boolean,text)', 'time_agentes._gate(text,jsonb,text,boolean,boolean)',
                    'time_agentes._fechar()', 'time_agentes._numeros(text,boolean)', 'time_agentes_api.adm_vitrine(text,boolean)',
                    'time_agentes_api.receber_backlog(jsonb,jsonb)']) o;
select 'membros.ve_atividade' as objeto, exists (select 1 from information_schema.columns
  where table_schema = 'time_agentes' and table_name = 'membros' and column_name = 've_atividade') as existe;

-- 8b. Nada da fase 2 existe ainda (primeira aplicação). Esperado: 0 linhas.
--     Se a migration e já tiver sido aplicada numa versão anterior desta
--     branch, aparecem as tabelas e a função antiga receber_aviso(jsonb, text);
--     a migration as mantém (create if not exists) e troca a função.
select c.relname from pg_class c
 where c.relnamespace = 'time_agentes'::regnamespace
   and c.relname in ('projeto_pastas', 'execucoes', 'execucoes_mensal', 'contadores', 'atividade_config', 'atividade_estado');
select p.oid::regprocedure from pg_proc p
 where p.pronamespace = 'time_agentes_api'::regnamespace and p.proname = 'receber_aviso';

-- 8c. Fuso de São Paulo e funções que a migration usa. Esperado: true, true.
select exists (select 1 from pg_timezone_names where name = 'America/Sao_Paulo') as fuso_sp,
       to_regprocedure('sha256(bytea)') is not null as sha256;

-- 8d. Regra atual dos resultados de acessos (a migration e acrescenta
--     'negado_atividade'). Esperado: 1 linha com a lista da migration c.
select conname, pg_get_constraintdef(oid) from pg_constraint
 where conrelid = 'time_agentes.acessos'::regclass and conname = 'acessos_resultado_check';

-- 8e. pg_cron (opcional, para agendar a guarda): esperado 0 ou 1 linha; a
--     migration não depende dele.
select extname, extversion from pg_extension where extname = 'pg_cron';

-- 8f. Depois de publicar a ta-aviso, conferir a origem com chamada real
--     (LEIAME, "Conferir a origem depois da publicação"). Não é SQL.

-- =====================================================================
-- 9. Antes da migration f (catálogo de agentes, pendentes, estimativa no
--    banco, foto dos números públicos). Rodar DEPOIS de a até e aplicadas;
--    continua só de leitura. Contrato: docs/design/monitor-horas/contrato.md, 2.4.
-- =====================================================================

-- 9a. Nenhuma execução com código fora dos dez (a chave estrangeira nova
--     exige que todo código exista no catálogo). Esperado: 0 linhas.
select 'execucoes' as tabela, agente, count(*) from time_agentes.execucoes
 where agente <> all (array['product-owner', 'ux-ui', 'arquiteto', 'dev-backend', 'dev-frontend', 'devops', 'qa-revisor',
                            'seguranca-lgpd', 'go-to-market', 'cientista-de-dados'])
 group by agente
union all
select 'execucoes_mensal', agente, count(*) from time_agentes.execucoes_mensal
 where agente <> all (array['product-owner', 'ux-ui', 'arquiteto', 'dev-backend', 'dev-frontend', 'devops', 'qa-revisor',
                            'seguranca-lgpd', 'go-to-market', 'cientista-de-dados'])
 group by agente;

-- 9b. Regras que a migration f troca. Esperado: 3 linhas: as duas regras da
--     lista fixa (execucoes e execucoes_mensal, com _agentes()) e
--     contadores_chave_check (sem 'pendente' ainda).
select conrelid::regclass as tabela, conname, pg_get_constraintdef(oid) as regra
  from pg_constraint
 where conrelid in ('time_agentes.execucoes'::regclass, 'time_agentes.execucoes_mensal'::regclass, 'time_agentes.contadores'::regclass)
   and contype = 'c'
   and (pg_get_constraintdef(oid) like '%_agentes()%' or conname = 'contadores_chave_check')
 order by 1, 2;

-- 9c. Nada da migration f existe ainda (primeira aplicação). Esperado: 0 linhas
--     e a função _agentes() ainda existe (true).
select c.relname from pg_class c
 where c.relnamespace = 'time_agentes'::regnamespace and c.relname in ('agentes', 'vitrine_foto', 'catalogo_aplicacoes');
select to_regprocedure('time_agentes._agentes()') is not null as lista_fixa_existe;

-- 9d. O que a migration f usa. Esperado: tudo true.
select o as objeto, to_regprocedure(o) is not null as existe
  from unnest(array['time_agentes._so_inclusao()', 'time_agentes._sem_truncate()', 'time_agentes._prazo_sem_sinal()',
                    'time_agentes._guarda_do_dia()', 'time_agentes._situacao_efetiva(text,timestamptz)',
                    'time_agentes._porta_atividade(text,jsonb,text,boolean)', 'sha256(bytea)',
                    'pg_advisory_xact_lock(bigint)']) o;

-- =====================================================================
-- 10. Depois da migration f e de cada aplicação do arquivo
--     time_agentes/catalogo_agentes.sql. Só leitura.
-- =====================================================================

-- 10a. Última aplicação do catálogo (R3). O "resumo" é o SHA-256 da lista
--      aplicada: aplicar o mesmo arquivo de novo devolve o mesmo resumo.
select aplicado_em, itens, resumo from time_agentes.catalogo_aplicacoes order by id desc limit 1;

-- 10b. Catálogo gravado, na ordem do fluxo (dono, versão, fator e família nunca
--      saem na vitrine). A coluna familia existe desde a migration g: antes
--      dela, tirar "familia" da consulta.
select ordem, codigo, situacao, nome, apoio, fator, familia, dono, versao from time_agentes.agentes
 where situacao <> 'pendente' order by ordem;

-- 10c. Pendentes (código, quando apareceu, quantas execuções). Conferir antes
--      de cadastrar um deles (LEIAME, "Catálogo de agentes").
select a.codigo, a.criado_em,
       (select count(*) from time_agentes.execucoes e where e.agente = a.codigo)
       + coalesce((select sum(m.quantidade) from time_agentes.execucoes_mensal m where m.agente = a.codigo), 0) as execucoes
  from time_agentes.agentes a where a.situacao = 'pendente' order by a.criado_em desc;

-- 10d. Estado da foto dos números públicos. corte: a hora cheia retratada;
--      conferido_ate: a última hora em que a regra dos 3 foi conferida;
--      gravada_em: quando a foto foi gravada. Esperado depois da migration:
--      corte preenchido.
select corte, conferido_ate, gravada_em from time_agentes.vitrine_foto;

-- =====================================================================
-- 11. Antes da migration g (campo familia no catálogo de agentes). Rodar
--     DEPOIS de a até f aplicadas; continua só de leitura. Contrato:
--     docs/design/fatores/contrato-familia.md, 2.6. Uma consulta de cada vez.
-- =====================================================================

-- 11a. Agentes cadastrados fora dos dez. Esperado: 0 linhas. Se vier alguma,
--      PARAR: a migration g preenche a família só dos dez, e um cadastrado
--      com fator e sem família faz a migration inteira falhar (nada gravado).
select codigo, situacao, fator from time_agentes.agentes
 where situacao <> 'pendente'
   and codigo <> all (array['product-owner', 'ux-ui', 'arquiteto', 'dev-backend', 'dev-frontend', 'devops', 'qa-revisor',
                            'seguranca-lgpd', 'go-to-market', 'cientista-de-dados'])
 order by codigo;

-- 11b. A coluna familia ainda não existe. Esperado: false. Se der true, a
--      migration g já foi aplicada (reaplicar não muda nada).
select exists (select 1 from information_schema.columns
                where table_schema = 'time_agentes' and table_name = 'agentes' and column_name = 'familia') as familia_existe;

-- 11c. A tabela do catálogo existe (migration f aplicada). Esperado: true.
select to_regclass('time_agentes.agentes') is not null as catalogo_existe;

-- =====================================================================
-- 12. Depois da migration g e de cada aplicação do arquivo
--     time_agentes/catalogo_agentes.sql. Só leitura. ANTES da g a coluna
--     familia não existe e esta consulta dá erro (é esperado; não rodar).
-- =====================================================================

-- 12a. Famílias com mais de um fator. Esperado: 0 linhas. A trava "um fator
--      por família" só vale ao aplicar o arquivo; um update direto na tabela
--      passa por fora dela (parecer de Segurança, B3). Se vier linha, alguém
--      mexeu na tabela por fora: reaplicar o arquivo (ele reescreve a tabela)
--      e conferir de novo.
select familia, count(*) as agentes, array_agg(distinct fator order by fator) as fatores
  from time_agentes.agentes
 where familia is not null
 group by familia
having count(distinct fator) > 1
 order by familia;
