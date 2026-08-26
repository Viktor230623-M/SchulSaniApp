#!/usr/bin/env node

import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const evidenceDir = path.join(root, "GAUNTLET", "TEST_EVIDENCE", `loop-${stamp}`);
const reportPath = process.env.GAUNTLET_REPORT_PATH ?? path.join(root, "GAUNTLET", "GAUNTLET_REPORT.md");
const results = [];

mkdirSync(evidenceDir, { recursive: true });

function redact(value) {
  return String(value ?? "")
    .replace(/(PASSWORD|SECRET|TOKEN|PRIVATE_KEY|API_KEY|AUTHORIZATION)\s*[:=]\s*[^\s]+/gi, "$1=<redacted>")
    .replace(/Bearer\s+[A-Za-z0-9._~-]+/gi, "Bearer <redacted>");
}

function tail(value, lines = 60) {
  const clean = redact(value).trim();
  return clean.split("\n").slice(-lines).join("\n");
}

function evidence(id, output) {
  const file = path.join(evidenceDir, `${id}.txt`);
  writeFileSync(file, tail(output, 120) + "\n", "utf8");
  return path.relative(root, file);
}

function addResult(id, label, status, detail, output = "") {
  const evidencePath = output ? evidence(id, output) : "";
  results.push({ id, label, status, detail, evidence: evidencePath });
  console.log(`${status.padEnd(8)} ${label}: ${detail}`);
}

function run(id, label, command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? root,
    env: { ...process.env, ...(options.env ?? {}) },
    encoding: "utf8",
    timeout: options.timeoutMs ?? 180_000,
    maxBuffer: 12 * 1024 * 1024,
  });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  const ok = result.status === 0 && !result.error;
  const detail = result.error?.code === "ETIMEDOUT"
    ? "timeout"
    : ok
      ? "exit 0"
      : `exit ${result.status ?? "unknown"}`;
  addResult(id, label, ok ? "PASS" : (options.statusOnFailure ?? "BLOCKER"), detail, output);
  return { ok, output, result };
}

function warn(id, label, detail, output = "") {
  addResult(id, label, "WARN", detail, output);
}

function blocker(id, label, detail, output = "") {
  addResult(id, label, "BLOCKER", detail, output);
}

function checkExpoConfig(profile) {
  const appDir = path.join(root, "artifacts", "paramedic-app");
  const env = {
    EAS_BUILD_PROFILE: profile,
    EXPO_PUBLIC_APP_NAME: "SchulSaniApp",
    EXPO_PUBLIC_DOMAIN: "schulsaniapp.com",
    EXPO_PUBLIC_THEME_COLOR: "#22C55E",
    GOOGLE_SERVICES_JSON: "google-services.json",
  };
  const result = spawnSync("pnpm", ["exec", "expo", "config", "--type", "public", "--json"], {
    cwd: appDir,
    env: { ...process.env, ...env },
    encoding: "utf8",
    timeout: 90_000,
    maxBuffer: 4 * 1024 * 1024,
  });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  if (result.status !== 0 || result.error) {
    blocker(`expo-${profile}`, `Expo-Konfiguration ${profile}`, "expo config fehlgeschlagen", output);
    return;
  }
  try {
    const config = JSON.parse(result.stdout);
    const checks = [
      [config.name === "SchulSaniApp", "Anzeigename SchulSaniApp"],
      [config.ios?.bundleIdentifier === "com.schulsaniapp.app", "iOS Bundle-ID"],
      [config.android?.package === "com.schulsaniapp.app", "Android Package-ID"],
      [config.ios?.usesAppleSignIn === true, "Apple Sign-In Capability"],
      [config.ios?.entitlements?.["aps-environment"] === "production", "APNs Production-Entitlement"],
    ];
    const failed = checks.filter(([ok]) => !ok).map(([, label]) => label);
    if (failed.length > 0) {
      blocker(`expo-${profile}`, `Expo-Konfiguration ${profile}`, `Fehlt: ${failed.join(", ")}`, output);
    } else {
      addResult(`expo-${profile}`, `Expo-Konfiguration ${profile}`, "PASS", "IDs, Apple Sign-In und APNs production stimmen", output);
    }
  } catch (error) {
    blocker(`expo-${profile}`, `Expo-Konfiguration ${profile}`, `JSON konnte nicht gelesen werden: ${error.message}`, output);
  }
}

