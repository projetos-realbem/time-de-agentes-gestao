-- =====================================================================
-- Time de agentes: campo "familia" (tipo de entrega) no catálogo de agentes.
--
-- Depois de 20261215a a f (não edita nenhuma delas). Desenho:
-- docs/design/fatores/contrato-familia.md (adendo ao contrato v2, seção 2);
-- docs/adr/0005-fator-por-familia-de-entrega.md (itens 5 a 11; trava do item
-- 8 decidida pelo dono em 21/12/2026: um fator por família).
--
-- Muda:
--   agentes              coluna nova familia ('documento', 'codigo', 'misto'
--                        ou vazia); regra "fator e família juntos"
--                        (agentes_fator_familia); os dez de hoje recebem a
--                        família pelo código, só onde já há fator
--   _catalogo_gravar     oito campos (entra familia); regra "juntos"; trava
--                        "um fator por família" (compara itens entre si, por
--                        isso fica aqui e não na tabela)
--   _catalogo_gestao     cada item ganha a chave familia (chega em
--                        atividade_resumo.catalogo e atividade_execucoes.catalogo)
-- Não toca: a vitrine e a foto (vitrine, _vitrine_catalogo, _vitrine_atividade,
--   _vitrine_ordem, _foto_*), _codigo_valido, receber_aviso, _pendentes,
--   _pendente_descartar, meus_projetos. A página pública e a TV não recebem a
--   família, como já não recebem o fator (RNF-06).
-- Não mexe em nenhum fator: os números vêm do arquivo
--   time_agentes/catalogo_agentes.sql (fonte única, ADR 0001), aplicado DEPOIS
--   desta migration.
--
-- Reaplicável: rodar de novo, ou depois do arquivo novo, não muda nada.
-- Mesmo padrão das anteriores: search_path vazio, _fechar() no fim e
-- liberações repetidas uma a uma. Nenhuma função nova.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. Tabela agentes: coluna, preenchimento e regras (contrato 2.1)
-- ---------------------------------------------------------------------
alter table time_agentes.agentes add column if not exists familia text;

alter table time_agentes.agentes drop constraint if exists agentes_familia_valida;
alter table time_agentes.agentes add constraint agentes_familia_valida
  check (familia is null or familia in ('documento', 'codigo', 'misto'));

-- Os dez de hoje, pelo código, só onde o fator não está vazio: em produção o
-- Cientista de dados ainda está sem fator e fica com os dois vazios até o
-- arquivo ser aplicado. "familia is null" evita desfazer, numa reaplicação,
-- uma família que o arquivo já tenha trocado.
update time_agentes.agentes a set familia = v.familia
  from (values ('product-owner', 'documento'), ('go-to-market', 'documento'), ('arquiteto', 'documento'),
               ('ux-ui', 'documento'), ('seguranca-lgpd', 'documento'),
               ('dev-backend', 'codigo'), ('dev-frontend', 'codigo'), ('devops', 'codigo'),
               ('qa-revisor', 'misto'), ('cientista-de-dados', 'misto')) v(codigo, familia)
 where a.codigo = v.codigo and a.fator is not null and a.familia is null;

-- Fator vazio se e somente se família vazia. O pendente já tem fator vazio
-- (agentes_situacao_coerente), então fica com família vazia. Agente
-- cadastrado fora dos dez, com fator, faz esta regra falhar e a migration
-- inteira é desfeita (bloco 11a da conferência mostra antes).
alter table time_agentes.agentes drop constraint if exists agentes_fator_familia;
alter table time_agentes.agentes add constraint agentes_fator_familia
  check ((fator is null) = (familia is null));

-- ---------------------------------------------------------------------
-- 2. _catalogo_gravar: oito campos, "juntos" e um fator por família
-- (contrato 2.2 e 2.3). Igual à da f no resto: sem security definer (R2),
-- falha inteira sem gravar nada, registra em catalogo_aplicacoes, não mexe
-- na foto, agente registrado não sai da lista.
-- ---------------------------------------------------------------------
create or replace function time_agentes._catalogo_gravar(p_lista jsonb)
returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  v_campos constant text[] := array['apoio', 'ciclo', 'codigo', 'dono', 'familia', 'fator', 'nome', 'versao'];
  v_item jsonb; v_i int := 0; v_cod text; v_n int; v_faltou text; v_resumo text;
