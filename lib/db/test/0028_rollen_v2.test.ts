// Migration 0028 auf einer frischen und auf zwei befuellten V1-Datenbanken.
import { afterEach, describe, expect, it } from "vitest";
import { INTEGRATION_URL, createScratchDb, rolePermissions, type ScratchDb } from "./migrationHarness";

const LEGACY: Record<string, string[]> = {
  owner: [
    "users.read_all", "users.read_pending", "users.approve", "users.assign_role", "users.delete", "users.correct_profile",
    "news.moderate", "news.publish_direct", "loa.create", "loa.moderate", "loa.self_approve",
    "missions.create", "missions.moderate", "missions.view_all", "missions.receive_alerts",
    "activity.view", "notifications.view_all", "reports.read_all", "reports.see_patient_info", "roster.manage", "roles.manage",
  ],
  admin: [
    "users.read_all", "users.read_pending", "users.approve", "users.assign_role", "users.delete", "users.correct_profile",
    "news.moderate", "news.publish_direct", "loa.create", "loa.moderate",
    "missions.create", "missions.moderate", "missions.view_all",
    "activity.view", "notifications.view_all", "reports.read_all", "reports.see_patient_info", "roster.manage",
  ],
  sanitaeter_leitung_admin: [
    "users.read_all", "users.assign_role", "loa.create", "loa.moderate",
    "missions.create", "missions.moderate", "missions.view_all", "missions.receive_alerts",
    "activity.view", "notifications.view_all", "reports.read_all", "reports.see_patient_info", "roster.manage",
  ],
  sanitaeter_leitung: [
    "loa.create", "loa.moderate", "roster.manage", "missions.create", "missions.moderate", "missions.view_all",
    "missions.receive_alerts", "activity.view", "notifications.view_all", "reports.read_all", "reports.see_patient_info",
  ],
  teacher: [
    "users.read_all", "news.moderate", "loa.create", "loa.moderate", "missions.create", "missions.moderate",
    "missions.view_all", "activity.view", "reports.see_patient_info", "roster.manage",
  ],
  sanitaeter: ["loa.create", "missions.receive_alerts"],
};

const LEITUNG = [
  "missions.create", "missions.respond", "missions.receive_alerts", "missions.view_all", "missions.moderate",
  "reports.write", "reports.read_all", "reports.see_patient_info",
  "loa.create", "loa.moderate", "roster.manage", "news.publish_direct", "news.moderate",
  "users.read_all", "users.read_pending", "users.approve", "users.assign_role", "users.correct_profile", "users.delete",
  "roles.manage", "activity.view", "settings.manage", "privacy.manage",
].sort();

const sorted = (xs: string[]) => [...xs].sort();
const without = (xs: string[], ...drop: string[]) => xs.filter((x) => !drop.includes(x));

async function seedGlobalRoles(db: ScratchDb) {
  let order = 10;
  for (const [key, perms] of Object.entries(LEGACY)) {
    await db.query(
      `INSERT INTO roles (id, school_id, key, display_name, sort_order, is_system) VALUES ($1, NULL, $2, $3, $4, true)`,
      [`g-${key}`, key, `Global ${key}`, order],
    );
    order += 10;
    for (const p of perms) {
      await db.query(`INSERT INTO role_permissions (id, role_id, permission) VALUES (gen_random_uuid()::text, $1, $2)`, [`g-${key}`, p]);
    }
  }
}

async function addUser(db: ScratchDb, id: string, schoolId: string, role: string) {
  await db.query(
    `INSERT INTO users (id, school_id, role, first_name, last_name, is_approved) VALUES ($1, $2, $3, 'Vor', 'Name', true)`,
    [id, schoolId, role],
  );
}

