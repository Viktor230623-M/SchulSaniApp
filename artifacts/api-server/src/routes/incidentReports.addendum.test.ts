import { describe, expect, it, beforeAll, beforeEach, afterAll } from "vitest";
import request from "../testing/request";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { and, eq, sql } from "drizzle-orm";

const hier = dirname(fileURLToPath(import.meta.url));

// Aussagekraeftig nur gegen eine echte Datenbank. CI setzt die Variable und
// spielt vorher die Migrationen ein; lokal (vitest.config.ts zeigt auf einen
// nicht erreichbaren Port) wird der Lauf uebersprungen.
const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";

// Chiffrat des eingereichten Protokolls. Nach einem Nachtrag muss es Byte fuer
// Byte unveraendert in der Zeile stehen -- ein Nachtrag darf ein eingereichtes
// Protokoll nicht ueberschreiben.
const PROTOKOLL_CHIFFRAT = "UHJvdG9rb2xsLUNoaWZmcmF0LXVudmVyYWVuZGVydA==";
const NACHTRAG_CHIFFRAT = "TmFjaHRyYWctQ2hpZmZyYXQtZWlnZW5lLVplaWxl";
const ZWEITES_NACHTRAG_CHIFFRAT = "WndlaXRlci1OYWNodHJhZy1DaGlmZnJhdA==";

