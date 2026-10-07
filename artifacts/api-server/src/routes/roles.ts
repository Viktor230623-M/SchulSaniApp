import { randomUUID } from "node:crypto";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { and, eq, ne, sql } from "drizzle-orm";
import { db, rolesTable, rolePermissionsTable, usersTable } from "@workspace/db";
import { CAPABILITY_AREAS, ROLE_TEMPLATES, isTemplateKey, sortPermissions, templatePermissions } from "@workspace/domain";
import { requireAuth, requirePermission, schoolIdOf, invalidateAllRoleCaches, type AuthRequest } from "../middlewares/auth";
import { OWNER_ONLY_PERMISSIONS, PERMISSIONS, isValidPermission } from "../lib/permissions";
import {
  assertAdminReachable,
  getRolePermissions,
  invalidateRolePermissions,
  LockoutError,
  type Tx,
} from "../lib/rolePermissions";
import { canManageAccount, checkAssignRole } from "../lib/roleAssignment";
import { logRoleChangeTx } from "../lib/roleChangeLog";

const router = Router();

// Schreibende Rollenaenderungen sind selten; ein enges Limit kostet im Alltag
// nichts und nimmt einem gekaperten Konto die Geschwindigkeit.
const writeLimiter = rateLimit({ windowMs: 60 * 1000, max: 20 });

const KEY_PATTERN = /^[a-z][a-z0-9_]{1,49}$/;
const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
/** Die sechs Rollen vor V2; die Rollenansicht bietet an, sie zusammenzufuehren. */
const LEGACY_KEYS: ReadonlySet<string> = new Set(["admin", "sanitaeter_leitung_admin", "sanitaeter_leitung", "teacher"]);

type RoleRow = typeof rolesTable.$inferSelect;

class HoldersChangedError extends Error {}

function forTenant(schoolId: string, id: string) {
  return and(eq(rolesTable.id, id), eq(rolesTable.schoolId, schoolId));
}

async function tenantRole(schoolId: string, id: string, executor: typeof db | Tx = db): Promise<RoleRow | undefined> {
  const [role] = await executor.select().from(rolesTable).where(forTenant(schoolId, id)).limit(1);
  return role;
}

function afterChange(): void {
  invalidateRolePermissions();
  invalidateAllRoleCaches();
}

/** Schluessel aus dem Anzeigenamen; bei Kollision mit Zaehler. */
async function freeKey(schoolId: string, displayName: string): Promise<string> {
  const base = displayName
    .toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^[^a-z]+/, "")
    .slice(0, 40) || "rolle";
  const key = base.length < 2 ? `rolle_${base}` : base;
  const taken = new Set((await db.select({ key: rolesTable.key }).from(rolesTable).where(eq(rolesTable.schoolId, schoolId))).map((r) => r.key));
  if (!taken.has(key)) return key;
  for (let i = 2; i < 1000; i++) {
    if (!taken.has(`${key}_${i}`)) return `${key}_${i}`;
  }
  return `${key}_${randomUUID().slice(0, 8)}`;
}

/** Rechte, die der Handelnde einer Rolle nicht geben oder nehmen darf. */
function forbiddenChanges(req: AuthRequest, changed: readonly string[]): string[] {
  if (req.user!.isOwner) return [];
  const own = req.user!.permissions ?? [];
  return changed.filter((p) => !own.includes(p) || (OWNER_ONLY_PERMISSIONS as readonly string[]).includes(p));
}

function validName(value: unknown): value is string {
  return typeof value === "string" && value.trim().length >= 1 && value.length <= 100;
}

/**
 * Lesend fuer jeden angemeldeten Nutzer: Anzeigename, Farbe und Reihenfolge
 * braucht die App zur Darstellung. Welche Rechte an einer Rolle haengen,
 * steht hier bewusst nicht drin.
 */
