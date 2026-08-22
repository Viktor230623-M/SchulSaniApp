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
// Jeder Eintrag: Advisory-ID, betroffenes Paket, Begruendung.
const ALLOWED = new Map([
  [
    "GHSA-w3rx-r6r6-pgpr",
    "image-size (JXL/HEIF-Parser-DoS) — nur Build-Zeit (Metro/Expo-Toolchain), nicht im App-Bundle. Patch (>=2.0.3) ist laut Advisory noch nicht released (Stand 2026-08-22, npm zeigt 2.0.2 als neueste Version). Risiko: boesartige Bilddatei im Repo haengt den Build — kein Nutzerrisiko.",
  ],
  [
    "GHSA-5p2g-fcmc-qvqq",
    "image-size (JXL/HEIF-Parser-DoS) — identische Ursache wie GHSA-w3rx-r6r6-pgpr (zweite Advisory-ID fuer denselben Code-Pfad). Build-Zeit-Tooling, kein Patch released.",
  ],
]);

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
  const reason = ALLOWED.get(id) ?? ALLOWED.get(ghsa);
  const severity = String(adv.severity ?? "unknown");
  if (reason && severity !== "critical") {
    allowedHits.push(`OK (dokumentiert) ${id} [${severity}] ${adv.module_name}: ${reason.slice(0, 90)}…`);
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
