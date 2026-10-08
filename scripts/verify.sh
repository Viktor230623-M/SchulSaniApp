#!/usr/bin/env bash
# Gauntlet C1 — Verifikations-Harness (ein Befehl, laeuft auch in CI).
#
#   pnpm run verify
#
# Reihenfolge: schnelle statische Checks zuerst (brechen sofort ab), dann
# Abhaengigkeiten, dann die Test-Suite. Exit 1 beim ersten Fehler.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

step() { printf "\n\033[1;36m== %s ==\033[0m\n" "$1"; }
fail() { printf "\033[1;31mVERIFY FAILED: %s\033[0m\n" "$1"; exit 1; }

step "Typecheck (alle Workspaces)"
pnpm run typecheck || fail "Typecheck"

step "Selbsttest der Compliance-Checks (schlagen sie bei Fehlern an?)"
node --test scripts/compliance-checks.test.mjs || fail "compliance-checks.test"

step "Rechtstext-Links (Impressum/Datenschutz/Kontoloeschung)"
node scripts/check_legal_links.mjs || fail "check_legal_links"

step "Oeffentliche Seiten (Inhalt, strukturierte Daten, Discovery-Dateien)"
node public-site/build.mjs --check || fail "public-site/out veraltet"
node --test public-site/test/site.test.mjs || fail "public-site site.test"
if command -v nginx >/dev/null 2>&1; then
  node public-site/test/local-nginx.mjs || fail "public-site http.test (nginx)"
else
  echo "nginx nicht installiert — HTTP-Test der oeffentlichen Seiten uebersprungen"
fi

step "DSFA-Massnahmen umgesetzt"
node scripts/check_dsfa_measures.mjs || fail "check_dsfa_measures"

step "Betreiber-Identitaet konsistent"
node scripts/check_identity_consistency.mjs || fail "check_identity_consistency"

step "Migrations-Konsistenz (keine orphanen SQL-Dateien)"
node scripts/check_migrations.mjs || fail "check_migrations"

step "Drizzle-Schema-Check (Migrationen == Schema)"
(cd lib/db && DATABASE_URL="postgresql://x@localhost:5432/x" pnpm check) || fail "drizzle-kit check"

step "Secret-Scan (Working Tree + Git-History)"
node scripts/check_secrets.mjs || fail "check_secrets"

step "Abhaengigkeits-Audit (dokumentierte Allowlist)"
node scripts/check_audit.mjs || fail "check_audit (neue/unbelegte CVEs)"

step "Domaenen-Tests (Rechte, Rollenvorlagen, Berichtsschema)"
(cd lib/domain && pnpm exec vitest run) || fail "vitest (domain)"

step "Migrationstests (frisch und Upgrade von V1)"
(cd lib/db && pnpm exec vitest run) || fail "vitest (db-Migrationen)"

step "API-Testsuite"
(cd artifacts/api-server && pnpm exec vitest run) || fail "vitest (api-server)"

printf "\n\033[1;32mVERIFY OK — alle C1-Pruefungen gruen.\033[0m\n"
