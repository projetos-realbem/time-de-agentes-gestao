#!/usr/bin/env bash
# QA do BL-029 (campo familia): a ordem de publicação executada de verdade, com os ARQUIVOS reais
# (a migration g inteira e o arquivo do catálogo), e não uma cópia do preenchimento (o H3 do 97 simula).
# Critérios: CA-92, CA-95, CA-96 e a reaplicação (contrato-familia 2.8 e 7).
#   1. migrations a..f e o catálogo ANTIGO (sete campos, os nove fatores antigos, Cientista sem fator):
#      o estado de produção antes da publicação; mais um pendente com execução concluída
#   2. arquivo NOVO antes da g: recusado, nada gravado (CA-96, primeira metade)
#   3. migration g: nove com família e o fator antigo, Cientista e pendente com os dois vazios;
#      estimativa e vitrine iguais às de antes (CA-95)
#   4. migration g de novo: nada muda (CA-95, "aplicá-la de novo")
#   5. arquivo ANTIGO depois da g: recusado, nada gravado (CA-96, segunda metade)
#   6. arquivo novo: dez com 60/40/50 e a família (CA-92); de novo: nada muda; a g de novo: nada muda
# Uso (na raiz):  TA_PG_CONTAINER=rudder-pg bash supabase/tests/time_agentes/qa_ordem_publicacao.sh
# Só o container local, via docker exec. Banco próprio (labdame_ta_qa_ordem), apagado e recriado.
set -euo pipefail
C=${TA_PG_CONTAINER:?defina TA_PG_CONTAINER com o nome do container postgres:16 local}
DB=${TA_DB_ORDEM:-labdame_ta_qa_ordem}
case "$DB" in labdame_ta*) ;; *) echo "TA_DB_ORDEM precisa começar com labdame_ta"; exit 2;; esac
cd "$(dirname "$0")/../../.."
T=supabase/tests/time_agentes
G0=supabase/migrations/20261215g_time_agentes_familia.sql
# TA_QA_MIGRATION_G: outra cópia da g, só para provar que este roteiro falha (sabotagem local)
G=${TA_QA_MIGRATION_G:-$G0}
P() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$C" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
Q() { P -d "$DB" -At -c "$1"; }
falhou=0
confere() { # nome, obtido, esperado
  if [ "$2" == "$3" ]; then echo "ok      $1"; else echo "FALHOU  $1"; echo "   esperado: $3"; echo "   obtido:   $2"; falhou=1; fi
}
# estado completo: agentes (todas as colunas), quantas aplicações, a estimativa da gestão e a vitrine pública
ESTADO="select concat_ws(' | ',
  (select string_agg(row(a.*)::text, ';' order by a.codigo) from time_agentes.agentes a),
  (select count(*) from time_agentes.catalogo_aplicacoes))"
AGENTES="select string_agg(concat_ws(':', codigo, coalesce(familia, '-'), coalesce(fator::text, '-')), ',' order by ordem nulls last, codigo)
  from time_agentes.agentes"
EST="select (time_agentes_api.atividade_resumo(30) - 'gerado_em' - 'periodo' - 'catalogo')::text"
VIT="select (time_agentes_api.vitrine())::text"
# a estimativa e a vitrine lidas como na tela: gestor (…01 é administrador no stub) e visitante
como_adm="select set_config('request.jwt.claims', json_build_object('sub','a0000000-0000-0000-0000-000000000001','role','authenticated','aal','aal2','session_id','50000000-0000-0000-0000-000000000001')::text, false); set role authenticated;"
como_anon="select set_config('request.jwt.claims', '{\"role\":\"anon\"}', false); set role anon;"
est() { P -d "$DB" -At -c "$como_adm" -c "$EST" | tail -1; }
vit() { P -d "$DB" -At -c "$como_anon" -c "$VIT" | tail -1; }

# o arquivo antigo, de sete campos (o que está aplicado em produção antes da publicação)
ANTIGO=$(cat <<'EOF'
select time_agentes._catalogo_gravar($$[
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
]$$::jsonb);
EOF
)

