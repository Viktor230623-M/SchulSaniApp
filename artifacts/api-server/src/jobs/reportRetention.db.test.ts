import { describe, expect, it, beforeAll, afterAll, beforeEach } from "vitest";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { sql } from "drizzle-orm";

const hier = dirname(fileURLToPath(import.meta.url));
const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";

// Entscheidung D1: Die 30-Tage-Regel trifft nur Entwuerfe ohne Ereignisbezug.
// Wie in missionJobs.db.test.ts liegen die Zeilen weit in der Vergangenheit,
// damit der schulweite Lauf keine Daten paralleler Testdateien beruehrt.
describe.skipIf(!DB_URL)("Aufbewahrung von Berichten", () => {
  let db: typeof import("@workspace/db").db;
  let runRetention: typeof import("./retention").runRetention;

  async function leeren() {
    await db.execute(sql`
      DELETE FROM report_discard_log WHERE school_id IN ('b4-ret', 'b4-ret-b');
      DELETE FROM incident_reports WHERE school_id IN ('b4-ret', 'b4-ret-b');
      DELETE FROM missions WHERE school_id IN ('b4-ret', 'b4-ret-b');
    `);
  }

  async function bericht(id: string, status: string, doc: boolean, createdAt: string, updatedAt: string, missionId: string | null = null) {
    await db.execute(sql`
      INSERT INTO incident_reports (id, school_id, mission_id, author_id, status, documentation_required, created_at, updated_at)
      VALUES (${id}, 'b4-ret', ${missionId}, 'x', ${status}, ${doc}, ${createdAt}::timestamp, ${updatedAt}::timestamp)
    `);
  }

  beforeAll(async () => {
    process.env["DATABASE_URL"] = DB_URL;
    process.env["AUTH_PROVIDERS_PATH"] = resolve(hier, "../routes/fixtures/auth-providers.oidc-only.json");
    db = (await import("@workspace/db")).db;
    runRetention = (await import("./retention")).runRetention;
  });
  beforeEach(leeren);
  afterAll(leeren);

  it("loescht nur verlassene Entwuerfe nach 30 Tagen; Dokumentation folgt der Berichtsfrist", async () => {
    // now = 2001-06-01: Entwurfsfrist 2001-05-02, Berichtsfrist Ende 1995, Protokolle 2000-06-01.
    await db.execute(sql`
      INSERT INTO missions (id, school_id, title, description, location, status, requested_at, documentation_required) VALUES
        ('b4-m-hilfe', 'b4-ret', 't', '', 'l', 'completed', '1999-01-01', true),
        ('b4-m-fremd', 'b4-ret-b', 't', '', 'l', 'completed', '1999-01-01', true)
    `);
    await bericht("b4-r-verlassen", "draft", false, "2001-01-01", "2001-01-01");
    await bericht("b4-r-jung", "draft", false, "2001-05-20", "2001-05-20");
    await bericht("b4-r-geschuetzt", "draft", true, "1999-01-01", "2000-01-01");
    await bericht("b4-r-am-einsatz", "draft", false, "1999-01-01", "2000-01-01", "b4-m-hilfe");
    await bericht("b4-r-fremder-einsatz", "draft", false, "1999-01-01", "2000-01-01", "b4-m-fremd");
    await bericht("b4-r-geschuetzt-uralt", "draft", true, "1994-01-01", "1994-01-01");
    await bericht("b4-r-fertig", "submitted", true, "1999-01-01", "1999-01-01");
    await bericht("b4-r-fertig-uralt", "submitted", true, "1994-01-01", "1994-01-01");
    await db.execute(sql`
      INSERT INTO report_discard_log (id, school_id, report_id, actor_id, reason, created_at) VALUES
        (gen_random_uuid(), 'b4-ret', 'alt', 'x', 'r', '2000-01-01'), (gen_random_uuid(), 'b4-ret', 'neu', 'x', 'r', '2001-01-01')
    `);

    await runRetention(new Date("2001-06-01T12:00:00Z"));

    const reste = (await db.execute(sql`SELECT id FROM incident_reports WHERE school_id = 'b4-ret' ORDER BY id`)).rows.map((r) => r["id"]);
    expect(reste).toEqual(["b4-r-am-einsatz", "b4-r-fertig", "b4-r-geschuetzt", "b4-r-jung"]);
    const log = (await db.execute(sql`SELECT report_id FROM report_discard_log WHERE school_id = 'b4-ret'`)).rows.map((r) => r["report_id"]);
    expect(log).toEqual(["neu"]);
  });
});
