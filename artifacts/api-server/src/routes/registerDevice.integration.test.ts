import { describe, expect, it, beforeAll, afterAll, beforeEach } from "vitest";
import request from "../testing/request";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { sql } from "drizzle-orm";

const hier = dirname(fileURLToPath(import.meta.url));

// Aussagekraeftig nur gegen eine echte Datenbank. CI setzt die Variable und
// spielt vorher die Migrationen ein; lokal (vitest.config.ts zeigt auf einen
// nicht erreichbaren Port) wird der Lauf uebersprungen.
const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";

describe.skipIf(!DB_URL)("POST /api/notifications/register-device", () => {
  let app: import("express").Express;
  let dbMod: typeof import("@workspace/db");
  let db: typeof import("@workspace/db").db;
  let signToken: (payload: { userId: string; role: string; passwordVersion: number; sid: string }) => string;
  let createSession: typeof import("../lib/sessions").createSession;
  const sessionIdByUser: Record<string, string> = {};
  let saveDeviceToken: typeof import("../services/notifications").saveDeviceToken;

  const SCHULE = "s2-schule-a";
  const FREMDE_SCHULE = "s2-schule-b";
  const NUTZER = "s2-user-a";
  const FREMDER = "s2-user-b";

  function subscription(endpoint: string): string {
    return JSON.stringify({
      endpoint,
      expirationTime: null,
      keys: { p256dh: "BJxc-p256dh-testwert", auth: "auth-testwert" },
    });
  }

  async function zeilenFuer(token: string) {
    return db
      .select({
        schoolId: dbMod.deviceTokensTable.schoolId,
        userId: dbMod.deviceTokensTable.userId,
        platform: dbMod.deviceTokensTable.platform,
      })
      .from(dbMod.deviceTokensTable)
      .where(sql`token = ${token}`);
  }

  beforeAll(async () => {
    process.env["DATABASE_URL"] = DB_URL;
    process.env["JWT_SECRET"] = "test-secret-12345678901234567890123456789012";
    process.env["ALLOWED_ORIGINS"] = "https://sani.test.local";
    process.env["APP_NAME"] = "SchulSaniTest";
    process.env["AUTH_PROVIDERS_PATH"] = resolve(hier, "fixtures/auth-providers.oidc-only.json");

    // Alle Module muessen die Umgebung oben sehen; Importe also erst hier.
    dbMod = await import("@workspace/db");
    db = dbMod.db;
    signToken = (await import("../middlewares/auth")).signToken;
    createSession = (await import("../lib/sessions")).createSession;
    saveDeviceToken = (await import("../services/notifications")).saveDeviceToken;
    app = (await import("../app")).default;

    await aufraeumen();

    const jetzt = new Date();
    await db.insert(dbMod.usersTable).values([
      {
        id: NUTZER, schoolId: SCHULE, role: "sanitaeter", username: "s2-a",
        email: "s2-a@test.local", isApproved: true, profileConfirmedAt: jetzt,
        firstName: "Sara", lastName: "Sanitaeterin", createdAt: jetzt, updatedAt: jetzt,
      },
      {
        id: FREMDER, schoolId: FREMDE_SCHULE, role: "admin", username: "s2-b",
        email: "s2-b@test.local", isApproved: true, profileConfirmedAt: jetzt,
        firstName: "Bernd", lastName: "Betreiber", createdAt: jetzt, updatedAt: jetzt,
      },
    ]);

    // requireAuth verlangt eine echte, unwiderrufene sessions-Zeile hinter
    // dem sid-Claim -- je Nutzer eine anlegen und die ID fuer token() vorhalten.
    for (const uid of [NUTZER, FREMDER]) {
      sessionIdByUser[uid] = (await createSession(uid)).id;
    }
  });

  afterAll(async () => {
    await aufraeumen();
  });

  beforeEach(async () => {
    await db.execute(sql`DELETE FROM device_tokens WHERE user_id IN (${NUTZER}, ${FREMDER})`);
  });

  // Loescht nur die Zeilen dieser Datei (Praefix s2-), damit parallel laufende
  // Integrationstest-Dateien ungestoert bleiben.
  async function aufraeumen() {
    await db.execute(sql`
      DELETE FROM device_tokens WHERE user_id IN ('s2-user-a', 's2-user-b');
      DELETE FROM sessions WHERE user_id IN ('s2-user-a', 's2-user-b');
      DELETE FROM user_identities WHERE user_id IN ('s2-user-a', 's2-user-b');
      DELETE FROM users WHERE id IN ('s2-user-a', 's2-user-b');
    `);
  }

  function token(userId: string, role: string): string {
    return signToken({ userId, role, passwordVersion: 0, sid: sessionIdByUser[userId]! });
  }

  it("weist einen Aufruf ohne Anmeldung mit 401 ab und speichert nichts", async () => {
    const sub = subscription("https://fcm.googleapis.com/fcm/send/ohne-anmeldung");
    const res = await request(app)
      .post("/api/notifications/register-device")
      .send({ token: sub, platform: "web" });
    expect(res.status).toBe(401);
    expect(await zeilenFuer(sub)).toEqual([]);
  });

  it("weist kaputtes Subscription-JSON mit 400 ab und speichert nichts", async () => {
    const res = await request(app)
      .post("/api/notifications/register-device")
      .set("Authorization", `Bearer ${token(NUTZER, "sanitaeter")}`)
      .send({ token: "{kein json", platform: "web" });
    expect(res.status).toBe(400);
    expect(await zeilenFuer("{kein json")).toEqual([]);
  });

  it("weist einen nicht erlaubten Endpunkt mit 400 ab und speichert nichts", async () => {
    for (const endpoint of [
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://angreifer.test/fcm/send/abc",
      "https://fcm.googleapis.com.angreifer.test/fcm/send/abc",
      "https://127.0.0.1:9443/x",
      "https://opfer:geheim@fcm.googleapis.com/fcm/send/abc",
    ]) {
      const sub = subscription(endpoint);
      const res = await request(app)
        .post("/api/notifications/register-device")
        .set("Authorization", `Bearer ${token(NUTZER, "sanitaeter")}`)
        .send({ token: sub, platform: "web" });
      expect(res.status, endpoint).toBe(400);
      expect(await zeilenFuer(sub)).toEqual([]);
    }
  });

  it("speichert eine gueltige Web-Subscription fuer das angemeldete Konto", async () => {
    const sub = subscription("https://fcm.googleapis.com/fcm/send/gueltig-abc");
    const res = await request(app)
      .post("/api/notifications/register-device")
      .set("Authorization", `Bearer ${token(NUTZER, "sanitaeter")}`)
      .send({ token: sub, platform: "web", deviceId: "browser-1" });
    expect(res.status).toBe(200);
    expect(await zeilenFuer(sub)).toEqual([{ schoolId: SCHULE, userId: NUTZER, platform: "web" }]);
  });

  it("nimmt Konto und Schule nur aus der Anmeldung, nie aus dem Body", async () => {
    const sub = subscription("https://updates.push.services.mozilla.com/wpush/v2/abc");
    const res = await request(app)
      .post("/api/notifications/register-device")
      .set("Authorization", `Bearer ${token(NUTZER, "sanitaeter")}`)
      .send({ token: sub, platform: "web", userId: FREMDER, schoolId: FREMDE_SCHULE });
    expect(res.status).toBe(200);
    expect(await zeilenFuer(sub)).toEqual([{ schoolId: SCHULE, userId: NUTZER, platform: "web" }]);
  });

  it("nimmt native Tokens unveraendert an", async () => {
    for (const platform of ["ios", "android"] as const) {
      const nativeToken = `s2-native-${platform}-token`;
      const res = await request(app)
        .post("/api/notifications/register-device")
        .set("Authorization", `Bearer ${token(NUTZER, "sanitaeter")}`)
        .send({ token: nativeToken, platform });
      expect(res.status, platform).toBe(200);
      expect(await zeilenFuer(nativeToken)).toEqual([{ schoolId: SCHULE, userId: NUTZER, platform }]);
    }
  });

  it("laesst sich auch am Dienst nicht umgehen", async () => {
    const sub = subscription("https://127.0.0.1:9443/x");
    await expect(saveDeviceToken(NUTZER, SCHULE, sub, "web")).rejects.toThrow();
    expect(await zeilenFuer(sub)).toEqual([]);
  });
});
