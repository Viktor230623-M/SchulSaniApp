// Migration 0030 auf einer frischen und auf einer befuellten Datenbank (Stand 0029).
import { afterEach, describe, expect, it } from "vitest";
import { INTEGRATION_URL, createScratchDb, type ScratchDb } from "./migrationHarness";

const CHIFFRAT = "Y2lwaGVyLTAwMzA=";

describe.skipIf(!INTEGRATION_URL)("Migration 0030 Bericht V2", () => {
  let db: ScratchDb | undefined;
  afterEach(async () => {
    await db?.drop();
    db = undefined;
  });

  it("laeuft auf einer leeren Datenbank durch und erzwingt die Berichtsregeln", async () => {
    db = await createScratchDb("b0030_frisch");
    await db.migrate();
    const insert = (status: string, doc: boolean, archived: boolean) => db!.query(
      `INSERT INTO incident_reports (id, school_id, author_id, status, documentation_required, archived_at)
       VALUES (gen_random_uuid()::text, 's', 'a', $1, $2, $3)`, [status, doc, archived ? new Date() : null]);
    await insert("draft", false, false);
    await insert("submitted", true, true);
    await expect(insert("submitted", false, false)).rejects.toThrow(/incident_reports_record_check/);
    await expect(insert("draft", true, true)).rejects.toThrow(/incident_reports_archive_check/);

    await db.query(`INSERT INTO school_settings (school_id) VALUES ('s')`);
    const [row] = await db.query<{ report_vitals: string[] }>(`SELECT report_vitals FROM school_settings`);
    expect(row!.report_vitals).toEqual(["pulse", "respRate", "spo2", "bloodPressure", "temperature"]);
  });

  it("schuetzt alle vorhandenen Berichte und laesst Inhalte unveraendert", async () => {
    db = await createScratchDb("b0030_upgrade");
    await db.migrate(29);
    await db.query(
      `INSERT INTO incident_reports (id, school_id, mission_id, author_id, status, location, content_encrypted, content_key_version, updated_at)
       VALUES ('r-entwurf', 's1', NULL, 'a', 'draft', 'Hof', $1, 1, '2026-09-30'),
              ('r-fertig', 's1', 'm1', 'a', 'submitted', NULL, $1, 1, '2026-09-01')`,
      [CHIFFRAT],
    );
    await db.query(`INSERT INTO school_settings (school_id, export_interval) VALUES ('s1', 'annual')`);

    await db.migrate();

    const rows = await db.query<Record<string, unknown>>(
      `SELECT id, status, location, content_encrypted, documentation_required, documentation_required_at IS NOT NULL AS seit,
              archived_at, to_char(updated_at, 'YYYY-MM-DD') AS geaendert
       FROM incident_reports ORDER BY id`,
    );
    expect(rows).toEqual([
      { id: "r-entwurf", status: "draft", location: "Hof", content_encrypted: CHIFFRAT, documentation_required: true, seit: true, archived_at: null, geaendert: "2026-09-30" },
      { id: "r-fertig", status: "submitted", location: null, content_encrypted: CHIFFRAT, documentation_required: true, seit: true, archived_at: null, geaendert: "2026-09-01" },
    ]);
    const [settings] = await db.query<{ export_interval: string; report_vitals: string[] }>(`SELECT export_interval, report_vitals FROM school_settings`);
    expect(settings).toEqual({ export_interval: "annual", report_vitals: ["pulse", "respRate", "spo2", "bloodPressure", "temperature"] });
  });
});
