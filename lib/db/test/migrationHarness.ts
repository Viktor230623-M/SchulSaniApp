// Hilfen fuer Migrationstests: eine Wegwerf-Datenbank auf demselben Server
// wie INTEGRATION_DATABASE_URL, Migrationen bis zu einem Stand, Abfragen.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

export const INTEGRATION_URL = process.env["INTEGRATION_DATABASE_URL"];
const MIGRATIONS = resolve(import.meta.dirname, "../drizzle");

function withDatabase(url: string, database: string): string {
  const u = new URL(url);
  u.pathname = `/${database}`;
  return u.toString();
}

export interface ScratchDb {
  url: string;
  client: pg.Client;
  query<T extends pg.QueryResultRow = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
  /** Wendet alle Migrationen bis einschliesslich Index `upTo` an (ohne Angabe: alle). */
  migrate(upTo?: number): Promise<void>;
  drop(): Promise<void>;
}

export async function createScratchDb(label: string): Promise<ScratchDb> {
  if (!INTEGRATION_URL) throw new Error("INTEGRATION_DATABASE_URL fehlt");
  const name = `${new URL(INTEGRATION_URL).pathname.slice(1)}_${label}_${process.pid}_${Date.now()}`.toLowerCase();
  const admin = new pg.Client({ connectionString: withDatabase(INTEGRATION_URL, "postgres") });
  await admin.connect();
  await admin.query(`CREATE DATABASE "${name}"`);
  await admin.end();

  const url = withDatabase(INTEGRATION_URL, name);
  const client = new pg.Client({ connectionString: url });
  await client.connect();

  return {
    url,
    client,
    async query(text, params) {
      return (await client.query(text, params as unknown[])).rows;
    },
    async migrate(upTo) {
      let folder = MIGRATIONS;
      let tmp: string | undefined;
      if (upTo !== undefined) {
        // Kopie mit gekuerztem Journal: der Migrator kennt dann nur die
        // Eintraege bis upTo und wendet spaeter beim vollen Lauf den Rest an.
        tmp = mkdtempSync(join(tmpdir(), "schulsani-migrations-"));
        cpSync(MIGRATIONS, tmp, { recursive: true });
        const journalPath = join(tmp, "meta/_journal.json");
        const journal = JSON.parse(readFileSync(journalPath, "utf8")) as { entries: { idx: number }[] };
        journal.entries = journal.entries.filter((e) => e.idx <= upTo);
        writeFileSync(journalPath, JSON.stringify(journal));
        folder = tmp;
      }
      const pool = new pg.Pool({ connectionString: url, max: 1 });
      try {
        await migrate(drizzle(pool), { migrationsFolder: folder });
      } finally {
        await pool.end();
        if (tmp) rmSync(tmp, { recursive: true, force: true });
      }
    },
    async drop() {
      await client.end();
      const a = new pg.Client({ connectionString: withDatabase(INTEGRATION_URL!, "postgres") });
      await a.connect();
      await a.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
      await a.end();
    },
  };
}

/** Rechte einer Rolle in einer Schule, sortiert. */
export async function rolePermissions(db: ScratchDb, schoolId: string | null, key: string): Promise<string[]> {
  const rows = await db.query<{ permission: string }>(
    `SELECT rp.permission FROM role_permissions rp JOIN roles r ON r.id = rp.role_id
     WHERE r.key = $1 AND r.school_id IS NOT DISTINCT FROM $2 ORDER BY rp.permission`,
    [key, schoolId],
  );
  return rows.map((r) => r.permission);
}
