import { describe, expect, it, beforeAll, beforeEach, afterAll } from "vitest";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { eq, sql } from "drizzle-orm";

const hier = dirname(fileURLToPath(import.meta.url));

// Gegen eine echte Datenbank: Die Lecks sassen in `.returning()`-Antworten,
// ein Mock der Datenbank haette genau diese Pfade nicht abgebildet.
const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";

// Synthetische Testdaten, keine echten Patientendaten.
const PATIENT = "TESTPATIENT-7f3a Klasse 0x, synthetisch";
const NOTIZ = "TESTNOTIZ-91c2 synthetischer Abschlussvermerk";

const SCHULE = "m1-schule";
const ids = {
  lehrer: "m1-lehrer",        // teacher: missions.create/moderate + reports.see_patient_info
  leitung: "m1-leitung",      // sanitaeter_leitung ohne see_patient_info (schulspezifisch konfiguriert)
  sani: "m1-sani",            // sanitaeter: keine Patientendaten
  sani2: "m1-sani2",
};

// Rechte der Testschule ausdruecklich setzen, statt sich auf den Rueckfall
// auf DEFAULT_ROLE_PERMISSIONS zu verlassen: parallel laufende Dateien
// koennen globale Rollen anlegen, schulgebundene gewinnen immer.
const ROLLEN: Record<string, string[]> = {
  teacher: ["missions.create", "missions.respond", "missions.moderate", "missions.view_all", "reports.see_patient_info"],
  sanitaeter_leitung: ["missions.create", "missions.respond", "missions.moderate", "missions.view_all", "users.assign_role"],
  sanitaeter: ["loa.create", "missions.receive_alerts", "missions.respond"],
};