router.get("/", requireAuth, async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const [rows, counts] = await Promise.all([
    db.select().from(rolesTable).where(eq(rolesTable.schoolId, schoolId)).orderBy(rolesTable.sortOrder, rolesTable.displayName),
    db.select({ role: usersTable.role, count: sql<number>`count(*)` })
      .from(usersTable)
      .where(eq(usersTable.schoolId, schoolId))
      .groupBy(usersTable.role),
  ]);
  const countByKey = new Map(counts.map((c) => [c.role, Number(c.count)]));
  res.json(rows.map((r) => ({
    id: r.id,
    key: r.key,
    displayName: r.displayName,
    displayNameEn: r.displayNameEn,
    color: r.color,
    sortOrder: r.sortOrder,
    isSystem: r.isSystem,
    isActive: r.isActive,
    templateKey: r.templateKey,
    isLegacy: LEGACY_KEYS.has(r.key),
    userCount: countByKey.get(r.key) ?? 0,
  })));
});

/** Katalog mit Bereichen, Stufen und Vorlagen — nur fuer die Verwaltung. */
router.get("/catalog", requireAuth, requirePermission("roles.manage"), (_req: AuthRequest, res) => {
  res.json({
    permissions: PERMISSIONS,
    areas: CAPABILITY_AREAS,
    templates: ROLE_TEMPLATES.map((t) => ({ ...t, permissions: templatePermissions(t.key) })),
  });
});

/** Nur der flache Katalog; aeltere App-Versionen lesen diese Form. */
router.get("/permissions", requireAuth, requirePermission("roles.manage"), (_req: AuthRequest, res) => {
  res.json(PERMISSIONS.map((p) => ({ ...p, hiddenFromUi: false })));
});

router.get("/:id/permissions", requireAuth, requirePermission("roles.manage"), async (req: AuthRequest, res) => {
  const role = await tenantRole(schoolIdOf(req), req.params["id"] as string);
  if (!role) { res.status(404).json({ error: "Nicht gefunden" }); return; }
  res.json({ permissions: sortPermissions(await getRolePermissions(role.id)) });
});

/**
 * Neue Rolle aus einer Vorlage, als Kopie einer bestehenden Rolle oder leer.
 * Die Startrechte unterliegen derselben Regel wie jede spaetere Aenderung.
 */
