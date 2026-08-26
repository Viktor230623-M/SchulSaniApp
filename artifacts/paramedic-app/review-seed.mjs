// Erzeugt ein Review-Konto auf der Review-Instanz (libsodium-Proof wie die App).
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const sodium = require("libsodium-wrappers-sumo");
const path = require("node:path");

const BASE = process.env.REVIEW_BASE || "https://review.schulsaniapp.com";
const EMAIL = process.env.REVIEW_EMAIL || "review@schulsaniapp.com";
const PASSWORD = process.env.REVIEW_PASSWORD || "Review#2026!Sani";
const SCHOOL_ID = "review";

const ARGON2_OPSLIMIT_MODERATE = 3;
const ARGON2_MEMLIMIT_MODERATE = 268435456; // 256 MB
const ARGON2_ALG_ARGON2ID13 = 2;
const KEY_LENGTH = 32;

const b64 = (buf) => Buffer.from(buf).toString("base64");
const fromB64 = (s) => Buffer.from(s, "base64");

await sodium.ready;

// Wie die App: Rohbytes zurueck, der Aufrufer kodiert genau einmal base64.
async function deriveKey(secret, saltBase64) {
  return sodium.crypto_pwhash(
    KEY_LENGTH,
    secret,
    fromB64(saltBase64),
    ARGON2_OPSLIMIT_MODERATE,
    ARGON2_MEMLIMIT_MODERATE,
    ARGON2_ALG_ARGON2ID13,
  );
}

async function main() {
  // 1. Salt holen
  const paramsUrl = `${BASE}/api/auth/params?providerKey=local&username=${encodeURIComponent(EMAIL)}&schoolId=${SCHOOL_ID}`;
  const paramsRes = await fetch(paramsUrl, { cache: "no-store" });
  const params = await paramsRes.json();
  if (!paramsRes.ok) throw new Error("params: " + JSON.stringify(params));
  const saltLogin = params.saltLogin;
  console.log("Salt erhalten");

  // 2. Proof + neues Salt fuer die Registrierung
  const loginSalt = (await import("node:crypto")).randomBytes(16).toString("base64");
  const proof = await deriveKey(PASSWORD, loginSalt);

  // 3. Registrieren
  const regRes = await fetch(`${BASE}/api/auth/local/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: EMAIL,
      username: "apple.reviewer",
      firstName: "Apple",
      lastName: "Reviewer",
      schoolId: SCHOOL_ID,
      proof: b64(proof),
      loginSalt,
    }),
  });
  const reg = await regRes.json();
  console.log("Register:", regRes.status, reg.message || reg.error || "");
  if (!regRes.ok) throw new Error("register failed");

  // 4. Bestaetigungscode kommt per Mail; hier kann der Code nicht automatisch
  // gelesen werden (echte SMTP). Wir melden das Ergebnis.
  console.log("Konto angelegt. Bestaetigungscode liegt in der Mail an " + EMAIL);
  console.log("Login-Daten fuer Review Notes:");
  console.log("  Instanz : " + BASE);
  console.log("  E-Mail  : " + EMAIL);
  console.log("  Passwort: " + PASSWORD);
  console.log("  Schule  : SchulSaniApp Review (Schul-ID: " + SCHOOL_ID + ")");
}

main().catch((err) => {
  console.error("FEHLER:", err.message);
  process.exit(1);
});