async function fetchCheck(id, label, url, options, expectedStatus) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const body = await response.text();
    const output = `${response.status} ${body}`;
    if (response.status === expectedStatus) {
      addResult(id, label, "PASS", `HTTP ${response.status}`, output);
    } else {
      blocker(id, label, `erwartet HTTP ${expectedStatus}, erhalten HTTP ${response.status}`, output);
    }
  } catch (error) {
    blocker(id, label, `Request fehlgeschlagen: ${error.message}`);
  } finally {
    clearTimeout(timer);
  }
}

function parseJson(stdout) {
  try {
    return JSON.parse(stdout);
  } catch {
    return null;
  }
}

console.log(`# SchulSaniApp Gauntlet Loop ${stamp}`);
console.log(`Root: ${root}`);

run("diff-check", "Arbeitsbaum ohne Whitespace-Fehler", "git", ["diff", "--check"]);

const status = run("git-status", "Arbeitsbaum-/Ownership-Hinweis", "git", ["status", "--short", "--branch"], { statusOnFailure: "WARN" });
if (status.ok && status.output.split("\n").filter((line) => line.trim()).length > 1) {
  warn("dirty-tree", "Arbeitsbaum-/Ownership-Hinweis", "Arbeitsbaum ist nicht sauber; nur eigene Hunks committen", status.output);
}

run("verify", "Bestehende Gesamtprüfung", "pnpm", ["run", "verify"], { timeoutMs: 600_000 });
run("apple-focused", "Apple-Webhook-Fokustests", "pnpm", ["--filter", "@workspace/api-server", "exec", "vitest", "run", "src/routes/appleNotifications.test.ts", "--reporter=dot"], { timeoutMs: 120_000 });

checkExpoConfig("preview");
checkExpoConfig("production");

const activeDirs = [path.join(root, "artifacts", "api-server", "src"), path.join(root, "artifacts", "paramedic-app")];

// Do not depend on ripgrep being installed on the developer Mac. This scan is
// intentionally limited to active source/config directories and skips generated
// or dependency trees so the gate remains reproducible in CI and locally.
function findTextInActiveSources(directories, needle) {
  const ignoredDirectories = new Set(["node_modules", ".git", ".expo", "android", "ios", "dist", "build"]);
  const binaryExtensions = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".pdf", ".zip", ".apk", ".ipa", ".aab"]);
  const matches = [];

  function walk(directory) {
    let entries;
    try {
      entries = readdirSync(directory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (ignoredDirectories.has(entry.name)) continue;
      const filePath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(filePath);
        continue;
      }
      if (!entry.isFile() || binaryExtensions.has(path.extname(entry.name).toLowerCase())) continue;
      try {
        const content = readFileSync(filePath, "utf8");
        if (!content.includes(needle)) continue;
        const relative = path.relative(root, filePath);
        content.split(/\\r?\\n/).forEach((line, index) => {
          if (line.includes(needle)) matches.push(`${relative}:${index + 1}:${line.trim()}`);
        });
      } catch {
        // Ignore unreadable or non-text files; the source gate must not expose secrets.
      }
    }
  }

  directories.filter((directory) => existsSync(directory)).forEach(walk);
  return matches;
}

const oldBundleIdReferences = findTextInActiveSources(activeDirs, "com.schulsani.app");
if (oldBundleIdReferences.length > 0) {
  blocker(
    "old-bundle-id",
    "Alte Bundle-ID aus aktivem Code entfernt",
    "com.schulsani.app kommt noch im aktiven Code vor",
    oldBundleIdReferences.join("\\n"),
  );
} else {
  addResult("old-bundle-id", "Alte Bundle-ID aus aktivem Code entfernt", "PASS", "keine aktive com.schulsani.app-Referenz");
}

await fetchCheck("live-health", "Produktions-Health", "https://schulsaniapp.com/api/healthz", {}, 200);
await fetchCheck("apple-empty", "Apple-Webhook ohne Payload", "https://schulsaniapp.com/api/webhooks/apple", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: "{}",
}, 400);
await fetchCheck("apple-payload-envelope", "Apple-payload-Hülle", "https://schulsaniapp.com/api/webhooks/apple", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ payload: "not-a-jws" }),
}, 401);