router.post("/", requireAuth, requirePermission("roles.manage"), writeLimiter, async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const { key, displayName, displayNameEn, color, sortOrder, templateKey, fromRoleId } = req.body as Record<string, unknown>;

  if (!validName(displayName)) { res.status(400).json({ error: "Ungültiger Anzeigename" }); return; }
  if (displayNameEn !== undefined && displayNameEn !== null && (typeof displayNameEn !== "string" || displayNameEn.length > 100)) {
    res.status(400).json({ error: "Ungültiger englischer Anzeigename" }); return;
  }
  if (color !== undefined && color !== null && (typeof color !== "string" || !COLOR_PATTERN.test(color))) {
    res.status(400).json({ error: "Ungültige Farbe" }); return;
  }
  if (key !== undefined && (typeof key !== "string" || !KEY_PATTERN.test(key))) {
    res.status(400).json({ error: "Ungültiger Rollenschlüssel" }); return;
  }
  if (templateKey !== undefined && fromRoleId !== undefined) {
    res.status(400).json({ error: "Entweder Vorlage oder bestehende Rolle, nicht beides" }); return;
  }

  let initial: string[] = [];
  if (templateKey !== undefined) {
    if (typeof templateKey !== "string" || !isTemplateKey(templateKey)) { res.status(400).json({ error: "Unbekannte Vorlage" }); return; }
    initial = templatePermissions(templateKey);
  } else if (fromRoleId !== undefined) {
    const source = typeof fromRoleId === "string" ? await tenantRole(schoolId, fromRoleId) : undefined;
    if (!source) { res.status(404).json({ error: "Ausgangsrolle nicht gefunden" }); return; }
    initial = await getRolePermissions(source.id);
  }
  const blocked = forbiddenChanges(req, initial);
  if (blocked.length > 0) {
    res.status(403).json({ error: `Diese Rechte kannst du nicht vergeben: ${blocked.join(", ")}` }); return;
  }

  let roleKey: string;
  if (typeof key === "string") {
    const [taken] = await db.select({ id: rolesTable.id }).from(rolesTable)
      .where(and(eq(rolesTable.schoolId, schoolId), eq(rolesTable.key, key))).limit(1);
    if (taken) { res.status(409).json({ error: "Diesen Rollenschlüssel gibt es bereits." }); return; }
    roleKey = key;
  } else {
    roleKey = await freeKey(schoolId, displayName);
  }

  const roleId = randomUUID();
  try {
    await db.transaction(async (tx) => {
      await tx.insert(rolesTable).values({
        id: roleId,
        schoolId,
        key: roleKey,
        displayName: displayName.trim(),
        displayNameEn: typeof displayNameEn === "string" ? displayNameEn : null,
        color: typeof color === "string" ? color : null,
        isSystem: false,
        isActive: true,
        sortOrder: typeof sortOrder === "number" && Number.isInteger(sortOrder) ? sortOrder : 500,
      });
      if (initial.length > 0) {
        await tx.insert(rolePermissionsTable).values(initial.map((permission) => ({ id: randomUUID(), roleId, permission })));
      }
      await logRoleChangeTx(tx, {
        schoolId, actorId: req.user!.userId, roleId, roleKey, action: "create",
        before: null, after: { displayName: displayName.trim(), permissions: initial },
      });
    });
  } catch (err) {
    if ((err as { code?: string }).code === "23505") { res.status(409).json({ error: "Diesen Rollenschlüssel gibt es bereits." }); return; }
    throw err;
  }
  afterChange();
  res.status(201).json({ id: roleId, key: roleKey });
});

/** Anzeigename, Farbe, Reihenfolge. Der Schluessel bleibt: er verbindet Konten mit der Rolle. */
router.patch("/:id", requireAuth, requirePermission("roles.manage"), writeLimiter, async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const id = req.params["id"] as string;
  const { displayName, displayNameEn, color, sortOrder } = req.body as Record<string, unknown>;

  const role = await tenantRole(schoolId, id);
  if (!role) { res.status(404).json({ error: "Nicht gefunden" }); return; }

  const patch: Partial<typeof rolesTable.$inferInsert> = { updatedAt: new Date() };
  if (displayName !== undefined) {
    if (!validName(displayName)) { res.status(400).json({ error: "Ungültiger Anzeigename" }); return; }
    patch.displayName = displayName.trim();
  }
  if (displayNameEn !== undefined) {
    if (displayNameEn !== null && (typeof displayNameEn !== "string" || displayNameEn.length > 100)) {
      res.status(400).json({ error: "Ungültiger englischer Anzeigename" }); return;
    }
    patch.displayNameEn = displayNameEn;
  }
  if (color !== undefined) {
    if (color !== null && (typeof color !== "string" || !COLOR_PATTERN.test(color))) {
      res.status(400).json({ error: "Ungültige Farbe" }); return;
    }
    patch.color = color;
  }
  if (sortOrder !== undefined) {
    if (typeof sortOrder !== "number" || !Number.isInteger(sortOrder)) { res.status(400).json({ error: "Ungültige Reihenfolge" }); return; }
    patch.sortOrder = sortOrder;
  }

  await db.transaction(async (tx) => {
    await tx.update(rolesTable).set(patch).where(forTenant(schoolId, id));
    if (patch.displayName && patch.displayName !== role.displayName) {
      await logRoleChangeTx(tx, {
        schoolId, actorId: req.user!.userId, roleId: id, roleKey: role.key, action: "rename",
        before: role.displayName, after: patch.displayName,
      });
    }
  });
  afterChange();
  res.json({ id });
});

/**
 * Rechte einer Rolle setzen. Niemand gibt oder nimmt, was er selbst nicht
 * hat; roles.manage vergeben nur Eigentuemer.
 */