describe.skipIf(!DB_URL)("Nachtraege am Einsatzprotokoll", () => {
  let app: import("express").Express;
  let dbMod: typeof import("@workspace/db");
  let db: typeof import("@workspace/db").db;
  let signToken: (payload: { userId: string; role: string; passwordVersion: number; sid: string }) => string;
  let createSession: typeof import("../lib/sessions").createSession;
  const sessionIdByUser: Record<string, string> = {};

  const ids = {
    schuleA: "s1-schule-a",
    schuleB: "s1-schule-b",
    autorA: "s1-a-autor",
    fremdA: "s1-a-fremd",
    adminA: "s1-a-admin",
    adminB: "s1-b-admin",
    protokollA: "s1-protokoll-a",
    protokollB: "s1-protokoll-b",
  };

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
    app = (await import("../app")).default;

    // Nur die eigenen Zeilen raeumen -- die Dateien laufen parallel in
    // getrennten Workern gegen dieselbe Datenbank, ein TRUNCATE wuerde die
    // Daten der anderen Integrationstest-Dateien wegwerfen.
    await aufraeumen();

    const jetzt = new Date();
    const { seedV2Roles } = await import("../lib/permissionMatrix.fixture");
    await seedV2Roles(dbMod, ids.schuleA, "s1");
    await seedV2Roles(dbMod, ids.schuleB, "s1");
    await db.insert(dbMod.usersTable).values([
      {
        id: ids.autorA, schoolId: ids.schuleA, role: "sanitaeter", username: "s1-a-autor",
        email: "s1-a-autor@test.local", isApproved: true, profileConfirmedAt: jetzt,
        firstName: "Ayse", lastName: "Autorin", createdAt: jetzt, updatedAt: jetzt,
      },
      {
        id: ids.fremdA, schoolId: ids.schuleA, role: "sanitaeter", username: "s1-a-fremd",
        email: "s1-a-fremd@test.local", isApproved: true, profileConfirmedAt: jetzt,
        firstName: "Frank", lastName: "Fremd", createdAt: jetzt, updatedAt: jetzt,
      },
      {
        id: ids.adminA, schoolId: ids.schuleA, role: "admin", username: "s1-a-admin",
        email: "s1-a-admin@test.local", isApproved: true, profileConfirmedAt: jetzt,
        firstName: "Anna", lastName: "Admin", createdAt: jetzt, updatedAt: jetzt,
      },
      {
        id: ids.adminB, schoolId: ids.schuleB, role: "admin", username: "s1-b-admin",
        email: "s1-b-admin@test.local", isApproved: true, profileConfirmedAt: jetzt,
        firstName: "Bernd", lastName: "Betreiber", createdAt: jetzt, updatedAt: jetzt,
      },
    ]);

    // requireAuth verlangt eine echte, unwiderrufene sessions-Zeile hinter
    // dem sid-Claim -- je Nutzer eine anlegen und die ID fuer token() vorhalten.
    for (const uid of [ids.autorA, ids.fremdA, ids.adminA, ids.adminB]) {
      sessionIdByUser[uid] = (await createSession(uid)).id;
    }

    // Schluesselversionen, gegen die contentKeyVersion geprueft wird. Version 2
    // bei Schule A steht fuer eine gueltige aeltere Version (Rotation), Schule
    // B bekommt nur Version 1 -- damit laesst sich "existiert nur bei der
    // anderen Schule" testen.
    await db.insert(dbMod.schoolDeksTable).values([
      { schoolId: ids.schuleA, version: 1 },
      { schoolId: ids.schuleA, version: 2 },
      { schoolId: ids.schuleB, version: 1 },
    ]);
  });

  afterAll(async () => {
    await aufraeumen();
  });

  // Jeder Test startet mit frisch eingereichten Protokollen, damit die
  // Reihenfolge der Tests keine Rolle spielt.
  beforeEach(async () => {
    await exportzeilenLoeschen();
    await nachtraegeUndProtokolleLoeschen();
    const jetzt = new Date();
    await db.insert(dbMod.incidentReportsTable).values([
      {
        id: ids.protokollA, schoolId: ids.schuleA, authorId: ids.autorA, status: "submitted", documentationRequired: true,
        responderIdsJson: [ids.autorA], contentEncrypted: PROTOKOLL_CHIFFRAT, contentKeyVersion: 1,
        createdAt: jetzt, updatedAt: jetzt, submittedAt: jetzt,
      },
      {
        id: ids.protokollB, schoolId: ids.schuleB, authorId: ids.adminB, status: "submitted", documentationRequired: true,
        responderIdsJson: [ids.adminB], contentEncrypted: PROTOKOLL_CHIFFRAT, contentKeyVersion: 1,
        createdAt: jetzt, updatedAt: jetzt, submittedAt: jetzt,
      },
    ]);
  });

  // Loescht nur die Daten dieser Datei (Praefix s1-), damit parallel laufende
  // Integrationstest-Dateien ungestoert bleiben.
  async function aufraeumen() {
    await nachtraegeUndProtokolleLoeschen();
    await db.execute(sql`
      DELETE FROM report_access_log WHERE school_id IN ('s1-schule-a', 's1-schule-b');
      DELETE FROM school_exports WHERE school_id IN ('s1-schule-a', 's1-schule-b');
      DELETE FROM school_settings WHERE school_id IN ('s1-schule-a', 's1-schule-b');
      DELETE FROM school_deks WHERE school_id IN ('s1-schule-a', 's1-schule-b');
      DELETE FROM roles WHERE school_id IN ('s1-schule-a', 's1-schule-b');
      DELETE FROM sessions WHERE user_id LIKE 's1-%';
      DELETE FROM user_identities WHERE user_id LIKE 's1-%';
      DELETE FROM users WHERE id LIKE 's1-%';
    `);
  }

  async function exportzeilenLoeschen() {
    await db.execute(sql`
      DELETE FROM school_exports WHERE school_id IN ('s1-schule-a', 's1-schule-b');
      DELETE FROM school_settings WHERE school_id IN ('s1-schule-a', 's1-schule-b');
    `);
  }

  async function nachtraegeUndProtokolleLoeschen() {
    // to_regclass statt DROP-freiem DELETE: vor der Migration existiert die
    // Tabelle nicht, das Aufraeumen darf daran nicht scheitern.
    await db.execute(sql`
      DO $$ BEGIN
        IF to_regclass('public.incident_addenda') IS NOT NULL THEN
          DELETE FROM incident_addenda WHERE report_id LIKE 's1-%';
        END IF;
      END $$;
    `);
    await db.execute(sql`DELETE FROM incident_reports WHERE id LIKE 's1-%'`);
  }

  function token(userId: string, role: string): string {
    return signToken({ userId, role, passwordVersion: 0, sid: sessionIdByUser[userId]! });
  }

  async function protokollZeile(id: string) {
    const [zeile] = await db
      .select({
        contentEncrypted: dbMod.incidentReportsTable.contentEncrypted,
        contentKeyVersion: dbMod.incidentReportsTable.contentKeyVersion,
        status: dbMod.incidentReportsTable.status,
      })
      .from(dbMod.incidentReportsTable)
      .where(eq(dbMod.incidentReportsTable.id, id));
    return zeile;
  }

  async function protokollStand(id: string) {
    const [zeile] = await db
      .select({ updatedAt: dbMod.incidentReportsTable.updatedAt })
      .from(dbMod.incidentReportsTable)
      .where(and(
        eq(dbMod.incidentReportsTable.id, id),
        eq(dbMod.incidentReportsTable.schoolId, ids.schuleA),
      ));
    return zeile;
  }

  interface NachtragZeile {
    id: string;
    report_id: string;
    author_id: string;
    content_encrypted: string;
    content_key_version: number;
    created_at: Date;
  }

  // Bewusst rohes SQL: geprueft wird, was wirklich in der Tabelle steht.
  async function nachtragZeilen(reportId: string): Promise<NachtragZeile[]> {
    const ergebnis = await db.execute(sql`
      SELECT id, report_id, author_id, content_encrypted, content_key_version, created_at
      FROM incident_addenda WHERE report_id = ${reportId} ORDER BY created_at ASC
    `);
    return ergebnis.rows as unknown as NachtragZeile[];
  }

  it("laesst das Chiffrat eines eingereichten Protokolls unveraendert", async () => {
    // Mit updatedAt, also genau der Rumpf, den der bestehende Client schickt:
    // der Nachtrag darf das Protokoll trotzdem nicht ueberschreiben.
    const res = await request(app)
      .post(`/api/incident-reports/${ids.protokollA}/addendum`)
      .set("Authorization", `Bearer ${token(ids.autorA, "sanitaeter")}`)
      .send({
        contentEncrypted: NACHTRAG_CHIFFRAT,
        contentKeyVersion: 1,
        updatedAt: (await protokollStand(ids.protokollA))?.updatedAt?.toISOString(),
      });
    expect(res.status).toBe(200);

    const zeile = await protokollZeile(ids.protokollA);
    expect(zeile?.contentEncrypted).toBe(PROTOKOLL_CHIFFRAT);
    expect(zeile?.contentKeyVersion).toBe(1);
    expect(zeile?.status).toBe("submitted");
  });

  it("legt den Nachtrag als eigene Zeile mit dem angemeldeten Autor an", async () => {
    const vorher = new Date();
    const res = await request(app)
      .post(`/api/incident-reports/${ids.protokollA}/addendum`)
      .set("Authorization", `Bearer ${token(ids.autorA, "sanitaeter")}`)
      .send({ contentEncrypted: NACHTRAG_CHIFFRAT, contentKeyVersion: 1 });
    expect(res.status).toBe(200);

    const zeilen = await nachtragZeilen(ids.protokollA);
    expect(zeilen).toHaveLength(1);
    expect(zeilen[0]?.author_id).toBe(ids.autorA);
    expect(zeilen[0]?.report_id).toBe(ids.protokollA);
    expect(zeilen[0]?.content_encrypted).toBe(NACHTRAG_CHIFFRAT);
    expect(zeilen[0]?.content_key_version).toBe(1);
    expect(new Date(zeilen[0]!.created_at).getTime()).toBeGreaterThanOrEqual(vorher.getTime() - 1000);
  });

  it("uebernimmt authorId und createdAt nicht aus dem Request", async () => {
    const gefaelschtesDatum = "2000-01-01T00:00:00.000Z";
    const vorher = new Date();
    const res = await request(app)
      .post(`/api/incident-reports/${ids.protokollA}/addendum`)
      .set("Authorization", `Bearer ${token(ids.autorA, "sanitaeter")}`)
      .send({
        contentEncrypted: NACHTRAG_CHIFFRAT,
        contentKeyVersion: 1,
        authorId: ids.adminB,
        createdAt: gefaelschtesDatum,
        reportId: ids.protokollB,
        id: "s1-untergeschobene-id",
      });
    expect(res.status).toBe(200);

    const zeilen = await nachtragZeilen(ids.protokollA);
    expect(zeilen).toHaveLength(1);
    expect(zeilen[0]?.id).not.toBe("s1-untergeschobene-id");
    expect(zeilen[0]?.author_id).toBe(ids.autorA);
    expect(zeilen[0]?.author_id).not.toBe(ids.adminB);
    expect(new Date(zeilen[0]!.created_at).getTime()).toBeGreaterThanOrEqual(vorher.getTime() - 1000);
    expect(new Date(zeilen[0]!.created_at).getTime()).not.toBe(new Date(gefaelschtesDatum).getTime());
    // Der Fremdschluessel bleibt am adressierten Protokoll haengen.
    expect(zeilen[0]?.report_id).toBe(ids.protokollA);
    expect(zeilen[0]?.report_id).not.toBe(ids.protokollB);
    expect(await nachtragZeilen(ids.protokollB)).toHaveLength(0);
  });

  it("weist eine nicht existierende Schluesselversion mit 400 ab", async () => {
    const res = await request(app)
      .post(`/api/incident-reports/${ids.protokollA}/addendum`)
      .set("Authorization", `Bearer ${token(ids.autorA, "sanitaeter")}`)
      .send({ contentEncrypted: NACHTRAG_CHIFFRAT, contentKeyVersion: 999 });
    expect(res.status).toBe(400);

    expect(await nachtragZeilen(ids.protokollA)).toHaveLength(0);
  });

  it("weist eine Schluesselversion ab, die nur bei einer anderen Schule existiert", async () => {
    // Version 2 existiert nur bei Schule A -- Protokoll B gehoert zu Schule B.
    const res = await request(app)
      .post(`/api/incident-reports/${ids.protokollB}/addendum`)
      .set("Authorization", `Bearer ${token(ids.adminB, "admin")}`)
      .send({ contentEncrypted: NACHTRAG_CHIFFRAT, contentKeyVersion: 2 });
    expect(res.status).toBe(400);

    expect(await nachtragZeilen(ids.protokollB)).toHaveLength(0);
  });

  it("akzeptiert eine gueltige, aeltere Schluesselversion derselben Schule", async () => {
    const res = await request(app)
      .post(`/api/incident-reports/${ids.protokollA}/addendum`)
      .set("Authorization", `Bearer ${token(ids.autorA, "sanitaeter")}`)
      .send({ contentEncrypted: NACHTRAG_CHIFFRAT, contentKeyVersion: 2 });
    expect(res.status).toBe(200);

    const zeilen = await nachtragZeilen(ids.protokollA);
    expect(zeilen).toHaveLength(1);
    expect(zeilen[0]?.content_key_version).toBe(2);
  });

  it("weist einen Nachtrag ab, sobald die Obergrenze je Protokoll erreicht ist", async () => {
    const jetzt = new Date();
    const bestehende = Array.from({ length: 50 }, (_, i) => ({
      id: randomUUID(),
      reportId: ids.protokollA,
      authorId: ids.autorA,
      contentEncrypted: NACHTRAG_CHIFFRAT,
      contentKeyVersion: 1,
      createdAt: new Date(jetzt.getTime() + i * 1000),
    }));
    await db.insert(dbMod.incidentAddendaTable).values(bestehende);

    const res = await request(app)
      .post(`/api/incident-reports/${ids.protokollA}/addendum`)
      .set("Authorization", `Bearer ${token(ids.autorA, "sanitaeter")}`)
      .send({ contentEncrypted: ZWEITES_NACHTRAG_CHIFFRAT, contentKeyVersion: 1 });
    expect(res.status).toBe(409);

    const zeilen = await nachtragZeilen(ids.protokollA);
    expect(zeilen).toHaveLength(50);
    expect(zeilen.some((z) => z.content_encrypted === ZWEITES_NACHTRAG_CHIFFRAT)).toBe(false);
  });

  it("weist einen Nachtrag auf einen Entwurf mit 409 ab", async () => {
    const entwurf = "s1-protokoll-entwurf";
    const jetzt = new Date();
    await db.insert(dbMod.incidentReportsTable).values({
      id: entwurf, schoolId: ids.schuleA, authorId: ids.autorA, status: "draft",
      responderIdsJson: [ids.autorA], contentEncrypted: PROTOKOLL_CHIFFRAT, contentKeyVersion: 1,
      createdAt: jetzt, updatedAt: jetzt, submittedAt: null,
    });

    const res = await request(app)
      .post(`/api/incident-reports/${entwurf}/addendum`)
      .set("Authorization", `Bearer ${token(ids.autorA, "sanitaeter")}`)
      .send({ contentEncrypted: NACHTRAG_CHIFFRAT, contentKeyVersion: 1 });
    expect(res.status).toBe(409);

    expect(await nachtragZeilen(entwurf)).toHaveLength(0);
  });

  it("weist einen Aufrufer ohne Leserecht mit 403 ab", async () => {
    const res = await request(app)
      .post(`/api/incident-reports/${ids.protokollA}/addendum`)
      .set("Authorization", `Bearer ${token(ids.fremdA, "sanitaeter")}`)
      .send({ contentEncrypted: NACHTRAG_CHIFFRAT, contentKeyVersion: 1 });
    expect(res.status).toBe(403);

    expect(await nachtragZeilen(ids.protokollA)).toHaveLength(0);
    expect((await protokollZeile(ids.protokollA))?.contentEncrypted).toBe(PROTOKOLL_CHIFFRAT);
  });

  it("weist ein Protokoll einer fremden Schule mit 404 ab", async () => {
    const res = await request(app)
      .post(`/api/incident-reports/${ids.protokollB}/addendum`)
      .set("Authorization", `Bearer ${token(ids.adminA, "admin")}`)
      .send({ contentEncrypted: NACHTRAG_CHIFFRAT, contentKeyVersion: 1 });
    expect(res.status).toBe(404);

    expect(await nachtragZeilen(ids.protokollB)).toHaveLength(0);
    expect((await protokollZeile(ids.protokollB))?.contentEncrypted).toBe(PROTOKOLL_CHIFFRAT);
  });

  it("liefert die Nachtraege als Chiffrat-Liste nach createdAt sortiert", async () => {
    await request(app)
      .post(`/api/incident-reports/${ids.protokollA}/addendum`)
      .set("Authorization", `Bearer ${token(ids.autorA, "sanitaeter")}`)
      .send({ contentEncrypted: NACHTRAG_CHIFFRAT, contentKeyVersion: 1 })
      .expect(200);
    await request(app)
      .post(`/api/incident-reports/${ids.protokollA}/addendum`)
      .set("Authorization", `Bearer ${token(ids.adminA, "admin")}`)
      .send({ contentEncrypted: ZWEITES_NACHTRAG_CHIFFRAT, contentKeyVersion: 1 })
      .expect(200);

    const res = await request(app)
      .get(`/api/incident-reports/${ids.protokollA}`)
      .set("Authorization", `Bearer ${token(ids.autorA, "sanitaeter")}`);
    expect(res.status).toBe(200);
    expect(res.body.contentEncrypted).toBe(PROTOKOLL_CHIFFRAT);

    const nachtraege = res.body.addenda as {
      id: string; authorId: string; contentEncrypted: string; contentKeyVersion: number; createdAt: string;
    }[];
    expect(nachtraege).toHaveLength(2);
    expect(nachtraege.map((n) => n.contentEncrypted)).toEqual([NACHTRAG_CHIFFRAT, ZWEITES_NACHTRAG_CHIFFRAT]);
    expect(nachtraege.map((n) => n.authorId)).toEqual([ids.autorA, ids.adminA]);
    const zeiten = nachtraege.map((n) => new Date(n.createdAt).getTime());
    expect(zeiten[0]).toBeLessThanOrEqual(zeiten[1]!);
    // Kein Klartext im Nachtrag: der Server kennt nur das Chiffrat.
    expect(Object.keys(nachtraege[0]!)).not.toContain("text");
  });

  it("laesst das eingereichte Protokoll auch ueber die Bearbeitungsroute unveraendert", async () => {
    const vorhanden = await protokollStand(ids.protokollA);

    const res = await request(app)
      .put(`/api/incident-reports/${ids.protokollA}`)
      .set("Authorization", `Bearer ${token(ids.autorA, "sanitaeter")}`)
      .send({ contentEncrypted: NACHTRAG_CHIFFRAT, contentKeyVersion: 1, updatedAt: vorhanden?.updatedAt?.toISOString() });
    expect(res.status).toBe(400);

    expect((await protokollZeile(ids.protokollA))?.contentEncrypted).toBe(PROTOKOLL_CHIFFRAT);
  });

  // Der bestaetigte Export loescht die Protokolle und mit ihnen (Fremdschluessel
  // ON DELETE CASCADE) die Nachtraege. Was das Buendel nicht enthaelt, ist danach
  // unwiederbringlich weg -- deshalb muessen die Nachtraege darin liegen.
  describe("Export", () => {
    async function nachtragAnlegen(reportId: string, autor: string, rolle: string, chiffrat: string) {
      await request(app)
        .post(`/api/incident-reports/${reportId}/addendum`)
        .set("Authorization", `Bearer ${token(autor, rolle)}`)
        .send({ contentEncrypted: chiffrat, contentKeyVersion: 1 })
        .expect(200);
    }

    async function exportAnlegen(): Promise<string> {
      const res = await request(app)
        .post("/api/exports")
        .set("Authorization", `Bearer ${token(ids.adminA, "admin")}`);
      expect(res.status).toBe(201);
      return res.body.id as string;
    }

    interface BuendelProtokoll {
      id: string;
      contentEncrypted: string;
      addenda: { id: string; reportId: string; authorId: string; contentEncrypted: string; contentKeyVersion: number; createdAt: string }[];
    }

    it("nimmt die Nachtraege ins Buendel auf, bevor die Bestaetigung sie loescht", async () => {
      await nachtragAnlegen(ids.protokollA, ids.autorA, "sanitaeter", NACHTRAG_CHIFFRAT);
      await nachtragAnlegen(ids.protokollA, ids.adminA, "admin", ZWEITES_NACHTRAG_CHIFFRAT);

      const exportId = await exportAnlegen();
      const buendel = await request(app)
        .get(`/api/exports/${exportId}/bundle`)
        .set("Authorization", `Bearer ${token(ids.adminA, "admin")}`);
      expect(buendel.status).toBe(200);

      const protokoll = (buendel.body.reports as BuendelProtokoll[]).find((r) => r.id === ids.protokollA);
      expect(protokoll?.contentEncrypted).toBe(PROTOKOLL_CHIFFRAT);
      expect(protokoll?.addenda).toHaveLength(2);
      expect(protokoll?.addenda.map((n) => n.contentEncrypted)).toEqual([NACHTRAG_CHIFFRAT, ZWEITES_NACHTRAG_CHIFFRAT]);
      expect(protokoll?.addenda.map((n) => n.authorId)).toEqual([ids.autorA, ids.adminA]);
      // Ein reiner Abruf loescht noch nichts.
      expect(await nachtragZeilen(ids.protokollA)).toHaveLength(2);

      const bestaetigt = await request(app)
        .post(`/api/exports/${exportId}/confirm`)
        .set("Authorization", `Bearer ${token(ids.adminA, "admin")}`)
        .send({ receipt: buendel.body.confirmationReceipt });
      expect(bestaetigt.status).toBe(200);
      expect(await protokollZeile(ids.protokollA)).toBeUndefined();
      expect(await nachtragZeilen(ids.protokollA)).toHaveLength(0);
    });

    it("ordnet jedem Protokoll nur seine eigenen Nachtraege zu", async () => {
      const zweitesProtokoll = "s1-protokoll-a2";
      const jetzt = new Date();
      await db.insert(dbMod.incidentReportsTable).values({
        id: zweitesProtokoll, schoolId: ids.schuleA, authorId: ids.autorA, status: "submitted", documentationRequired: true,
        responderIdsJson: [ids.autorA], contentEncrypted: PROTOKOLL_CHIFFRAT, contentKeyVersion: 1,
        createdAt: jetzt, updatedAt: jetzt, submittedAt: jetzt,
      });
      await nachtragAnlegen(ids.protokollA, ids.autorA, "sanitaeter", NACHTRAG_CHIFFRAT);
      // Schule B bleibt aussen vor: ihr Nachtrag darf im Buendel nicht auftauchen.
      await nachtragAnlegen(ids.protokollB, ids.adminB, "admin", ZWEITES_NACHTRAG_CHIFFRAT);

      const exportId = await exportAnlegen();
      const buendel = await request(app)
        .get(`/api/exports/${exportId}/bundle`)
        .set("Authorization", `Bearer ${token(ids.adminA, "admin")}`);
      expect(buendel.status).toBe(200);

      const protokolle = buendel.body.reports as BuendelProtokoll[];
      expect(protokolle.map((r) => r.id).sort()).toEqual([ids.protokollA, zweitesProtokoll].sort());
      expect(protokolle.find((r) => r.id === ids.protokollA)?.addenda).toHaveLength(1);
      // Ohne Nachtrag steht eine leere Liste, kein fehlendes Feld.
      expect(protokolle.find((r) => r.id === zweitesProtokoll)?.addenda).toEqual([]);
      expect(protokolle.every((r) => r.addenda.every((n) => n.contentEncrypted !== ZWEITES_NACHTRAG_CHIFFRAT))).toBe(true);
    });
  });

  // Eigener, wegwerfbarer Nutzer: die Kontoloeschung anonymisiert echte
  // Zeilen, andere Tests duerfen davon nichts mitbekommen.
  describe("Kontoloeschung", () => {
    const wegwerfNutzer = "s1-a-wegwerf";

    afterAll(async () => {
      await db.execute(sql`DELETE FROM users WHERE id = ${wegwerfNutzer}`);
    });

    it("anonymisiert den Autor eines Nachtrags, das Chiffrat bleibt stehen", async () => {
      const jetzt = new Date();
      await db.insert(dbMod.usersTable).values({
        id: wegwerfNutzer, schoolId: ids.schuleA, role: "admin", username: "s1-a-wegwerf",
        email: "s1-a-wegwerf@test.local", isApproved: true, profileConfirmedAt: jetzt,
        firstName: "Wera", lastName: "Wegwerf", createdAt: jetzt, updatedAt: jetzt,
      });
      const sid = (await createSession(wegwerfNutzer)).id;
      const authToken = signToken({ userId: wegwerfNutzer, role: "admin", passwordVersion: 0, sid });

      await request(app)
        .post(`/api/incident-reports/${ids.protokollA}/addendum`)
        .set("Authorization", `Bearer ${authToken}`)
        .send({ contentEncrypted: NACHTRAG_CHIFFRAT, contentKeyVersion: 1 })
        .expect(200);

      const geloescht = await request(app)
        .post("/api/auth/account/delete")
        .set("Authorization", `Bearer ${authToken}`)
        .send({});
      expect(geloescht.status).toBe(204);

      const zeilen = await nachtragZeilen(ids.protokollA);
      const nachtrag = zeilen.find((z) => z.content_encrypted === NACHTRAG_CHIFFRAT);
      expect(nachtrag?.author_id).toBe("geloescht");
      expect(nachtrag?.content_encrypted).toBe(NACHTRAG_CHIFFRAT);
    });
  });
});