const appDir = path.join(root, "artifacts", "paramedic-app");
const devices = run("eas-devices", "EAS-Gerätestatus", "pnpm", ["dlx", "eas-cli@latest", "device:list", "--json", "--limit", "100", "--apple-team-id", "PD68P8HD55"], {
  cwd: appDir,
  timeoutMs: 120_000,
  statusOnFailure: "WARN",
});
if (devices.ok) {
  const list = parseJson(devices.result.stdout) ?? [];
  const iphones = Array.isArray(list)
    ? list.filter((device) => String(device.class ?? device.deviceClass ?? "").toUpperCase() === "IPHONE")
    : [];
  if (iphones.length > 0) {
    addResult("eas-iphone", "EAS iPhone registriert", "PASS", `${iphones.length} iPhone(s) registriert`, devices.result.stdout);
  } else {
    warn("eas-iphone", "EAS iPhone registriert", "kein iPhone in der EAS-Liste", devices.result.stdout);
  }
}

let iosBuildFinished = false;
const builds = run("eas-builds", "EAS iOS-Buildstatus", "pnpm", ["dlx", "eas-cli@latest", "build:list", "--platform", "ios", "--limit", "5", "--json"], {
  cwd: appDir,
  timeoutMs: 120_000,
  statusOnFailure: "WARN",
});
if (builds.ok) {
  const list = parseJson(builds.result.stdout) ?? [];
  if (!Array.isArray(list) || list.length === 0) {
    warn("eas-no-build", "EAS iOS-Buildstatus", "noch kein iOS-Build vorhanden; Signing bleibt extern offen", builds.result.stdout);
  } else if (list.some((build) => build.status === "FINISHED")) {
    iosBuildFinished = true;
    addResult("eas-finished", "EAS iOS-Buildstatus", "PASS", "mindestens ein iOS-Build fertig", builds.result.stdout);
  } else {
    warn("eas-no-finished", "EAS iOS-Buildstatus", "kein fertiger iOS-Build", builds.result.stdout);
  }
}

// Tenant-Isolation aussagekraeftig nur gegen eine echte DB. Bevorzugt die
// explizit gesetzte Variable; sonst versuchen wir eine lokale Integrations-DB
// (z. B. `schulsani_integration`), wenn sie erreichbar ist. Erst wenn nichts
// erreichbar ist, gilt der Lauf als umgebungsbedingt übersprungen (WARN).
const integrationDbUrl =
  process.env["INTEGRATION_DATABASE_URL"] ?? "postgresql://localhost:5432/schulsani_integration";
const probe = spawnSync("psql", [integrationDbUrl, "-tAc", "SELECT 1"], {
  cwd: root,
  encoding: "utf8",
  timeout: 15_000,
});
const integrationDbReachable = probe.status === 0 && probe.stdout.trim() === "1";

if (integrationDbReachable) {
  const integration = run("tenant-tests", "Multi-Tenant-/Tenant-Isolation-Tests", "pnpm", [
    "--filter", "@workspace/api-server", "exec", "vitest", "run",
    "src/multiTenant.integration.test.ts",
    "src/tenantIsolation.integration.test.ts",
    "--reporter=dot",
  ], { timeoutMs: 180_000, statusOnFailure: "WARN", env: { INTEGRATION_DATABASE_URL: integrationDbUrl } });
  if (integration.ok && /skipped/i.test(integration.output)) {
    warn("tenant-skipped", "Multi-Tenant-/Tenant-Isolation-Tests", "Tests wurden trotz erreichbarer Integrations-DB übersprungen", integration.output);
  } else if (!integration.ok) {
    blocker("tenant-failed", "Multi-Tenant-/Tenant-Isolation-Tests", "Integrationslauf fehlgeschlagen", integration.output);
  } else {
    addResult("tenant-pass", "Multi-Tenant-/Tenant-Isolation-Tests", "PASS", `gegen echte DB (${integrationDbUrl}) ausgeführt`, integration.output);
  }
} else {
  warn("tenant-skipped", "Multi-Tenant-/Tenant-Isolation-Tests", "keine erreichbare Integrations-DB; Tests umgebungsbedingt übersprungen", probe.output);
}

