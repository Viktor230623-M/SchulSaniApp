// Migration 0029 auf einer frischen und auf einer befuellten Datenbank (Stand 0028).
import { afterEach, describe, expect, it } from "vitest";
import { INTEGRATION_URL, createScratchDb, type ScratchDb } from "./migrationHarness";

const PATIENT = "TESTPATIENT-0029 synthetisch";
const NOTIZ = "TESTNOTIZ-0029 synthetisch";
const UEBERSETZUNG = '{"en":{"title":"Test"}}';

async function mission(db: ScratchDb, id: string, schoolId: string, status: string, assigned: string | null) {
  await db.query(
    `INSERT INTO missions (id, school_id, title, description, location, status, requested_at, requested_by,
       patient_info, assigned_paramedic_id, notes, translations_json)
     VALUES ($1, $2, 'Einsatz', '', 'Raum 1', $3, '2026-09-01 08:00', 'u-lehrer', $4, $5, $6, $7)`,
    [id, schoolId, status, PATIENT, assigned, status === "completed" ? NOTIZ : null, UEBERSETZUNG],
  );
}

async function log(db: ScratchDb, missionId: string, schoolId: string, action: string, at: string) {
  await db.query(
    `INSERT INTO mission_activity_log (id, school_id, user_id, mission_id, action, created_at)
     VALUES (gen_random_uuid()::text, $1, 'u-sani', $2, $3, $4)`,
    [schoolId, missionId, action, at],
  );
}

describe.skipIf(!INTEGRATION_URL)("Migration 0029 Einsatz V2", () => {
  let db: ScratchDb | undefined;
  afterEach(async () => {
    await db?.drop();
    db = undefined;
  });

  it("laeuft auf einer leeren Datenbank durch und erzwingt den Abschlussgrund", async () => {
    db = await createScratchDb("e0029_frisch");
    await db.migrate();
    const cols = await db.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'missions' ORDER BY column_name`,
    );
    expect(cols.map((c) => c.column_name)).toEqual(expect.arrayContaining([
      "accepted_at", "arrived_at", "completed_at", "completed_by", "documentation_required", "close_reason",
      "patient_info", "notes", "translations_json",
    ]));
    const idx = await db.query<{ indexname: string }>(`SELECT indexname FROM pg_indexes WHERE indexname IN ('missions_school_requested_idx', 'incident_reports_mission_idx')`);
    expect(idx).toHaveLength(2);

    const insert = (reason: string | null, doc: boolean | null) => db!.query(
      `INSERT INTO missions (id, school_id, title, description, location, close_reason, documentation_required)
       VALUES (gen_random_uuid()::text, 's', 't', '', 'l', $1, $2)`, [reason, doc]);
    await insert(null, true);
    await insert("false_alarm", false);
    await expect(insert("false_alarm", true)).rejects.toThrow(/missions_close_reason_check/);
    await expect(insert("unbekannt", false)).rejects.toThrow(/missions_close_reason_check/);
  });

  it("uebernimmt Alt-Einsaetze, ergaenzt Zeitpunkte und laesst Altdaten unveraendert", async () => {
    db = await createScratchDb("e0029_upgrade");
    await db.migrate(28);

    await mission(db, "m-offen", "s1", "pending", null);
    await mission(db, "m-angenommen", "s1", "accepted", "u-sani");
    await mission(db, "m-fertig-bericht", "s1", "completed", "u-sani");
    await mission(db, "m-fertig-ohne", "s1", "completed", "u-sani");
    await mission(db, "m-fremd", "s2", "completed", "u-sani");
    await log(db, "m-angenommen", "s1", "accepted", "2026-09-01 08:02");
    await log(db, "m-fertig-bericht", "s1", "accepted", "2026-09-01 08:03");
    await log(db, "m-fertig-bericht", "s1", "accepted", "2026-09-01 08:09");
    await log(db, "m-fertig-bericht", "s1", "completed", "2026-09-01 08:40");
    // Protokoll- und Berichtszeilen einer anderen Schule mit derselben Einsatz-ID duerfen nichts setzen.
    await log(db, "m-fremd", "s1", "accepted", "2026-09-01 07:00");
    await db.query(`INSERT INTO incident_reports (id, school_id, mission_id, author_id, status) VALUES ('r1', 's1', 'm-fertig-bericht', 'u-sani', 'submitted')`);
    await db.query(`INSERT INTO incident_reports (id, school_id, mission_id, author_id, status) VALUES ('r2', 's1', 'm-fremd', 'u-sani', 'submitted')`);

    await db.migrate();

    const rows = await db.query<Record<string, unknown>>(
      `SELECT id, status, patient_info, notes, translations_json, assigned_paramedic_id,
              to_char(accepted_at, 'HH24:MI') AS accepted, to_char(completed_at, 'HH24:MI') AS completed,
              arrived_at, completed_by, documentation_required, close_reason
       FROM missions ORDER BY id`,
    );
    const byId = Object.fromEntries(rows.map((r) => [r["id"], r]));

    for (const r of rows) {
      expect(r["patient_info"]).toBe(PATIENT);
      expect(r["translations_json"]).toBe(UEBERSETZUNG);
      expect(r["arrived_at"]).toBeNull();
      expect(r["completed_by"]).toBeNull();
      expect(r["close_reason"]).toBeNull();
    }
    expect(byId["m-fertig-bericht"]!["notes"]).toBe(NOTIZ);
    expect(byId["m-fertig-ohne"]!["notes"]).toBe(NOTIZ);

    expect(byId["m-offen"]).toMatchObject({ status: "pending", accepted: null, completed: null, documentation_required: null });
    expect(byId["m-angenommen"]).toMatchObject({ accepted: "08:02", completed: null, documentation_required: null });
    expect(byId["m-fertig-bericht"]).toMatchObject({ accepted: "08:03", completed: "08:40", documentation_required: true });
    expect(byId["m-fertig-ohne"]).toMatchObject({ accepted: null, completed: null, documentation_required: null });
    expect(byId["m-fremd"]).toMatchObject({ accepted: null, documentation_required: null });
  });
});
