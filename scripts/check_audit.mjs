#!/usr/bin/env node
/**
 * Gauntlet C1 — Abhaengigkeits-Audit mit dokumentierter Allowlist.
 *
 * Laeuft `pnpm audit --prod --json` und schlaegt bei jedem Advisory fehl, das
 * NICHT in der Allowlist unten steht. Neue Advisories brechen den Verify —
 * die Allowlist ist keine Abschwaechung, sondern ein auditierbarer Stand.
 *
 * Aufruf: node scripts/check_audit.mjs
 * Exit 0 = nur dokumentierte Advisories, Exit 1 = neues/kritisches Advisory.
 */
import { execSync } from "node:child_process";

// Dokumentierte, derzeit NICHT behebbare Advisories (kein Patch released).
// Jeder Eintrag: Advisory-ID, betroffenes Paket, Begruendung -- und optional
// ein Pruefdatum (reviewBy). Nach diesem Datum schlaegt der Check wieder fehl,
// damit eine Ausnahme nicht still zur Dauerloesung wird.
const ALLOWED = new Map([
  [
    "GHSA-w3rx-r6r6-pgpr",
    "image-size (JXL/HEIF-Parser-DoS) — nur Build-Zeit (Metro/Expo-Toolchain), nicht im App-Bundle. Patch (>=2.0.3) ist laut Advisory noch nicht released (Stand 2026-08-22, npm zeigt 2.0.2 als neueste Version). Risiko: boesartige Bilddatei im Repo haengt den Build — kein Nutzerrisiko.",
  ],
  [
    "GHSA-5p2g-fcmc-qvqq",
    "image-size (JXL/HEIF-Parser-DoS) — identische Ursache wie GHSA-w3rx-r6r6-pgpr (zweite Advisory-ID fuer denselben Code-Pfad). Build-Zeit-Tooling, kein Patch released.",
  ],
  // Stand 2026-10-06: fuer die folgenden vier gibt es keine gepatchte Version
  // innerhalb der Major, die die Expo-SDK-54-Kette laden kann. Alle hangen an
  // `expo` -> `@expo/cli`; nur decode-uri-component landet im App-Bundle.
  [
    "GHSA-86w9-cpqp-85rv",
    { reviewBy: "2027-01-31", reason: "node-forge <=1.4.0 (RSA-PKCS#1-Signaturpruefung zu nachsichtig) — nur @expo/code-signing-certificates in der Expo-CLI (Build-Zeit, Code-Signing fuer EAS-Updates; die App nutzt keine signierten Updates). Kein Fix released (1.4.0 ist die neueste Version). Nicht im App-Bundle, nicht im Backend." },
  ],
  [
    "GHSA-vfj7-8cjw-p6xm",
    { reviewBy: "2027-01-31", reason: "braces <=3.0.3 (Stack-Erschoepfung durch tief verschachtelte Muster) — nur Metro-Dateiindex beim Build; Muster kommen aus der eigenen Konfiguration, nicht von Nutzern. Kein Fix released (3.0.3 ist die neueste Version)." },
  ],
  [
    "GHSA-hp3w-g68c-fv3c",
    { reviewBy: "2027-01-31", reason: "sprintf-js <=1.1.3 (DoS durch unbegrenzte Praezision) — nur babel-jest/istanbul ueber react-native (Test-Tooling), Formatstrings stammen nicht von Nutzern. Kein Fix released (1.1.3 ist die neueste Version)." },
  ],
  [
    "GHSA-gcqx-w48m-w2h4",
    { reviewBy: "2026-12-31", reason: "deepmerge <=4.3.1 (Prototype Poisoning in zusammengefuehrten Objekten) — ausschliesslich Expo CLI Build-Konfiguration, nicht im App-Bundle oder Backend. npm listet weiterhin 4.3.1 als neueste Version; kein kompatibler Patch ist veroeffentlicht. Beim Expo SDK Upgrade erneut pruefen." },
  ],
  [
    "GHSA-g3hv-75wg-m249",
    { reviewBy: "2026-12-31", reason: "minimatch 3.1.5 under React Native 0.81 glob 7. The advisory describes the defect in minimatch 10.2.6, while its affected range broadly says all versions before 11.0.1; the upstream advisory database has an open clarification request for 3.1.5. Forcing 11 breaks React Native iOS code generation. Build tooling only; recheck upstream range and React Native compatibility by 2026-12-31." },
  ],
]);

function allowedEntry(key) {
  const entry = ALLOWED.get(key);
  if (entry === undefined) return undefined;
  return typeof entry === "string" ? { reason: entry } : entry;
}

const today = new Date().toISOString().slice(0, 10);

let auditJson;
try {
  auditJson = execSync("pnpm audit --prod --json", { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 });
} catch (e) {
  // pnpm audit liefert Exit != 0 bei Funden — die JSON-Ausgabe steht in stdout.
  auditJson = String(e.stdout ?? "");
}

let data;
try {
  data = JSON.parse(auditJson);
} catch {
  console.error("== check_audit ==\n  FAIL konnte pnpm audit --prod --json nicht parsen");
  process.exit(1);
}

const advisories = data?.advisories ?? {};
const findings = [];
const allowedHits = [];

for (const [id, adv] of Object.entries(advisories)) {
  // Advisory kann ueber numerische ID oder GHSA-ID (in der URL) adressiert werden.
  const ghsa = String(adv.url ?? "").match(/GHSA-[0-9a-z-]+/i)?.[0] ?? "";
  const entry = allowedEntry(id) ?? allowedEntry(ghsa);
  const severity = String(adv.severity ?? "unknown");
  const expired = entry?.reviewBy !== undefined && entry.reviewBy < today;
  if (entry && expired) {
    findings.push(`${id} [${severity}] ${adv.module_name}: Ausnahme abgelaufen (reviewBy ${entry.reviewBy}) — neu bewerten`);
  } else if (entry && severity !== "critical") {
    allowedHits.push(`OK (dokumentiert${entry.reviewBy ? ` bis ${entry.reviewBy}` : ""}) ${ghsa || id} [${severity}] ${adv.module_name}: ${entry.reason.slice(0, 90)}…`);
  } else {
    findings.push(`${id} [${severity}] ${adv.module_name}: ${adv.title ?? ""} (via ${adv.findings?.map((f) => f.paths?.[0]).filter(Boolean).slice(0, 2).join(", ") ?? ""})`);
  }
}

console.log("== check_audit ==");
for (const line of allowedHits) console.log("  " + line);
if (findings.length === 0) {
  console.log("  OK   Keine neuen/unbelegten Advisories in Produktions-Abhaengigkeiten");
} else {
  for (const line of findings) console.log("  FAIL " + line);
}

if (findings.length > 0) {
  console.error(`\n${findings.length} unbelegte(s) Advisory/Advisories — Release blockiert.`);
  process.exit(1);
}
console.log("\nAbhaengigkeits-Audit OK (nur dokumentierte, unbehebbare Build-Tool-Advisories).");