router.put("/:id/permissions", requireAuth, requirePermission("roles.manage"), writeLimiter, async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const id = req.params["id"] as string;
  const body = req.body as { permissions?: unknown };

  if (!Array.isArray(body.permissions)) { res.status(400).json({ error: "permissions muss eine Liste sein" }); return; }
  const requested = Array.from(new Set(body.permissions as unknown[]));
  if (!requested.every((p): p is string => typeof p === "string" && isValidPermission(p))) {
    res.status(400).json({ error: "Unbekannte Berechtigung im Antrag" }); return;
  }

  const role = await tenantRole(schoolId, id);
  if (!role) { res.status(404).json({ error: "Nicht gefunden" }); return; }

  const current = await getRolePermissions(id);
  const added = requested.filter((p) => !current.includes(p));
  const removed = current.filter((p) => !requested.includes(p));
  // Wer roles.manage bereits hat, behaelt es; nur das Hinzufuegen ist Eigentuemersache.
  const blocked = forbiddenChanges(req, added).concat(
    req.user!.isOwner ? [] : removed.filter((p) => !(req.user!.permissions ?? []).includes(p)),
  );
  if (blocked.length > 0) {
    res.status(403).json({
      error: `Diese Berechtigungen kannst du nicht vergeben oder entziehen: ${[...new Set(blocked)].join(", ")}`,
    });
    return;
  }

  try {
    await db.transaction(async (tx) => {
      await tx.delete(rolePermissionsTable).where(eq(rolePermissionsTable.roleId, id));
      if (requested.length > 0) {
        await tx.insert(rolePermissionsTable).values(requested.map((permission) => ({ id: randomUUID(), roleId: id, permission })));
      }
      await logRoleChangeTx(tx, {
        schoolId, actorId: req.user!.userId, roleId: id, roleKey: role.key, action: "set_permissions", before: current, after: requested,
      });
      await assertAdminReachable(tx, schoolId);
    });
  } catch (err) {
    if (err instanceof LockoutError) { res.status(409).json({ error: err.message }); return; }
    throw err;
  }

  afterChange();
  res.json({ permissions: sortPermissions(requested) });
});

async function setActive(req: AuthRequest, res: import("express").Response, isActive: boolean): Promise<void> {
  const schoolId = schoolIdOf(req);
  const id = req.params["id"] as string;
  const role = await tenantRole(schoolId, id);
  if (!role) { res.status(404).json({ error: "Nicht gefunden" }); return; }
  if (role.isActive === isActive) { res.json({ id, isActive }); return; }
  await db.transaction(async (tx) => {
    await tx.update(rolesTable).set({ isActive, updatedAt: new Date() }).where(forTenant(schoolId, id));
    await logRoleChangeTx(tx, {
      schoolId, actorId: req.user!.userId, roleId: id, roleKey: role.key, action: isActive ? "enable" : "disable",
      before: role.isActive, after: isActive,
    });
  });
  afterChange();
  res.json({ id, isActive });
}

/** Deaktivierte Rollen lassen sich nicht mehr vergeben; ihre Traeger behalten die Rechte. */
router.post("/:id/disable", requireAuth, requirePermission("roles.manage"), writeLimiter, (req: AuthRequest, res) => setActive(req, res, false));
router.post("/:id/enable", requireAuth, requirePermission("roles.manage"), writeLimiter, (req: AuthRequest, res) => setActive(req, res, true));

/**
 * Loescht eine eigene Rolle. Haengen noch Konten daran, zieht die Anfrage
 * sie in einer Transaktion auf reassignTo um; jede Umhaengung unterliegt
 * der Vergaberegel. Das Protokoll behaelt Name und Rechte der Rolle.
 */
