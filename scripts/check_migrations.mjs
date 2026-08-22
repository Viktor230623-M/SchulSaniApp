#!/usr/bin/env node
/**
 * Gauntlet K2 — Migrations-Konsistenz.
 *
 * Verhindert die 0026-Divergenz (orphane SQL-Datei, die nie im Journal stand):
 * 1. Jede `drizzle/NNNN_*.sql`-Datei muss in `meta/_journal.json` registriert
 *    sein (sonst wendet drizzle-kit sie nie an).
 * 2. Jeder Journal-Eintrag muss seine SQL-Datei haben.
 * 3. Journal-Reihenfolge muss den Datei-Indizes entsprechen (0..N ohne Luecken).
 *
 * Aufruf: node scripts/check_migrations.mjs
 * Exit 0 = konsistent, Exit 1 = Divergenz.
 */
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const drizzleDir = path.join(root, "lib/db/drizzle");
const journalPath = path.join(drizzleDir, "meta/_journal.json");

const errors = [];
const ok = [];

if (!fs.existsSync(journalPath)) {
  console.error("== check_migrations ==\n  FAIL meta/_journal.json fehlt");
  process.exit(1);
}

const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
const entries = journal.entries ?? [];

const sqlFiles = fs.readdirSync(drizzleDir).filter((f) => /^\d{4}_.*\.sql$/.test(f));

// 1) Keine orphanen SQL-Dateien
for (const f of sqlFiles) {
  const tag = f.replace(/\.sql$/, "");
  if (!entries.some((e) => e.tag === tag)) {
    errors.push(`Orphane Migration: ${f} ist nicht im Journal registriert — drizzle-kit wendet sie NIE an`);
  }
}

// 2) Jeder Journal-Eintrag hat seine Datei
for (const e of entries) {
  if (!fs.existsSync(path.join(drizzleDir, `${e.tag}.sql`))) {
    errors.push(`Journal-Eintrag ohne Datei: ${e.tag}`);
  }
}

// 3) Indizes 0..N-1 ohne Luecken, in Datei-Reihenfolge
const idxs = entries.map((e) => e.idx).sort((a, b) => a - b);
for (let i = 0; i < idxs.length; i++) {
  if (idxs[i] !== i) {
    errors.push(`Journal-Index-Luecke: erwartet ${i}, gefunden ${idxs[i]}`);
    break;
  }
}
const sqlTags = sqlFiles.map((f) => f.replace(/\.sql$/, "")).sort();
const journalTags = entries.map((e) => e.tag).sort();
if (JSON.stringify(sqlTags) !== JSON.stringify(journalTags)) {
  errors.push(`SQL-Dateien und Journal-Tags weichen ab (${sqlFiles.length} Dateien vs. ${entries.length} Eintraege)`);
}

console.log("== check_migrations ==");
if (errors.length === 0) {
  console.log(`  OK   ${sqlFiles.length} Migrationen, alle im Journal registriert, Indizes 0..${idxs.length - 1} lueckenlos`);
} else {
  for (const e of errors) console.log("  FAIL " + e);
}
if (ok.length) for (const o of ok) console.log("  OK   " + o);
if (errors.length) {
  console.error(`\n${errors.length} Migrations-Divergenz(en) — Release blockiert.`);
  process.exit(1);
}
console.log("\nMigrations-Verzeichnis konsistent.");
