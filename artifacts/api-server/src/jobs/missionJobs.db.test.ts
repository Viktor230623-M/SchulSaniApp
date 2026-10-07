import { describe, expect, it, beforeAll, afterAll, beforeEach } from "vitest";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { sql } from "drizzle-orm";

const hier = dirname(fileURLToPath(import.meta.url));
const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";

// Beide Jobs laufen ueber alle Schulen. Die Testzeilen liegen deshalb weit in
// der Vergangenheit und die Jobs bekommen ein passendes `now`: so trifft kein
// Lauf die Zeilen parallel laufender Testdateien. Die Archiv-Zeilen (2005)
// liegen nach allen Loeschfristen der Aufbewahrungstests (now = 2001).
describe.skipIf(!DB_URL)("Hintergrundjobs fuer Einsaetze", () => {
  let db: typeof import("@workspace/db").db;
  let archiveStaleMissions: typeof import("./missionArchive").archiveStaleMissions;
  let runRetention: typeof import("./retention").runRetention;

  async function leeren() {
    await db.execute(sql`
      DELETE FROM incident_reports WHERE school_id = 'e3-job';
      DELETE FROM missions WHERE school_id = 'e3-job';
    `);
  }

  async function einsatz(id: string, status: string, requestedAt: string, documentationRequired: boolean | null = null) {
    await db.execute(sql`
      INSERT INTO missions (id, school_id, title, description, location, status, requested_at, documentation_required)
      VALUES (${id}, 'e3-job', 't', '', 'l', ${status}::mission_status, ${requestedAt}::timestamp, ${documentationRequired})
    `);
  }

  async function vorhanden(): Promise<Record<string, string>> {
    const rows = (await db.execute(sql`SELECT id, status FROM missions WHERE school_id = 'e3-job'`)).rows as { id: string; status: string }[];
    return Object.fromEntries(rows.map((r) => [r.id, r.status]));
  }

  beforeAll(async () => {
    process.env["DATABASE_URL"] = DB_URL;
    process.env["AUTH_PROVIDERS_PATH"] = resolve(hier, "../routes/fixtures/auth-providers.oidc-only.json");
    db = (await import("@workspace/db")).db;
    archiveStaleMissions = (await import("./missionArchive")).archiveStaleMissions;
    runRetention = (await import("./retention")).runRetention;
  });
  beforeEach(leeren);
  afterAll(leeren);

  it("archiviert offene und angenommene Einsaetze frueherer Tage, sonst nichts", async () => {
    await einsatz("e3-j-offen-alt", "pending", "2005-03-01 10:00");
    await einsatz("e3-j-angenommen-alt", "accepted", "2005-03-01 10:00");
    await einsatz("e3-j-fertig-alt", "completed", "2005-03-01 10:00");
    await einsatz("e3-j-offen-heute", "pending", "2005-03-02 09:00");

    await archiveStaleMissions(new Date(2005, 2, 2, 12, 0));

    expect(await vorhanden()).toEqual({
      "e3-j-offen-alt": "archived",
      "e3-j-angenommen-alt": "archived",
      "e3-j-fertig-alt": "completed",
      "e3-j-offen-heute": "pending",
    });
  });

  it("loescht Einsaetze mit Erste-Hilfe-Vermerk nicht nach 12 Monaten, sondern erst nach der Berichtsfrist", async () => {
    // now = 2001-06-01: Einsatzfrist endet 2000-06-01, Berichtsfrist Ende 1995.
    await einsatz("e3-j-ohne-vermerk", "completed", "1999-06-01 10:00", null);
    await einsatz("e3-j-fehlalarm", "completed", "1999-06-01 10:00", false);
    await einsatz("e3-j-erste-hilfe", "completed", "1999-06-01 10:00", true);
    await einsatz("e3-j-erste-hilfe-uralt", "completed", "1994-06-01 10:00", true);
    await einsatz("e3-j-jung", "completed", "2001-01-01 10:00", null);
    await einsatz("e3-j-mit-bericht", "completed", "1990-06-01 10:00", null);
    await db.execute(sql`
      INSERT INTO incident_reports (id, school_id, mission_id, author_id, status, documentation_required, created_at, updated_at)
      VALUES ('e3-j-bericht', 'e3-job', 'e3-j-mit-bericht', 'x', 'submitted', true, '2001-05-01', '2001-05-01')
    `);

    await runRetention(new Date("2001-06-01T12:00:00Z"));

    expect(Object.keys(await vorhanden()).sort()).toEqual(["e3-j-erste-hilfe", "e3-j-jung", "e3-j-mit-bericht"]);
  });
});
