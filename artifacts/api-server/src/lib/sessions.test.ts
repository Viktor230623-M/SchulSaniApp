import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";

/**
 * Sitzungshelfer-Vertrag fuer die Bearer-Widerruf-Bindung (Task S3): jede
 * ausgestellte Sitzung liefert ihre eigene Zeilen-ID, und die Wiederherstellung
 * ueber das Cookie liefert dieselbe ID zurueck -- beides braucht eine echte
 * Datenbank, sonst ist "die exakte Zeile" nicht pruefbar.
 */
const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";

describe.skipIf(!DB_URL)("Sitzungshelfer -- sid-Vertrag", () => {
  let dbMod: typeof import("@workspace/db");
  let db: typeof import("@workspace/db").db;
  let sessions: typeof import("./sessions");
  const userId = "s3-sid-vertrag-user";

  beforeAll(async () => {
    process.env["DATABASE_URL"] = DB_URL;
    dbMod = await import("@workspace/db");
    db = dbMod.db;
    sessions = await import("./sessions");

    const jetzt = new Date();
    await db.delete(dbMod.sessionsTable).where(eq(dbMod.sessionsTable.userId, userId));
    await db.delete(dbMod.usersTable).where(eq(dbMod.usersTable.id, userId));
    await db.insert(dbMod.usersTable).values({
      id: userId, schoolId: "school", role: "sanitaeter", isApproved: true,
      firstName: "Sid", lastName: "Vertrag", createdAt: jetzt, updatedAt: jetzt,
    });
  });

  afterAll(async () => {
    await db.delete(dbMod.sessionsTable).where(eq(dbMod.sessionsTable.userId, userId));
    await db.delete(dbMod.usersTable).where(eq(dbMod.usersTable.id, userId));
  });

  it("createSession liefert die ID der tatsaechlich eingefuegten Zeile", async () => {
    const created = await sessions.createSession(userId);
    expect(typeof created.token).toBe("string");
    expect(typeof created.id).toBe("string");

    const [row] = await db.select().from(dbMod.sessionsTable).where(eq(dbMod.sessionsTable.id, created.id)).limit(1);
    expect(row).toBeDefined();
    expect(row!.userId).toBe(userId);
    expect(row!.revokedAt).toBeNull();
  });

  it("resolveSession liefert dieselbe ID wie beim Anlegen", async () => {
    const created = await sessions.createSession(userId);
    const resolved = await sessions.resolveSession(created.token);
    expect(resolved).not.toBeNull();
    expect(resolved!.id).toBe(created.id);
    expect(resolved!.userId).toBe(userId);
  });

  it("revokeSessionById widerruft genau die benannte Zeile", async () => {
    const created = await sessions.createSession(userId);
    const other = await sessions.createSession(userId);

    await sessions.revokeSessionById(created.id);

    const [revoked] = await db.select().from(dbMod.sessionsTable).where(eq(dbMod.sessionsTable.id, created.id)).limit(1);
    expect(revoked!.revokedAt).not.toBeNull();
    const [untouched] = await db.select().from(dbMod.sessionsTable).where(eq(dbMod.sessionsTable.id, other.id)).limit(1);
    expect(untouched!.revokedAt).toBeNull();

    // Widerrufene Sitzung loest ueber das Cookie nicht mehr auf.
    expect(await sessions.resolveSession(created.token)).toBeNull();
  });
});