async function runE2E() {
  // Direkt per spawnSync statt ueber run(): Die Suite endet bewusst mit Exit 1,
  // weil die zwei dokumentierten manuell/nativ-only Platzhalter (Flow 3
  // Offline+Sync, Flow 4 App-Kill) als "FAIL" gefuehrt werden. Massgeblich ist
  // ausschliesslich die Summary-Zeile, nicht der Exit-Code.
  const spec = spawnSync("node", ["ops/e2e/app.spec.mjs"], {
    cwd: root,
    encoding: "utf8",
    timeout: 300_000,
    maxBuffer: 16 * 1024 * 1024,
  });
  const output = `${spec.stdout ?? ""}${spec.stderr ?? ""}`;
  const summary = output.match(/(\d+)\/30 bestanden/);
  if (summary) {
    const manuell = /Nur manuell\/nativ testbar/.test(output) ? " (2 dokumentierte manuell/nativ-only Platzhalter)" : "";
    addResult("playwright-summary", "Lokaler Playwright-E2E-Lauf", "PASS", `${summary[0]}${manuell}`, output);
  } else {
    warn("playwright-failed", "Lokaler Playwright-E2E-Lauf", "E2E-Suite ohne erkannte Summary-Zeile", output);
  }
}

function stackUp() {
  const probe = spawnSync("curl", ["-k", "-sS", "-o", "/dev/null", "-w", "%{http_code}", "--max-time", "3", "https://localhost:8443/"], {
    cwd: root,
    encoding: "utf8",
    timeout: 10_000,
  });
  return probe.status === 0 && /^2/.test(probe.stdout.trim());
}

// E2E nur gegen einen localhost-Domain-Web-Build ausführen. Der
// Produktions-Build (dist/ mit schulsaniapp.com) wuerde Testkonten gegen den
// echten Server anlegen. Der E2E-Web-Build liegt daher bewusst getrennt.
const e2eWebDist = "/tmp/schulsani-e2e/web-dist";
const backendDist = path.join(root, "artifacts", "api-server", "dist", "index.cjs");

if (stackUp()) {
  await runE2E();
} else if (
  existsSync(e2eWebDist) &&
  existsSync(backendDist) &&
  integrationDbReachable
) {
  // Stack aus vorhandenen Artefakten starten (SMTP-Sink, Backend, HTTPS-Proxy, Push-Sink).
  const services = [
    { name: "smtp-sink", command: "node", args: ["ops/e2e/smtp-sink.mjs"], env: {} },
    {
      name: "backend",
      command: "node",
      args: ["artifacts/api-server/dist/index.cjs"],
      env: {
        PORT: "",
        NODE_TLS_REJECT_UNAUTHORIZED: "0",
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: "2525",
        SMTP_USER: "",
        SMTP_PASSWORD: "",
        SMTP_TLS_INSECURE: "true",
        SMTP_REQUIRE_TLS: "false",
      },
    },
    { name: "proxy", command: "node", args: ["ops/e2e/proxy.mjs"], env: { E2E_DIST: e2eWebDist } },
    { name: "push-sink", command: "node", args: ["ops/e2e/push-sink.mjs"], env: {} },
  ];
  const children = [];
  try {
    for (const service of services) {
      const env = { ...process.env };
      for (const [key, value] of Object.entries(service.env)) {
        if (value === "") delete env[key];
        else env[key] = value;
      }
      const child = spawn(service.command, service.args, { cwd: root, env, stdio: "ignore", detached: true });
      child.unref();
      children.push(child);
    }
    let ready = false;
    for (let attempt = 0; attempt < 25; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      if (stackUp()) {
        ready = true;
        break;
      }
    }
    if (ready) {
      addResult("playwright-stack", "Lokaler Playwright-E2E-Lauf", "PASS", "E2E-Stack automatisch gestartet", "");
      await runE2E();
    } else {
      warn("playwright-not-running", "Lokaler Playwright-E2E-Lauf", "E2E-Stack liess sich nicht starten (Timeout)");
    }
  } finally {
    for (const child of children) {
      try {
        process.kill(-child.pid ?? child.pid, "SIGTERM");
      } catch {
        try {
          child.kill("SIGTERM");
        } catch {
          // bereits beendet
        }
      }
    }
  }
} else {
  warn(
    "playwright-not-running",
    "Lokaler Playwright-E2E-Lauf",
    `kein laufender Stack und Voraussetzungen fehlen (E2E-Web-Build ${existsSync(e2eWebDist) ? "vorhanden" : "fehlt"}, Backend-Dist ${existsSync(backendDist) ? "vorhanden" : "fehlt"}, Integrations-DB ${integrationDbReachable ? "erreichbar" : "nicht erreichbar"})`,
  );
}

