import { describe, expect, it, beforeAll, afterAll, beforeEach } from "vitest";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { sql } from "drizzle-orm";

const hier = dirname(fileURLToPath(import.meta.url));
const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";

// Rechte kommen nur noch aus den Rollenzeilen der eigenen Schule.
describe.skipIf(!DB_URL)("Rollenrechte je Schule", () => {
  let db: typeof import("@workspace/db").db;
  let rp: typeof import("./rolePermissions");

  async function aufraeumen() {
    await db.execute(sql`
      DELETE FROM role_permissions WHERE role_id IN (SELECT id FROM roles WHERE school_id LIKE 'rp-%' OR id LIKE 'rp-%');
      DELETE FROM roles WHERE school_id LIKE 'rp-%' OR id LIKE 'rp-%';
      DELETE FROM users WHERE id LIKE 'rp-%';
    `);
  }

  beforeAll(async () => {
    process.env["DATABASE_URL"] = DB_URL;
    process.env["AUTH_PROVIDERS_PATH"] = resolve(hier, "../routes/fixtures/auth-providers.oidc-only.json");
    db = (await import("@workspace/db")).db;
    rp = await import("./rolePermissions");
  });
  beforeEach(async () => {
    await aufraeumen();
    rp.invalidateRolePermissions();
  });
  afterAll(aufraeumen);

  it("ignoriert ungebundene Altzeilen und fremde Schulen", async () => {
    await db.execute(sql`
      INSERT INTO roles (id, school_id, key, display_name) VALUES
        ('rp-global', NULL, 'rp_rolle', 'global'), ('rp-a', 'rp-a', 'rp_rolle', 'A'), ('rp-b', 'rp-b', 'rp_rolle', 'B');
      INSERT INTO role_permissions (id, role_id, permission) VALUES
        ('rp-1', 'rp-global', 'users.delete'), ('rp-2', 'rp-a', 'loa.create'), ('rp-3', 'rp-b', 'roster.manage');
    `);
    expect(await rp.permissionsForRole("rp_rolle", "rp-a")).toEqual(["loa.create"]);
    expect(await rp.permissionsForRole("rp_rolle", "rp-b")).toEqual(["roster.manage"]);
  });

  it("legt fuer eine Schule ohne Rollen die Vorlagen an", async () => {
    expect((await rp.permissionsForRole("lehrkraft", "rp-neu")).sort()).toEqual(["missions.create"]);
    expect(await rp.permissionsForRole("leitung", "rp-neu")).toContain("roles.manage");
    const rows = await db.execute(sql`SELECT key, template_key, is_system FROM roles WHERE school_id = 'rp-neu' ORDER BY sort_order`);
    expect(rows.rows).toEqual([
      { key: "leitung", template_key: "leitung", is_system: true },
      { key: "sanitaeter", template_key: "sanitaeter", is_system: true },
      { key: "lehrkraft", template_key: "lehrkraft", is_system: true },
    ]);
  });

  it("gibt Eigentuemern den ganzen Katalog, unabhaengig von der Rolle", async () => {
    const perms = await rp.permissionsForUser({ role: "lehrkraft", isOwner: true, schoolId: "rp-a" });
    expect(perms).toContain("roles.manage");
    expect(perms).toContain("loa.self_approve");
  });

  describe("assertAdminReachable", () => {
    async function pruefe(schoolId: string): Promise<string> {
      try {
        await db.transaction(async (tx) => rp.assertAdminReachable(tx, schoolId));
        return "ok";
      } catch (err) {
        return err instanceof rp.LockoutError ? "gesperrt" : String(err);
      }
    }

    it("reicht ein freigeschalteter Eigentuemer", async () => {
      await rp.ensureTenantRoles("rp-a");
      await db.execute(sql`INSERT INTO users (id, school_id, role, is_owner, is_approved) VALUES ('rp-o', 'rp-a', 'lehrkraft', true, true)`);
      expect(await pruefe("rp-a")).toBe("ok");
    });

    it("zaehlt Traeger aus einer anderen Schule nicht mit", async () => {
      await rp.ensureTenantRoles("rp-a");
      await rp.ensureTenantRoles("rp-b");
      // Nur Schule B hat eine Leitung; Schule A hat niemanden mit roles.manage.
      await db.execute(sql`INSERT INTO users (id, school_id, role, is_approved) VALUES
        ('rp-b-leitung', 'rp-b', 'leitung', true), ('rp-a-sani', 'rp-a', 'sanitaeter', true)`);
      expect(await pruefe("rp-b")).toBe("ok");
      expect(await pruefe("rp-a")).toBe("gesperrt");
    });
  });
});
