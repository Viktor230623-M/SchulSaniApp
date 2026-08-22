// Push-Sink für E2E: beantwortet jede HTTPS-Anfrage mit 410 Gone.
//
// Ein Push-Dienst meldet eine Subscription mit HTTP 404/410 als "nicht mehr
// vorhanden" (RFC 8030) — der Absender darf den Datensatz dann löschen.
// Der Sink simuliert genau diesen Zustand: Ein registriertes "Web-Gerät",
// dessen Endpunkt auf diesen Sink zeigt, muss vom Backend als "gone"
// erkannt und aus device_tokens entfernt werden — ohne dass die übrige
// Alarmierung (In-App-Benachrichtigung) darunter leidet.
//
// Nutzt dasselbe selbstsignierte Zertifikat wie der Proxy (ops/e2e/.certs);
// das Backend muss es akzeptieren (NODE_TLS_REJECT_UNAUTHORIZED=0 im
// E2E-Start, siehe ops/e2e/README.md).
import https from "node:https";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HIER = path.dirname(fileURLToPath(import.meta.url));
const CERT_DIR = process.env.E2E_CERT_DIR ?? path.join(HIER, ".certs");
const SINK_PORT = Number(process.env.E2E_PUSH_SINK_PORT ?? "4100");

const keyPath = path.join(CERT_DIR, "key.pem");
const certPath = path.join(CERT_DIR, "cert.pem");
if (!fs.existsSync(keyPath) || !fs.existsSync(certPath)) {
  console.error(`Zertifikat fehlt: ${CERT_DIR}. Erst erzeugen mit ops/e2e/gen-cert.sh`);
  process.exit(1);
}

https
  .createServer({ key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) }, (req, res) => {
    // Body verwerfen, damit die Verbindung sauber endet.
    req.resume();
    res.writeHead(410, { "content-type": "text/plain" });
    res.end("410 Gone — Subscription existiert nicht mehr");
  })
  .listen(SINK_PORT, "0.0.0.0", () => {
    console.log(`Push-Sink (410 Gone) auf https://localhost:${SINK_PORT}`);
  });
