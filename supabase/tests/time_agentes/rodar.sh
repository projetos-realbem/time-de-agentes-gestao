#!/usr/bin/env bash
# Testes de banco do Time de agentes (fases 1 e 2 e catálogo), no Docker local.
# Uso (na raiz do repositório):  bash supabase/tests/time_agentes/rodar.sh
#   TA_PG_CONTAINER  nome do container postgres:16 local (obrigatório)
#   TA_DB         banco PRÓPRIO destes testes (padrão: labdame_ta); é apagado e recriado
#   TA_SABOTAGEM  arquivo .sql aplicado depois das migrations, para provar que os testes falham
# Nunca aponta para banco remoto: fala só com o container local, via docker exec.
set -euo pipefail
C=${TA_PG_CONTAINER:?defina TA_PG_CONTAINER com o nome do container postgres:16 local}
DB=${TA_DB:-labdame_ta}
case "$DB" in labdame_ta*) ;; *) echo "TA_DB precisa começar com labdame_ta (proteção contra apagar outro banco)"; exit 2;; esac
cd "$(dirname "$0")/../../.."
T=supabase/tests/time_agentes
P() { docker exec -i -e PGOPTIONS="-c client_min_messages=warning" "$C" psql -U postgres -v ON_ERROR_STOP=1 -q "$@"; }

P -d postgres -c "drop database if exists $DB" -c "create database $DB" >/dev/null
P -d "$DB" < $T/00_supabase_stub.sql >/dev/null
echo "== Lab Dame (${LABDAME_SCHEMA:-referencia/labdame-schema.sql})"
P -d "$DB" < "${LABDAME_SCHEMA:-referencia/labdame-schema.sql}" >/dev/null
antes=$(P -d "$DB" < $T/05_foto_catalogo.sql)
for f in supabase/migrations/*time_agentes*.sql; do
  echo "== migration $f"
  P -d "$DB" < "$f" >/dev/null
done
# o arquivo do catálogo, como o dono aplica depois da migration f (contrato 8)
echo "== catálogo time_agentes/catalogo_agentes.sql"
P -d "$DB" < time_agentes/catalogo_agentes.sql >/dev/null
depois=$(P -d "$DB" < $T/05_foto_catalogo.sql)
if [ "$antes" != "$depois" ]; then echo "FALHOU: as migrations mudaram algo fora dos schemas do Time de agentes"; exit 1; fi
echo "ok: nada mudou em public, mynotes e auth"
if [ -n "${TA_SABOTAGEM:-}" ]; then echo "== SABOTAGEM $TA_SABOTAGEM"; P -d "$DB" < "$TA_SABOTAGEM" >/dev/null; fi

# cópia de exemplo gerada pelo leitor de verdade, a partir do backlog fictício
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
python3 -I time_agentes/leitor/ler_backlog.py $T/backlog_ficticio.md --dono Fulano \
  --commit 1111111111111111111111111111111111111111 --saida "$TMP/copia.json" >/dev/null

falhou=0
for f in $T/[1-9]*.sql; do
  echo "== teste $f"
  if ! cat $T/_comum.psql "$f" $T/_fim.psql | P -d "$DB" -v copia="$(cat "$TMP/copia.json")"; then falhou=1; fi
done
[ $falhou = 0 ] && echo "TODOS OS TESTES DE BANCO PASSARAM" || { echo "HÁ TESTES DE BANCO FALHANDO"; exit 1; }
