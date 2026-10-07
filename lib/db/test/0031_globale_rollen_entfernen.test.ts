// Migration 0031: ungebundene Rollenzeilen verschwinden, Schulrollen bleiben unveraendert.
import { afterEach, describe, expect, it } from "vitest";
import { INTEGRATION_URL, createScratchDb, rolePermissions, type ScratchDb } from "./migrationHarness";

describe.skipIf(!INTEGRATION_URL)("Migration 0031 globale Rollen entfernen", () => {
  let db: ScratchDb | undefined;
  afterEach(async () => {
    await db?.drop();
    db = undefined;
  });

  it("entfernt nur ungebundene Zeilen samt Rechten und verlangt danach eine Schule", async () => {
    db = await createScratchDb("r0031_upgrade");
    await db.migrate(30);
    await db.query(`INSERT INTO roles (id, school_id, key, display_name) VALUES
      ('g-admin', NULL, 'admin', 'Global'), ('s1-admin', 's1', 'admin', 'Admin S1'), ('s1-leitung', 's1', 'leitung', 'Leitung')`);
    await db.query(`INSERT INTO role_permissions (id, role_id, permission) VALUES
      ('gp', 'g-admin', 'users.delete'), ('sp1', 's1-admin', 'users.read_all'), ('sp2', 's1-leitung', 'roles.manage')`);

    await db.migrate();

    const roles = await db.query<{ id: string }>(`SELECT id FROM roles ORDER BY id`);
    expect(roles.map((r) => r.id)).toEqual(["s1-admin", "s1-leitung"]);
    expect(await db.query(`SELECT 1 FROM role_permissions WHERE role_id = 'g-admin'`)).toEqual([]);
    expect(await rolePermissions(db, "s1", "admin")).toEqual(["users.read_all"]);
    expect(await rolePermissions(db, "s1", "leitung")).toEqual(["roles.manage"]);
    await expect(db.query(`INSERT INTO roles (id, school_id, key, display_name) VALUES ('neu', NULL, 'x', 'x')`))
      .rejects.toThrow(/null value in column "school_id"|null-Wert in Spalte|school_id/);
  });
});