describe.skipIf(!INTEGRATION_URL)("Migration 0028 Rollen V2", () => {
  let db: ScratchDb | undefined;
  afterEach(async () => {
    await db?.drop();
    db = undefined;
  });

  it("laeuft auf einer leeren Datenbank durch", async () => {
    db = await createScratchDb("frisch");
    await db.migrate();
    const [column] = await db.query<{ data_type: string }>(
      `SELECT data_type FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'role'`,
    );
    expect(column?.data_type).toBe("text");
    expect(await db.query(`SELECT 1 FROM pg_type WHERE typname = 'user_role'`)).toEqual([]);
    expect(await db.query(`SELECT 1 FROM roles`)).toEqual([]);
  });

  it("uebernimmt eine Installation mit ungebundenen Rollen ohne Rechteverlust", async () => {
    db = await createScratchDb("upgrade");
    await db.migrate(27);

    await db.query(`INSERT INTO schools (id, name) VALUES ('s1', 'Schule Eins'), ('s2', 'Schule Zwei')`);
    await seedGlobalRoles(db);
    // s2 hat Sanitaeter angepasst und eine eigene (bisher unvergebbare) Rolle.
    await db.query(`INSERT INTO roles (id, school_id, key, display_name, sort_order) VALUES
      ('s2-sani', 's2', 'sanitaeter', 'Sani (angepasst)', 60), ('s2-beob', 's2', 'beobachter', 'Beobachter', 70)`);
    await db.query(`INSERT INTO role_permissions (id, role_id, permission) VALUES
      ('p1', 's2-sani', 'loa.create'), ('p2', 's2-beob', 'activity.view')`);
    for (const [id, role] of [["o1", "owner"], ["a1", "admin"], ["l1", "sanitaeter_leitung_admin"], ["l2", "sanitaeter_leitung"], ["t1", "teacher"], ["p1", "sanitaeter"]] as const) {
      await addUser(db, id, "s1", role);
    }
    await addUser(db, "o2", "s2", "owner");
    await addUser(db, "p2", "s2", "sanitaeter");

    // Nur bis 0028: 0031 entfernt die ungebundenen Zeilen, die hier noch geprueft werden.
    await db.migrate(28);

    const users = await db.query<{ id: string; role: string; is_owner: boolean }>(`SELECT id, role, is_owner FROM users ORDER BY id`);
    expect(users).toEqual([
      { id: "a1", role: "admin", is_owner: false },
      { id: "l1", role: "sanitaeter_leitung_admin", is_owner: false },
      { id: "l2", role: "sanitaeter_leitung", is_owner: false },
      { id: "o1", role: "leitung", is_owner: true },
      { id: "o2", role: "leitung", is_owner: true },
      { id: "p1", role: "sanitaeter", is_owner: false },
      { id: "p2", role: "sanitaeter", is_owner: false },
      { id: "t1", role: "teacher", is_owner: false },
    ]);

    // Bisherige Rechte bleiben; nur notifications.view_all faellt weg, das
    // bisher Ungepruefte wird ausdruecklich.
    const implicit = ["missions.respond", "reports.write"];
    expect(await rolePermissions(db, "s1", "admin")).toEqual(
      sorted([...without(LEGACY.admin!, "notifications.view_all"), ...implicit, "privacy.manage", "settings.manage"]),
    );
    expect(await rolePermissions(db, "s1", "sanitaeter_leitung_admin")).toEqual(
      sorted([...without(LEGACY.sanitaeter_leitung_admin!, "notifications.view_all"), ...implicit, "privacy.manage", "settings.manage"]),
    );
    expect(await rolePermissions(db, "s1", "sanitaeter_leitung")).toEqual(
      sorted([...without(LEGACY.sanitaeter_leitung!, "notifications.view_all"), ...implicit, "settings.manage"]),
    );
    expect(await rolePermissions(db, "s1", "teacher")).toEqual(sorted([...LEGACY.teacher!, ...implicit, "privacy.manage"]));
    // Sanitaeter: einzige gewollte Erweiterung ist missions.create.
    expect(await rolePermissions(db, "s1", "sanitaeter")).toEqual(sorted([...LEGACY.sanitaeter!, ...implicit, "missions.create"]));
    // Die Anpassung von s2 bleibt erhalten.
    expect(await rolePermissions(db, "s2", "sanitaeter")).toEqual(sorted(["loa.create", ...implicit, "missions.create"]));
    expect(await rolePermissions(db, "s2", "beobachter")).toEqual(["activity.view"]);

    for (const school of ["s1", "s2"]) {
      expect(await rolePermissions(db, school, "leitung")).toEqual(LEITUNG);
      expect(await rolePermissions(db, school, "lehrkraft")).toEqual(["missions.create"]);
      expect(await rolePermissions(db, school, "owner")).toEqual([]);
      const templates = await db.query<{ key: string; template_key: string | null; is_system: boolean }>(
        `SELECT key, template_key, is_system FROM roles WHERE school_id = $1 AND template_key IS NOT NULL ORDER BY sort_order`, [school],
      );
      expect(templates).toEqual([
        { key: "leitung", template_key: "leitung", is_system: true },
        { key: "sanitaeter", template_key: "sanitaeter", is_system: true },
        { key: "lehrkraft", template_key: "lehrkraft", is_system: true },
      ]);
    }
    const legacy = await db.query<{ key: string; is_system: boolean }>(
      `SELECT key, is_system FROM roles WHERE school_id = 's1' AND template_key IS NULL ORDER BY key`,
    );
    expect(legacy).toEqual([
      { key: "admin", is_system: false },
      { key: "sanitaeter_leitung", is_system: false },
      { key: "sanitaeter_leitung_admin", is_system: false },
      { key: "teacher", is_system: false },
    ]);
    // Ungebundene Zeilen bleiben bis S8 liegen, aber ohne das entfallene Recht.
    expect(await db.query(`SELECT 1 FROM role_permissions WHERE permission = 'notifications.view_all'`)).toEqual([]);
    expect((await rolePermissions(db, null, "admin")).length).toBe(LEGACY.admin!.length - 1);
  });

  it("legt bei einer Installation ohne Rollenzeilen die getragenen Rollen an", async () => {
    db = await createScratchDb("ungesaet");
    await db.migrate(27);
    await addUser(db, "o3", "s3", "owner");
    await addUser(db, "t3", "s3", "teacher");

    await db.migrate();

    expect(await rolePermissions(db, "s3", "teacher")).toEqual(
      sorted([...LEGACY.teacher!, "missions.respond", "reports.write", "privacy.manage"]),
    );
    expect(await rolePermissions(db, "s3", "leitung")).toEqual(LEITUNG);
    expect(await rolePermissions(db, "s3", "sanitaeter")).toEqual(
      sorted(["missions.create", "missions.respond", "missions.receive_alerts", "reports.write", "loa.create"]),
    );
    const [owner] = await db.query<{ role: string; is_owner: boolean }>(`SELECT role, is_owner FROM users WHERE id = 'o3'`);
    expect(owner).toEqual({ role: "leitung", is_owner: true });
  });
});
