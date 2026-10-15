import { describe, expect, it, beforeAll, beforeEach, afterAll } from "vitest";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { eq, sql } from "drizzle-orm";

import { seedV2Roles } from "../lib/permissionMatrix.fixture";

const hier = dirname(fileURLToPath(import.meta.url));
const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";

// Einsatz V2: Ablauf Alarm → Annahme → vor Ort → Abschluss mit Entscheidung,
// Sichtbarkeit nach Rechten, Mandantentrennung und Verknuepfung zum Bericht.
const A = "e3-a";
const B = "e3-b";
const ids = {
  leitung: "e3-leitung",
  sani: "e3-sani",
  sani2: "e3-sani2",
  lehrer: "e3-lehrer",
  saniB: "e3-sani-b",
  leitungB: "e3-leitung-b",
};
const rolle: Record<string, string> = {
  [ids.leitung]: "leitung", [ids.sani]: "sanitaeter", [ids.sani2]: "sanitaeter", [ids.lehrer]: "lehrkraft",
  [ids.saniB]: "sanitaeter", [ids.leitungB]: "leitung",
};
const schule: Record<string, string> = {
  [ids.leitung]: A, [ids.sani]: A, [ids.sani2]: A, [ids.lehrer]: A, [ids.saniB]: B, [ids.leitungB]: B,
};

const ALT_PATIENT = "TESTPATIENT-e3 synthetisch";
const ALT_NOTIZ = "TESTNOTIZ-e3 synthetisch";

