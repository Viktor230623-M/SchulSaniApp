// Zuordnung Rolle -> Berechtigungen, je Schule aus der Datenbank.
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db, rolesTable, rolePermissionsTable, usersTable } from "@workspace/db";
import { ROLE_TEMPLATES, templatePermissions } from "@workspace/domain";
import { ESSENTIAL_PERMISSIONS, PERMISSION_KEYS } from "./permissions";

/** Transaktionsobjekt, wie es db.transaction dem Rumpf uebergibt. */
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;

const CACHE_TTL_MS = 60_000;

interface CacheEntry {
  map: Record<string, string[]>;
  expires: number;
}

const cache = new Map<string, CacheEntry>();

export function invalidateRolePermissions(schoolId?: string): void {
  if (schoolId === undefined) {
    cache.clear();
    return;
  }
  cache.delete(schoolId);
}

/**
 * Legt die drei Vorlagenrollen fuer eine Schule an, falls sie fehlen.
 * Idempotent; parallele Aufrufe kollidieren am Unique-Index und tun nichts.
 * Rollen und ihre Rechte entstehen in einer Transaktion: sonst sieht ein
 * paralleler Leser der neuen Schule eine Rolle ohne Rechte und haelt diesen
 * Zwischenstand bis zum Ablauf des Caches fuer die ganze Schule fest.
 */
export async function ensureTenantRoles(schoolId: string, executor: Executor = db): Promise<void> {
  await executor.transaction(async (tx) => {
    for (const template of ROLE_TEMPLATES) {
      const roleId = randomUUID();
      const inserted = await tx.insert(rolesTable).values({
        id: roleId,
        schoolId,
        key: template.key,
        displayName: template.name.de,
        displayNameEn: template.name.en,
        color: template.color,
        sortOrder: template.sortOrder,
        isSystem: true,
        isActive: true,
        templateKey: template.key,
      }).onConflictDoNothing().returning({ id: rolesTable.id });
      if (inserted.length === 0) continue;
      await tx.insert(rolePermissionsTable).values(
        templatePermissions(template.key).map((permission) => ({ id: randomUUID(), roleId, permission })),
      ).onConflictDoNothing();
    }
  });
}

/**
 * Rechte aller Rollen einer Schule. Ungebundene Altzeilen (school_id NULL)
 * zaehlen nicht mehr: Migration 0028 hat sie je Schule kopiert.
 */
export async function loadRolePermissions(schoolId: string): Promise<Record<string, string[]>> {
  const cached = cache.get(schoolId);
  if (cached && cached.expires > Date.now()) return cached.map;

  const read = () => db
    .select({ key: rolesTable.key, permission: rolePermissionsTable.permission })
    .from(rolesTable)
    .innerJoin(rolePermissionsTable, eq(rolePermissionsTable.roleId, rolesTable.id))
    .where(eq(rolesTable.schoolId, schoolId));

  let rows = await read();
  if (rows.length === 0) {
    // Neue Schule: Vorlagen anlegen statt mit leeren Rechten zu starten.
    await ensureTenantRoles(schoolId);
    rows = await read();
  }

  const map: Record<string, string[]> = {};
  for (const row of rows) (map[row.key] ??= []).push(row.permission);
  cache.set(schoolId, { map, expires: Date.now() + CACHE_TTL_MS });
  return map;
}

export async function permissionsForRole(role: string, schoolId: string | null): Promise<string[]> {
  if (!schoolId) return [];
  const map = await loadRolePermissions(schoolId);
  return map[role] ?? [];
}

/** Effektive Rechte eines Kontos: Eigentuemer halten den ganzen Katalog. */
export async function permissionsForUser(user: { role: string; isOwner: boolean; schoolId: string | null }): Promise<string[]> {
  if (user.isOwner) return [...PERMISSION_KEYS];
  return permissionsForRole(user.role, user.schoolId);
}

export class LockoutError extends Error {}

/**
 * Wird am Ende jeder schreibenden Rollen- oder Nutzeraenderung innerhalb
 * derselben Transaktion aufgerufen. Eine Schule bleibt verwaltbar, solange
 * ein freigeschalteter Eigentuemer existiert; ohne Eigentuemer (Altbestand)
 * muss jede wesentliche Berechtigung einen freigeschalteten Traeger haben.
 *
 * Die betroffenen Nutzerzeilen werden gesperrt: zwei gleichzeitige Anfragen
 * duerfen nicht gemeinsam den letzten Verwalter entfernen.
 */
export async function assertAdminReachable(tx: Tx, schoolId: string): Promise<void> {
  const owners = await tx
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(and(eq(usersTable.schoolId, schoolId), eq(usersTable.isOwner, true), eq(usersTable.isApproved, true)))
    .for("update");
  if (owners.length > 0) return;

  const [vorhanden] = await tx.select({ id: rolesTable.id }).from(rolesTable)
    .where(eq(rolesTable.schoolId, schoolId))
    .limit(1);
  if (!vorhanden) return;

  for (const essential of ESSENTIAL_PERMISSIONS) {
    const rows = await tx
      .select({ userId: usersTable.id })
      .from(usersTable)
      .innerJoin(rolesTable, and(eq(rolesTable.key, usersTable.role), eq(rolesTable.schoolId, usersTable.schoolId)))
      .innerJoin(rolePermissionsTable, eq(rolePermissionsTable.roleId, rolesTable.id))
      .where(and(
        eq(rolePermissionsTable.permission, essential),
        eq(usersTable.isApproved, true),
        eq(usersTable.schoolId, schoolId),
      ))
      .for("update", { of: usersTable });
    if (rows.length === 0) {
      throw new LockoutError(
        `Dies ist die letzte Rolle, die "${essential}" trägt, oder ihr letzter freigeschalteter Nutzer.`,
      );
    }
  }
}

/** Mindestens ein freigeschalteter Eigentuemer muss nach der Aenderung bleiben. */
export async function assertOwnerRemains(tx: Tx, schoolId: string): Promise<void> {
  await lockSchoolOwnership(tx, schoolId);
  const [row] = await tx
    .select({ count: sql<number>`count(*)` })
    .from(usersTable)
    .where(and(eq(usersTable.schoolId, schoolId), eq(usersTable.isOwner, true), eq(usersTable.isApproved, true)));
  if (Number(row?.count ?? 0) === 0) {
    throw new LockoutError("Die Schule braucht mindestens einen Eigentümer.");
  }
}

/** Serializes owner changes for one school inside the current transaction. */
export async function lockSchoolOwnership(tx: Tx, schoolId: string): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${schoolId}, 0))`);
}

export async function getRolePermissions(roleId: string, executor: Executor = db): Promise<string[]> {
  const rows = await executor.select({ permission: rolePermissionsTable.permission })
    .from(rolePermissionsTable)
    .where(eq(rolePermissionsTable.roleId, roleId));
  return rows.map((r) => r.permission);
}

export interface TenantRole {
  id: string;
  key: string;
  displayName: string;
  isActive: boolean;
  isSystem: boolean;
}

export async function findTenantRole(schoolId: string, key: string, executor: Executor = db): Promise<TenantRole | undefined> {
  const [row] = await executor
    .select({ id: rolesTable.id, key: rolesTable.key, displayName: rolesTable.displayName, isActive: rolesTable.isActive, isSystem: rolesTable.isSystem })
    .from(rolesTable)
    .where(and(eq(rolesTable.schoolId, schoolId), eq(rolesTable.key, key)))
    .limit(1);
  return row;
}
