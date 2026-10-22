import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";

const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";
const schoolId = "export-job-regression-school";
const reportId = "export-job-regression-report";
const addendumId = "2d93f3dd-7919-4636-b2df-7f8cafc645f0";

describe.skipIf(!DB_URL)("scheduled export snapshot", () => {
  let db: typeof import("@workspace/db").db;
  let runSchoolExports: typeof import("./exports").runSchoolExports;

  async function cleanup() {
    await db.execute(sql`DELETE FROM school_exports WHERE school_id = ${schoolId}`);
    await db.execute(sql`DELETE FROM incident_addenda WHERE report_id = ${reportId}`);
    await db.execute(sql`DELETE FROM incident_reports WHERE id = ${reportId}`);
    await db.execute(sql`DELETE FROM school_settings WHERE school_id = ${schoolId}`);
  }

  beforeAll(async () => {
    process.env["DATABASE_URL"] = DB_URL;
    db = (await import("@workspace/db")).db;
    runSchoolExports = (await import("./exports")).runSchoolExports;
  });
  beforeEach(cleanup);
  afterAll(cleanup);

  it("stores submitted report and addendum IDs so a scheduled bundle has its snapshot", async () => {
    await db.execute(sql`
      INSERT INTO school_settings (school_id, export_interval, last_export_at)
      VALUES (${schoolId}, 'semiannual', NULL)
    `);
    await db.execute(sql`
      INSERT INTO incident_reports (id, school_id, author_id, status, documentation_required, submitted_at)
      VALUES (${reportId}, ${schoolId}, 'export-job-user', 'submitted', true, '2029-01-01T00:00:00Z')
    `);
    await db.execute(sql`
      INSERT INTO incident_addenda (id, report_id, author_id, content_encrypted, content_key_version)
      VALUES (${addendumId}::uuid, ${reportId}, 'export-job-user', 'ciphertext', 1)
    `);

    const now = new Date("2030-01-01T00:00:00Z");
    const concurrentResults = await Promise.all([
      runSchoolExports(now),
      runSchoolExports(now),
    ]);
    const rows = await db.execute(sql`
      SELECT report_ids, addendum_ids, report_count
      FROM school_exports WHERE school_id = ${schoolId}
    `);

    expect(concurrentResults.flat().filter((result) => result.schoolId === schoolId)).toEqual([
      { schoolId, reportCount: 1 },
    ]);
    expect(rows.rows).toEqual([{
      report_ids: [reportId],
      addendum_ids: [addendumId],
      report_count: 1,
    }]);
  });
});
