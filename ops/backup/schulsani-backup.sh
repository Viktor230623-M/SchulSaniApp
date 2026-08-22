#!/usr/bin/env bash
# Erstellt einen verschluesselten Dump der SchulSani-Datenbank und entfernt
# Sicherungen, die aelter als die im Loeschkonzept festgelegten 30 Tage sind.
set -euo pipefail

DB_NAME="${SCHULSANI_DB_NAME:-schulSani}"
BACKUP_DIR="/var/backups/schulsani"
KEY_FILE="/root/.schulsani-backup.key"
RETENTION_DAYS=30
# M6 — Offsite-Kopie: rsync-Ziel fuer eine verschluesselte, raeumlich getrennte
# Kopie (z. B. Netcup Storage-Box). Ohne Angabe bleibt es bei der lokalen
# Sicherung. Beispiel:
#   SCHULSANI_OFFSITE_TARGET="rsync://backup@u12345.your-storagebox.de:23/schulsani"
OFFSITE_TARGET="${SCHULSANI_OFFSITE_TARGET:-}"

if [[ ! -r "$KEY_FILE" ]]; then
  echo "Passphrase-Datei $KEY_FILE fehlt oder ist nicht lesbar." >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

STAMP="$(date +%Y-%m-%d-%H%M)"
TARGET="$BACKUP_DIR/schulsani-$STAMP.dump.gpg"
TMP_TARGET="$(mktemp "$BACKUP_DIR/.schulsani-$STAMP.XXXXXX.tmp")"
trap 'rm -f "$TMP_TARGET"' EXIT

sudo -u postgres pg_dump --format=custom --no-owner "$DB_NAME" \
  | gpg --batch --yes --symmetric --cipher-algo AES256 \
        --passphrase-file "$KEY_FILE" --output "$TMP_TARGET"

SIZE="$(stat -c %s "$TMP_TARGET")"
if [[ "$SIZE" -lt 1024 ]]; then
  echo "Sicherung $TMP_TARGET ist nur $SIZE Bytes gross — Abbruch." >&2
  exit 1
fi

chmod 600 "$TMP_TARGET"
mv -f "$TMP_TARGET" "$TARGET"
trap - EXIT

# Offsite-Kopie NACH der lokalen Sicherung: Schlaegt sie fehl, bricht das
# Skript mit Fehler ab (set -e) — sichtbar im systemd-Journal, die lokale
# Sicherung bleibt dabei unangetastet, da die Bereinigung erst danach laeuft.
if [[ -n "$OFFSITE_TARGET" ]]; then
  echo "Offsite-Kopie nach $OFFSITE_TARGET ..."
  rsync -a --partial "$TARGET" "$OFFSITE_TARGET/"
fi

find "$BACKUP_DIR" -name 'schulsani-*.dump.gpg' -type f -mtime "+$RETENTION_DAYS" -delete

echo "Sicherung erstellt: $TARGET ($SIZE Bytes)"
