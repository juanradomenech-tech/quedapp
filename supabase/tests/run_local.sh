#!/usr/bin/env bash
# Prueba las migraciones y la RLS en un Postgres 15+ local desechable.
set -euo pipefail
DIR=$(cd "$(dirname "$0")/.." && pwd)
PGBIN=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | tail -1)}
TMP=$(mktemp -d)
"$PGBIN/initdb" -D "$TMP/data" -U postgres >/dev/null
"$PGBIN/pg_ctl" -D "$TMP/data" -o "-k $TMP -p 54329 -c listen_addresses=''" -l "$TMP/log" start >/dev/null
trap '"$PGBIN/pg_ctl" -D "$TMP/data" stop >/dev/null; rm -rf "$TMP"' EXIT
P="psql -h $TMP -p 54329 -U postgres -d postgres -v ON_ERROR_STOP=1 -q"
$P -f "$DIR/tests/local_auth_stub.sql"
$P -f "$DIR/migrations/20261130000001_schema.sql"
$P -f "$DIR/migrations/20261130000003_reservas.sql"
$P -f "$DIR/migrations/20261202000004_moderacion_y_baja.sql"
$P -f "$DIR/migrations/20261202000005_push.sql"
$P -f "$DIR/migrations/20261202000006_permisos_servidor.sql"
$P -f "$DIR/tests/rls_test.sql"
$P -f "$DIR/tests/moderacion_test.sql"
$P -f "$DIR/tests/push_test.sql"
