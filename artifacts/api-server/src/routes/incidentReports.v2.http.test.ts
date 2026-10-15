import { describe, expect, it, beforeAll, beforeEach, afterAll } from "vitest";
import request from "../testing/request";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { eq, sql } from "drizzle-orm";

import { seedV2Roles } from "../lib/permissionMatrix.fixture";

const hier = dirname(fileURLToPath(import.meta.url));
const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";

// Bericht V2: geschuetzte Dokumentation (Entscheidung D1), Archiv, Verwerfen,
// Schreibrecht und Schuleinstellung fuer Vitalwerte.
const A = "b4-a";
const B = "b4-b";
const ids = { leitung: "b4-leitung", sani: "b4-sani", sani2: "b4-sani2", lehrer: "b4-lehrer", leitungB: "b4-leitung-b" };
const rolle: Record<string, string> = {
  [ids.leitung]: "leitung", [ids.sani]: "sanitaeter", [ids.sani2]: "sanitaeter", [ids.lehrer]: "lehrkraft", [ids.leitungB]: "leitung",
};
const schule: Record<string, string> = { [ids.leitung]: A, [ids.sani]: A, [ids.sani2]: A, [ids.lehrer]: A, [ids.leitungB]: B };
const CHIFFRAT = "Y2lwaGVyLWI0";

