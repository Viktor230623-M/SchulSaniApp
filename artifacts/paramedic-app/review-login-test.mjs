// Login-Test gegen die Review-Instanz mit dem echten Proof-Flow.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const sodium = require("libsodium-wrappers-sumo");
const { randomBytes } = require("node:crypto");

const BASE = process.env.REVIEW_BASE || "https://review.schulsaniapp.com";
const EMAIL = process.env.REVIEW_EMAIL || "review@schulsaniapp.com";
const PASSWORD = process.env.REVIEW_PASSWORD || "Review#2026!Sani";
const SCHOOL_ID = "review";

const fromB64 = (s) => Buffer.from(s, "base64");
const b64 = (buf) => Buffer.from(buf).toString("base64");

await sodium.ready;

// Wie die App: Rohbytes zurueck, der Aufrufer kodiert genau einmal base64.
async function deriveKey(secret, saltBase64) {
  return sodium.crypto_pwhash(32, secret, fromB64(saltBase64), 3, 268435456, 2);
}

async function main() {
  // 1. Salt holen (fuer den Login-Proof)
  const paramsUrl = `${BASE}/api/auth/params?providerKey=local&username=${encodeURIComponent(EMAIL)}&schoolId=${SCHOOL_ID}`;
  const paramsRes = await fetch(paramsUrl, { cache: "no-store" });
  const params = await paramsRes.json();
  if (!paramsRes.ok) throw new Error("params: " + JSON.stringify(params));
  const saltLogin = params.saltLogin;
  console.log("Salt OK");

  // 2. Proof berechnen (wie die App: Argon2id aus loginSalt), genau einmal base64.
  const proof = b64(await deriveKey(PASSWORD, saltLogin));
  console.log("Proof berechnet");

  // 3. Login
  const loginRes = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ providerKey: "local", username: EMAIL, proof, schoolId: SCHOOL_ID }),
  });
  const data = await loginRes.json();
  console.log("Login:", loginRes.status);
  if (loginRes.ok && data.token) {
    console.log("LOGIN OK — Token erhalten");
    // Session-Check mit Cookie fehlt hier (fetch storet Cookies nicht), aber Token beweist den Flow
  } else {
    console.log("Fehler:", JSON.stringify(data).slice(0, 200));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("FEHLER:", err.message);
  process.exit(1);
});
