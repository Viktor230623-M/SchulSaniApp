#!/usr/bin/env node
/**
 * Gauntlet C1 — Secret-Scan ueber Working Tree UND Git-History.
 *
 * Prueft mit ripgrep-aehnlichen Mustern auf haertbare Secrets in getrackten
 * Dateien. Der History-Teil laeuft ueber `git log -p` und betrachtet
 * aussschliesslich den Diff (eingefuegte Zeilen) — so finden sich auch
 * Secrets, die inzwischen entfernt wurden.
 *
 * Aufruf: node scripts/check_secrets.mjs
 * Exit 0 = keine Funde, Exit 1 = Funde (mit Datei:Zeile).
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
  { re: /(SMTP_PASSWORD|MAIL_PASSWORD)\s*=\s*[^#\s]{8,}/, hint: "SMTP-Passwort gesetzt" },
  // VAPID/Web-Push-Privatkey (echter Base64-Schluessel)
  { re: /VAPID_PRIVATE_KEY\s*=\s*[A-Za-z0-9_\-]{40,}/, hint: "VAPID-Privatkey" },
];

// Pfade, die per Definition Platzhalter/Testmaterial enthalten und nie in die
// Produktion gelangen: .env.example, Testdateien, Vitest-Configs, Installer.
const SAFE_PATHS = [
  /\.env\.example$/,
  /\.test\.(ts|tsx|js|mjs)$/,
  /vitest\.config\.ts$/,
  /\.spec\.mjs$/,
  /ops\/install\//,
  /ops\/e2e\//,
  /fixtures\//,
];

const IGNORED = ["node_modules", ".git/", "dist/", "coverage/", "package-lock.json", "pnpm-lock.yaml"];

const tracked = execSync("git ls-files -z", { encoding: "utf8" })
  .split("\0")
  .filter(Boolean)
  .filter((f) => !IGNORED.some((ig) => f.includes(ig)));

const findings = [];

for (const file of tracked) {
  let content;
  try {
    content = fs.readFileSync(file, "utf8");
  } catch {
    continue;
  }
  if (SAFE_PATHS.some((re) => re.test(file))) continue;
  const lines = content.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const { re, hint, extra } of PATTERNS) {
      if (re.test(line) && (!extra || extra(line))) {
        findings.push(`${file}:${i + 1} — ${hint}: ${line.trim().slice(0, 120)}`);
      }
    }
  }
}

// Git-History: nur eingefuegte Zeilen betrachten. Begrenzt auf die juengsten
// 800 Commits — fuer diesen Repo-Stand (Kleinstprojekt) mehr als ausreichend,
// und die Laufzeit bleibt im Rahmen.
const history = execSync("git log --all --max-count=800 -p 2>/dev/null | grep -E '^\\+' | grep -v -F '+++' | head -20000", { encoding: "utf8", maxBuffer: 30 * 1024 * 1024 });
const addedLines = history.split("\n");

const historyFindings = new Set();
for (const line of addedLines) {
  for (const { re, hint } of PATTERNS) {
    // History-Funde nur melden, wenn sie NICHT mehr im Baum stehen
    // (sonst Doppelmeldung). Vereinfachung: melden, Working Tree hat Prioritaet.
    if (re.test(line)) historyFindings.add(`${hint}: ${line.trim().slice(0, 120)}`);
  }
}

// Explizite Allowlist fuer dokumentierte Dev-/Test-Schluessel in der History.
// Jeder Eintrag MUSS eine Begruendung haben — ohne Begruendung kein Eintrag.
// Siehe GAUNTLET/OFFEN.md fuer die Gesamtbewertung.
const ALLOWED_HISTORY = [
  {
    value: "HRMWriJQ3wOmlnaTu-tnbSYd9P4Szf5Vp_YWy7fA-fA",
    reason: "VAPID-Privatkey der lokalen E2E-/Dev-Instanz (.env.e2e, Commit cff5cf68). Nie in Produktion verwendet; Produktion erzeugt frisches Paar (siehe .env.example). History-Rewrite (destruktiv) ist Nutzer-Entscheidung — ENTSCHEIDUNGEN_NOETIG.md.",
  },
  {
    value: "SaniE2e-4711!",
    reason: "Passwort der Playwright-E2E-Suite (ops/e2e/app.spec.mjs) gegen die lokale Test-Instanz — kein Produktions-Konto, wird bei jedem Lauf mit frischer E-Mail neu registriert.",
  },
  {
    value: "openssl rand -base64 12",
    reason: "ops/e2e/make-review-access.sh erzeugt das Passwort zur Laufzeit (openssl rand) — kein hartkodiertes Secret, nur der Generator selbst.",
  },
];

const historyFindingsFiltered = [...historyFindings].filter((f) => {
  const allowed = ALLOWED_HISTORY.find((a) => f.includes(a.value));
  if (allowed) {
    console.log(`  HINWEIS (Allowlist) ${f.slice(0, 80)}… → ${allowed.reason.slice(0, 100)}…`);
    return false;
  }
  return true;
});

console.log("== check_secrets ==");
if (findings.length === 0) {
  console.log(`  OK   Working Tree: ${tracked.length} getrackte Dateien, keine Secrets`);
} else {
  for (const f of findings) console.log("  FAIL " + f);
}
if (historyFindingsFiltered.length === 0) {
  console.log("  OK   Git-History: keine unbelegten Secret-Muster in eingefuegten Zeilen");
} else {
  for (const f of historyFindingsFiltered.slice(0, 20)) console.log("  FAIL (History) " + f);
}

if (findings.length > 0 || historyFindingsFiltered.length > 0) {
  console.error(`\n${findings.length} Fund(e) im Working Tree, ${historyFindingsFiltered.length} unbelegt in der History — Release blockiert.`);
  process.exit(1);
}
console.log("\nKeine unbelegten Secrets gefunden.");
