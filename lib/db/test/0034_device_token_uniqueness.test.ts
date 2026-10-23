import { afterEach, describe, expect, it } from "vitest";
import pg from "pg";
import { INTEGRATION_URL, createScratchDb, type ScratchDb } from "./migrationHarness";

describe.skipIf(!INTEGRATION_URL)("Migration 0034 device token uniqueness", () => {
  let db: ScratchDb | undefined;

  afterEach(async () => {
    await db?.drop();
    db = undefined;
  });

  it("removes ambiguous owners, deduplicates same owner rows, and enforces school token uniqueness", async () => {
    db = await createScratchDb("device_token_uniqueness");
    await db.migrate(33);
    await db.query(`INSERT INTO schools (id, name) VALUES ('s2m-school-a', 'Synthetic A'), ('s2m-school-b', 'Synthetic B')`);
    await db.query(`INSERT INTO users (id, school_id, role, first_name, last_name, is_approved) VALUES
      ('s2m-user-a', 's2m-school-a', 'sanitaeter', 'Synthetic', 'A', true),
      ('s2m-user-b', 's2m-school-a', 'sanitaeter', 'Synthetic', 'B', true),
      ('s2m-user-c', 's2m-school-b', 'sanitaeter', 'Synthetic', 'C', true)`);
    await db.query(`INSERT INTO device_tokens (id, school_id, user_id, token, platform, created_at, updated_at) VALUES
      ('s2m-ambiguous-a', 's2m-school-a', 's2m-user-a', 'ambiguous-token', 'ios', '2025-01-01', '2025-01-01'),
      ('s2m-ambiguous-b', 's2m-school-a', 's2m-user-b', 'ambiguous-token', 'ios', '2025-01-02', '2025-01-02'),
      ('s2m-same-owner-first', 's2m-school-a', 's2m-user-a', 'same-owner-token', 'ios', '2025-01-01', '2025-01-01'),
      ('s2m-same-owner-second', 's2m-school-a', 's2m-user-a', 'same-owner-token', 'ios', '2025-01-02', '2025-01-02'),
      ('s2m-unique', 's2m-school-a', 's2m-user-a', 'unique-token', 'ios', '2025-01-03', '2025-01-03')`);

    // The migration takes this lock before cleaning rows and holds it until
    // the unique index is installed. Verify a concurrent registration cannot
    // slip into the cleanup/index window.
    const concurrentWriter = new pg.Client({ connectionString: db.url });
    await concurrentWriter.connect();
    try {
      await db.query("BEGIN");
      await db.query(`LOCK TABLE "device_tokens" IN SHARE ROW EXCLUSIVE MODE`);
      await concurrentWriter.query("SET lock_timeout = '100ms'");
      await expect(concurrentWriter.query(
        `INSERT INTO device_tokens (id, school_id, user_id, token, platform) VALUES ('s2m-concurrent', 's2m-school-a', 's2m-user-b', 'concurrent-token', 'ios')`,
      )).rejects.toThrow(/lock timeout/i);
      await db.query("ROLLBACK");
    } finally {
      await db.query("ROLLBACK").catch(() => undefined);
      await concurrentWriter.end();
    }

    await db.migrate();

    const rows = await db.query<{ id: string; token: string }>(
      `SELECT id, token FROM device_tokens WHERE school_id = 's2m-school-a' ORDER BY token, id`,
    );
    expect(rows).toEqual([
      { id: "s2m-same-owner-first", token: "same-owner-token" },
      { id: "s2m-unique", token: "unique-token" },
    ]);
    await expect(db.query(
      `INSERT INTO device_tokens (id, school_id, user_id, token, platform) VALUES ('s2m-duplicate', 's2m-school-a', 's2m-user-b', 'unique-token', 'ios')`,
    )).rejects.toThrow();
    await db.query(
      `INSERT INTO device_tokens (id, school_id, user_id, token, platform) VALUES ('s2m-other-school', 's2m-school-b', 's2m-user-c', 'unique-token', 'ios')`,
    );
  });
});
