#!/usr/bin/env bash
# Tests supabase/migrations against a throwaway local Postgres 15+ with a
# minimal stand-in for Supabase's auth schema and roles.
# Usage: scripts/test-db.sh   (needs initdb/pg_ctl/psql on PATH or in /usr/lib/postgresql/*/bin)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="$(dirname "$(command -v initdb 2>/dev/null || ls -d /usr/lib/postgresql/*/bin/initdb | tail -1)")"
TMP="$(mktemp -d)"
PORT=55432
cleanup() { "${RUN[@]}" "'$PGBIN/pg_ctl' -D '$TMP/data' -m immediate stop" >/dev/null 2>&1 || true; [ "${KEEP_LOG:-}" ] && cat "$TMP/log"; rm -rf "$TMP"; }
trap cleanup EXIT

if [ "$(id -u)" = "0" ]; then RUN=(su postgres -s /bin/bash -c); chown -R postgres "$TMP"; else RUN=(bash -c); fi
"${RUN[@]}" "'$PGBIN/initdb' -D '$TMP/data' -U postgres -A trust >/dev/null"
"${RUN[@]}" "'$PGBIN/pg_ctl' -D '$TMP/data' -o '-p $PORT -k $TMP' -l '$TMP/log' start -w >/dev/null"

PSQL=(psql -h "$TMP" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q)

# Minimal Supabase stand-in: roles + auth.users + auth.uid() reading the JWT sub.
"${PSQL[@]}" <<'SQL'
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
alter default privileges in schema public grant usage, select on sequences to anon, authenticated;
SQL

for f in "$ROOT"/supabase/migrations/*.sql; do "${PSQL[@]}" -f "$f"; done
"${PSQL[@]}" -f "$ROOT/supabase/tests/driver_tools_test.sql"
