#!/usr/bin/env node
/**
 * Gauntlet M10/C1 — Betreiber-Identitaet konsistent in allen Rechtstexten.
 *
 * Geltende Rollenverteilung (bis Gewerbegruendung):
 *   - Diensteanbieterin / Vertragspartnerin: Kremena Teofilova Todorova
 *   - Weisungsempfaenger / technischer Betrieb: Viktor Gnjatić
 *
 * Prueft, dass beide Namen (inkl. korrekter Schreibweise Gnjatić) in allen
 * release-kritischen Dokumenten vorkommen und dass KEINE veraltete Identitaet
 * (z. B. "Viktor Gnjatic" als alleiniger Betreiber) auftaucht.
 *
 * Aufruf: node scripts/check_identity_consistency.mjs
 * Exit 0 = konsistent, Exit 1 = Abweichung.
 */
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

// Versionierte Rechtstexte: muessen existieren und beide Parteien nennen.
const FILES = [
  "landing-site/impressum.html",
  "landing-site/datenschutz.html",
  "docs/datenschutz/DSFA.md",
  "docs/datenschutz/auftragsverarbeitungsspezifikation.md",
  "docs/datenschutz/anlage-2-unterauftragsverarbeiter.md",
];

// Schulspezifische Vertragsfassungen liegen laut .gitignore bewusst NICHT im
// Repo. Liegen sie lokal vor, gilt dieselbe Pruefung; fehlen sie (CI, frischer
// Checkout), wird das gemeldet, aber nicht als Fehler gewertet.
const LOCAL_ONLY_FILES = ["AVV_SchulSaniApp_Gymnasium_Blankenese.md"];

// Drift-Muster gelten fuer jeden versionierten Rechtstext, auch fuer
// Vorlagen mit Platzhaltern (avv-modell-*), die keine Parteien nennen.
const listDir = (dir, ext) =>
  fs.existsSync(path.join(root, dir))
    ? fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith(ext)).map((f) => `${dir}/${f}`)
    : [];
const DRIFT_SCAN_FILES = [...listDir("docs/datenschutz", ".md"), ...listDir("landing-site", ".html")];

// Veraltete/fehlerhafte Formulierungen, die auf Identitaets-Drift hindeuten.
const PROBLEMS = [
  { re: /Betreiber der SchulSaniApp ist Viktor/i, hint: "Viktor als alleiniger Betreiber (falsch)" },
  { re: /\bGnjatic\b(?!\u0107)/, hint: "Gnjatic ohne ć (falsche Schreibweise)" },
];

const errors = [];
const ok = [];
const skipped = [];

function checkParties(f) {
  const content = fs.readFileSync(path.join(root, f), "utf8");
  const hasKremena = /Kremena|Todorova/.test(content);
  const hasViktor = /Viktor|Gnjati\u0107/.test(content);
  if (!hasKremena) errors.push(`${f}: Kremena Todorova nicht erwaehnt`);
  if (!hasViktor) errors.push(`${f}: Viktor Gnjati\u0107 nicht erwaehnt`);
  if (hasKremena && hasViktor) ok.push(`${f}: beide Parteien konsistent`);
}

function checkDrift(f) {
  const content = fs.readFileSync(path.join(root, f), "utf8");
  for (const { re, hint } of PROBLEMS) {
    if (re.test(content)) errors.push(`${f}: ${hint}`);
  }
}

for (const f of FILES) {
  if (!fs.existsSync(path.join(root, f))) {
    errors.push(`${f}: Datei fehlt`);
    continue;
  }
  checkParties(f);
}

for (const f of LOCAL_ONLY_FILES) {
  if (fs.existsSync(path.join(root, f))) {
    checkParties(f);
    checkDrift(f);
  } else {
    skipped.push(`${f}: nicht vorhanden (lokal, laut .gitignore nicht versioniert)`);
  }
}

for (const f of new Set([...FILES, ...DRIFT_SCAN_FILES])) {
  if (fs.existsSync(path.join(root, f))) checkDrift(f);
}
if (DRIFT_SCAN_FILES.length > 0) ok.push(`Drift-Muster in ${DRIFT_SCAN_FILES.length} versionierten Rechtstexten geprueft`);

console.log("== check_identity_consistency ==");
for (const line of ok) console.log("  OK   " + line);
for (const line of skipped) console.log("  SKIP " + line);
for (const line of errors) console.log("  FAIL " + line);
if (errors.length) {
  console.error(`\n${errors.length} Identitaets-Abweichung(en) — Rechtstexte nicht konsistent.`);
  process.exit(1);
}
console.log("\nBetreiber-Identitaet in allen Rechtstexten konsistent.");