describe.skipIf(!DB_URL)("Einsaetze: Patientendaten nur mit reports.see_patient_info", () => {
  let app: import("express").Express;
  // Ein gemeinsamer, lauschender Server statt eines Wegwerf-Servers je
  // request(server): parallele Anfragen (Promise.all) brachen dort gelegentlich
  // mit "socket hang up" ab.
  let server: import("node:http").Server;
  let dbMod: typeof import("@workspace/db");
  let db: typeof import("@workspace/db").db;
  let signToken: typeof import("../middlewares/auth").signToken;
  const sid: Record<string, string> = {};
  const rolle: Record<string, string> = {
    [ids.lehrer]: "teacher", [ids.leitung]: "sanitaeter_leitung", [ids.sani]: "sanitaeter", [ids.sani2]: "sanitaeter",
  };

  const token = (uid: string) =>
    `Bearer ${signToken({ userId: uid, role: rolle[uid]!, passwordVersion: 0, sid: sid[uid]! })}`;

  async function aufraeumen() {
    await db.execute(sql`
      DELETE FROM mission_activity_log WHERE school_id = 'm1-schule';
      DELETE FROM mission_dismissals WHERE school_id = 'm1-schule';
      DELETE FROM notifications WHERE school_id = 'm1-schule';
      DELETE FROM missions WHERE school_id = 'm1-schule';
      DELETE FROM role_permissions WHERE role_id LIKE 'm1-rolle-%';
      DELETE FROM roles WHERE school_id = 'm1-schule';
      DELETE FROM sessions WHERE user_id LIKE 'm1-%';
      DELETE FROM users WHERE id LIKE 'm1-%';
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
    server = await new Promise((bereit) => { const s = app.listen(0, "127.0.0.1", () => bereit(s)); });

    await aufraeumen();
    const jetzt = new Date();
    await db.insert(dbMod.usersTable).values(Object.values(ids).map((id) => ({
      id, schoolId: SCHULE, role: rolle[id] as "teacher", username: id, email: `${id}@test.local`,
      isApproved: true, profileConfirmedAt: jetzt, firstName: "Test", lastName: id, createdAt: jetzt, updatedAt: jetzt,
    })));
    for (const [key, perms] of Object.entries(ROLLEN)) {
      const roleId = `m1-rolle-${key}`;
      await db.insert(dbMod.rolesTable).values({ id: roleId, schoolId: SCHULE, key, displayName: key, isSystem: true });
      await db.insert(dbMod.rolePermissionsTable).values(perms.map((permission) => ({ id: randomUUID(), roleId, permission })));
    }
    for (const uid of Object.values(ids)) sid[uid] = (await createSession(uid)).id;
  });

  afterAll(async () => {
    await new Promise((fertig) => server.close(fertig));
    await aufraeumen();
  });

  beforeEach(async () => {
    await db.execute(sql`
      DELETE FROM mission_activity_log WHERE school_id = 'm1-schule';
      DELETE FROM mission_dismissals WHERE school_id = 'm1-schule';
      DELETE FROM missions WHERE school_id = 'm1-schule';
    `);
  });

  async function einsatz(overrides: Partial<typeof import("@workspace/db").missionsTable.$inferInsert> = {}) {
    const id = randomUUID();
    await db.insert(dbMod.missionsTable).values({
      id, schoolId: SCHULE, title: "Testeinsatz", description: "", location: "Raum 1",
      status: "pending", requestedBy: ids.lehrer, requestedAt: new Date(), patientInfo: PATIENT, ...overrides,
    });
    return id;
  }

  function ohnePatientendaten(body: Record<string, unknown>) {
    expect(body).not.toHaveProperty("patientInfo");
    expect(body).not.toHaveProperty("notes");
    expect(JSON.stringify(body)).not.toContain("TESTPATIENT");
    expect(JSON.stringify(body)).not.toContain("TESTNOTIZ");
  }

  describe("POST /missions (Entscheidung D2: keine neuen Patientenangaben im Einsatz)", () => {
    it("verwirft patientInfo eines aelteren Clients; der Alarm gelingt trotzdem", async () => {
      const res = await request(server).post("/api/missions").set("Authorization", token(ids.lehrer))
        .send({ title: "T", location: "Hof", patientInfo: PATIENT });
      expect(res.status).toBe(201);
      expect(res.body.patientInfo).toBeNull();
      const [row] = await db.select().from(dbMod.missionsTable).where(eq(dbMod.missionsTable.id, res.body.id));
      expect(row!.patientInfo).toBeNull();
      expect(row!.translationsJson).toBeNull();
    });

    it("liefert auch ohne Berechtigung keine Patientenfelder", async () => {
      const res = await request(server).post("/api/missions").set("Authorization", token(ids.leitung))
        .send({ title: "T", location: "Hof", patientInfo: PATIENT });
      expect(res.status).toBe(201);
      ohnePatientendaten(res.body);
    });

    it("nimmt beliebige Altfelder an, ohne sie zu speichern", async () => {
      for (const alt of [{ patientInfo: { name: "x" } }, { patientInfo: "x".repeat(501) }, { scheduledFor: "kein Datum" }]) {
        const res = await request(server).post("/api/missions").set("Authorization", token(ids.lehrer))
          .send({ title: "T", location: "Hof", ...alt });
        expect(res.status).toBe(201);
      }
      const rows = (await db.execute(sql`SELECT count(*)::int AS n FROM missions WHERE school_id = 'm1-schule' AND patient_info IS NOT NULL`)).rows as [{ n: number }];
      expect(rows[0].n).toBe(0);
    });

    it("lehnt eine unbekannte Prioritaet mit 400 ab statt mit einem Datenbankfehler", async () => {
      const res = await request(server).post("/api/missions").set("Authorization", token(ids.lehrer))
        .send({ title: "T", location: "Hof", priority: "dringend" });
      expect(res.status).toBe(400);
    });
  });

  describe("GET /missions", () => {
    it("zeigt Patientendaten und Notizen nur mit Berechtigung", async () => {
      const id = await einsatz({ status: "accepted", assignedParamedicId: ids.sani, notes: NOTIZ });

      const sani = await request(server).get("/api/missions").set("Authorization", token(ids.sani));
      expect(sani.status).toBe(200);
      const fuerSani = sani.body.find((m: { id: string }) => m.id === id);
      expect(fuerSani).toBeDefined();
      ohnePatientendaten(fuerSani);

      const lehrer = await request(server).get("/api/missions").set("Authorization", token(ids.lehrer));
      const fuerLehrer = lehrer.body.find((m: { id: string }) => m.id === id);
      expect(fuerLehrer.patientInfo).toBe(PATIENT);
      expect(fuerLehrer.notes).toBe(NOTIZ);
    });

    it("gibt keine internen Spalten (schoolId) aus", async () => {
      await einsatz();
      const res = await request(server).get("/api/missions").set("Authorization", token(ids.lehrer));
      expect(res.body[0]).not.toHaveProperty("schoolId");
    });
  });

  describe("POST /missions/:id/accept", () => {
    it("liefert einem Sanitaeter ohne Berechtigung keine Patientendaten", async () => {
      const id = await einsatz();
      const res = await request(server).post(`/api/missions/${id}/accept`).set("Authorization", token(ids.sani));
      expect(res.status).toBe(200);
      expect(res.body.status).toBe("accepted");
      expect(res.body.assignedParamedicId).toBe(ids.sani);
      ohnePatientendaten(res.body);
    });

    it("liefert sie mit Berechtigung", async () => {
      const id = await einsatz();
      const res = await request(server).post(`/api/missions/${id}/accept`).set("Authorization", token(ids.lehrer));
      expect(res.status).toBe(200);
      expect(res.body.patientInfo).toBe(PATIENT);
    });
  });

  describe("POST /missions/:id/accept -- gleichzeitiges Annehmen (Audit M5)", () => {
    // Pruefen-dann-Schreiben liess zwei gleichzeitige Annahmen beide mit 200
    // durch; der letzte Schreiber gewann assignedParamedicId. Mehrere Runden,
    // weil eine einzelne Runde das Zeitfenster zufaellig verfehlen kann.
    it("genau eine Annahme gewinnt, die andere bekommt 409; die Zeile nennt den Gewinner", async () => {
      for (let runde = 0; runde < 15; runde++) {
        const id = await einsatz();
        const [a, b] = await Promise.all([
          request(server).post(`/api/missions/${id}/accept`).set("Authorization", token(ids.sani)),
          request(server).post(`/api/missions/${id}/accept`).set("Authorization", token(ids.sani2)),
        ]);
        const status = [a.status, b.status].sort();
        expect(status).toEqual([200, 409]);
        const gewinner = a.status === 200 ? a : b;
        const [row] = await db.select().from(dbMod.missionsTable).where(eq(dbMod.missionsTable.id, id));
        expect(row!.status).toBe("accepted");
        expect(row!.assignedParamedicId).toBe(gewinner.body.assignedParamedicId);
        const log = await db.execute(sql`SELECT count(*)::int AS n FROM mission_activity_log WHERE mission_id = ${id} AND action = 'accepted'`);
        // Das Aktivitaetsprotokoll wird nicht abgewartet; hoechstens ein Eintrag.
        expect((log.rows[0] as { n: number }).n).toBeLessThanOrEqual(1);
      }
    });

    it("ein bereits angenommener Einsatz antwortet mit 409 und bleibt beim ersten", async () => {
      const id = await einsatz({ status: "accepted", assignedParamedicId: ids.sani });
      const res = await request(server).post(`/api/missions/${id}/accept`).set("Authorization", token(ids.sani2));
      expect(res.status).toBe(409);
      const [row] = await db.select().from(dbMod.missionsTable).where(eq(dbMod.missionsTable.id, id));
      expect(row!.assignedParamedicId).toBe(ids.sani);
    });

    it("unbekannter Einsatz bleibt 404", async () => {
      const res = await request(server).post(`/api/missions/${randomUUID()}/accept`).set("Authorization", token(ids.sani));
      expect(res.status).toBe(404);
    });
  });

  describe("POST /missions/:id/reject", () => {
    it("Moderator ohne see_patient_info bekommt keine Patientendaten", async () => {
      const id = await einsatz();
      const res = await request(server).post(`/api/missions/${id}/reject`).set("Authorization", token(ids.leitung));
      expect(res.status).toBe(200);
      expect(res.body.status).toBe("rejected");
      ohnePatientendaten(res.body);
    });

    it("Moderator mit see_patient_info bekommt sie", async () => {
      const id = await einsatz();
      const res = await request(server).post(`/api/missions/${id}/reject`).set("Authorization", token(ids.lehrer));
      expect(res.status).toBe(200);
      expect(res.body.patientInfo).toBe(PATIENT);
    });
  });

  describe("POST /missions/:id/complete", () => {
    it("speichert keine neuen Notizen; Altnotizen bleiben unveraendert und geschuetzt", async () => {
      const id = await einsatz({ status: "accepted", assignedParamedicId: ids.sani, notes: NOTIZ });
      const res = await request(server).post(`/api/missions/${id}/complete`).set("Authorization", token(ids.sani))
        .send({ firstAidGiven: true, notes: "neue Notiz" });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe("completed");
      ohnePatientendaten(res.body);
      const [row] = await db.select().from(dbMod.missionsTable).where(eq(dbMod.missionsTable.id, id));
      expect(row!.notes).toBe(NOTIZ);
      expect(row!.patientInfo).toBe(PATIENT);
    });

    it("Leitung mit Berechtigung sieht die Altangaben weiterhin", async () => {
      const id = await einsatz({ status: "accepted", assignedParamedicId: ids.sani, notes: NOTIZ });
      const res = await request(server).post(`/api/missions/${id}/complete`).set("Authorization", token(ids.lehrer))
        .send({ firstAidGiven: false, closeReason: "no_help_needed" });
      expect(res.status).toBe(200);
      expect(res.body.patientInfo).toBe(PATIENT);
      expect(res.body.notes).toBe(NOTIZ);
    });
  });
});
