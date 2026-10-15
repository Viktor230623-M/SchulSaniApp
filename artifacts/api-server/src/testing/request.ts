import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll } from "vitest";
import supertest from "supertest";

/**
 * Ersatz fuer `request(app)` aus supertest: alle Anfragen einer Testdatei laufen
 * ueber einen einzigen Server, der auf 127.0.0.1 lauscht.
 *
 * supertest startet sonst je Anfrage einen Wegwerf-Server auf "::" (alle
 * Adressen) und verbindet sich dann mit 127.0.0.1. Haelt ein anderer Prozess
 * denselben Port ausdruecklich auf 127.0.0.1 (auf dem Mac etwa ein Editor oder
 * ein lokaler Proxy), laesst das System beide Bindungen zu, und die Anfrage
 * landet beim fremden Prozess: ein zufaelliges 401 oder ein fremder Body, je
 * Lauf in einem anderen Test. Mit 127.0.0.1 vergibt das System nur freie Ports.
 *
 * Jede App bekommt ein eigenes Pfadpraefix, das vor der Weitergabe wieder
 * entfernt wird; so funktioniert auch `request(buildApp())` je Test. Die Hooks
 * gelten fuer die Testdatei, die dieses Modul importiert (vitest isoliert
 * Module je Datei).
 */
const apps: RequestListener[] = [];
const PRAEFIX = /^\/__app(\d+)(\/.*)?$/;

const server = createServer((req, res) => {
  const treffer = PRAEFIX.exec(req.url ?? "");
  const app = treffer ? apps[Number(treffer[1])] : undefined;
  if (!treffer || !app) {
    res.statusCode = 500;
    res.end(`Testserver: unbekannte App in ${req.url}`);
    return;
  }
  req.url = treffer[2] ?? "/";
  app(req, res);
});

beforeAll(async () => {
  await new Promise<void>((bereit) => server.listen(0, "127.0.0.1", bereit));
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((fertig) => server.close(fertig));
});

export default function request(app: RequestListener) {
  if (!server.listening) throw new Error("Testserver lauscht noch nicht: request() erst in Hooks oder Tests aufrufen");
  let nummer = apps.indexOf(app);
  if (nummer === -1) nummer = apps.push(app) - 1;
  const { port } = server.address() as AddressInfo;
  return supertest(`http://127.0.0.1:${port}/__app${nummer}`);
}
