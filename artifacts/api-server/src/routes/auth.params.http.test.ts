import { describe, expect, it, beforeAll, afterAll, vi } from "vitest";
import request from "../testing/request";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { sql } from "drizzle-orm";

const hier = dirname(fileURLToPath(import.meta.url));

// authLimiter (5/min) wuerde ab dem sechsten Aufruf 429 liefern. Hier geht es
// um den Inhalt der Antwort, nicht um die Drosselung -- die bleibt in auth.ts
// unveraendert und begrenzt Aufzaehlungsversuche zusaetzlich.
vi.mock("express-rate-limit", () => ({
  default: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));
const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";

// Audit M1: GET /auth/params lieferte fuer unbekannte Kennungen bei jedem
// Aufruf neue Zufalls-Salze, fuer bestehende Konten stabile. Zwei Aufrufe
// verrieten also, ob ein Konto existiert.
const SCHULE = "p1-schule";
const ECHTES_SALZ = "cDEtZWNodGVzLWxvZ2luLXNhbHo=";
const ECHTES_ENC_SALZ = "cDEtZWNodGVzLWVuYy1zYWx6eA==";

describe.skipIf(!DB_URL)("GET /auth/params verraet keine Konten", () => {
  let app: import("express").Express;
  let db: typeof import("@workspace/db").db;

  const params = (username: string) =>
    request(app).get("/api/auth/params").query({ providerKey: "local", username });

  beforeAll(async () => {
    process.env["DATABASE_URL"] = DB_URL;
    process.env["JWT_SECRET"] = "test-secret-12345678901234567890123456789012";
    process.env["ALLOWED_ORIGINS"] = "https://sani.test.local";
    process.env["APP_NAME"] = "SchulSaniTest";
    process.env["SCHOOL_ID"] = SCHULE;
    // Lokale Konten verlangen eine Mail-Konfiguration; /params verschickt nichts.
    process.env["SMTP_HOST"] = "smtp.test.local";
    process.env["MAIL_FROM"] = "test@test.local";
    process.env["APP_BASE_URL"] = "https://sani.test.local";
    process.env["AUTH_PROVIDERS_PATH"] = resolve(hier, "fixtures/auth-providers.local-only.json");

    const dbMod = await import("@workspace/db");
    db = dbMod.db;
    app = (await import("../app")).default;

    await aufraeumen();
    const jetzt = new Date();
    await db.insert(dbMod.usersTable).values([
      { id: "p1-mit-paar", schoolId: SCHULE, role: "sanitaeter", authProvider: "local", username: "p1-mit-paar",
        email: "p1-mit-paar@test.local", loginSalt: ECHTES_SALZ, isApproved: true, createdAt: jetzt, updatedAt: jetzt },
      { id: "p1-ohne-paar", schoolId: SCHULE, role: "sanitaeter", authProvider: "local", username: "p1-ohne-paar",
        email: "p1-ohne-paar@test.local", loginSalt: ECHTES_SALZ, isApproved: true, createdAt: jetzt, updatedAt: jetzt },
    ]);
    await db.insert(dbMod.userCryptoKeysTable).values({
      userId: "p1-mit-paar", publicKey: "pk", encryptedPrivateKey: "epk", saltEnc: ECHTES_ENC_SALZ,
    });
  });

  afterAll(async () => { await aufraeumen(); });

  async function aufraeumen() {
    await db.execute(sql`
      DELETE FROM user_crypto_keys WHERE user_id LIKE 'p1-%';
      DELETE FROM users WHERE id LIKE 'p1-%';
    `);
  }

  it("unbekannte Kennung: zwei Aufrufe liefern identische Parameter", async () => {
    const a = await params("p1-gibt-es-nicht@test.local");
    const b = await params("p1-gibt-es-nicht@test.local");
    expect(a.status).toBe(200);
    expect(b.body).toEqual(a.body);
  });

  it("unbekannte Kennung sieht aus wie ein eingerichtetes Konto", async () => {
    const unbekanntRes = await params("p1-niemand");
    const bekanntRes = await params("p1-mit-paar");
    // Einmal kam hier im Gesamtlauf ein leerer Body fuer das bekannte Konto
    // (nicht reproduzierbar); Status und Rohtext machen den naechsten Fall lesbar.
    expect(bekanntRes.status, bekanntRes.text).toBe(200);
    expect(unbekanntRes.status, unbekanntRes.text).toBe(200);
    const unbekannt = unbekanntRes.body;
    const bekannt = bekanntRes.body;
    expect(Object.keys(unbekannt).sort()).toEqual(Object.keys(bekannt).sort());
    expect(unbekannt.hasKeypair).toBe(true);
    // Gleiches Format wie ein echtes 16-Byte-Salz in Base64.
    expect(unbekannt.saltLogin).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(unbekannt.saltEnc).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(Buffer.from(unbekannt.saltLogin, "base64")).toHaveLength(16);
  });

  it("verschiedene unbekannte Kennungen bekommen verschiedene Salze", async () => {
    const a = (await params("p1-anna")).body;
    const b = (await params("p1-bert")).body;
    expect(a.saltLogin).not.toBe(b.saltLogin);
    expect(a.saltEnc).not.toBe(a.saltLogin);
  });

  it("bestehendes Konto bekommt weiter seine echten Salze (Anmeldung bleibt moeglich)", async () => {
    const res = await params("p1-mit-paar");
    expect(res.body).toEqual({ saltLogin: ECHTES_SALZ, saltEnc: ECHTES_ENC_SALZ, hasKeypair: true });
  });

  it("Konto ohne Schluesselpaar: echtes Login-Salz, stabiles Ersatz-Salz fuer enc", async () => {
    const a = (await params("p1-ohne-paar")).body;
    const b = (await params("p1-ohne-paar")).body;
    expect(a.saltLogin).toBe(ECHTES_SALZ);
    expect(a.hasKeypair).toBe(false);
    expect(b.saltEnc).toBe(a.saltEnc);
  });
});
