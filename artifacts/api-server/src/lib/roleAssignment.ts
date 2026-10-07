// Wer darf welche Rolle vergeben, und wessen Konto darf wer aendern?
//
// Niemand verschafft einem anderen Konto Rechte, die er selbst nicht hat.
// Massstab ist der Rechtekatalog der eigenen Schule, keine Rangfolge.
// Eigentum ist ein Merkmal des Kontos: nur Eigentuemer aendern Eigentuemer.
//
// Alle Routen, die eine Rolle setzen oder ein fremdes Konto aendern, fragen
// hier.
import { NON_PRIVILEGED_PERMISSIONS } from "./permissions";
import { findTenantRole, permissionsForRole } from "./rolePermissions";

export interface Actor {
  isOwner?: boolean;
  permissions?: readonly string[];
}

export interface TargetAccount {
  role: string;
  isOwner: boolean;
}

/** Rechte der Zielrolle, die der Handelnde nicht selbst haelt (leer = erlaubt). */
export function permissionsBeyondActor(actorPermissions: readonly string[], targetPermissions: readonly string[]): string[] {
  return targetPermissions.filter((p) => !NON_PRIVILEGED_PERMISSIONS.has(p) && !actorPermissions.includes(p));
}

/** Reine Regel ohne Datenbank: Liegt eine Rechteliste innerhalb der Befugnis des Handelnden? */
export function withinAuthority(actor: Actor, targetPermissions: readonly string[]): boolean {
  if (actor.isOwner) return true;
  return permissionsBeyondActor(actor.permissions ?? [], targetPermissions).length === 0;
}

export type AssignCheck = "ok" | "unknown_role" | "inactive_role" | "forbidden";

/**
 * Darf actor einem Konto die Rolle roleKey der Schule geben? Die Rolle muss
 * in dieser Schule existieren und aktiv sein.
 */
export async function checkAssignRole(actor: Actor, roleKey: string, schoolId: string): Promise<AssignCheck> {
  const role = await findTenantRole(schoolId, roleKey);
  if (!role) return "unknown_role";
  if (!role.isActive) return "inactive_role";
  return withinAuthority(actor, await permissionsForRole(roleKey, schoolId)) ? "ok" : "forbidden";
}

/**
 * Darf actor ein Konto aendern (Rolle, Freischaltung, Profilkorrektur,
 * Loeschen)? Ein Konto, das mehr darf als der Handelnde, ist kein
 * zulaessiges Ziel; ein Eigentuemer-Konto nur fuer Eigentuemer.
 */
export async function canManageAccount(actor: Actor, target: TargetAccount, schoolId: string): Promise<boolean> {
  if (target.isOwner) return !!actor.isOwner;
  return withinAuthority(actor, await permissionsForRole(target.role, schoolId));
}
