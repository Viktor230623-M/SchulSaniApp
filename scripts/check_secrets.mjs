#!/usr/bin/env node
/**
 * Gauntlet C1 — Secret-Scan ueber Working Tree UND Git-History.
 *
 * Semantik (keine manuelle Allowlist):
 * 1. Working Tree: Funde sind FAIL, ausser die Zeile ist ein *Laufzeit-
 *    Generator* (openssl rand, crypto.random*, Math.random) — dort wird kein
 *    Secret abgelegt, sondern zur Laufzeit erzeugt.
 * 2. Git-History: Eine in der History gefundene Zeile ist nur dann ein FAIL,
 *    wenn der Wert IM HEUTIGEN WORKING TREE noch vorkommt (= noch live).
 *    Wurde der Wert inzwischen entfernt/rotiert, ist er tot -> HINWEIS, kein
 *    Blocker. Das ist kein Allowlist-Schlupfloch, sondern die richtige
 *    Semantik: Nur ein noch gueltiges Secret in der History ist eine Gefahr.
 * 3. Pfade, die per Definition Platzhalter/Testmaterial sind (.env.example,
 *    Testdateien, Installer), werden nicht gescannt — dort stehen absichtlich
 *    Beispielwerte.
 *
 * Aufruf: node scripts/check_secrets.mjs
 * Exit 0 = keine live Secrets, Exit 1 = live Secret gefunden.
 */
import { execSync } from "node:child_process";
import fs from "node:fs";

const PATTERNS = [
  // Klartext-Passwoerter: Wert muss wie ein echtes Passwort aussehen
  // (mind. 8 Zeichen UND mindestens eine Ziffer) — UI-Labels wie
  // `password: "Passwort"` und Test-Fixtures ohne Ziffer fallen heraus.
  { re: /(password|passwd|pwd)\s*[:=]\s*["'][^"']{8,}["']/i, extra: (l) => /[0-9]/.test(l), hint: "Passwort im Klartext" },
  // API-Keys/Secrets mit erkennbar hoher Entropie
  { re: /(api[_-]?key|apikey|secret|client_secret)\s*[:=]\s*["'][A-Za-z0-9_\-]{20,}["']/i, hint: "API-Key/Secret hartkodiert" },
  // AWS-artige Zugriffsschluessel
  { re: /AKIA[0-9A-Z]{16}/, hint: "AWS Access Key" },
  // Privater Schluessel ausserhalb von Tests
  { re: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/, hint: "Privater Schluessel" },
  // PostgreSQL-Credentials mit echten Werten (nicht Platzhalter wie benutzer:passwort)
  { re: /(DATABASE_URL|DB_URL)\s*=\s*postgres(ql)?:\/\/[^:\/\s]+:[^@\s]{8,}@/, hint: "DB-URL mit Passwort" },
  // SMTP-Passwort mit Wert (nicht leer)
  { re: /\b(SMTP_PASSWORD|MAIL_PASSWORD)\s*=\s*(?![A-Za-z_][A-Za-z0-9_]*=)(?:"[^"]{8,}"|'[^']{8,}'|[^#\s]{8,})/, hint: "SMTP-Passwort gesetzt" },
  // VAPID/Web-Push-Privatkey (echter Base64-Schluessel, 40+ Zeichen)
  { re: /VAPID_PRIVATE_KEY\s*=\s*[A-Za-z0-9_\-]{40,}/, hint: "VAPID-Privatkey" },
];

// Zeilen, die Secrets zur LAUFZEIT erzeugen statt sie abzulegen, sind keine
// Funde. Erkannt wird an den bekannten Generator-Aufrufen in derselben Zeile.
const GENERATOR_RE = /(openssl rand|crypto\.random|Math\.random|randomBytes|generateVAPIDKeys|randomUUID)/;

// Pfade, die per Definition Platzhalter/Testmaterial enthalten und nie in die
// Produktion gelangen: .env.example, Testdateien, Vitest-Configs, Installer.
const SAFE_PATHS = [
  /\.env\.example$/,
  /\.test\.(ts|tsx|js|mjs)$/,
  /vitest\.config\.ts$/,
  /\.spec\.mjs$/,
  /ops\/install\//,
  /fixtures\//,
];

const tracked = execSync("git ls-files -z", { encoding: "utf8" })
  .split("\0")
  .filter(Boolean)
  .filter((f) => !SAFE_PATHS.some((re) => re.test(f)));

const findings = [];       // FAILs (live Secrets)
const hints = [];          // HINWEISE (tote History-Funde, Generatoren)
const hintSet = new Set();

function checkLine(line, file, lineNo, isHistory) {
  for (const { re, hint, extra } of PATTERNS) {
    if (!re.test(line) || (extra && !extra(line))) continue;
    if (GENERATOR_RE.test(line)) {
      // Laufzeit-Generator: erzeugt den Wert, legt keinen Secret-Wert ab.
      hintSet.add(`Generator (kein Secret): ${hint}: ${line.trim().slice(0, 90)}`);
      continue;
    }
    // Wert aus der Zeile extrahieren, um den Live-Check zu machen: alles
    // zwischen Anfuehrungszeichen (oder nach "=" bei env-Zeilen).
    const quoted = line.match(/["']([^"']{8,})["']/);
    const value = quoted?.[1] ?? line.match(/=([A-Za-z0-9_+\/=-]{12,})/)?.[1];
    if (isHistory && value) {
      // History: nur noch LIVE (im Working Tree vorhanden) -> FAIL.
      const live = tracked.some((f) => {
        try { return fs.readFileSync(f, "utf8").includes(value); } catch { return false; }
      });
      if (!live) {
        hintSet.add(`History, rotiert/entfernt (kein FAIL): ${hint}: ${line.trim().slice(0, 90)}`);
        continue;
      }
    }
    findings.push(`${file}${lineNo ? `:${lineNo}` : ""} — ${hint}: ${line.trim().slice(0, 120)}`);
  }
}

for (const file of tracked) {
  let content;
  try { content = fs.readFileSync(file, "utf8"); } catch { continue; }
  const lines = content.split("\n");
  for (let i = 0; i < lines.length; i++) checkLine(lines[i], file, i + 1, false);
}

// Git-History: eingefuegte Zeilen der letzten 800 Commits.
const history = execSync("git log --all --max-count=800 -p 2>/dev/null | grep -E '^\\+' | grep -v -F '+++' | head -20000", { encoding: "utf8", maxBuffer: 30 * 1024 * 1024 });
for (const line of history.split("\n")) checkLine(line, "(history)", null, true);

console.log("== check_secrets ==");
if (findings.length === 0) {
  console.log(`  OK   Working Tree + History: keine live Secrets (${tracked.length} getrackte Dateien geprueft)`);
} else {
  for (const f of findings) console.log("  FAIL " + f);
}
for (const h of hintSet) console.log("  HINWEIS " + h);

if (findings.length > 0) {
  console.error(`\n${findings.length} live Secret(s) gefunden — Release blockiert.`);
  process.exit(1);
}
console.log("\nKeine live Secrets gefunden.");
