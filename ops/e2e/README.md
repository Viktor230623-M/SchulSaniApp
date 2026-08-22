# E2E-Suite (Playwright) — SchulSaniApp Web

Vollständiger Lebenszyklus-Test gegen einen lokalen Stack: Postgres + Backend
(esbuild-Bundle) + HTTPS-Proxy (serviert den Web-Build) + SMTP-Sink.

**Deckt die Gauntlet-Kernflows ab:**
- Registrierung → E-Mail-Verifikation → Login → Namensbestätigung → Tabs
- Treffen erstellen + Signup-Sperre vor Freigabe
- **Einsatzprotokoll-Lebenszyklus (Flow 2):** Entwurf anlegen → in Liste
  wiederfinden → abschließen (submitted) → Status prüfen
- **Serverseitige Autorisierung (Flow 5, Teil):** Zugriff ohne Session → 401.
  (Der volle Cross-User-IDOR-Test — Nutzer B liest Protokoll von A → 403 —
  liegt als Unit-/Integrationstest in `artifacts/api-server` vor,
  Tenant-Isolation-Suite.)
- **Flow 3 (Offline+Sync):** Entwurf offline lokal sichern (kein Verlust),
  nach Wieder-Online genau EINMAL übertragen (kein Duplikat via clientDraftId)
- **Flow 4 (App-Kill):** Reload verliert den KEK → Entsperr-Screen; lokaler
  Entwurf wird nach dem Entsperren wiederhergestellt
- **Flow 7 (Berechtigung):** Sanitäter ohne Führungsrechte → Einsatz anlegen
  403, fremdes Protokoll lesen 403
- **Flow 8 (Alarm + Push-Fehler):** Leitung erstellt Einsatz (201) → Alarm
  kommt In-App an, obwohl ein registriertes Web-Gerät tot ist (410-Sink);
  die tote Subscription wird als „gone" bereinigt
- Kontolöschung inkl. tatsächlicher Datenlöschung

## Voraussetzungen

- **Node 22 LTS** (nicht Node 26): Der Backend-Bundle nutzt `__dirname` im
  CJS-Modus; mit neueren Node-Hauptversionen bricht `tsx` beim Dev-Script.
  `brew install node@22` → Pfad `/usr/local/opt/node@22/bin` voranstellen.
- **Postgres 16** lokal: `brew services start postgresql@16`
  (bei macOS-Locale-Fehler: `LC_ALL="en_US.UTF-8"` exportieren).
- Playwright: `cd ops/e2e && pnpm install` (Chromium wird vom Skript gestartet).

## Einmalig einrichten

```sh
# DB + Rolle (falls nicht vorhanden)
psql -d postgres -c "CREATE ROLE saniadmin LOGIN SUPERUSER"
psql -d postgres -c "CREATE DATABASE schulsani_e2e OWNER saniadmin"

# Migrationen
cd lib/db && DATABASE_URL=postgresql://saniadmin@localhost:5432/schulsani_e2e pnpm migrate

# Backend-Bundle (CJS)
cd artifacts/api-server && export PATH="/usr/local/opt/node@22/bin:$PATH" && pnpm build

# Web-Build MIT Localhost-Domain — wichtig! Der Produktions-Build (EXPO_PUBLIC_DOMAIN=schulsaniapp.com)
# wuerde die API extern suchen. Fuer E2E muss die Domain auf den Proxy zeigen.
# ACHTUNG: Die Variable muss exportiert sein, damit auch `expo export` sie sieht —
# ein Praefix wie `VAR=x node ... && npx expo export` gilt nur fuer den ersten Befehl
# und baut still die Produktions-Domain ein (nur an fehlgeschlagenen Providers-
# Requests im Login sichtbar). Bei Verdacht: Cache leeren (rm -rf dist .expo).
export EXPO_PUBLIC_DOMAIN="localhost:8443" EXPO_PUBLIC_SCHOOL_NAME="SchulSaniApp" \
  EXPO_PUBLIC_APP_NAME="SchulSaniApp" EXPO_PUBLIC_THEME_COLOR="#16A34A"
cd artifacts/paramedic-app && \
  node scripts/generate-web-assets.js && \
  npx expo export --platform web
```

## Laufen lassen

```sh
export LC_ALL="en_US.UTF-8" PATH="/usr/local/opt/node@22/bin:$PATH"

# alle vier Services starten (je ein Terminal, oder nohup + kill):
node ops/e2e/smtp-sink.mjs          # Port 2525, schreibt /tmp/schulsani-e2e/mail.log
env -u PORT NODE_TLS_REJECT_UNAUTHORIZED=0 SMTP_HOST=127.0.0.1 SMTP_PORT=2525 SMTP_USER= SMTP_PASSWORD= SMTP_TLS_INSECURE=true SMTP_REQUIRE_TLS=false node artifacts/api-server/dist/index.cjs   # Port 3002; SMTP-* ueberschreibt die Produktions-.env, damit der lokale Sink genutzt wird
node ops/e2e/proxy.mjs              # https://localhost:8443 → statisch + /api → Backend
node ops/e2e/push-sink.mjs          # https://localhost:4100 → antwortet 410 Gone (Flow 8: toter Push-Endpunkt)

# Test:
node ops/e2e/app.spec.mjs
# Erwartung: "22/22 bestanden" (Screenshots landen in /tmp/schulsani-e2e/shots)
```

## E2E-DB zurücksetzen

Die Testläufe legen Konten in `schulsani_e2e` an. Vor einem Lauf bei Bedarf:

```sh
psql -d schulsani_e2e -c "TRUNCATE sessions, users CASCADE;"
```

## Hinweise / bekannte Stolpersteine

- **`env -u PORT`:** Die Backend-.env enthält `PORT=3002`, aber
  `process.loadEnvFile` überschreibt bereits gesetzte Variablen nicht. Steht im
  Shell-Umfeld ein `PORT=0` (z. B. in Agenten-Umgebungen), startet der Server
  mit Port 0 → explizit `env -u PORT`.
- **`NODE_TLS_REJECT_UNAUTHORIZED=0` (nur Backend):** Flow 8 registriert ein
  totes Web-Gerät, dessen Push-Endpunkt auf den selbstsignierten 410-Sink
  zeigt. Das Backend muss das lokale Zertifikat akzeptieren, damit der Push-
  Versuch bis zum 410 landet („gone" → Subscription wird gelöscht).
- **Login dauert 2–8 s:** Der Passwort-Proof (libsodium) läuft im Browser;
  das Spec wartet deshalb großzügig.
- **Manuell erzeugte Tabellen** (z. B. `crash_reports` per `psql` als anderer
  User angelegt) müssen `saniadmin` gehören, sonst schlägt der Retention-Job
  mit „permission denied" fehl.

## Manuell zu testen (nicht automatisiert)

- **Flow 3 (Offline+Sync):** Flugmodus → Entwurf speichern → App beenden →
  neu oeffnen → entsperren → Entwurf wiederhergestellt → online → genau 1
  Protokoll (kein Duplikat). Automatisiert abgedeckt sind clientDraftId-
  Idempotenz (Step 6c) und der Netzfehler-Zustand (Step 6d, M3).
- **Flow 4 (App-Kill):** Entwurf schreiben → App killen → neu oeffnen →
  entsperren → Entwurf wiederhergestellt. Grund: AsyncStorage/KEK-Verhalten
  ist im Web-Playwright nicht deterministisch.
