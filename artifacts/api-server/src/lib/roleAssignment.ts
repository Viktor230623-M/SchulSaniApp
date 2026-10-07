// Wer darf welche Rolle vergeben, und wessen Konto darf wer aendern?
//
// Grundsatz wie in PUT /roles/:id/permissions: Niemand verschafft einem
// anderen Konto Rechte, die er selbst nicht hat. Massstab ist der
// konfigurierbare Rechtekatalog der Schule, keine fest verdrahtete
// Rangfolge -- die alte Liste liess sanitaeter_leitung_admin ein Konto zum
// admin machen, obwohl admin mehr darf (users.approve, users.delete, news.*).
//
// Alle Routen, die eine Rolle setzen oder ein fremdes Konto aendern
// (/users/:id/role, /approve, /profile, DELETE /users/:id), fragen hier.
import { permissionsForRole } from "./rolePermissions";

/**
 * Berechtigungen, die nur steuern, was ein Konto *empfaengt*, und weder
 * Daten noch Handlungen freischalten. Sie zaehlen bei der Teilmengenregel
 * nicht mit -- sonst koennte z. B. ein admin (ohne missions.receive_alerts)
 * niemanden mehr zum sanitaeter machen. Die Push-Nachricht eines Einsatzes
 * traegt nur Titel und Ort, die jeder angemeldete Nutzer ohnehin ueber
 * GET /missions sieht.
 */
export const NON_PRIVILEGED_PERMISSIONS: ReadonlySet<string> = new Set(["missions.receive_alerts"]);

const OWNER = "owner";

export interface Actor {
  role: string;
  permissions?: readonly string[];
}

/** Rechte der Zielrolle, die der Handelnde nicht selbst haelt (leer = erlaubt). */
export function permissionsBeyondActor(actorPermissions: readonly string[], targetPermissions: readonly string[]): string[] {
  return targetPermissions.filter((p) => !NON_PRIVILEGED_PERMISSIONS.has(p) && !actorPermissions.includes(p));
}

/**
 * Reine Regel ohne Datenbank: Liegt eine Rolle mit diesen Rechten innerhalb
 * der Befugnis des Handelnden? owner bleibt Sonderfall -- nur ein owner
 * vergibt owner oder aendert ein owner-Konto, auch wenn eine andere Rolle
 * per Katalog alle Rechte traegt.
 */
export function roleWithinAuthority(actor: Actor, targetRole: string, targetPermissions: readonly string[]): boolean {
  if (targetRole === OWNER) return actor.role === OWNER;
  if (actor.role === OWNER) return true;
  return permissionsBeyondActor(actor.permissions ?? [], targetPermissions).length === 0;
}

/** Darf actor einem Konto die Rolle targetRole geben? */
export async function canAssignRole(actor: Actor, targetRole: string, schoolId: string | null): Promise<boolean> {
  return roleWithinAuthority(actor, targetRole, await permissionsForRole(targetRole, schoolId));
}

/**
 * Darf actor ein Konto aendern (Rolle, Freischaltung, Profilkorrektur,
 * Loeschen), das aktuell existingRole traegt? Dieselbe Regel: Ein Konto, das
 * mehr darf als der Handelnde, ist kein zulaessiges Ziel.
 */
export async function canManageUserWithRole(actor: Actor, existingRole: string, schoolId: string | null): Promise<boolean> {
  return canAssignRole(actor, existingRole, schoolId);
}
