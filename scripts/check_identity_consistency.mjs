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

const FILES = [
  "landing-site/impressum.html",
  "landing-site/datenschutz.html",
  "AVV_SchulSaniApp_Gymnasium_Blankenese.md",
  "docs/datenschutz/DSFA.md",
  "docs/datenschutz/auftragsverarbeitungsspezifikation.md",
  "docs/datenschutz/anlage-2-unterauftragsverarbeiter.md",
];

// Veraltete/fehlerhafte Formulierungen, die auf Identitaets-Drift hindeuten.
const PROBLEMS = [
  { re: /Betreiber der SchulSaniApp ist Viktor/i, hint: "Viktor als alleiniger Betreiber (falsch)" },
  { re: /\bGnjatic\b(?!\u0107)/, hint: "Gnjatic ohne ć (falsche Schreibweise)" },
];

const errors = [];
const ok = [];

for (const f of FILES) {
  const p = path.join(root, f);
  if (!fs.existsSync(p)) {
    errors.push(`${f}: Datei fehlt`);
    continue;
  }
  const content = fs.readFileSync(p, "utf8");
  const hasKremena = /Kremena|Todorova/.test(content);
  const hasViktor = /Viktor|Gnjati\u0107/.test(content);
  if (!hasKremena) errors.push(`${f}: Kremena Todorova nicht erwaehnt`);
  if (!hasViktor) errors.push(`${f}: Viktor Gnjati\u0107 nicht erwaehnt`);
  if (hasKremena && hasViktor) ok.push(`${f}: beide Parteien konsistent`);
  for (const { re, hint } of PROBLEMS) {
    if (re.test(content)) errors.push(`${f}: ${hint}`);
  }
}

console.log("== check_identity_consistency ==");
for (const line of ok) console.log("  OK   " + line);
for (const line of errors) console.log("  FAIL " + line);
if (errors.length) {
  console.error(`\n${errors.length} Identitaets-Abweichung(en) — Rechtstexte nicht konsistent.`);
  process.exit(1);
}
console.log("\nBetreiber-Identitaet in allen Rechtstexten konsistent.");
