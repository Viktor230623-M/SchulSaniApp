#!/usr/bin/env bash
# Full local rehearsal of the production reconciliation. Never point this at
# production: it drops and recreates databases. Needs a scratch Postgres 17
# reachable through PGHOST/PGPORT/PGUSER (superuser) and pg_dump/pg_restore.
#   PGHOST=localhost PGPORT=55432 PGUSER=postgres ./rehearse.sh
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
OUT="${OUT:-$(mktemp -d)}"
step() { printf '\n### %s\n' "$*"; }
fail() { echo "REHEARSAL FAILED: $*" >&2; exit 1; }
rows() { psql_db "$1" -tA -c "SELECT count(*) FROM drizzle.__drizzle_migrations"; }

case "${PGHOST:-}" in localhost|127.0.0.1|::1) ;; *) fail "PGHOST must be a local scratch server" ;; esac

build_prod_sim() { # db: main 0000-0026 + production branch 0027-0029 + synthetic data
  recreate_db "$1"; create_drizzle_table "$1"
  for f in "$MIG"/00[01]*.sql "$MIG"/002[0-6]*.sql; do
    apply_migration "$1" "$f" "$(journal_when "$(basename "$f" .sql)")"
  done
  for t in 0027_glamorous_lilandra 0028_nifty_vindicator 0029_nostalgic_mandroid; do
    apply_migration "$1" "$HERE/prod-branch/$t.sql" "$(prod_when "$t")"
  done
  psql_db "$1" -f "$HERE/seed_prod_sim.sql"
}

step "1. prod-shaped database"
build_prod_sim prod_sim
[ "$(rows prod_sim)" = 30 ] || fail "prod_sim history is not 30 rows"

step "2. backup + restore drill BEFORE the change (pg_dump -Fc, restore into a scratch DB)"
pg_dump -Fc --no-owner --no-privileges -d prod_sim -f "$OUT/before.dump"
recreate_db prod_restore
pg_restore --no-owner --no-privileges -d prod_restore "$OUT/before.dump"
diff <(schema_dump prod_sim) <(schema_dump prod_restore) >/dev/null || fail "restored schema differs"
for t in chat_messages chat_group_members news_replies news_reports user_blocks missions incident_reports users; do
  a=$(psql_db prod_sim -tA -c "SELECT md5(string_agg(x::text, '|' ORDER BY x::text)) FROM $t x")
  b=$(psql_db prod_restore -tA -c "SELECT md5(string_agg(x::text, '|' ORDER BY x::text)) FROM $t x")
  [ "$a" = "$b" ] || fail "restored $t differs"
done
echo "restore drill ok: schema and table digests identical"

step "3. preflight (read-only)"
psql_db prod_sim -f "$HERE/00_preflight.sql" > "$OUT/preflight.txt"
cat "$OUT/preflight.txt"

step "4. fault injection: drifted DB must abort and leave nothing behind"
build_prod_sim drift_sim
psql_db drift_sim -c 'ALTER TABLE chat_group_members DROP COLUMN muted'
if "$HERE/apply.sh" drift_sim >"$OUT/drift.log" 2>&1; then fail "drifted DB was reconciled"; fi
grep -q 'not in the post-0029 shape' "$OUT/drift.log" || fail "drift abort for the wrong reason: $(tail -3 "$OUT/drift.log")"
[ "$(rows drift_sim)" = 30 ] && [ "$(psql_db drift_sim -tA -c "SELECT to_regclass('incident_addenda') IS NULL")" = t ] || fail "drift left changes"
echo "drift abort ok"

step "5. fault injection: postcondition failure rolls back after the V2 SQL ran"
build_prod_sim orphan_sim
psql_db orphan_sim -c "ALTER TYPE user_role ADD VALUE 'ghost'" -c "UPDATE users SET role = 'ghost' WHERE id = 'u-sani2'"
if "$HERE/apply.sh" orphan_sim >"$OUT/orphan.log" 2>&1; then fail "orphan role was reconciled"; fi
grep -q 'reference a role key' "$OUT/orphan.log" || fail "orphan abort for the wrong reason: $(tail -3 "$OUT/orphan.log")"
[ "$(rows orphan_sim)" = 30 ] && [ "$(psql_db orphan_sim -tA -c "SELECT to_regclass('incident_addenda') IS NULL")" = t ] || fail "orphan left changes"
echo "postcondition rollback ok"

step "6. reconcile"
"$HERE/apply.sh" prod_sim 2>&1 | grep -v -E 'NOTICE|^(CREATE|ALTER|INSERT|UPDATE|DELETE|DROP|DO|SET|BEGIN)' || true
[ "$(rows prod_sim)" = 36 ] || fail "history is not 36 rows after reconcile"

step "7. second run must refuse"
if "$HERE/apply.sh" prod_sim >"$OUT/rerun.log" 2>&1; then fail "second run succeeded"; fi
grep -q 'expected 30 migration rows' "$OUT/rerun.log" || fail "rerun refused for the wrong reason"
[ "$(rows prod_sim)" = 36 ] || fail "rerun changed history"
echo "rerun refused ok"

step "8. verify (read-only)"
psql_db prod_sim -f "$HERE/20_verify.sql" | tee "$OUT/verify.txt"

step "9. apply later main migrations after reconciliation"
apply_migration prod_sim "$MIG/0033_third_saracen.sql" "$(journal_when 0033_third_saracen)"
[ "$(rows prod_sim)" = 37 ] || fail "history is not 37 rows after 0033"
[ "$(psql_db prod_sim -tA -c "SELECT report_ids = ARRAY['r1']::text[] AND addendum_ids = ARRAY[]::uuid[] FROM school_exports WHERE id = 'e-ready'")" = t ] \
  || fail "0033 did not backfill the pending export snapshot"

step "10. schema equals a fresh main install (0000-0033)"
recreate_db main_ref; create_drizzle_table main_ref
for f in "$MIG"/00*.sql; do apply_migration main_ref "$f" "$(journal_when "$(basename "$f" .sql)")"; done
if ! diff <(schema_dump main_ref) <(schema_dump prod_sim) > "$OUT/schema.diff"; then
  cat "$OUT/schema.diff"; fail "reconciled prod schema differs from fresh main"
fi
echo "schema identical to fresh main"

step "11. review path: main 0026 state + 0027-0033, same schema"
recreate_db review_sim; create_drizzle_table review_sim
for f in "$MIG"/00[01]*.sql "$MIG"/002[0-6]*.sql; do apply_migration review_sim "$f" "$(journal_when "$(basename "$f" .sql)")"; done
for f in "$MIG"/002[7-9]*.sql "$MIG"/003*.sql; do apply_migration review_sim "$f" "$(journal_when "$(basename "$f" .sql)")"; done
diff <(schema_dump main_ref) <(schema_dump review_sim) >/dev/null || fail "review schema differs"
echo "review schema identical"

step "12. restore drill AFTER the change: the pre-change dump still restores to the old state"
recreate_db prod_rollback
pg_restore --no-owner --no-privileges -d prod_rollback "$OUT/before.dump"
[ "$(rows prod_rollback)" = 30 ] && [ "$(psql_db prod_rollback -tA -c "SELECT to_regclass('incident_addenda') IS NULL")" = t ] \
  || fail "rollback restore is not the pre-change state"
diff <(schema_dump prod_restore) <(schema_dump prod_rollback) >/dev/null || fail "rollback schema differs from before"
echo "rollback restore ok"

printf '\nREHEARSAL PASSED (artifacts in %s)\n' "$OUT"