P -d postgres -c "drop database if exists $DB" -c "create database $DB" >/dev/null
P -d "$DB" < $T/00_supabase_stub.sql >/dev/null
P -d "$DB" < "${LABDAME_SCHEMA:-referencia/labdame-schema.sql}" >/dev/null
for f in supabase/migrations/*time_agentes*.sql; do
  [ "$f" = "$G0" ] && continue
  P -d "$DB" < "$f" >/dev/null
done
echo "== 1. a..f e o catálogo antigo (estado de produção)"
echo "$ANTIGO" | P -d "$DB" >/dev/null
# o administrador do stub vê a atividade; uma execução concluída por papel, e um pendente (fictícios)
P -d "$DB" >/dev/null <<'EOF'
insert into auth.users(id, email) values ('a0000000-0000-0000-0000-000000000001', 'adm1@teste.invalid');
insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status)
  values ('f0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'autenticador', 'totp', 'verified');
insert into auth.sessions(id, user_id, aal, factor_id)
  values ('50000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'aal2', 'f0000000-0000-0000-0000-000000000001');
insert into time_agentes.membros(user_id, fator_id, admin_painel, ativo, ativado_em, ve_atividade)
  values ('a0000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000001', true, true, now() - interval '2 days', true);
update time_agentes.atividade_config set vitrine_ligada = true;
insert into time_agentes.agentes(codigo, situacao) values ('zz-qa-pend', 'pendente');
insert into time_agentes.execucoes(agente, projeto, apelido, situacao, inicio, fim, duracao_s, versao_plugin, sessao, execucao)
select a.codigo, '(outro)', 'QZOrdem', 'ok', now() - interval '2 days', now() - interval '2 days' + interval '600 seconds', 600, '1.4.0',
       md5('qs' || a.codigo), md5('qe' || a.codigo)
  from time_agentes.agentes a;
select time_agentes._foto_avancar(now());
EOF
confere "1 estado de produção: fatores antigos, Cientista sem fator, coluna familia ainda não existe" \
  "$(Q "select string_agg(concat_ws(':', codigo, coalesce(fator::text, '-')), ',' order by ordem) from time_agentes.agentes where situacao <> 'pendente'")/$(Q "select exists (select 1 from information_schema.columns where table_schema='time_agentes' and table_name='agentes' and column_name='familia')")" \
  "product-owner:22,cientista-de-dados:-,go-to-market:115,arquiteto:63,ux-ui:80,dev-backend:36,dev-frontend:52,qa-revisor:31,seguranca-lgpd:60,devops:75/f"
est0=$(est); vit0=$(vit); estado0=$(Q "$ESTADO")
confere "1 controle: a estimativa existe e cita o Cientista e o pendente em sem_fator" \
  "$(P -d "$DB" -At -c "$como_adm" -c "select (time_agentes_api.atividade_resumo(30)->'estimativa'->'sem_fator')::text" | tail -1)" \
  '["cientista-de-dados", "zz-qa-pend"]'

echo "== 2. arquivo novo ANTES da migration g"
if P -d "$DB" < time_agentes/catalogo_agentes.sql > /dev/null 2>/tmp/qa_ordem_err_$$; then r=aceito; else r=recusado; fi
confere "2 arquivo novo sem a g: recusado pela regra dos campos (CA-96)" \
  "$r/$(grep -c 'os campos têm de ser exatamente' /tmp/qa_ordem_err_$$ || true)" "recusado/1"
rm -f /tmp/qa_ordem_err_$$
confere "2 nada gravado (agentes e catalogo_aplicacoes iguais)" "$(Q "$ESTADO")" "$estado0"

echo "== 3. migration g (o arquivo inteiro)"
P -d "$DB" < "$G" >/dev/null
confere "3 nove com família e o fator antigo; Cientista e pendente com os dois vazios (CA-95)" "$(Q "$AGENTES")" \
  "product-owner:documento:22,cientista-de-dados:-:-,go-to-market:documento:115,arquiteto:documento:63,ux-ui:documento:80,dev-backend:codigo:36,dev-frontend:codigo:52,qa-revisor:misto:31,seguranca-lgpd:documento:60,devops:codigo:75,zz-qa-pend:-:-"
confere "3 a estimativa da gestão não mudou (CA-95)" "$(est)" "$est0"
confere "3 a vitrine pública não mudou, byte a byte (CA-95, CA-116)" "$(vit)" "$vit0"
confere "3 nenhuma aplicação de catálogo registrada pela migration" "$(Q "select count(*) from time_agentes.catalogo_aplicacoes")" "1"
estado1=$(Q "$ESTADO")

echo "== 4. migration g de novo"
P -d "$DB" < "$G" >/dev/null
confere "4 reaplicar a g não muda nada (CA-95)" "$(Q "$ESTADO")" "$estado1"

echo "== 5. arquivo ANTIGO depois da g"
if echo "$ANTIGO" | P -d "$DB" > /dev/null 2>/tmp/qa_ordem_err_$$; then r=aceito; else r=recusado; fi
confere "5 arquivo de sete campos com a g: recusado pela regra dos campos (CA-96)" \
  "$r/$(grep -c 'os campos têm de ser exatamente' /tmp/qa_ordem_err_$$ || true)" "recusado/1"
rm -f /tmp/qa_ordem_err_$$
confere "5 nada gravado" "$(Q "$ESTADO")" "$estado1"

echo "== 6. arquivo novo depois da g"
P -d "$DB" < time_agentes/catalogo_agentes.sql >/dev/null
confere "6 dez com família e 60/40/50; o pendente continua sem os dois (CA-92)" "$(Q "$AGENTES")" \
  "product-owner:documento:60,cientista-de-dados:misto:50,go-to-market:documento:60,arquiteto:documento:60,ux-ui:documento:60,dev-backend:codigo:40,dev-frontend:codigo:40,qa-revisor:misto:50,seguranca-lgpd:documento:60,devops:codigo:40,zz-qa-pend:-:-"
confere "6 a estimativa muda na hora e o Cientista sai de sem_fator (CA-94)" \
  "$(P -d "$DB" -At -c "$como_adm" -c "select (time_agentes_api.atividade_resumo(30)->'estimativa'->'sem_fator')::text" | tail -1)" '["zz-qa-pend"]'
confere "6 a vitrine continua sem familia e sem fator" \
  "$(P -d "$DB" -At -c "$como_anon" -c "select (v::text ~* 'familia')::text || '/' || (select count(*) from jsonb_array_elements(v->'catalogo') c where c ? 'fator' or c ? 'familia') from (select time_agentes_api.vitrine() v) x" | tail -1)" "false/0"
estado2=$(Q "select (select string_agg(row(a.*)::text, ';' order by a.codigo) from time_agentes.agentes a)")
resumo2=$(Q "select resumo from time_agentes.catalogo_aplicacoes order by id desc limit 1")
P -d "$DB" < time_agentes/catalogo_agentes.sql >/dev/null
confere "6 reaplicar o arquivo não muda a tabela e dá o mesmo resumo" \
  "$(Q "select (select string_agg(row(a.*)::text, ';' order by a.codigo) from time_agentes.agentes a)")/$(Q "select resumo from time_agentes.catalogo_aplicacoes order by id desc limit 1")" \
  "$estado2/$resumo2"
P -d "$DB" < "$G" >/dev/null
confere "6 reaplicar a g depois do arquivo não muda a tabela" \
  "$(Q "select (select string_agg(row(a.*)::text, ';' order by a.codigo) from time_agentes.agentes a)")" "$estado2"

P -d postgres -c "drop database if exists $DB" >/dev/null
[ $falhou = 0 ] && echo "ORDEM DE PUBLICAÇÃO: TODOS OS CASOS PASSARAM" || { echo "ORDEM DE PUBLICAÇÃO: HÁ CASOS FALHANDO"; exit 1; }
