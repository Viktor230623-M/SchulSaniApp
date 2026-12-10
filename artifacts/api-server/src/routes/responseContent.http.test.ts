import { describe, expect, it, beforeAll, afterAll } from "vitest";
import request from "../testing/request";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { sql } from "drizzle-orm";

const hier = dirname(fileURLToPath(import.meta.url));
const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";

// permissionMatrix.test.ts prueft, WER eine Route erreicht. Hier geht es um
// den Inhalt: Status 200 und trotzdem fremde Daten im Body ist genau die Art
// Leck, die bei den Einsaetzen (Audit H1) unbemerkt blieb. Synthetische Daten.
const SCHULE = "c1-schule";
const ids = {
  sani: "c1-sani",
  sani2: "c1-sani2",
  leitung: "c1-leitung", // sanitaeter_leitung: loa.moderate, kein news.moderate, kein users.read_all
  lehrer: "c1-lehrer",   // teacher: news.moderate, loa.moderate, users.read_all
};
const rolle: Record<string, string> = {
  [ids.sani]: "sanitaeter", [ids.sani2]: "sanitaeter", [ids.leitung]: "sanitaeter_leitung", [ids.lehrer]: "teacher",
};

describe.skipIf(!DB_URL)("Antwortinhalte sensibler Lese-Endpunkte", () => {
  let app: import("express").Express;
  let dbMod: typeof import("@workspace/db");
  let db: typeof import("@workspace/db").db;
  let signToken: typeof import("../middlewares/auth").signToken;
  const sid: Record<string, string> = {};
  const token = (uid: string) =>
    `Bearer ${signToken({ userId: uid, role: rolle[uid]!, passwordVersion: 0, sid: sid[uid]! })}`;

  async function aufraeumen() {
    await db.execute(sql`
      DELETE FROM news_reads WHERE school_id = 'c1-schule';
      DELETE FROM news WHERE school_id = 'c1-schule';
      DELETE FROM loa WHERE school_id = 'c1-schule';
      DELETE FROM role_permissions WHERE role_id LIKE 'c1-rolle-%';
      DELETE FROM roles WHERE school_id = 'c1-schule';
      DELETE FROM sessions WHERE user_id LIKE 'c1-%';
      DELETE FROM users WHERE id LIKE 'c1-%';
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
    const { V2_ROLE_PERMISSIONS } = await import("../lib/permissionMatrix.fixture");
    app = (await import("../app")).default;

    await aufraeumen();
    const jetzt = new Date();
    await db.insert(dbMod.usersTable).values(Object.values(ids).map((id) => ({
      id, schoolId: SCHULE, role: rolle[id] as "teacher", username: id, email: `${id}@test.local`,
      passwordHash: `HASH-${id}`, isApproved: true, profileConfirmedAt: jetzt,
      firstName: "Test", lastName: id, createdAt: jetzt, updatedAt: jetzt,
    })));
    for (const [key, perms] of Object.entries(V2_ROLE_PERMISSIONS)) {
      const roleId = `c1-rolle-${key}`;
      await db.insert(dbMod.rolesTable).values({ id: roleId, schoolId: SCHULE, key, displayName: key, isSystem: true });
      await db.insert(dbMod.rolePermissionsTable).values(perms.map((permission) => ({ id: randomUUID(), roleId, permission })));
    }
    for (const uid of Object.values(ids)) sid[uid] = (await createSession(uid)).id;

    await db.insert(dbMod.loaTable).values([
      { id: "c1-loa-sani", schoolId: SCHULE, userId: ids.sani, userName: "Test c1-sani", fromDate: "2026-11-02", toDate: "2026-11-03", reason: "GRUND-SANI-eigener-Antrag" },
      { id: "c1-loa-sani2", schoolId: SCHULE, userId: ids.sani2, userName: "Test c1-sani2", fromDate: "2026-11-02", toDate: "2026-11-03", reason: "GRUND-SANI2-vertraulich" },
    ]);
    const news = (id: string, authorId: string, status: "pending" | "approved" | "rejected") => ({
      id, schoolId: SCHULE, title: `TITEL-${id}`, summary: "s", content: `INHALT-${id}`, status, author: authorId, authorId,
    });
    await db.insert(dbMod.newsTable).values([
      news("c1-news-approved", ids.lehrer, "approved"),
      news("c1-news-pending-sani2", ids.sani2, "pending"),
      news("c1-news-rejected-sani2", ids.sani2, "rejected"),
      news("c1-news-pending-sani", ids.sani, "pending"),
      {
        ...news("c1-news-meeting", ids.sani2, "approved"),
        meetingSignupsJson: [{ userId: ids.sani, name: "PRIVATE-SIGNUP-NAME", signedAt: jetzt.toISOString() }],
      },
    ]);
  });

  afterAll(async () => { await aufraeumen(); });

  describe("GET /loa", () => {
    it("Sanitaeter sieht nur den eigenen Antrag, nicht den Grund anderer", async () => {
      const res = await request(app).get("/api/loa").set("Authorization", token(ids.sani));
      expect(res.status).toBe(200);
      expect(res.body.map((l: { id: string }) => l.id)).toEqual(["c1-loa-sani"]);
      expect(JSON.stringify(res.body)).not.toContain("GRUND-SANI2");
    });

    it("loa.moderate sieht alle Antraege der Schule", async () => {
      const res = await request(app).get("/api/loa").set("Authorization", token(ids.leitung));
      expect(res.status).toBe(200);
      expect(res.body.map((l: { id: string }) => l.id).sort()).toEqual(["c1-loa-sani", "c1-loa-sani2"]);
    });
  });

  describe("GET /news", () => {
    it("ohne news.moderate: freigegebene und eigene ausstehende, keine fremden unfreigegebenen oder abgelehnten", async () => {
      const res = await request(app).get("/api/news").set("Authorization", token(ids.sani));
      expect(res.status).toBe(200);
      expect(res.body.map((n: { id: string }) => n.id).sort()).toEqual(["c1-news-approved", "c1-news-meeting", "c1-news-pending-sani"]);
      expect(JSON.stringify(res.body)).not.toContain("INHALT-c1-news-pending-sani2");
      expect(JSON.stringify(res.body)).not.toContain("INHALT-c1-news-rejected-sani2");
    });

    it("loa.moderate ohne news.moderate reicht nicht fuer fremde Entwuerfe", async () => {
      const res = await request(app).get("/api/news").set("Authorization", token(ids.leitung));
      expect(res.status).toBe(200);
      expect(res.body.map((n: { id: string }) => n.id).sort()).toEqual(["c1-news-approved", "c1-news-meeting"]);
    });

    it("news.moderate sieht auch ausstehende und abgelehnte Beitraege", async () => {
      const res = await request(app).get("/api/news").set("Authorization", token(ids.lehrer));
      expect(res.status).toBe(200);
      expect(res.body.map((n: { id: string }) => n.id).sort()).toEqual([
        "c1-news-approved", "c1-news-meeting", "c1-news-pending-sani", "c1-news-pending-sani2", "c1-news-rejected-sani2",
      ]);
    });

    it("zeigt normale Nutzern nur Teilnehmerzahl und eigene Anmeldung, niemals fremde Namen", async () => {
      const res = await request(app).get("/api/news").set("Authorization", token(ids.sani));
      expect(res.status).toBe(200);
      const meeting = res.body.find((item: { id: string }) => item.id === "c1-news-meeting");
      expect(meeting.meetingSignupCount).toBe(1);
      expect(meeting.signedUp).toBe(true);
      expect(meeting).not.toHaveProperty("meetingSignups");
      expect(meeting).not.toHaveProperty("meetingSignupsJson");
      expect(JSON.stringify(meeting)).not.toContain("PRIVATE-SIGNUP-NAME");
    });

    it("zeigt Teilnehmernamen nur der Autorin oder news.moderate", async () => {
      const authorResponse = await request(app).get("/api/news").set("Authorization", token(ids.sani2));
      const moderatorResponse = await request(app).get("/api/news").set("Authorization", token(ids.lehrer));
      for (const response of [authorResponse, moderatorResponse]) {
        expect(response.status).toBe(200);
        const meeting = response.body.find((item: { id: string }) => item.id === "c1-news-meeting");
        expect(meeting.meetingSignups).toEqual([
          { userId: ids.sani, name: "PRIVATE-SIGNUP-NAME", signedAt: expect.any(String) },
        ]);
        expect(meeting).not.toHaveProperty("meetingSignupsJson");
      }
    });
  });

  describe("GET /roles", () => {
    it("liefert Anzeigedaten, aber keine Berechtigungslisten an normale Nutzer", async () => {
      const res = await request(app).get("/api/roles").set("Authorization", token(ids.sani));
      expect(res.status).toBe(200);
      expect(res.body.length).toBeGreaterThan(0);
      for (const r of res.body) {
        expect(Object.keys(r).sort()).toEqual(
          ["color", "displayName", "displayNameEn", "id", "isActive", "isLegacy", "isSystem", "key", "sortOrder", "templateKey", "userCount"].sort(),
        );
      }
      expect(JSON.stringify(res.body)).not.toContain("reports.see_patient_info");
    });

    it("Berechtigungen einer Rolle nur mit roles.manage", async () => {
      const res = await request(app).get("/api/roles/c1-rolle-admin/permissions").set("Authorization", token(ids.lehrer));
      expect(res.status).toBe(403);
      expect(JSON.stringify(res.body)).not.toContain("users.delete");
    });
  });

  describe("GET /users", () => {
    it("fremdes Profil ohne users.read_all: 403 ohne Profildaten", async () => {
      const res = await request(app).get(`/api/users/${ids.sani2}`).set("Authorization", token(ids.sani));
      expect(res.status).toBe(403);
      expect(JSON.stringify(res.body)).not.toContain("c1-sani2@test.local");
    });

    it("eigenes Profil: ohne Passwort-Hash", async () => {
      const res = await request(app).get(`/api/users/${ids.sani}`).set("Authorization", token(ids.sani));
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(ids.sani);
      expect(res.body).not.toHaveProperty("passwordHash");
      expect(JSON.stringify(res.body)).not.toContain("HASH-");
    });

    it("Liste nur mit users.read_all, und nie mit Passwort-Hash", async () => {
      expect((await request(app).get("/api/users").set("Authorization", token(ids.leitung))).status).toBe(403);
      const res = await request(app).get("/api/users").set("Authorization", token(ids.lehrer));
      expect(res.status).toBe(200);
      expect(res.body.length).toBe(Object.keys(ids).length);
      expect(JSON.stringify(res.body)).not.toContain("HASH-");
      expect(res.body.every((u: { schoolId: string }) => u.schoolId === SCHULE)).toBe(true);
    });
  });
});