describe.skipIf(!DB_URL)("Einsatz V2", () => {
  let app: import("express").Express;
  // Ein gemeinsamer, lauschender Server statt eines Wegwerf-Servers je
  // request(server): parallele Anfragen (Promise.all) brachen dort gelegentlich
  // mit "socket hang up" ab.
  let server: import("node:http").Server;
  let dbMod: typeof import("@workspace/db");
  let db: typeof import("@workspace/db").db;
  let signToken: typeof import("../middlewares/auth").signToken;
  const sid: Record<string, string> = {};

  const token = (uid: string) =>
    `Bearer ${signToken({ userId: uid, role: rolle[uid]!, passwordVersion: 0, sid: sid[uid]! })}`;
  const post = (uid: string, path: string, body?: object) =>
    request(server).post(`/api/missions${path}`).set("Authorization", token(uid)).send(body ?? {});
  const list = async (uid: string) => {
    const res = await request(server).get("/api/missions").set("Authorization", token(uid));
    expect(res.status).toBe(200);
    return res.body as Array<Record<string, unknown> & { id: string }>;
  };

  async function leeren() {
    await db.execute(sql`
      DELETE FROM incident_reports WHERE school_id IN ('e3-a', 'e3-b');
      DELETE FROM mission_activity_log WHERE school_id IN ('e3-a', 'e3-b');
      DELETE FROM mission_dismissals WHERE school_id IN ('e3-a', 'e3-b');
      DELETE FROM notifications WHERE school_id IN ('e3-a', 'e3-b');
      DELETE FROM missions WHERE school_id IN ('e3-a', 'e3-b');
    `);
  }

  async function aufraeumen() {
    await leeren();
    await db.execute(sql`
      DELETE FROM role_permissions WHERE role_id IN (SELECT id FROM roles WHERE school_id IN ('e3-a', 'e3-b'));
      DELETE FROM roles WHERE school_id IN ('e3-a', 'e3-b');
      DELETE FROM sessions WHERE user_id LIKE 'e3-%';
      DELETE FROM users WHERE id LIKE 'e3-%';
    `);
  }

  beforeAll(async () => {
    process.env["DATABASE_URL"] = DB_URL;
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
      id, schoolId: schule[id]!, role: rolle[id]!, username: id, email: `${id}@test.local`,
      isApproved: true, profileConfirmedAt: jetzt, firstName: "Test", lastName: id, createdAt: jetzt, updatedAt: jetzt,
    })));
    await seedV2Roles(dbMod, A, "e3");
    await seedV2Roles(dbMod, B, "e3");
    for (const uid of Object.values(ids)) sid[uid] = (await createSession(uid)).id;
  });

  afterAll(async () => {
    await new Promise((fertig) => server.close(fertig));
    await aufraeumen();
  });
  beforeEach(leeren);

  async function einsatz(overrides: Partial<typeof import("@workspace/db").missionsTable.$inferInsert> = {}) {
    const id = randomUUID();
    await db.insert(dbMod.missionsTable).values({
      id, schoolId: A, title: "Sturz", description: "", location: "Turnhalle",
      status: "pending", requestedBy: ids.lehrer, requestedAt: new Date(), ...overrides,
    });
    return id;
  }

  async function zeile(id: string) {
    const [row] = await db.select().from(dbMod.missionsTable).where(eq(dbMod.missionsTable.id, id));
    return row!;
  }

  async function bericht(missionId: string, status: "draft" | "submitted", schoolId = A) {
    const id = randomUUID();
    await db.insert(dbMod.incidentReportsTable).values({
      id, schoolId, missionId, authorId: ids.sani, status, documentationRequired: status === "submitted",
      contentEncrypted: "Y2lwaGVy", contentKeyVersion: 1,
      responderIdsJson: [ids.sani], createdAt: new Date(), updatedAt: new Date(),
    });
    return id;
  }

  describe("Ablauf", () => {
    it("Alarm, Annahme, vor Ort, Abschluss mit Erster Hilfe, Bericht offen und dann abgeschlossen", async () => {
      const created = await request(server).post("/api/missions").set("Authorization", token(ids.lehrer))
        .send({ title: "Sturz", location: "Turnhalle", priority: "high" });
      expect(created.status).toBe(201);
      expect(created.body).toMatchObject({ status: "pending", acceptedAt: null, documentationRequired: null });
      const id = created.body.id as string;

      const accepted = await post(ids.sani, `/${id}/accept`);
      expect(accepted.status).toBe(200);
      expect(accepted.body.acceptedAt).toEqual(expect.any(String));

      const arrived = await post(ids.sani, `/${id}/arrive`);
      expect(arrived.status).toBe(200);
      expect(arrived.body.status).toBe("accepted");
      expect(arrived.body.arrivedAt).toEqual(expect.any(String));

      const done = await post(ids.sani, `/${id}/complete`, { firstAidGiven: true });
      expect(done.status).toBe(200);
      expect(done.body).toMatchObject({
        status: "completed", completedBy: ids.sani, documentationRequired: true, closeReason: null, reportState: "none",
      });
      expect(done.body.completedAt).toEqual(expect.any(String));

      await bericht(id, "draft");
      const mitEntwurf = (await list(ids.sani)).find((m) => m.id === id);
      expect(mitEntwurf?.["reportState"]).toBe("draft");

      await bericht(id, "submitted");
      const fertig = (await list(ids.sani)).find((m) => m.id === id);
      expect(fertig?.["reportState"]).toBe("completed");
    });

    it("Abschluss ohne Erste Hilfe verlangt einen Grund und erzeugt keinen Berichtsbedarf", async () => {
      const id = await einsatz({ status: "accepted", assignedParamedicId: ids.sani });
      expect((await post(ids.sani, `/${id}/complete`, { firstAidGiven: false })).status).toBe(400);
      expect((await post(ids.sani, `/${id}/complete`, {})).status).toBe(400);
      expect((await post(ids.sani, `/${id}/complete`, { firstAidGiven: false, closeReason: "anders" })).status).toBe(400);

      const res = await post(ids.sani, `/${id}/complete`, { firstAidGiven: false, closeReason: "false_alarm" });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ documentationRequired: false, closeReason: "false_alarm" });
      expect(res.body).not.toHaveProperty("reportState");
    });

    it("ein Grund bei geleisteter Erster Hilfe wird nicht gespeichert", async () => {
      const id = await einsatz({ status: "accepted", assignedParamedicId: ids.sani });
      const res = await post(ids.sani, `/${id}/complete`, { firstAidGiven: true, closeReason: "false_alarm" });
      expect(res.status).toBe(200);
      expect((await zeile(id)).closeReason).toBeNull();
    });

    it("ein zweiter Abschluss antwortet 409 und aendert die erste Entscheidung nicht", async () => {
      const id = await einsatz({ status: "accepted", assignedParamedicId: ids.sani });
      expect((await post(ids.sani, `/${id}/complete`, { firstAidGiven: true })).status).toBe(200);
      const zweiter = await post(ids.leitung, `/${id}/complete`, { firstAidGiven: false, closeReason: "no_help_needed" });
      expect(zweiter.status).toBe(409);
      expect(await zeile(id)).toMatchObject({ documentationRequired: true, completedBy: ids.sani, closeReason: null });
    });

    it("gleichzeitige Abschluesse: genau einer gewinnt", async () => {
      for (let runde = 0; runde < 8; runde++) {
        const id = await einsatz({ status: "accepted", assignedParamedicId: ids.sani });
        const [a, b] = await Promise.all([
          post(ids.sani, `/${id}/complete`, { firstAidGiven: true }),
          post(ids.leitung, `/${id}/complete`, { firstAidGiven: false, closeReason: "false_alarm" }),
        ]);
        expect([a.status, b.status].sort()).toEqual([200, 409]);
        const gewinner = a.status === 200 ? a : b;
        expect((await zeile(id)).completedBy).toBe(gewinner.body.completedBy);
      }
    });

    it("vor Ort bleibt beim ersten Zeitpunkt", async () => {
      const id = await einsatz({ status: "accepted", assignedParamedicId: ids.sani });
      const erst = await post(ids.sani, `/${id}/arrive`);
      const dann = await post(ids.sani, `/${id}/arrive`);
      expect(dann.status).toBe(200);
      expect(dann.body.arrivedAt).toBe(erst.body.arrivedAt);
    });

    it("abgebrochen werden nur offene oder angenommene Einsaetze", async () => {
      const offen = await einsatz();
      expect((await post(ids.leitung, `/${offen}/reject`)).status).toBe(200);
      const fertig = await einsatz({ status: "completed" });
      expect((await post(ids.leitung, `/${fertig}/reject`)).status).toBe(409);
      expect((await zeile(fertig)).status).toBe("completed");
    });
  });

  describe("Rechte", () => {
    it("vor Ort nur fuer den zugewiesenen Sanitaeter in einem angenommenen Einsatz", async () => {
      const id = await einsatz({ status: "accepted", assignedParamedicId: ids.sani });
      expect((await post(ids.sani2, `/${id}/arrive`)).status).toBe(403);
      expect((await post(ids.lehrer, `/${id}/arrive`)).status).toBe(403);
      const offen = await einsatz();
      expect((await post(ids.sani, `/${offen}/arrive`)).status).toBe(403);
      const fertig = await einsatz({ status: "completed", assignedParamedicId: ids.sani });
      expect((await post(ids.sani, `/${fertig}/arrive`)).status).toBe(409);
    });

    it("Abschluss: zugewiesener Sanitaeter oder missions.moderate, sonst niemand", async () => {
      const id = await einsatz({ status: "accepted", assignedParamedicId: ids.sani });
      expect((await post(ids.sani2, `/${id}/complete`, { firstAidGiven: true })).status).toBe(403);
      expect((await post(ids.lehrer, `/${id}/complete`, { firstAidGiven: true })).status).toBe(403);
      expect((await zeile(id)).status).toBe("accepted");

      // Ein offener Alarm kann nur von der Leitung geschlossen werden.
      const offen = await einsatz();
      expect((await post(ids.sani, `/${offen}/complete`, { firstAidGiven: false, closeReason: "false_alarm" })).status).toBe(403);
      const leitung = await post(ids.leitung, `/${offen}/complete`, { firstAidGiven: false, closeReason: "false_alarm" });
      expect(leitung.status).toBe(200);
      expect(leitung.body.completedBy).toBe(ids.leitung);
    });

    it("Lehrkraft darf alarmieren, aber nicht annehmen", async () => {
      const id = await einsatz();
      expect((await post(ids.lehrer, `/${id}/accept`)).status).toBe(403);
      expect((await zeile(id)).status).toBe("pending");
    });
  });

  describe("Sichtbarkeit (GET /missions)", () => {
    it("ohne missions.view_all: eigene Alarme, zugewiesene und offene (mit missions.respond)", async () => {
      const offen = await einsatz();
      const meiner = await einsatz({ status: "accepted", assignedParamedicId: ids.sani });
      const fremd = await einsatz({ status: "accepted", assignedParamedicId: ids.sani2 });
      const vomSani = await einsatz({ requestedBy: ids.sani2, status: "completed", assignedParamedicId: ids.sani2 });

      const sani = (await list(ids.sani)).map((m) => m.id);
      expect(sani).toEqual(expect.arrayContaining([offen, meiner]));
      expect(sani).not.toContain(fremd);
      expect(sani).not.toContain(vomSani);

      const lehrer = (await list(ids.lehrer)).map((m) => m.id).sort();
      expect(lehrer).toEqual([offen, meiner, fremd].sort());

      const leitung = (await list(ids.leitung)).map((m) => m.id).sort();
      expect(leitung).toEqual([offen, meiner, fremd, vomSani].sort());
    });

    it("Lehrkraft sieht offene Alarme anderer nicht", async () => {
      const fremderAlarm = await einsatz({ requestedBy: ids.leitung });
      expect((await list(ids.lehrer)).map((m) => m.id)).not.toContain(fremderAlarm);
    });

    it("abgebrochene, archivierte und ausgeblendete Einsaetze erscheinen nicht", async () => {
      await einsatz({ status: "rejected" });
      await einsatz({ status: "archived" });
      const ausgeblendet = await einsatz();
      expect((await post(ids.sani, `/${ausgeblendet}/dismiss`)).status).toBe(200);
      expect(await list(ids.sani)).toEqual([]);
      expect((await list(ids.leitung)).map((m) => m.id)).toEqual([ausgeblendet]);
    });

    it("GET archiviert nichts mehr; das macht der Hintergrundjob", async () => {
      const gestern = new Date(Date.now() - 36 * 60 * 60 * 1000);
      const id = await einsatz({ requestedAt: gestern });
      await list(ids.leitung);
      expect((await zeile(id)).status).toBe("pending");
    });
  });

  describe("Mandantentrennung", () => {
    it("fremde Einsaetze erscheinen nie und sind fuer jede Aktion 404", async () => {
      const fremd = await einsatz({ schoolId: B, requestedBy: ids.leitungB });
      const fremdAngenommen = await einsatz({ schoolId: B, status: "accepted", assignedParamedicId: ids.sani, requestedBy: ids.leitungB });

      expect((await list(ids.leitung)).map((m) => m.id)).not.toContain(fremd);
      expect((await list(ids.sani)).map((m) => m.id)).not.toContain(fremdAngenommen);
      expect((await post(ids.sani, `/${fremd}/accept`)).status).toBe(404);
      expect((await post(ids.sani, `/${fremdAngenommen}/arrive`)).status).toBe(404);
      expect((await post(ids.sani, `/${fremdAngenommen}/complete`, { firstAidGiven: true })).status).toBe(404);
      expect((await post(ids.leitung, `/${fremd}/complete`, { firstAidGiven: true })).status).toBe(404);
      expect((await post(ids.leitung, `/${fremd}/reject`)).status).toBe(404);
      expect(await zeile(fremd)).toMatchObject({ status: "pending", completedAt: null });
      expect(await zeile(fremdAngenommen)).toMatchObject({ status: "accepted", arrivedAt: null });
    });

    it("Berichte einer anderen Schule zaehlen nicht fuer den Dokumentationsstand", async () => {
      const id = await einsatz({ status: "completed", documentationRequired: true, assignedParamedicId: ids.sani });
      await bericht(id, "submitted", B);
      expect((await list(ids.sani)).find((m) => m.id === id)?.["reportState"]).toBe("none");
    });
  });

  describe("Verknuepfung zum Bericht", () => {
    it("Einreichen eines Berichts schliesst den angenommenen Einsatz mit Erste-Hilfe-Vermerk ab", async () => {
      const id = await einsatz({ status: "accepted", assignedParamedicId: ids.sani });
      const reportId = await bericht(id, "draft");
      const res = await request(server).post(`/api/incident-reports/${reportId}/submit`).set("Authorization", token(ids.sani));
      expect(res.status).toBe(200);
      const m = await zeile(id);
      expect(m).toMatchObject({ status: "completed", documentationRequired: true, completedBy: ids.sani, closeReason: null });
      expect(m.completedAt).toBeInstanceOf(Date);
      expect((await list(ids.sani)).find((x) => x.id === id)?.["reportState"]).toBe("completed");
    });

    it("ein bereits abgeschlossener Einsatz behaelt seine Entscheidung beim Einreichen", async () => {
      const id = await einsatz({
        status: "completed", assignedParamedicId: ids.sani, documentationRequired: true, completedBy: ids.leitung, completedAt: new Date(),
      });
      const reportId = await bericht(id, "draft");
      expect((await request(server).post(`/api/incident-reports/${reportId}/submit`).set("Authorization", token(ids.sani))).status).toBe(200);
      expect((await zeile(id)).completedBy).toBe(ids.leitung);
    });
  });

  describe("Altdaten (Entscheidung D2)", () => {
    it("bleiben bei Annahme, vor Ort und Abschluss unveraendert und nur mit Berechtigung sichtbar", async () => {
      const id = await einsatz({ patientInfo: ALT_PATIENT, notes: ALT_NOTIZ, translationsJson: '{"en":{}}' });
      const angenommen = await post(ids.sani, `/${id}/accept`);
      expect(JSON.stringify(angenommen.body)).not.toContain("TESTPATIENT");
      await post(ids.sani, `/${id}/arrive`);
      const fertig = await post(ids.sani, `/${id}/complete`, { firstAidGiven: true, notes: "neu" });
      expect(fertig.status).toBe(200);
      expect(JSON.stringify(fertig.body)).not.toContain("TESTNOTIZ");

      expect(await zeile(id)).toMatchObject({ patientInfo: ALT_PATIENT, notes: ALT_NOTIZ, translationsJson: '{"en":{}}' });
      const leitung = (await list(ids.leitung)).find((m) => m.id === id)!;
      expect(leitung).toMatchObject({ patientInfo: ALT_PATIENT, notes: ALT_NOTIZ });
    });
  });
});
