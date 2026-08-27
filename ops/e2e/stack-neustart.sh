#!/bin/sh
# Startet den lokalen E2E-Stack neu. Der Registrierungs-Limiter erlaubt 10
# Konten pro Stunde und IP; er haelt seinen Zaehler im Speicher, ein Neustart
# des Backends setzt ihn zurueck. Die Grenze selbst bleibt unangetastet — sie
# gehoert zur Produktionsabsicherung.
set -e
cd "$(dirname "$0")/../.."
export LC_ALL="en_US.UTF-8" PATH="/usr/local/opt/node@22/bin:$PATH"
LOG="${E2E_LOG_DIR:-/tmp/schulsani-e2e}"
mkdir -p "$LOG"

pkill -f "api-server/dist/index.cjs" 2>/dev/null || true
pkill -f "ops/e2e/smtp-sink.mjs" 2>/dev/null || true
pkill -f "ops/e2e/proxy.mjs" 2>/dev/null || true
pkill -f "ops/e2e/push-sink.mjs" 2>/dev/null || true
sleep 2

nohup node ops/e2e/smtp-sink.mjs > "$LOG/smtp.log" 2>&1 &
nohup env -u PORT NODE_TLS_REJECT_UNAUTHORIZED=0 SMTP_HOST=127.0.0.1 SMTP_PORT=2525 \
  SMTP_USER= SMTP_PASSWORD= SMTP_TLS_INSECURE=true SMTP_REQUIRE_TLS=false \
  node artifacts/api-server/dist/index.cjs > "$LOG/api.log" 2>&1 &
nohup node ops/e2e/proxy.mjs > "$LOG/proxy.log" 2>&1 &
nohup node ops/e2e/push-sink.mjs > "$LOG/push.log" 2>&1 &
sleep 6

curl -sk -o /dev/null -w "proxy: %{http_code}\n" https://localhost:8443/ --max-time 8
