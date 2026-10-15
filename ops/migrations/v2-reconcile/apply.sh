#!/usr/bin/env bash
# Applies 10_reconcile.sql to the database named by $1 (a libpq URL or name).
# Hashes are computed here from the exact files psql will include.
#   ./apply.sh "$DATABASE_URL"
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MIG="$(cd "$HERE/../../../lib/db/drizzle" && pwd)"
DB="${1:?usage: apply.sh <database url or name>}"

sha() { if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d" " -f1; }

args=()
for pair in \
  "0027:$MIG/0027_incident_addenda.sql" \
  "0028:$MIG/0028_rollen_v2.sql" \
  "0029:$MIG/0029_einsatz_v2.sql" \
  "0030:$MIG/0030_bericht_v2.sql" \
  "0031:$MIG/0031_globale_rollen_entfernen.sql" \
  "0032:$HERE/0032_chat_news_carry.sql"; do
  k="${pair%%:*}" f="${pair#*:}"
  [ -f "$f" ] || { echo "missing $f" >&2; exit 1; }
  args+=(-v "f$k=$f" -v "h$k=$(sha "$f")")
done

psql -X -v ON_ERROR_STOP=1 "${args[@]}" -d "$DB" -f "$HERE/10_reconcile.sql"
