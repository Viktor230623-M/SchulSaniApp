import { describe, expect, it, beforeAll, beforeEach, afterAll } from "vitest";
import request from "../testing/request";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { eq, sql } from "drizzle-orm";

const hier = dirname(fileURLToPath(import.meta.url));
const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";

// Audit M3: loa.self_approve stand im Katalog, wurde aber nie geprueft --
// jede Person mit loa.moderate konnte den eigenen Antrag genehmigen.
const SCHULE = "l1-schule";
const ROLLEN: Record<string, string[]> = {
  sanitaeter_leitung: ["loa.create", "loa.moderate"],
  owner: ["loa.create", "loa.moderate", "loa.self_approve"],
};
const konten: Record<string, string> = { "l1-leitung": "sanitaeter_leitung", "l1-leitung2": "sanitaeter_leitung", "l1-owner": "owner" };

describe.skipIf(!DB_URL)("POST /loa/:id/approve -- eigener Antrag", () => {
  let app: import("express").Express;
  let dbMod: typeof import("@workspace/db");
  let db: typeof import("@workspace/db").db;
  let signToken: typeof import("../middlewares/auth").signToken;
  const sid: Record<string, string> = {};
  const token = (uid: string) => `Bearer ${signToken({ userId: uid, role: konten[uid]!, passwordVersion: 0, sid: sid[uid]! })}`;

  async function aufraeumen() {
    await db.execute(sql`
      DELETE FROM notifications WHERE school_id = 'l1-schule';
      DELETE FROM loa WHERE school_id = 'l1-schule';
      DELETE FROM role_permissions WHERE role_id LIKE 'l1-rolle-%';
      DELETE FROM roles WHERE school_id = 'l1-schule';
      DELETE FROM sessions WHERE user_id LIKE 'l1-%';
      DELETE FROM users WHERE id LIKE 'l1-%';
    `);
  }

  beforeAll(async () => {
    process.env["DATABASE_URL"] = DB_URL;
    process.env["JWT_SECRET"] = "test-secret-12345678901234567890123456789012";
    process.env["ALLOWED_ORIGINS"] = "https://sani.test.local";
    process.env["APP_NAME"] = "SchulSaniTest";
    process.env["AUTH_PROVIDERS_PATH"] = resolve(hier, "fixtures/auth-providers.oidc-only.json");
    dbMod = await import("@workspace/db");
    db = dbMod.db;
    signToken = (await import("../middlewares/auth")).signToken;
    const { createSession } = await import("../lib/sessions");
    app = (await import("../app")).default;

    await aufraeumen();
    const jetzt = new Date();
    await db.insert(dbMod.usersTable).values(Object.entries(konten).map(([id, role]) => ({
      id, schoolId: SCHULE, role: role as "owner", username: id, email: `${id}@test.local`,
      isApproved: true, profileConfirmedAt: jetzt, firstName: "Test", lastName: id, createdAt: jetzt, updatedAt: jetzt,
    })));
    for (const [key, perms] of Object.entries(ROLLEN)) {
      const roleId = `l1-rolle-${key}`;
      await db.insert(dbMod.rolesTable).values({ id: roleId, schoolId: SCHULE, key, displayName: key, isSystem: true });
      await db.insert(dbMod.rolePermissionsTable).values(perms.map((permission) => ({ id: randomUUID(), roleId, permission })));
    }
    for (const uid of Object.keys(konten)) sid[uid] = (await createSession(uid)).id;
  });

  afterAll(async () => { await aufraeumen(); });
  beforeEach(async () => { await db.execute(sql`DELETE FROM loa WHERE school_id = 'l1-schule'`); });

  async function antrag(userId: string) {
    const id = randomUUID();
    await db.insert(dbMod.loaTable).values({ id, schoolId: SCHULE, userId, userName: userId, fromDate: "2026-11-02", toDate: "2026-11-03", reason: "synthetisch" });
    return id;
  }
  const status = async (id: string) =>
    (await db.select({ status: dbMod.loaTable.status }).from(dbMod.loaTable).where(eq(dbMod.loaTable.id, id)))[0]!.status;

  it("loa.moderate allein genehmigt den eigenen Antrag nicht; Status bleibt", async () => {
    const id = await antrag("l1-leitung");
    const res = await request(app).post(`/api/loa/${id}/approve`).set("Authorization", token("l1-leitung")).send({});
    expect(res.status).toBe(403);
    expect(await status(id)).toBe("pending");
  });

  it("eine andere moderierende Person darf genehmigen", async () => {
    const id = await antrag("l1-leitung");
    const res = await request(app).post(`/api/loa/${id}/approve`).set("Authorization", token("l1-leitung2")).send({});
    expect(res.status).toBe(200);
    expect(await status(id)).toBe("approved");
  });

  it("mit loa.self_approve ist die eigene Genehmigung erlaubt", async () => {
    const id = await antrag("l1-owner");
    const res = await request(app).post(`/api/loa/${id}/approve`).set("Authorization", token("l1-owner")).send({});
    expect(res.status).toBe(200);
    expect(await status(id)).toBe("approved");
  });

  it("unbekannter Antrag bleibt 404", async () => {
    const res = await request(app).post(`/api/loa/${randomUUID()}/approve`).set("Authorization", token("l1-leitung")).send({});
    expect(res.status).toBe(404);
  });
});