begin
  if jsonb_typeof(p_lista) is distinct from 'array' or jsonb_array_length(p_lista) = 0 then
    raise exception 'catalogo_agentes: a lista tem de ser um array JSON com pelo menos um agente';
  end if;
  for v_item in select e from jsonb_array_elements(p_lista) e loop
    v_i := v_i + 1;
    if jsonb_typeof(v_item) is distinct from 'object'
       or (select array_agg(k order by k collate "C") from jsonb_object_keys(v_item) k) is distinct from v_campos then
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
    if v_faltou is null and jsonb_typeof(v_item->'familia') <> 'null'
       and (jsonb_typeof(v_item->'familia') <> 'string'
            or (v_item->>'familia') collate "C" not in ('documento', 'codigo', 'misto')) then
      v_faltou := 'familia';
    end if;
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
    if (jsonb_typeof(v_item->'fator') = 'null') <> (jsonb_typeof(v_item->'familia') = 'null') then
      raise exception 'catalogo_agentes: item % (%): "fator" e "familia" vêm os dois preenchidos ou os dois null', v_i, v_cod;
    end if;
  end loop;

  select string_agg(c, ', ') into v_faltou
    from (select e->>'codigo' c from jsonb_array_elements(p_lista) e group by 1 having count(*) > 1) d;
  if v_faltou is not null then
    raise exception 'catalogo_agentes: código repetido: %', v_faltou;
  end if;

  -- Um fator por família (ADR 0005, item 8; decidido pelo dono em
  -- 21/12/2026). Conta todos os itens com família, aposentados incluídos (o
  -- histórico deles continua na soma). Os valores de cada família não ficam
  -- no banco: mudar uma família é só trocar o fator de todos os agentes dela
  -- no arquivo; a trava garante que nenhum ficou para trás.
  select string_agg(format('família "%s" com fatores diferentes (%s)', d.familia, d.fatores), '; ' order by d.familia)
    into v_faltou
    from (select x.familia, string_agg(x.fator::text, ', ' order by x.fator) fatores
            from (select distinct e->>'familia' familia, (e->>'fator')::numeric fator
                    from jsonb_array_elements(p_lista) e where jsonb_typeof(e->'familia') = 'string') x
           group by x.familia having count(*) > 1) d;
  if v_faltou is not null then
    raise exception 'catalogo_agentes: %: todos os agentes da mesma família têm o mesmo fator (ADR 0005)', v_faltou;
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

  -- pendente que entra na lista passa à situação do ciclo, ganha a família e
  -- mantém as execuções
  insert into time_agentes.agentes as a (codigo, situacao, nome, apoio, ordem, fator, familia, dono, versao)
  select e->>'codigo', e->>'ciclo', e->>'nome', e->>'apoio', o::int,
         case when jsonb_typeof(e->'fator') = 'number' then (e->>'fator')::numeric end,
         e->>'familia', e->>'dono', e->>'versao'
    from jsonb_array_elements(p_lista) with ordinality x(e, o)
  on conflict (codigo) do update
     set situacao = excluded.situacao, nome = excluded.nome, apoio = excluded.apoio, ordem = excluded.ordem,
         fator = excluded.fator, familia = excluded.familia, dono = excluded.dono, versao = excluded.versao;

  v_n := jsonb_array_length(p_lista);
  v_resumo := encode(sha256(convert_to(p_lista::text, 'UTF8')), 'hex');
  insert into time_agentes.catalogo_aplicacoes(aplicado_em, itens, resumo) values (now(), v_n, v_resumo);
  return jsonb_build_object('itens', v_n, 'resumo', v_resumo);
end $$;

-- ---------------------------------------------------------------------
-- 3. Catálogo da gestão com a família (contrato 2.4). Igual à da f, mais a
-- chave familia ('documento', 'codigo', 'misto' ou null). Mesma porta de
-- sempre: só chega por atividade_resumo e atividade_execucoes. A conta da
-- estimativa não usa a família.
-- ---------------------------------------------------------------------
create or replace function time_agentes._catalogo_gestao()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('codigo', a.codigo, 'nome', a.nome, 'apoio', a.apoio, 'fator', a.fator,
                                               'familia', a.familia,
                                               'ativo', time_agentes._agente_ativo(a.situacao), 'ciclo', a.situacao,
                                               'dono', a.dono, 'versao', a.versao) order by a.ordem), '[]'::jsonb)
    from time_agentes.agentes a where a.situacao <> 'pendente'
$$;

-- ---------------------------------------------------------------------
-- Fecha tudo e libera uma a uma (N2). Mesma lista da migration f: nenhuma
-- função nova na API.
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