describe.skipIf(!DB_URL)("Bericht V2", () => {
  let app: import("express").Express;
  let dbMod: typeof import("@workspace/db");
  let db: typeof import("@workspace/db").db;
  let signToken: typeof import("../middlewares/auth").signToken;
  const sid: Record<string, string> = {};

  const token = (uid: string) =>
    `Bearer ${signToken({ userId: uid, role: rolle[uid]!, passwordVersion: 0, sid: sid[uid]! })}`;
  const api = (uid: string, method: "get" | "post" | "put", path: string, body?: object) =>
    request(app)[method](`/api${path}`).set("Authorization", token(uid)).send(body ?? {});

  async function leeren() {
    await db.execute(sql`
      DELETE FROM report_discard_log WHERE school_id IN ('b4-a', 'b4-b');
      DELETE FROM incident_reports WHERE school_id IN ('b4-a', 'b4-b');
      DELETE FROM missions WHERE school_id IN ('b4-a', 'b4-b');
      DELETE FROM school_settings WHERE school_id IN ('b4-a', 'b4-b');
    `);
  }

  async function aufraeumen() {
    await leeren();
    await db.execute(sql`
      DELETE FROM school_dek_wraps WHERE school_id IN ('b4-a', 'b4-b');
      DELETE FROM school_exports WHERE school_id IN ('b4-a', 'b4-b');
      DELETE FROM loa WHERE school_id IN ('b4-a', 'b4-b');
      DELETE FROM school_deks WHERE school_id IN ('b4-a', 'b4-b');
      DELETE FROM role_permissions WHERE role_id IN (SELECT id FROM roles WHERE school_id IN ('b4-a', 'b4-b'));
      DELETE FROM roles WHERE school_id IN ('b4-a', 'b4-b');
      DELETE FROM sessions WHERE user_id LIKE 'b4-%';
      DELETE FROM users WHERE id LIKE 'b4-%';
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

    await aufraeumen();
    const jetzt = new Date();
    await db.insert(dbMod.usersTable).values(Object.values(ids).map((id) => ({
      id, schoolId: schule[id]!, role: rolle[id]!, username: id, email: `${id}@test.local`,
      isApproved: true, profileConfirmedAt: jetzt, firstName: "Test", lastName: id, createdAt: jetzt, updatedAt: jetzt,
    })));
    await seedV2Roles(dbMod, A, "b4");
    await seedV2Roles(dbMod, B, "b4");
    await db.insert(dbMod.schoolDeksTable).values([{ schoolId: A, version: 1 }, { schoolId: B, version: 1 }]);
    for (const uid of Object.values(ids)) sid[uid] = (await createSession(uid)).id;
  });

  afterAll(aufraeumen);
  beforeEach(leeren);

  async function einsatz(documentationRequired: boolean | null, schoolId = A) {
    const id = randomUUID();
    await db.insert(dbMod.missionsTable).values({
      id, schoolId, title: "Sturz", description: "", location: "Hof", status: documentationRequired === null ? "accepted" : "completed",
      requestedBy: ids.lehrer, assignedParamedicId: ids.sani, documentationRequired,
    });
    return id;
  }

  async function anlegen(uid: string, extra: object = {}) {
    const res = await api(uid, "post", "/incident-reports", { contentEncrypted: CHIFFRAT, contentKeyVersion: 1, ...extra });
    return res;
  }

  async function zeile(id: string) {
    const [row] = await db.select().from(dbMod.incidentReportsTable).where(eq(dbMod.incidentReportsTable.id, id));
    return row;
  }

  async function eingereicht(schoolId = A, authorId = ids.sani) {
    const id = randomUUID();
    await db.insert(dbMod.incidentReportsTable).values({
      id, schoolId, authorId, status: "submitted", documentationRequired: true, contentEncrypted: CHIFFRAT,
      contentKeyVersion: 1, responderIdsJson: [authorId], submittedAt: new Date(),
    });
    return id;
  }

  describe("Dokumentation statt Wegwerf-Entwurf (D1)", () => {
    it("ein Entwurf ohne Einsatz und ohne Angabe ist nicht geschuetzt", async () => {
      const res = await anlegen(ids.sani);
      expect(res.status).toBe(201);
      expect(res.body.documentationRequired).toBe(false);
    });

    it("der Client kann den Ereignisbezug setzen, aber nie zuruecknehmen", async () => {
      const res = await anlegen(ids.sani, { documentationRequired: true });
      expect(res.status).toBe(201);
      expect(res.body.documentationRequired).toBe(true);
      expect(res.body.documentationRequiredAt).toEqual(expect.any(String));
      const zurueck = await api(ids.sani, "put", `/incident-reports/${res.body.id}`, { updatedAt: res.body.updatedAt, documentationRequired: false });
      expect(zurueck.status).toBe(400);
      expect((await zeile(res.body.id))!.documentationRequired).toBe(true);
      expect((await anlegen(ids.sani, { documentationRequired: false })).status).toBe(400);
    });

    it("ein Entwurf wird durch Speichern mit Ereignisbezug geschuetzt", async () => {
      const res = await anlegen(ids.sani);
      const put = await api(ids.sani, "put", `/incident-reports/${res.body.id}`, { updatedAt: res.body.updatedAt, documentationRequired: true });
      expect(put.status).toBe(200);
      expect(put.body.documentationRequired).toBe(true);
    });

    it("an einem Einsatz mit Erste-Hilfe-Vermerk ist ein neuer Bericht sofort geschuetzt", async () => {
      const m = await einsatz(true);
      const res = await anlegen(ids.sani, { missionId: m });
      expect(res.body.documentationRequired).toBe(true);
    });

    it("schliesst der Einsatz spaeter mit Erster Hilfe ab, werden vorhandene Entwuerfe geschuetzt", async () => {
      const m = await einsatz(null);
      const res = await anlegen(ids.sani, { missionId: m });
      expect(res.body.documentationRequired).toBe(false);
      const done = await api(ids.sani, "post", `/missions/${m}/complete`, { firstAidGiven: true });
      expect(done.status).toBe(200);
      expect((await zeile(res.body.id))!.documentationRequired).toBe(true);
    });

    it("ein Fehlalarm schuetzt vorhandene Entwuerfe nicht", async () => {
      const m = await einsatz(null);
      const res = await anlegen(ids.sani, { missionId: m });
      expect(res.status).toBe(201);
      const abschluss = await api(ids.sani, "post", `/missions/${m}/complete`, { firstAidGiven: false, closeReason: "false_alarm" });
      expect(abschluss.status).toBe(200);
      expect((await zeile(res.body.id))!.documentationRequired).toBe(false);
    });

    it("Einreichen macht jeden Bericht zur Dokumentation", async () => {
      const res = await anlegen(ids.sani);
      const sub = await api(ids.sani, "post", `/incident-reports/${res.body.id}/submit`);
      expect(sub.status).toBe(200);
      expect(await zeile(res.body.id)).toMatchObject({ status: "submitted", documentationRequired: true });
    });
  });

  describe("Verwerfen", () => {
    it("der Autor verwirft einen ungeschuetzten Entwurf ohne Begruendung", async () => {
      const res = await anlegen(ids.sani);
      expect((await api(ids.sani, "post", `/incident-reports/${res.body.id}/discard`)).status).toBe(200);
      expect(await zeile(res.body.id)).toBeUndefined();
    });

    it("ein geschuetzter Entwurf ist fuer den Autor nicht verwerfbar", async () => {
      const res = await anlegen(ids.sani, { documentationRequired: true });
      const versuch = await api(ids.sani, "post", `/incident-reports/${res.body.id}/discard`, { reason: "aus Versehen" });
      expect(versuch.status).toBe(403);
      expect(await zeile(res.body.id)).toBeDefined();
    });

    it("die Leitung verwirft einen geschuetzten Entwurf nur mit Begruendung; das wird protokolliert", async () => {
      const m = await einsatz(true);
      const res = await anlegen(ids.sani, { missionId: m });
      expect((await api(ids.leitung, "post", `/incident-reports/${res.body.id}/discard`)).status).toBe(400);
      expect(await zeile(res.body.id)).toBeDefined();

      const ok = await api(ids.leitung, "post", `/incident-reports/${res.body.id}/discard`, { reason: "Doppelt angelegt" });
      expect(ok.status).toBe(200);
      expect(await zeile(res.body.id)).toBeUndefined();
      const log = (await db.execute(sql`SELECT report_id, mission_id, actor_id, reason FROM report_discard_log WHERE school_id = 'b4-a'`)).rows;
      expect(log).toEqual([{ report_id: res.body.id, mission_id: m, actor_id: ids.leitung, reason: "Doppelt angelegt" }]);
    });

    it("schuetzt auch ohne Flag, wenn der verknuepfte Einsatz Erste Hilfe vermerkt", async () => {
      const m = await einsatz(true);
      const id = randomUUID();
      await db.insert(dbMod.incidentReportsTable).values({
        id, schoolId: A, missionId: m, authorId: ids.sani, status: "draft", contentEncrypted: CHIFFRAT, contentKeyVersion: 1,
      });
      expect((await api(ids.sani, "post", `/incident-reports/${id}/discard`)).status).toBe(403);
    });

    it("abgeschlossene Berichte und fremde Entwuerfe bleiben", async () => {
      const fertig = await eingereicht();
      expect((await api(ids.leitung, "post", `/incident-reports/${fertig}/discard`, { reason: "weg damit" })).status).toBe(409);
      const fremd = await anlegen(ids.sani);
      expect((await api(ids.sani2, "post", `/incident-reports/${fremd.body.id}/discard`)).status).toBe(403);
      expect((await api(ids.leitungB, "post", `/incident-reports/${fremd.body.id}/discard`, { reason: "fremde Schule" })).status).toBe(404);
      expect(await zeile(fremd.body.id)).toBeDefined();
    });
  });

  describe("Archiv", () => {
    it("nur abgeschlossene Berichte, nur reports.read_all, umkehrbar, als Listenfilter", async () => {
      const id = await eingereicht();
      expect((await api(ids.sani, "post", `/incident-reports/${id}/archive`)).status).toBe(403);
      const arch = await api(ids.leitung, "post", `/incident-reports/${id}/archive`);
      expect(arch.status).toBe(200);
      expect(arch.body.archivedBy).toBe(ids.leitung);
      expect((await api(ids.leitung, "post", `/incident-reports/${id}/archive`)).status).toBe(409);

      const aktiv = await api(ids.leitung, "get", "/incident-reports");
      expect(aktiv.status).toBe(200);
      expect(aktiv.body.map((r: { id: string }) => r.id)).not.toContain(id);
      const archiv = await api(ids.leitung, "get", "/incident-reports?archived=true");
      expect(archiv.status).toBe(200);
      expect(archiv.body.map((r: { id: string }) => r.id)).toEqual([id]);

      expect((await api(ids.leitung, "post", `/incident-reports/${id}/unarchive`)).status).toBe(200);
      expect((await zeile(id))!.archivedAt).toBeNull();
    });

    it("Entwuerfe und fremde Berichte lassen sich nicht archivieren", async () => {
      const entwurf = await anlegen(ids.sani);
      expect((await api(ids.leitung, "post", `/incident-reports/${entwurf.body.id}/archive`)).status).toBe(409);
      const fremd = await eingereicht(B, ids.leitungB);
      expect((await api(ids.leitung, "post", `/incident-reports/${fremd}/archive`)).status).toBe(404);
      expect((await zeile(fremd))!.archivedAt).toBeNull();
    });
  });

  describe("Schreibrecht", () => {
    it("ohne reports.write kein Anlegen, und ein Autor ohne Schreibrecht aendert nichts mehr", async () => {
      expect((await anlegen(ids.lehrer)).status).toBe(403);
      const id = randomUUID();
      await db.insert(dbMod.incidentReportsTable).values({
        id, schoolId: A, authorId: ids.lehrer, status: "draft", contentEncrypted: CHIFFRAT, contentKeyVersion: 1, updatedAt: new Date(),
      });
      const row = (await zeile(id))!;
      expect((await api(ids.lehrer, "put", `/incident-reports/${id}`, { updatedAt: row.updatedAt!.toISOString() })).status).toBe(403);
      expect((await api(ids.lehrer, "post", `/incident-reports/${id}/submit`)).status).toBe(403);
    });

    it("ungueltige Helferlisten werden abgelehnt", async () => {
      expect((await anlegen(ids.sani, { responders: [1, 2] })).status).toBe(400);
      expect((await anlegen(ids.sani, { responders: Array.from({ length: 31 }, (_, i) => `u${i}`) })).status).toBe(400);
      const ok = await anlegen(ids.sani, { responders: [ids.sani, ids.sani2, ids.sani] });
      expect(ok.status).toBe(201);
      expect((await zeile(ok.body.id))!.responderIdsJson).toEqual([ids.sani, ids.sani2]);
    });
  });

  describe("Einsatztitel", () => {
    it("haengt nur Titel von Einsaetzen der eigenen Schule an", async () => {
      const fremd = await einsatz(true, B);
      const id = randomUUID();
      await db.insert(dbMod.incidentReportsTable).values({
        id, schoolId: A, missionId: fremd, authorId: ids.sani, status: "draft", contentEncrypted: CHIFFRAT, contentKeyVersion: 1,
      });
      const res = await api(ids.sani, "get", `/incident-reports/${id}`);
      expect(res.status).toBe(200);
      expect(res.body.missionTitle).toBeNull();
    });
  });

  describe("Kontoloeschung", () => {
    it("trennt auch die V2-Spalten vom geloeschten Konto", async () => {
      const wegwerf = "b4-wegwerf";
      const jetzt = new Date();
      await db.insert(dbMod.usersTable).values({
        id: wegwerf, schoolId: A, role: "leitung", username: wegwerf, email: `${wegwerf}@test.local`,
        isApproved: true, profileConfirmedAt: jetzt, firstName: "Wera", lastName: "Wegwerf", createdAt: jetzt, updatedAt: jetzt,
      });
      const { createSession } = await import("../lib/sessions");
      sid[wegwerf] = (await createSession(wegwerf)).id;
      rolle[wegwerf] = "leitung";

      const m = await einsatz(null);
      expect((await api(wegwerf, "post", `/missions/${m}/complete`, { firstAidGiven: false, closeReason: "false_alarm" })).status).toBe(200);
      const fertig = await eingereicht();
      expect((await api(wegwerf, "post", `/incident-reports/${fertig}/archive`)).status).toBe(200);
      const entwurf = await anlegen(ids.sani, { documentationRequired: true });
      expect((await api(wegwerf, "post", `/incident-reports/${entwurf.body.id}/discard`, { reason: "doppelt" })).status).toBe(200);

      const loa = randomUUID();
      const exp = randomUUID();
      await db.update(dbMod.usersTable).set({ approvedBy: wegwerf }).where(eq(dbMod.usersTable.id, ids.sani2));
      await db.insert(dbMod.loaTable).values({
        id: loa, schoolId: A, userId: ids.sani, userName: "Test", fromDate: "2026-10-01", toDate: "2026-10-02",
        reason: "krank", status: "approved", reviewedBy: wegwerf,
      });
      await db.insert(dbMod.schoolDekWrapsTable).values({
        id: randomUUID(), schoolId: A, dekVersion: 1, userId: ids.sani2, wrappedDek: CHIFFRAT, grantedBy: wegwerf,
      });
      await db.insert(dbMod.schoolExportsTable).values({
        id: exp, schoolId: A, toAt: jetzt, status: "downloaded", downloadedAt: jetzt, downloadedBy: wegwerf,
      });

      try {
        expect((await api(wegwerf, "post", "/auth/account/delete")).status).toBe(204);

        expect((await db.select().from(dbMod.missionsTable).where(eq(dbMod.missionsTable.id, m)))[0]!.completedBy).toBeNull();
        expect((await zeile(fertig))!.archivedBy).toBe("geloescht");
        const log = (await db.execute(sql`SELECT actor_id FROM report_discard_log WHERE report_id = ${entwurf.body.id}`)).rows;
        expect(log).toEqual([{ actor_id: "geloescht" }]);
        const rest = (await db.execute(sql`
          SELECT (SELECT count(*) FROM users WHERE approved_by = ${wegwerf})
               + (SELECT count(*) FROM loa WHERE reviewed_by = ${wegwerf})
               + (SELECT count(*) FROM school_dek_wraps WHERE granted_by = ${wegwerf})
               + (SELECT count(*) FROM school_exports WHERE downloaded_by = ${wegwerf}) AS n`)).rows;
        expect(Number(rest[0]!.n)).toBe(0);
      } finally {
        await db.delete(dbMod.loaTable).where(eq(dbMod.loaTable.id, loa));
        await db.delete(dbMod.schoolExportsTable).where(eq(dbMod.schoolExportsTable.id, exp));
        await db.delete(dbMod.schoolDekWrapsTable).where(eq(dbMod.schoolDekWrapsTable.schoolId, A));
        await db.update(dbMod.usersTable).set({ approvedBy: null }).where(eq(dbMod.usersTable.id, ids.sani2));
      }
    });

    it("der letzte Eigentuemer kann sein Konto erst nach der Uebertragung loeschen", async () => {
      const eigner = "b4-eigner";
      const jetzt = new Date();
      await db.insert(dbMod.usersTable).values({
        id: eigner, schoolId: B, role: "leitung", isOwner: true, username: eigner, email: `${eigner}@test.local`,
        isApproved: true, profileConfirmedAt: jetzt, firstName: "Eva", lastName: "Eigner", createdAt: jetzt, updatedAt: jetzt,
      });
      const { createSession } = await import("../lib/sessions");
      sid[eigner] = (await createSession(eigner)).id;
      rolle[eigner] = "leitung";

      const abgelehnt = await api(eigner, "post", "/auth/account/delete");
      expect(abgelehnt.status).toBe(409);
      expect(abgelehnt.body.code).toBe("LAST_OWNER");
      // Die Transaktion ist zurueckgerollt: Konto und Sitzung bestehen weiter.
      expect(await db.select().from(dbMod.usersTable).where(eq(dbMod.usersTable.id, eigner))).toHaveLength(1);
      expect((await api(eigner, "get", "/auth/me")).status).toBe(200);

      await db.update(dbMod.usersTable).set({ isOwner: true }).where(eq(dbMod.usersTable.id, ids.leitungB));
      try {
        expect((await api(eigner, "post", "/auth/account/delete")).status).toBe(204);
        expect(await db.select().from(dbMod.usersTable).where(eq(dbMod.usersTable.id, eigner))).toHaveLength(0);
      } finally {
        await db.update(dbMod.usersTable).set({ isOwner: false }).where(eq(dbMod.usersTable.id, ids.leitungB));
      }
    });
  });

  describe("Helferauswahl", () => {
    it("Leitung und Sanitaeter sehen nur Kennung und Namen der eigenen Schule", async () => {
      for (const uid of [ids.leitung, ids.sani]) {
        const res = await api(uid, "get", "/incident-reports/responder-candidates");
        expect(res.status).toBe(200);
        const found = (res.body as { id: string }[]).map((c) => c.id).filter((id) => id.startsWith("b4-"));
        expect(found.sort()).toEqual([ids.leitung, ids.sani, ids.sani2].sort());
        for (const c of res.body) expect(Object.keys(c).sort()).toEqual(["id", "name"]);
      }
      const b = await api(ids.leitungB, "get", "/incident-reports/responder-candidates");
      expect((b.body as { id: string }[]).map((c) => c.id)).toEqual([ids.leitungB]);
    });

    it("Lehrkraft ohne Berichtsrecht bekommt keine Liste", async () => {
      expect((await api(ids.lehrer, "get", "/incident-reports/responder-candidates")).status).toBe(403);
    });

    it("neue Helfer muessen zur Schule gehoeren", async () => {
      expect((await anlegen(ids.sani, { responders: [ids.sani, ids.leitungB] })).status).toBe(400);
      const ok = await anlegen(ids.sani, { responders: [ids.sani, ids.sani2] });
      expect(ok.status).toBe(201);
      expect((await zeile(ok.body.id))!.responderIdsJson).toEqual([ids.sani, ids.sani2]);

      // Gespeicherte Kennungen (z. B. "geloescht" nach Kontoloeschung) bleiben erlaubt.
      await db.update(dbMod.incidentReportsTable).set({ responderIdsJson: [ids.sani, "geloescht"] })
        .where(eq(dbMod.incidentReportsTable.id, ok.body.id));
      const stand = (await zeile(ok.body.id))!.updatedAt!.toISOString();
      const fremd = await api(ids.sani, "put", `/incident-reports/${ok.body.id}`, { responders: [ids.sani, "geloescht", ids.leitungB], updatedAt: stand });
      expect(fremd.status).toBe(400);
      const behalten = await api(ids.sani, "put", `/incident-reports/${ok.body.id}`, { responders: [ids.sani, "geloescht"], updatedAt: stand });
      expect(behalten.status).toBe(200);
    });
  });

  describe("Vitalwerte der Schule", () => {
    it("jedes Mitglied liest die Vorgabe, nur settings.manage aendert sie", async () => {
      const vorgabe = await api(ids.lehrer, "get", "/school-settings/report-vitals");
      expect(vorgabe.body.vitals).toEqual(["pulse", "respRate", "spo2", "bloodPressure", "temperature"]);

      expect((await api(ids.sani, "put", "/school-settings/report-vitals", { vitals: ["pulse"] })).status).toBe(403);
      expect((await api(ids.leitung, "put", "/school-settings/report-vitals", { vitals: ["puls"] })).status).toBe(400);
      const neu = await api(ids.leitung, "put", "/school-settings/report-vitals", { vitals: ["glucose", "pulse", "pulse"] });
      expect(neu.status).toBe(200);
      expect(neu.body.vitals).toEqual(["pulse", "glucose"]);

      expect((await api(ids.sani, "get", "/school-settings/report-vitals")).body.vitals).toEqual(["pulse", "glucose"]);
      expect((await api(ids.leitungB, "get", "/school-settings/report-vitals")).body.vitals)
        .toEqual(["pulse", "respRate", "spo2", "bloodPressure", "temperature"]);
    });
  });
});
