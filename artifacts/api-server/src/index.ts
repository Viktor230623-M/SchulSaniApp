import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Pfad zur eigenen Datei: tsx fuehrt die Datei als ESM aus (kein __dirname),
// der esbuild-Build als CJS (kein import.meta.url). Beide Faelle abdecken.
const ownDir =
  typeof __dirname !== "undefined"
    ? __dirname
    : dirname(fileURLToPath(import.meta.url));

// Geheimnisse stehen in artifacts/api-server/.env (chmod 600), nicht in der
// Prozesskonfiguration. Node liest die Datei selbst; bereits gesetzte
// Variablen werden dabei nicht ueberschrieben. Muss vor dem Laden von ./app
// geschehen, weil dort JWT_SECRET beim Import geprueft wird.
const envPath = join(ownDir, "..", ".env");
if (existsSync(envPath)) {
  process.loadEnvFile(envPath);
}

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

async function main(): Promise<void> {
  const { default: app } = await import("./app");
  const { startScheduler } = await import("./jobs/scheduler");
  // Bewusst nur auf Loopback binden: nginx (gleiche Maschine) leitet /api/
  // weiter. Ohne diesen Host waere der API-Server direkt ueber das
  // Internet erreichbar (keine TLS, Login-Proofs im Klartext) - ein
  // offener HOST-Wert in der Umgebung kippt das bewusst wieder um.
  const host = process.env["HOST"]?.trim() || "127.0.0.1";
  app.listen(port, host, () => {
    console.log(`Server listening on ${host}:${port}`);
    startScheduler();
  });
}

void main();