router.delete("/:id", requireAuth, requirePermission("roles.manage"), writeLimiter, async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const id = req.params["id"] as string;
  const reassignRaw = (req.body as { reassignTo?: unknown } | undefined)?.reassignTo ?? req.query["reassignTo"];
  const reassignTo = typeof reassignRaw === "string" && reassignRaw.length > 0 ? reassignRaw : undefined;

  const role = await tenantRole(schoolId, id);
  if (!role) { res.status(404).json({ error: "Nicht gefunden" }); return; }
  if (role.isSystem) { res.status(403).json({ error: "Eine Standardrolle kann nicht gelöscht werden. Sie lässt sich deaktivieren." }); return; }

  const holders = await db.select({ id: usersTable.id, role: usersTable.role, isOwner: usersTable.isOwner })
    .from(usersTable)
    .where(and(eq(usersTable.schoolId, schoolId), eq(usersTable.role, role.key)));

  let target: RoleRow | undefined;
  if (holders.length > 0) {
    if (!reassignTo) {
      res.status(409).json({ error: `Dieser Rolle sind noch ${holders.length} Mitglieder zugeordnet.`, holders: holders.length });
      return;
    }
    const [row] = await db.select().from(rolesTable)
      .where(and(eq(rolesTable.schoolId, schoolId), eq(rolesTable.key, reassignTo), ne(rolesTable.id, id))).limit(1);
    target = row;
    if (!target) { res.status(400).json({ error: "Zielrolle nicht gefunden" }); return; }
    const assign = await checkAssignRole(req.user!, target.key, schoolId);
    if (assign === "inactive_role") { res.status(400).json({ error: "Die Zielrolle ist deaktiviert." }); return; }
    if (assign !== "ok") { res.status(403).json({ error: "Diese Zielrolle kannst du nicht vergeben." }); return; }
    for (const holder of holders) {
      if (holder.id === req.user!.userId) { res.status(403).json({ error: "Du trägst diese Rolle selbst. Lass dich zuerst umhängen." }); return; }
      if (!(await canManageAccount(req.user!, holder, schoolId))) {
        res.status(403).json({ error: "Mindestens ein Mitglied dieser Rolle kannst du nicht ändern." }); return;
      }
    }
  }

  const permissionsBefore = await getRolePermissions(id);
  try {
    await db.transaction(async (tx) => {
      // Zwischen Pruefung und Schreiben neu vergebene Konten waeren ungeprueft.
      const locked = await tx.select({ id: usersTable.id }).from(usersTable)
        .where(and(eq(usersTable.schoolId, schoolId), eq(usersTable.role, role.key)))
        .for("update");
      const checked = new Set(holders.map((h) => h.id));
      if (locked.length !== holders.length || locked.some((h) => !checked.has(h.id))) throw new HoldersChangedError();
      if (target) {
        await tx.update(usersTable).set({ role: target.key, updatedAt: new Date() })
          .where(and(eq(usersTable.schoolId, schoolId), eq(usersTable.role, role.key)));
        for (const holder of holders) {
          await logRoleChangeTx(tx, {
            schoolId, actorId: req.user!.userId, targetUserId: holder.id, action: "assign_role",
            before: role.key, after: target.key,
          });
        }
      }
      // role_permissions haengt per Fremdschluessel mit onDelete cascade daran.
      await tx.delete(rolesTable).where(forTenant(schoolId, id));
      await logRoleChangeTx(tx, {
        schoolId, actorId: req.user!.userId, roleId: id, roleKey: role.key, action: "delete",
        before: { displayName: role.displayName, permissions: permissionsBefore }, after: target ? { reassignedTo: target.key } : null,
      });
      await assertAdminReachable(tx, schoolId);
    });
  } catch (err) {
    if (err instanceof LockoutError) { res.status(409).json({ error: err.message }); return; }
    if (err instanceof HoldersChangedError) { res.status(409).json({ error: "Die Mitglieder dieser Rolle haben sich gerade geändert. Bitte erneut versuchen." }); return; }
    throw err;
  }

  afterChange();
  res.status(204).send();
});

export default router;
