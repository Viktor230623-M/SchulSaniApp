#!/usr/bin/env node
/**
 * Gauntlet A1/B3 — Prüft die Rechtstext-Verknüpfungen der App:
 *  1. IMPRESSUM_URL / PRIVACY_URL in appConfig.ts zeigen auf die Produktions-
 *     Domain (nicht auf demo.schulsaniapp.com).
 *  2. Die referenzierten Dateien existieren im landing-site-Ordner.
 *  3. Das Impressum enthält eine ladungsfähige Anschrift (Straße, PLZ, Ort).
 *
 * Aufruf: node scripts/check_legal_links.mjs
 * Exit 0 = alles ok, Exit 1 = Fehler (mit Meldungen).
 */
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const errors = [];
const ok = [];

const appConfigPath = path.join(root, "artifacts/paramedic-app/constants/appConfig.ts");
const appConfig = fs.readFileSync(appConfigPath, "utf8");

// 1) Produktions-Domain statt demo-Domain
const urlMatches = [...appConfig.matchAll(/export const (PRIVACY_URL|IMPRESSUM_URL) = "(https?:\/\/[^"]+)"/g)];
for (const m of urlMatches) {
  const [, name, url] = m;
  if (url.includes("demo.")) {
    errors.push(`${name} zeigt auf Demo-Domain: ${url}`);
  } else {
    ok.push(`${name} → ${url} (Produktions-Domain)`);
  }
}

// 2) Referenzierte Dateien existieren im landing-site-Ordner
for (const m of urlMatches) {
  const [, name, url] = m;
  const filename = new URL(url).pathname.split("/").pop();
  const filePath = path.join(root, "landing-site", filename);
  if (!fs.existsSync(filePath)) {
    errors.push(`${name}: Datei fehlt: ${filePath} (aus ${url})`);
  } else {
    ok.push(`${name}: Datei existiert (${filePath})`);
  }
}

// 3) Impressum enthält ladungsfähige Anschrift
const impressumPath = path.join(root, "landing-site/impressum.html");
if (fs.existsSync(impressumPath)) {
  const content = fs.readFileSync(impressumPath, "utf8");
  const hasStreet = /[A-Za-zäöüÄÖÜß]+(str\.|straße|Strasse|weg|allee|platz)\s+\d+/i.test(content);
  const hasCity = /\d{5}\s+Hamburg/.test(content);
  const hasName = /Todorova|Gnjatić|Gnjatic/.test(content);
  if (!hasStreet) errors.push("Impressum: keine Straße mit Hausnummer gefunden");
  if (!hasCity) errors.push("Impressum: keine PLZ + Hamburg gefunden");
  if (!hasName) errors.push("Impressum: kein Betreibername gefunden");
  if (hasStreet && hasCity && hasName) ok.push("Impressum: ladungsfähige Anschrift vorhanden");
} else {
  errors.push("landing-site/impressum.html existiert nicht");
}

console.log("== check_legal_links ==");
for (const line of ok) console.log("  OK  " + line);
for (const line of errors) console.log("  FAIL " + line);
if (errors.length > 0) {
  console.error(`\n${errors.length} Fehler — Impressum/Datenschutz-Links nicht release-fähig.`);
  process.exit(1);
}
console.log("\nAlle Rechtstext-Links OK.");
