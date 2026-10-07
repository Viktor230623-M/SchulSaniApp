#!/usr/bin/env node
/**
 * Gauntlet A2 — Verifiziert, dass alle in der DSFA (4.2) als "in dieser
 * Runde zu schliessen" gelisteten Massnahmen tatsaechlich umgesetzt sind.
 *
 * Exit 0 = alle Massnahmen belegt, Exit 1 = mindestens eine fehlt.
 */
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const errors = [];
const ok = [];

const exists = (p) => fs.existsSync(path.join(root, p));
// Eine fehlende Datei ist ein Befund, kein Absturz: sonst bricht der Check beim
// ersten verschobenen Pfad ab und meldet die uebrigen Massnahmen gar nicht.
const read = (p) => {
  if (!exists(p)) {
    errors.push(`${p} fehlt (Pfad veraltet oder Datei entfernt)`);
    return "";
  }
  return fs.readFileSync(path.join(root, p), "utf8");
};

// B1 — Eltern-Einwilligungsformular (M1)
const consentPath = "docs/datenschutz/Einwilligung_Minderjaehrige.md";
if (exists(consentPath)) {
  const c = read(consentPath);
  if (/Sorgeberechtigt|Erziehungsberechtigt|Eltern/i.test(c) && /Unterschrift|Zeichnung/i.test(c)) {
    ok.push("B1: Einwilligung Minderjaehrige (Vorlage mit Sorgeberechtigten + Unterschrift)");
  } else errors.push("B1: Einwilligung_Minderjaehrige.md ohne Sorgeberechtigten/Unterschrift");
} else errors.push("B1: docs/datenschutz/Einwilligung_Minderjaehrige.md fehlt");

// B2 — Web-Loeschseite (M2)
if (exists("landing-site/konto-loeschen.html") || /konto-loeschen|account-delete|data-deletion/i.test(read("artifacts/api-server/src/routes/index.ts"))) {
  ok.push("B2: Web-Loeschseite vorhanden");
} else errors.push("B2: keine Web-Loeschseite gefunden");

// B6 — Offsite-Backup (M6)
const backupReadme = read("ops/backup/README.md");
if (/offsite|getrennt|remote|storage.?box|s3|off-site/i.test(backupReadme)) {
  ok.push("B6: Offsite-Backup dokumentiert");
} else errors.push("B6: kein Offsite-Backup in ops/backup/README.md");
if (/restore.*test|wiederherstellung.*test|restore-test/i.test(backupReadme) || exists("ops/backup/schulsani-restore-test.sh")) {
  ok.push("B6: Restore-Test vorhanden");
} else errors.push("B6: kein Restore-Test dokumentiert");

// B3/B4 — Fehlerzustaende (M3/M4)
// Seit dem Umbau der Tabs auf eigene Stacks liegt der Screen in einem Ordner.
const missions = read("artifacts/paramedic-app/app/(tabs)/missions/index.tsx");
if (/error|Fehler|Keine Verbindung|Retry|erneut/i.test(missions) && /finally|catch/.test(missions)) {
  ok.push("B3/B4: Missions-Screen mit Fehler-/Retry-Zustand");
} else errors.push("B3/B4: Missions-Screen ohne sichtbaren Fehler-/Retry-Zustand");

// A3 — Hosting-Anbieter benannt (B2 aus Teil 1)
const anlage2 = read("docs/datenschutz/anlage-2-unterauftragsverarbeiter.md");
if (/Netcup|netcup/i.test(anlage2)) {
  ok.push("A3: Hosting-Anbieter (Netcup) in Anlage 2 benannt");
} else errors.push("A3: Anlage 2 nennt keinen konkreten Hosting-Anbieter");

// B7 — Force-Update/Kill-Switch (M7)
const apiRoutes = read("artifacts/api-server/src/routes/index.ts");
if (/app\/status|app-status|minVersion|killSwitch|kill_switch/i.test(apiRoutes)) {
  ok.push("B7: Force-Update/Kill-Switch-Route vorhanden");
} else errors.push("B7: keine App-Status-Route (minVersion/killSwitch)");

console.log("== check_dsfa_measures ==");
for (const line of ok) console.log("  OK   " + line);
for (const line of errors) console.log("  FAIL " + line);
if (errors.length) {
  console.error(`\n${errors.length} DSFA-Massnahme(n) noch nicht umgesetzt.`);
  process.exit(1);
}
console.log("\nAlle DSFA-Massnahmen aus 4.2 sind umgesetzt.");
