#!/usr/bin/env bash
# Shared helpers for the V2 reconciliation rehearsal. Sourced, not executed.
# Needs PGHOST/PGPORT/PGUSER pointing at a scratch cluster you own.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../../.." && pwd)"
MIG="$REPO/lib/db/drizzle"

psql_db() { psql -X -q -v ON_ERROR_STOP=1 -d "$1" "${@:2}"; }

recreate_db() {
  psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "DROP DATABASE IF EXISTS \"$1\" WITH (FORCE)" -c "CREATE DATABASE \"$1\""
}

# The table drizzle-kit migrate creates; prod already has it.
create_drizzle_table() {
  psql_db "$1" -c 'CREATE SCHEMA IF NOT EXISTS drizzle;
    CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint);'
}

# Applies one migration file the way drizzle-kit migrate records it:
# hash = sha256 of the file, created_at = the journal "when" of that tag.
apply_migration() {
  local db="$1" file="$2" when="$3"
  local hash; hash="$(shasum -a 256 "$file" | cut -d' ' -f1)"
  psql_db "$db" -1 -f "$file" \
    -c "INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('$hash', $when)"
}

journal_when() { # tag -> when, from main's journal
  python3 -c "import json,sys; j=json.load(open('$MIG/meta/_journal.json')); print(next(e['when'] for e in j['entries'] if e['tag']==sys.argv[1]))" "$1"
}

# Journal "when" values of the production-only branch (origin/ui/apple-grade, 551a805).
prod_when() {
  case "$1" in
    0027_glamorous_lilandra) echo 1788095889026 ;;
    0028_nifty_vindicator)   echo 1788102647475 ;;
    0029_nostalgic_mandroid) echo 1788106936380 ;;
  esac
}

# Schema dump with the noise removed, for comparing two databases.
schema_dump() {
  pg_dump -s --no-owner --no-privileges -d "$1" \
    | grep -v -E '^(--|SET |SELECT pg_catalog.set_config|\\(un)?restrict )' | sed '/^$/d'
}
