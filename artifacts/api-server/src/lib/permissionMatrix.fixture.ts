// Rechte je Rolle nach Migration 0028: Vorlagen aus @workspace/domain, die
// vier Altrollen mit ihren bisherigen Rechten plus den in 0028 ausdruecklich
// gemachten (missions.respond, reports.write, privacy.manage, settings.manage).
import { templatePermissions } from "@workspace/domain";

const IMPLICIT = ["missions.respond", "reports.write"];

export const V2_ROLE_PERMISSIONS: Record<string, readonly string[]> = {
  leitung: templatePermissions("leitung"),
  sanitaeter: templatePermissions("sanitaeter"),
  lehrkraft: templatePermissions("lehrkraft"),
  admin: [
    "users.read_all", "users.read_pending", "users.approve", "users.assign_role", "users.delete", "users.correct_profile",
    "news.moderate", "news.publish_direct", "loa.create", "loa.moderate",
    "missions.create", "missions.moderate", "missions.view_all",
    "activity.view", "reports.read_all", "reports.see_patient_info", "roster.manage",
    ...IMPLICIT, "privacy.manage", "settings.manage",
  ],
  sanitaeter_leitung_admin: [
    "users.read_all", "users.assign_role", "loa.create", "loa.moderate",
    "missions.create", "missions.moderate", "missions.view_all", "missions.receive_alerts",
    "activity.view", "reports.read_all", "reports.see_patient_info", "roster.manage",
    ...IMPLICIT, "privacy.manage", "settings.manage",
  ],
  sanitaeter_leitung: [
    "loa.create", "loa.moderate", "roster.manage", "missions.create", "missions.moderate", "missions.view_all",
    "missions.receive_alerts", "activity.view", "reports.read_all", "reports.see_patient_info",
    ...IMPLICIT, "settings.manage",
  ],
  teacher: [
    "users.read_all", "news.moderate", "loa.create", "loa.moderate", "missions.create", "missions.moderate",
    "missions.view_all", "activity.view", "reports.see_patient_info", "roster.manage",
    ...IMPLICIT, "privacy.manage",
  ],
};

type DbModule = typeof import("@workspace/db");

/** Legt alle Rollen aus V2_ROLE_PERMISSIONS schulgebunden an (Ids mit prefix). */
export async function seedV2Roles(dbMod: DbModule, schoolId: string, prefix: string): Promise<void> {
  const { randomUUID } = await import("node:crypto");
  for (const [key, permissions] of Object.entries(V2_ROLE_PERMISSIONS)) {
    const roleId = `${prefix}-rolle-${schoolId}-${key}`;
    await dbMod.db.insert(dbMod.rolesTable).values({ id: roleId, schoolId, key, displayName: key, isSystem: true }).onConflictDoNothing();
    await dbMod.db.insert(dbMod.rolePermissionsTable)
      .values(permissions.map((permission) => ({ id: randomUUID(), roleId, permission })))
      .onConflictDoNothing();
  }
}
