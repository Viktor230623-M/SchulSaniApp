import { describe, expect, it, beforeAll, beforeEach, afterAll, vi } from "vitest";
import request from "../testing/request";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { and, eq, sql } from "drizzle-orm";

// Viele Schreibvorgaenge aus einer Adresse: das Limit gilt pro Client, nicht pro Testdatei.
vi.mock("express-rate-limit", () => ({
  default: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

const hier = dirname(fileURLToPath(import.meta.url));
const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";

// Rollen V2: eigene Rollen je Schule, Vorlagen, Eigentum als Kontomerkmal.
const A = "rv2-schule-a";
const B = "rv2-schule-b";

describe.skipIf(!DB_URL)("Rollen V2", () => {
  let app: import("express").Express;
  let dbMod: typeof import("@workspace/db");
  let db: typeof import("@workspace/db").db;
  let signToken: typeof import("../middlewares/auth").signToken;
  const sid: Record<string, string> = {};

  // id -> [Schule, Rolle, Eigentuemer, freigeschaltet]
  const konten: Record<string, [string, string, boolean, boolean]> = {
    "rv2-owner": [A, "leitung", true, true],
    "rv2-owner2": [A, "leitung", true, true],
    "rv2-leitung": [A, "leitung", false, true],
    "rv2-sani": [A, "sanitaeter", false, true],
    "rv2-sani2": [A, "sanitaeter", false, true],
    "rv2-lehrer": [A, "lehrkraft", false, true],
    "rv2-pending": [A, "sanitaeter", false, false],
    "rv2-b-owner": [B, "leitung", true, true],
  };

  const token = (uid: string) =>
    `Bearer ${signToken({ userId: uid, role: konten[uid]![1], passwordVersion: 0, sid: sid[uid]! })}`;

  async function konto(uid: string) {
    const [row] = await db.select({ role: dbMod.usersTable.role, isOwner: dbMod.usersTable.isOwner })
      .from(dbMod.usersTable).where(eq(dbMod.usersTable.id, uid));
    return row;
  }

  async function rolle(schoolId: string, key: string) {
    const [row] = await db.select().from(dbMod.rolesTable)
      .where(and(eq(dbMod.rolesTable.schoolId, schoolId), eq(dbMod.rolesTable.key, key)));
    return row;
  }

  async function rechte(roleId: string) {
    const rows = await db.select({ p: dbMod.rolePermissionsTable.permission }).from(dbMod.rolePermissionsTable)
      .where(eq(dbMod.rolePermissionsTable.roleId, roleId));
    return rows.map((r) => r.p).sort();
  }

  async function aufraeumen() {
    await db.execute(sql`
      DELETE FROM role_change_log WHERE school_id IN ('rv2-schule-a', 'rv2-schule-b');
      DELETE FROM roles WHERE school_id IN ('rv2-schule-a', 'rv2-schule-b');
      DELETE FROM sessions WHERE user_id LIKE 'rv2-%';
      DELETE FROM users WHERE id LIKE 'rv2-%';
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
    app = (await import("../app")).default;
  });

  beforeEach(async () => {
    await aufraeumen();
    const { ensureTenantRoles, invalidateRolePermissions } = await import("../lib/rolePermissions");
    const { invalidateAllRoleCaches } = await import("../middlewares/auth");
    await ensureTenantRoles(A);
    await ensureTenantRoles(B);
    invalidateRolePermissions();
    invalidateAllRoleCaches();
    const jetzt = new Date();
    await db.insert(dbMod.usersTable).values(Object.entries(konten).map(([id, [schoolId, role, isOwner, isApproved]]) => ({
      id, schoolId, role, isOwner, isApproved, username: id, email: `${id}@test.local`,
      profileConfirmedAt: jetzt, firstName: "Test", lastName: id, createdAt: jetzt, updatedAt: jetzt,
    })));
    const { createSession } = await import("../lib/sessions");
    for (const uid of Object.keys(konten)) sid[uid] = (await createSession(uid)).id;
  });

  afterAll(aufraeumen);

  describe("Mandantentrennung", () => {
    it("listet nur Rollen der eigenen Schule", async () => {
      const res = await request(app).get("/api/roles").set("Authorization", token("rv2-sani"));
      expect(res.status).toBe(200);
      expect(res.body.map((r: { key: string }) => r.key)).toEqual(["leitung", "sanitaeter", "lehrkraft"]);
      expect(res.body.find((r: { key: string }) => r.key === "leitung").userCount).toBe(3);
    });

    it("erreicht fremde Rollen weder zum Lesen noch zum Schreiben", async () => {
      const fremd = (await rolle(B, "sanitaeter"))!;
      const leitung = token("rv2-owner");
      expect((await request(app).get(`/api/roles/${fremd.id}/permissions`).set("Authorization", leitung)).status).toBe(404);
      expect((await request(app).patch(`/api/roles/${fremd.id}`).set("Authorization", leitung).send({ displayName: "x" })).status).toBe(404);
      expect((await request(app).put(`/api/roles/${fremd.id}/permissions`).set("Authorization", leitung).send({ permissions: [] })).status).toBe(404);
      expect((await request(app).post(`/api/roles/${fremd.id}/disable`).set("Authorization", leitung)).status).toBe(404);
      expect((await request(app).post("/api/roles").set("Authorization", leitung).send({ displayName: "Kopie", fromRoleId: fremd.id })).status).toBe(404);
      expect(await rechte(fremd.id)).toEqual(["loa.create", "missions.create", "missions.receive_alerts", "missions.respond", "reports.write"]);
    });

    it("vergibt keinen Rollenschluessel, den es nur in einer anderen Schule gibt", async () => {
      await request(app).post("/api/roles").set("Authorization", token("rv2-b-owner")).send({ displayName: "Nur B", key: "nur_b" });
      const res = await request(app).patch("/api/users/rv2-sani/role").set("Authorization", token("rv2-owner")).send({ role: "nur_b" });
      expect(res.status).toBe(400);
      expect((await konto("rv2-sani"))!.role).toBe("sanitaeter");
    });
  });

  describe("Rollen anlegen und Rechte setzen", () => {
    it("legt eine eigene Rolle an und macht sie vergebbar", async () => {
      const neu = await request(app).post("/api/roles").set("Authorization", token("rv2-leitung"))
        .send({ displayName: "SSD-Koordination", templateKey: "sanitaeter" });
      expect(neu.status).toBe(201);
      expect(neu.body.key).toBe("ssd_koordination");
      const row = (await rolle(A, "ssd_koordination"))!;
      expect(row.isSystem).toBe(false);
      expect(await rechte(row.id)).toEqual(["loa.create", "missions.create", "missions.receive_alerts", "missions.respond", "reports.write"]);

      const vergeben = await request(app).patch("/api/users/rv2-sani/role").set("Authorization", token("rv2-leitung")).send({ role: "ssd_koordination" });
      expect(vergeben.status).toBe(200);
      expect((await konto("rv2-sani"))!.role).toBe("ssd_koordination");
    });

    it("roles.manage vergeben nur Eigentuemer, auch ueber die Leitungs-Vorlage", async () => {
      const ausVorlage = await request(app).post("/api/roles").set("Authorization", token("rv2-leitung"))
        .send({ displayName: "Zweite Leitung", templateKey: "leitung" });
      expect(ausVorlage.status).toBe(403);

      const leer = await request(app).post("/api/roles").set("Authorization", token("rv2-leitung")).send({ displayName: "Beobachter" });
      expect(leer.status).toBe(201);
      const id = leer.body.id as string;
      const hinzu = await request(app).put(`/api/roles/${id}/permissions`).set("Authorization", token("rv2-leitung"))
        .send({ permissions: ["activity.view", "roles.manage"] });
      expect(hinzu.status).toBe(403);
      expect(await rechte(id)).toEqual([]);

      const eigentuemer = await request(app).put(`/api/roles/${id}/permissions`).set("Authorization", token("rv2-owner"))
        .send({ permissions: ["activity.view", "roles.manage"] });
      expect(eigentuemer.status).toBe(200);
      expect(await rechte(id)).toEqual(["activity.view", "roles.manage"]);
    });

    it("gibt keine Rechte, die der Handelnde selbst nicht hat", async () => {
      const leer = await request(app).post("/api/roles").set("Authorization", token("rv2-leitung")).send({ displayName: "Plan" });
      const res = await request(app).put(`/api/roles/${leer.body.id}/permissions`).set("Authorization", token("rv2-leitung"))
        .send({ permissions: ["loa.self_approve"] });
      expect(res.status).toBe(403);
    });

    it("ohne roles.manage keine Rollenverwaltung", async () => {
      expect((await request(app).post("/api/roles").set("Authorization", token("rv2-sani")).send({ displayName: "x" })).status).toBe(403);
      expect((await request(app).get("/api/roles/catalog").set("Authorization", token("rv2-sani"))).status).toBe(403);
    });

    it("liefert Katalog mit Bereichen und Vorlagen an die Verwaltung", async () => {
      const res = await request(app).get("/api/roles/catalog").set("Authorization", token("rv2-leitung"));
      expect(res.status).toBe(200);
      expect(res.body.areas.map((a: { key: string }) => a.key)).toEqual(["missions", "reports", "duty", "news", "team", "statistics", "school"]);
      expect(res.body.templates.map((t: { key: string }) => t.key)).toEqual(["leitung", "sanitaeter", "lehrkraft"]);
    });
  });

  describe("Deaktivieren und Loeschen", () => {
    it("deaktivierte Rollen sind nicht vergebbar; Traeger behalten ihre Rechte", async () => {
      const lehrkraft = (await rolle(A, "lehrkraft"))!;
      expect((await request(app).post(`/api/roles/${lehrkraft.id}/disable`).set("Authorization", token("rv2-leitung"))).status).toBe(200);
      const res = await request(app).patch("/api/users/rv2-sani/role").set("Authorization", token("rv2-leitung")).send({ role: "lehrkraft" });
      expect(res.status).toBe(400);
      const alarm = await request(app).post("/api/missions").set("Authorization", token("rv2-lehrer"))
        .send({ title: "Test", location: "Hof" });
      expect(alarm.status).toBe(201);
      await db.execute(sql`DELETE FROM missions WHERE school_id = 'rv2-schule-a'`);
    });

    it("Standardrollen lassen sich nicht loeschen", async () => {
      const sani = (await rolle(A, "sanitaeter"))!;
      expect((await request(app).delete(`/api/roles/${sani.id}`).set("Authorization", token("rv2-owner"))).status).toBe(403);
    });

    it("verlangt bei Traegern eine Zielrolle und haengt sie in einem Schritt um", async () => {
      const neu = await request(app).post("/api/roles").set("Authorization", token("rv2-owner"))
        .send({ displayName: "Altrolle", templateKey: "sanitaeter" });
      await request(app).patch("/api/users/rv2-sani/role").set("Authorization", token("rv2-owner")).send({ role: neu.body.key });
      await request(app).patch("/api/users/rv2-sani2/role").set("Authorization", token("rv2-owner")).send({ role: neu.body.key });

      const ohneZiel = await request(app).delete(`/api/roles/${neu.body.id}`).set("Authorization", token("rv2-leitung"));
      expect(ohneZiel.status).toBe(409);
      expect(ohneZiel.body.holders).toBe(2);

      const mitZiel = await request(app).delete(`/api/roles/${neu.body.id}`).set("Authorization", token("rv2-leitung"))
        .send({ reassignTo: "lehrkraft" });
      expect(mitZiel.status).toBe(204);
      expect((await konto("rv2-sani"))!.role).toBe("lehrkraft");
      expect((await konto("rv2-sani2"))!.role).toBe("lehrkraft");
      expect(await rolle(A, neu.body.key)).toBeUndefined();

      const log = await db.execute(sql`SELECT action, permissions_before FROM role_change_log WHERE school_id = 'rv2-schule-a' AND action = 'delete'`);
      expect((log.rows[0] as { permissions_before: { displayName: string } }).permissions_before.displayName).toBe("Altrolle");
    });

    it("haengt nicht auf eine Rolle um, die der Handelnde nicht vergeben darf", async () => {
      const neu = await request(app).post("/api/roles").set("Authorization", token("rv2-owner")).send({ displayName: "Weg", templateKey: "lehrkraft" });
      await request(app).patch("/api/users/rv2-lehrer/role").set("Authorization", token("rv2-owner")).send({ role: neu.body.key });
      // Leitung haelt loa.self_approve nicht; eine Rolle damit kann sie nicht vergeben.
      const ziel = await request(app).post("/api/roles").set("Authorization", token("rv2-owner")).send({ displayName: "Selbst" });
      await request(app).put(`/api/roles/${ziel.body.id}/permissions`).set("Authorization", token("rv2-owner")).send({ permissions: ["loa.self_approve"] });
      const res = await request(app).delete(`/api/roles/${neu.body.id}`).set("Authorization", token("rv2-leitung")).send({ reassignTo: ziel.body.key });
      expect(res.status).toBe(403);
      expect((await konto("rv2-lehrer"))!.role).toBe(neu.body.key);
    });
  });

  describe("Eigentum", () => {
    it("nur Eigentuemer uebertragen Eigentum", async () => {
      expect((await request(app).post("/api/users/rv2-sani/owner").set("Authorization", token("rv2-leitung")).send({ isOwner: true })).status).toBe(403);
      expect((await konto("rv2-sani"))!.isOwner).toBe(false);
      const ok = await request(app).post("/api/users/rv2-leitung/owner").set("Authorization", token("rv2-owner")).send({ isOwner: true });
      expect(ok.status).toBe(200);
      expect((await konto("rv2-leitung"))!.isOwner).toBe(true);
    });

    it("nie am eigenen Konto und nie an ein nicht freigeschaltetes", async () => {
      expect((await request(app).post("/api/users/rv2-owner/owner").set("Authorization", token("rv2-owner")).send({ isOwner: false })).status).toBe(403);
      expect((await request(app).post("/api/users/rv2-pending/owner").set("Authorization", token("rv2-owner")).send({ isOwner: true })).status).toBe(400);
    });

    it("Eigentuemer-Konten aendert nur ein Eigentuemer", async () => {
      const leitung = await request(app).patch("/api/users/rv2-owner2/role").set("Authorization", token("rv2-leitung")).send({ role: "sanitaeter" });
      expect(leitung.status).toBe(403);
      const loeschen = await request(app).delete("/api/users/rv2-owner2").set("Authorization", token("rv2-leitung"));
      expect(loeschen.status).toBe(403);
      const entzug = await request(app).post("/api/users/rv2-owner2/owner").set("Authorization", token("rv2-owner")).send({ isOwner: false });
      expect(entzug.status).toBe(200);
      expect((await konto("rv2-owner2"))!.isOwner).toBe(false);
    });

    it("Eigentum wirkt sofort: alle Rechte unabhaengig von der Rolle", async () => {
      await request(app).post("/api/users/rv2-lehrer/owner").set("Authorization", token("rv2-owner")).send({ isOwner: true });
      const res = await request(app).get("/api/roles/catalog").set("Authorization", token("rv2-lehrer"));
      expect(res.status).toBe(200);
    });
  });

  describe("Dienstplan-Kandidaten", () => {
    it("nach missions.respond statt nach Rollennamen, nur freigeschaltet, nur eigene Schule", async () => {
      const res = await request(app).get("/api/roster/candidates").set("Authorization", token("rv2-leitung"));
      expect(res.status).toBe(200);
      expect(res.body.map((u: { id: string }) => u.id).sort()).toEqual(
        ["rv2-leitung", "rv2-owner", "rv2-owner2", "rv2-sani", "rv2-sani2"],
      );
      expect(Object.keys(res.body[0]).sort()).toEqual(["firstName", "id", "lastName"]);
    });

    it("ohne roster.manage verweigert", async () => {
      expect((await request(app).get("/api/roster/candidates").set("Authorization", token("rv2-lehrer"))).status).toBe(403);
    });
  });

  describe("Freischalten mit eigener Rolle", () => {
    it("vergibt beim Freischalten eine eigene Rolle der Schule", async () => {
      const neu = await request(app).post("/api/roles").set("Authorization", token("rv2-leitung")).send({ displayName: "Ausbilder", templateKey: "sanitaeter" });
      const res = await request(app).patch("/api/users/rv2-pending/approve").set("Authorization", token("rv2-leitung")).send({ role: neu.body.key });
      expect(res.status).toBe(200);
      expect((await konto("rv2-pending"))!.role).toBe("ausbilder");
    });
  });
});
