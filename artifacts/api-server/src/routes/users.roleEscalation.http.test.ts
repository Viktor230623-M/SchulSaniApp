import { describe, expect, it, beforeAll, beforeEach, afterAll } from "vitest";
import request from "../testing/request";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { eq, sql } from "drizzle-orm";

const hier = dirname(fileURLToPath(import.meta.url));
const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";

// Audit H3: sanitaeter_leitung_admin konnte ein zweites, selbst kontrolliertes
// Konto zum admin machen. Die Tests pruefen Status UND gespeicherten Zustand:
// eine abgelehnte Aenderung darf nichts geschrieben haben.
//
// Schule A nutzt die Rechte nach Migration 0028, Schule B einen
// umkonfigurierten Katalog (teacher traegt dort users.assign_role) -- die
// Regel folgt dem Katalog, nicht einer festen Rangfolge. Eigentuemer sind
// Konten mit is_owner und der Tagesrolle leitung.
const A = "r1-schule-a";
const B = "r1-schule-b";

describe.skipIf(!DB_URL)("Rollenvergabe: keine Rechte ueber die eigenen hinaus", () => {
  let app: import("express").Express;
  let dbMod: typeof import("@workspace/db");
  let db: typeof import("@workspace/db").db;
  let signToken: typeof import("../middlewares/auth").signToken;
  const sid: Record<string, string> = {};

  // id -> [Schule, Rolle, freigeschaltet, Eigentuemer]
  const konten: Record<string, [string, string, boolean, boolean?]> = {
    "r1-owner": [A, "leitung", true, true],
    "r1-leitung": [A, "leitung", true],
    "r1-admin": [A, "admin", true],
    "r1-admin2": [A, "admin", true],
    "r1-sla": [A, "sanitaeter_leitung_admin", true],
    "r1-sla-zweit": [A, "sanitaeter", true],   // Zweitkonto der sla-Person (Join-Code, automatisch freigeschaltet)
    "r1-sani": [A, "sanitaeter", true],
    "r1-teacher": [A, "teacher", true],
    "r1-pending-admin": [A, "admin", false],   // per OIDC-Gruppe als admin vorbelegt, noch nicht freigeschaltet
    "r1-pending": [A, "sanitaeter", false],
    "r1-b-teacher": [B, "teacher", true],
    "r1-b-sani": [B, "sanitaeter", true],
    "r1-b-owner": [B, "leitung", true, true],
    "r1-b-sla": [B, "sanitaeter_leitung_admin", true],
    "r1-b-pending-admin": [B, "admin", false],
  };

  const token = (uid: string) =>
    `Bearer ${signToken({ userId: uid, role: konten[uid]![1], passwordVersion: 0, sid: sid[uid]! })}`;

  async function rolleVon(uid: string) {
    const [row] = await db.select({ role: dbMod.usersTable.role, isApproved: dbMod.usersTable.isApproved })
      .from(dbMod.usersTable).where(eq(dbMod.usersTable.id, uid));
    return row;
  }

  async function aufraeumen() {
    await db.execute(sql`
      DELETE FROM role_change_log WHERE school_id IN ('r1-schule-a', 'r1-schule-b');
      DELETE FROM profile_change_log WHERE school_id IN ('r1-schule-a', 'r1-schule-b');
      DELETE FROM role_permissions WHERE role_id LIKE 'r1-rolle-%';
      DELETE FROM roles WHERE school_id IN ('r1-schule-a', 'r1-schule-b');
      DELETE FROM device_tokens WHERE user_id LIKE 'r1-%';
      DELETE FROM sessions WHERE user_id LIKE 'r1-%';
      DELETE FROM users WHERE id LIKE 'r1-%';
    `);
  }

  async function kontenAnlegen() {
    await db.execute(sql`DELETE FROM sessions WHERE user_id LIKE 'r1-%'; DELETE FROM users WHERE id LIKE 'r1-%';`);
    const jetzt = new Date();
    await db.insert(dbMod.usersTable).values(Object.entries(konten).map(([id, [schoolId, role, isApproved, isOwner]]) => ({
      id, schoolId, role, isApproved, isOwner: isOwner ?? false, username: id, email: `${id}@test.local`,
      profileConfirmedAt: jetzt, firstName: "Test", lastName: id, createdAt: jetzt, updatedAt: jetzt,
    })));
    const { createSession } = await import("../lib/sessions");
    for (const uid of Object.keys(konten)) sid[uid] = (await createSession(uid)).id;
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
    const { V2_ROLE_PERMISSIONS } = await import("../lib/permissionMatrix.fixture");
    app = (await import("../app")).default;

    await aufraeumen();
    const katalogB: Record<string, readonly string[]> = {
      ...V2_ROLE_PERMISSIONS,
      teacher: [...V2_ROLE_PERMISSIONS["teacher"]!, "users.assign_role"],
      sanitaeter_leitung_admin: [...V2_ROLE_PERMISSIONS["sanitaeter_leitung_admin"]!, "users.approve"],
    };
    for (const [schule, katalog] of [[A, V2_ROLE_PERMISSIONS], [B, katalogB]] as const) {
      for (const [key, perms] of Object.entries(katalog)) {
        const roleId = `r1-rolle-${schule}-${key}`;
        await db.insert(dbMod.rolesTable).values({ id: roleId, schoolId: schule, key, displayName: key, isSystem: true });
        await db.insert(dbMod.rolePermissionsTable).values(perms.map((permission) => ({ id: randomUUID(), roleId, permission })));
      }
    }
  });

  afterAll(async () => { await aufraeumen(); });
  beforeEach(async () => { await kontenAnlegen(); });

  describe("PATCH /users/:id/role", () => {
    it("sla macht ein selbst kontrolliertes Zweitkonto NICHT zum admin; Rolle bleibt", async () => {
      const res = await request(app).patch("/api/users/r1-sla-zweit/role").set("Authorization", token("r1-sla")).send({ role: "admin" });
      expect(res.status).toBe(403);
      expect((await rolleVon("r1-sla-zweit"))!.role).toBe("sanitaeter");
    });

    it("sla darf eine Rolle innerhalb der eigenen Rechte vergeben", async () => {
      const res = await request(app).patch("/api/users/r1-sani/role").set("Authorization", token("r1-sla")).send({ role: "sanitaeter_leitung" });
      expect(res.status).toBe(200);
      expect((await rolleVon("r1-sani"))!.role).toBe("sanitaeter_leitung");
    });

    it("sla darf die eigene Rolle nicht aendern", async () => {
      const res = await request(app).patch("/api/users/r1-sla/role").set("Authorization", token("r1-sla")).send({ role: "admin" });
      expect(res.status).toBe(403);
      expect((await rolleVon("r1-sla"))!.role).toBe("sanitaeter_leitung_admin");
    });

    it("sla darf ein maechtigeres Konto (admin) nicht herabstufen", async () => {
      const res = await request(app).patch("/api/users/r1-admin/role").set("Authorization", token("r1-sla")).send({ role: "sanitaeter" });
      expect(res.status).toBe(403);
      expect((await rolleVon("r1-admin"))!.role).toBe("admin");
    });

    it("admin darf sanitaeter vergeben, aber keine Leitung (roles.manage fehlt) und kein Eigentuemer-Konto aendern", async () => {
      expect((await request(app).patch("/api/users/r1-teacher/role").set("Authorization", token("r1-admin")).send({ role: "sanitaeter" })).status).toBe(200);
      expect((await request(app).patch("/api/users/r1-sani/role").set("Authorization", token("r1-admin")).send({ role: "leitung" })).status).toBe(403);
      expect((await rolleVon("r1-sani"))!.role).toBe("sanitaeter");
      expect((await request(app).patch("/api/users/r1-owner/role").set("Authorization", token("r1-admin")).send({ role: "admin" })).status).toBe(403);
      expect((await rolleVon("r1-owner"))!.role).toBe("leitung");
    });

    it("die Rolle owner gibt es nicht mehr: 400, nichts geschrieben", async () => {
      const res = await request(app).patch("/api/users/r1-sani/role").set("Authorization", token("r1-owner")).send({ role: "owner" });
      expect(res.status).toBe(400);
      expect((await rolleVon("r1-sani"))!.role).toBe("sanitaeter");
    });

    it("Leitung darf ein Eigentuemer-Konto nicht aendern, obwohl sie dieselbe Rolle traegt", async () => {
      const res = await request(app).patch("/api/users/r1-owner/role").set("Authorization", token("r1-leitung")).send({ role: "sanitaeter" });
      expect(res.status).toBe(403);
      expect((await rolleVon("r1-owner"))!.role).toBe("leitung");
    });

    it("owner darf jede Rolle vergeben", async () => {
      const res = await request(app).patch("/api/users/r1-sani/role").set("Authorization", token("r1-owner")).send({ role: "admin" });
      expect(res.status).toBe(200);
      expect((await rolleVon("r1-sani"))!.role).toBe("admin");
    });

    it("folgt dem Katalog: teacher mit users.assign_role (Schule B) darf sanitaeter vergeben, aber nicht admin", async () => {
      // Zielkonto erst durch den owner auf teacher heben, damit es etwas herabzustufen gibt.
      expect((await request(app).patch("/api/users/r1-b-sani/role").set("Authorization", token("r1-b-owner")).send({ role: "teacher" })).status).toBe(200);
      const runter = await request(app).patch("/api/users/r1-b-sani/role").set("Authorization", token("r1-b-teacher")).send({ role: "sanitaeter" });
      expect(runter.status).toBe(200);
      const hoch = await request(app).patch("/api/users/r1-b-sani/role").set("Authorization", token("r1-b-teacher")).send({ role: "admin" });
      expect(hoch.status).toBe(403);
      expect((await rolleVon("r1-b-sani"))!.role).toBe("sanitaeter");
    });

    it("Katalog von Schule B wirkt nicht in Schule A: teacher ohne users.assign_role -> 403", async () => {
      const res = await request(app).patch("/api/users/r1-sani/role").set("Authorization", token("r1-teacher")).send({ role: "sanitaeter" });
      expect(res.status).toBe(403);
    });
  });

  describe("Umwege ueber andere Routen", () => {
    it("PATCH /approve mit role=admin ist fuer einen admin-Peer erlaubt, fuer sla gesperrt (sla hat kein users.approve)", async () => {
      const sla = await request(app).patch("/api/users/r1-pending/approve").set("Authorization", token("r1-sla")).send({ role: "admin" });
      expect(sla.status).toBe(403);
      expect(await rolleVon("r1-pending")).toEqual({ role: "sanitaeter", isApproved: false });
    });

    it("PATCH /approve: users.approve allein schaltet kein maechtigeres, vorbelegtes Konto frei (Schule B)", async () => {
      const res = await request(app).patch("/api/users/r1-b-pending-admin/approve").set("Authorization", token("r1-b-sla")).send({});
      expect(res.status).toBe(403);
      expect(await rolleVon("r1-b-pending-admin")).toEqual({ role: "admin", isApproved: false });
    });

    it("PATCH /approve: keine Leitung ueber approve durch admin; admin-Peer darf vorbelegtes admin-Konto freischalten", async () => {
      const leitungVergabe = await request(app).patch("/api/users/r1-pending/approve").set("Authorization", token("r1-admin")).send({ role: "leitung" });
      expect(leitungVergabe.status).toBe(403);
      expect(await rolleVon("r1-pending")).toEqual({ role: "sanitaeter", isApproved: false });
      const ok = await request(app).patch("/api/users/r1-pending-admin/approve").set("Authorization", token("r1-admin")).send({});
      expect(ok.status).toBe(200);
      expect(await rolleVon("r1-pending-admin")).toEqual({ role: "admin", isApproved: true });
    });

    it("PATCH /approve mit unbekannter Rolle -> 400, nichts geschrieben", async () => {
      const res = await request(app).patch("/api/users/r1-pending/approve").set("Authorization", token("r1-admin")).send({ role: "superadmin" });
      expect(res.status).toBe(400);
      expect(await rolleVon("r1-pending")).toEqual({ role: "sanitaeter", isApproved: false });
    });

    it("eigenes Konto per /approve -> 403", async () => {
      const res = await request(app).patch("/api/users/r1-admin/approve").set("Authorization", token("r1-admin")).send({ role: "leitung" });
      expect(res.status).toBe(403);
      expect((await rolleVon("r1-admin"))!.role).toBe("admin");
    });

    it("PATCH /profile: admin korrigiert kein owner-Konto", async () => {
      const res = await request(app).patch("/api/users/r1-owner/profile").set("Authorization", token("r1-admin"))
        .send({ firstName: "Ueber", lastName: "Schrieben" });
      expect(res.status).toBe(403);
      const [row] = await db.select({ lastName: dbMod.usersTable.lastName }).from(dbMod.usersTable).where(eq(dbMod.usersTable.id, "r1-owner"));
      expect(row!.lastName).toBe("r1-owner");
    });

    it("DELETE: admin loescht kein owner-Konto; Zeile bleibt", async () => {
      const res = await request(app).delete("/api/users/r1-owner").set("Authorization", token("r1-admin"));
      expect(res.status).toBe(403);
      expect(await rolleVon("r1-owner")).toBeDefined();
    });

    it("DELETE: admin loescht einen admin-Peer", async () => {
      const res = await request(app).delete("/api/users/r1-admin2").set("Authorization", token("r1-admin"));
      expect(res.status).toBe(204);
      expect(await rolleVon("r1-admin2")).toBeUndefined();
    });
  });
});