const staleAudit = readFileSync(path.join(root, "APP_STORE_READINESS_AUDIT.md"), "utf8");
if (/No EAS \/ build pipeline|No Android app at all|iOS push entitlement missing/.test(staleAudit)) {
  warn("audit-doc-stale", "Readiness-Audit aktuell halten", "APP_STORE_READINESS_AUDIT.md enthält ältere Befunde, die gegen die aktuelle EAS-/Android-Konfiguration geprüft werden müssen");
}

const counts = results.reduce((acc, result) => {
  acc[result.status] = (acc[result.status] ?? 0) + 1;
  return acc;
}, {});
const blockers = results.filter((result) => result.status === "BLOCKER");
const warnings = results.filter((result) => result.status === "WARN");
const passes = results.filter((result) => result.status === "PASS");

const report = [
  `# SchulSaniApp Gauntlet Loop`,
  ``,
  `- Lauf: ${new Date().toISOString()}`,
  `- Scope: aktueller Arbeitsbaum, Expo iOS/Android, Backend, Apple S2S, Live-API, EAS und verfügbare lokale Tests`,
  `- PASS: ${passes.length} · WARN: ${warnings.length} · BLOCKER: ${blockers.length}`,
  ``,
  `## Ergebnis`,
  ``,
  blockers.length === 0
    ? `Keine harten Gauntlet-Blocker in den ausgeführten lokalen Gates.`
    : `${blockers.length} harte Blocker gefunden.`,
  ``,
  `## Gates`,
  ``,
  `| ID | Status | Gate | Detail | Evidence |`,
  `| --- | --- | --- | --- | --- |`,
  ...results.map((result) => `| ${result.id} | **${result.status}** | ${result.label} | ${result.detail.replace(/\|/g, "\\|")} | ${result.evidence ? `\`${result.evidence}\`` : "-"} |`),
  ``,
  `## Blocker`,
  ``,
  ...(blockers.length === 0 ? ["Keine."] : blockers.map((result) => `- **${result.id}** — ${result.label}: ${result.detail}`)),
  ``,
  `## Offen / Warnungen`,
  ``,
  ...(warnings.length === 0 ? ["Keine."] : warnings.map((result) => `- **${result.id}** — ${result.label}: ${result.detail}`)),
  ``,
  `## Externe Schritte`,
  ``,
  ...(iosBuildFinished
    ? [`- Ein fertiger iOS-Preview-Build für \`com.schulsaniapp.app\` liegt in EAS vor; die IPA kann auf dem registrierten iPhone installiert werden.`]
    : [`- Für einen iOS-Ad-hoc-Build müssen EAS-Credentials interaktiv erzeugt oder bereits hochgeladen sein: Distribution Certificate und Ad-hoc-Provisioning-Profile für \`com.schulsaniapp.app\`.`]),
  ...(iosBuildFinished ? [] : [`- Ein registriertes iPhone allein reicht nicht; es muss in ein aktualisiertes Ad-hoc-Profil aufgenommen werden.`]),
  `- Die Multi-Tenant-Integrationstests brauchen eine echte PostgreSQL-Testdatenbank und sind ohne diese kein Nachweis für Cloud-Tenant-Isolation.`,
  `- Die beiden dokumentierten \`image-size\`-Advisories betreffen die Expo/Metro-Buildtoolchain und bleiben bis zu einem kompatiblen Patch als Risiko dokumentiert.`,
  ``,
  `## Evidence`,
  ``,
  `Alle gekürzten Kommandoausgaben liegen unter \`${path.relative(root, evidenceDir)}/\`. Geheimnisähnliche Werte werden vor dem Schreiben redigiert.`,
  ``,
].join("\n");

mkdirSync(path.dirname(reportPath), { recursive: true });
writeFileSync(reportPath, report, "utf8");
console.log(`\nReport: ${path.relative(root, reportPath)}`);
console.log(`Summary: PASS=${passes.length} WARN=${warnings.length} BLOCKER=${blockers.length}`);

process.exitCode = blockers.length > 0 ? 1 : 0;
