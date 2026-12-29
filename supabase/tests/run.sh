#!/usr/bin/env bash
# Loads every migration into an empty throwaway database and runs the access tests, once for each
# setting of Supabase's "Grant API access to new tables automatically".
# Needs a local Postgres 15+ you can create databases on (set PGHOST, PGUSER etc. as usual).
set -euo pipefail
cd "$(dirname "$0")"
db="clubconnect_test_$$"
trap 'dropdb --if-exists "$db" 2>/dev/null' EXIT
run() { psql -X -q -v ON_ERROR_STOP=1 -d "$db" "$@"; }
for auto_grant in off on; do
    echo "Automatic API access: $auto_grant"
    createdb "$db"
    run -v auto_grant="$auto_grant" -f 00_supabase_stub.sql
    for f in ../migrations/*.sql; do run -1 -f "$f"; done
    run -f 01_access_test.sql
    dropdb "$db"
done
