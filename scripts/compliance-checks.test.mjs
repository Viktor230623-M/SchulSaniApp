// Selbsttest der Compliance-Checks: Ein Gate, das nach einer Reparatur immer
// gruen ist, prueft nichts. Jeder Fall baut einen Mini-Checkout in einem
// Temp-Ordner, startet das echte Skript darin und erwartet den Exit-Code.
//
// Aufruf: node --test scripts/compliance-checks.test.mjs
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const repo = path.resolve(import.meta.dirname, "..");
const sandboxes = [];
after(() => { for (const d of sandboxes) fs.rmSync(d, { recursive: true, force: true }); });

function sandbox(script, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "compliance-"));
  sandboxes.push(dir);
  fs.mkdirSync(path.join(dir, "scripts"));
  fs.copyFileSync(path.join(repo, "scripts", script), path.join(dir, "scripts", script));
  for (const f of files) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.copyFileSync(path.join(repo, f), path.join(dir, f));
  }
  const api = {
    dir,
    write(f, content) {
      fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      fs.writeFileSync(path.join(dir, f), content);
      return api;
    },
    remove(f) { fs.rmSync(path.join(dir, f)); return api; },
    edit(f, fn) { const p = path.join(dir, f); fs.writeFileSync(p, fn(fs.readFileSync(p, "utf8"))); return api; },
    run() {
      const r = spawnSync(process.execPath, [path.join(dir, "scripts", script)], { encoding: "utf8" });
      return { code: r.status, out: r.stdout + r.stderr };
    },
  };
  return api;
}

const IDENTITY_FILES = [
  "landing-site/impressum.html",
  "landing-site/datenschutz.html",
  "docs/datenschutz/DSFA.md",
  "docs/datenschutz/auftragsverarbeitungsspezifikation.md",
  "docs/datenschutz/anlage-2-unterauftragsverarbeiter.md",
];

test("identity: echter Stand ist konsistent", () => {
  assert.equal(sandbox("check_identity_consistency.mjs", IDENTITY_FILES).run().code, 0);
});

test("identity: fehlender versionierter Rechtstext schlaegt fehl", () => {
  const r = sandbox("check_identity_consistency.mjs", IDENTITY_FILES).remove("landing-site/datenschutz.html").run();
  assert.equal(r.code, 1);
});

test("identity: falsche Schreibweise in irgendeinem Rechtstext schlaegt fehl", () => {
  const r = sandbox("check_identity_consistency.mjs", IDENTITY_FILES)
    .write("docs/datenschutz/avv-modell-z.md", "Technischer Betrieb: Viktor Gnjatic\n").run();
  assert.equal(r.code, 1);
  assert.match(r.out, /avv-modell-z\.md: Gnjatic ohne/);
});

test("identity: lokale AVV-Fassung wird geprueft, wenn sie vorliegt", () => {
  const r = sandbox("check_identity_consistency.mjs", IDENTITY_FILES)
    .write("AVV_SchulSaniApp_Gymnasium_Blankenese.md", "Vertrag ohne Parteien\n").run();
  assert.equal(r.code, 1);
});

const DSFA_FILES = [
  "docs/datenschutz/Einwilligung_Minderjaehrige.md",
  "landing-site/konto-loeschen.html",
  "artifacts/api-server/src/routes/index.ts",
  "ops/backup/README.md",
  "artifacts/paramedic-app/app/(tabs)/missions/index.tsx",
  "docs/datenschutz/anlage-2-unterauftragsverarbeiter.md",
];

test("dsfa: echter Stand erfuellt alle Massnahmen", () => {
  assert.equal(sandbox("check_dsfa_measures.mjs", DSFA_FILES).run().code, 0);
});

test("dsfa: verschobener Screen ist ein Befund, kein Absturz", () => {
  const r = sandbox("check_dsfa_measures.mjs", DSFA_FILES).remove("artifacts/paramedic-app/app/(tabs)/missions/index.tsx").run();
  assert.equal(r.code, 1);
  assert.match(r.out, /== check_dsfa_measures ==/);
  assert.match(r.out, /missions\/index\.tsx fehlt/);
});

test("dsfa: Missions-Screen ohne Fehlerzustand schlaegt fehl", () => {
  const r = sandbox("check_dsfa_measures.mjs", DSFA_FILES)
    .write("artifacts/paramedic-app/app/(tabs)/missions/index.tsx", "export default function M() { return null; }\n").run();
  assert.equal(r.code, 1);
});

const LEGAL_FILES = [
  "artifacts/paramedic-app/constants/appConfig.ts",
  "landing-site/impressum.html",
  "landing-site/datenschutz.html",
  "landing-site/konto-loeschen.html",
];

test("legal: echter Stand ist release-faehig", () => {
  assert.equal(sandbox("check_legal_links.mjs", LEGAL_FILES).run().code, 0);
});

test("legal: fehlende Loeschseite schlaegt fehl", () => {
  assert.equal(sandbox("check_legal_links.mjs", LEGAL_FILES).remove("landing-site/konto-loeschen.html").run().code, 1);
});

test("legal: Loeschseite ohne Loeschumfang schlaegt fehl", () => {
  const r = sandbox("check_legal_links.mjs", LEGAL_FILES)
    .edit("landing-site/konto-loeschen.html", (c) => c.replace(/Was wird gelöscht/g, "Details")).run();
  assert.equal(r.code, 1);
});

test("legal: Demo-Domain in der App-Konfiguration schlaegt fehl", () => {
  const r = sandbox("check_legal_links.mjs", LEGAL_FILES)
    .edit("artifacts/paramedic-app/constants/appConfig.ts", (c) => c.replace("https://schulsaniapp.com/datenschutz.html", "https://demo.schulsaniapp.com/datenschutz.html")).run();
  assert.equal(r.code, 1);
});
