import { Router } from "express";
import { and, eq } from "drizzle-orm";
import { db, deviceTokensTable, usersTable } from "@workspace/db";
import { requireAuth, requirePermission, schoolIdOf, invalidateUserCache, type AuthRequest } from "../middlewares/auth";
import { assertAdminReachable, assertOwnerRemains, LockoutError } from "../lib/rolePermissions";
import { logRoleChangeTx } from "../lib/roleChangeLog";
import { logProfileChangeTx } from "../lib/profileChangeLog";
import { validateProfileName } from "../lib/profileName";
import { canManageAccount, checkAssignRole, type AssignCheck } from "../lib/roleAssignment";

const ASSIGN_ERRORS: Record<Exclude<AssignCheck, "ok">, [number, string]> = {
  unknown_role: [400, "Invalid role"],
  inactive_role: [400, "Diese Rolle ist deaktiviert."],
  forbidden: [403, "Insufficient permissions to assign this role"],
};

const router = Router();
function safeUser(u: typeof usersTable.$inferSelect) {
  const { passwordHash: _, ...rest } = u;
  return rest;
}

router.get("/", requireAuth, requirePermission("users.read_all"), async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const users = await db.select().from(usersTable).where(eq(usersTable.schoolId, schoolId));
  res.json(users.map(safeUser));
});

router.get("/pending", requireAuth, requirePermission("users.read_pending"), async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const users = await db.select().from(usersTable).where(and(eq(usersTable.isApproved, false), eq(usersTable.schoolId, schoolId)));
  res.json(users.map(safeUser));
});

router.get("/:id", requireAuth, async (req: AuthRequest, res) => {
  const requestingUser = req.user!;
  const schoolId = schoolIdOf(req);
  const requestedId = req.params["id"]!;
  
  // Fremde Profile nur mit users.read_all, eigene immer. Die feste Rollenliste
  // an dieser Stelle gab sanitaeter_leitung Zugriff, obwohl der Katalog die
  // Berechtigung nicht vergibt, und ueberlebte einen Entzug im Verwaltungs-
  // bildschirm.
  const canAccessAll = (requestingUser.permissions ?? []).includes("users.read_all");
  const isOwnData = requestingUser.userId === requestedId;
  
  if (!canAccessAll && !isOwnData) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  
  const [user] = await db.select().from(usersTable).where(and(eq(usersTable.id, requestedId as string), eq(usersTable.schoolId, schoolId)));
  if (!user) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json(safeUser(user));
});

// --- Admin endpoints ---

router.patch("/:id/approve", requireAuth, requirePermission("users.approve"), async (req: AuthRequest, res) => {
  const { id } = req.params as { id: string };
  const { role } = req.body as { role?: string };

  // /role sperrt das eigene Konto als Ziel, weil ein Rollenwechsel an sich
  // selbst die Rangordnung aushebeln kann (z. B. sanitaeter_leitung_admin auf
  // admin). Freischalten traegt denselben optionalen Rollenwechsel und braucht
  // deshalb dieselbe Sperre -- sonst genuegt der Umweg ueber diese Route.
  if (req.user!.userId === id) {
    res.status(403).json({ error: "Cannot approve your own account" }); return;
  }

  if (role !== undefined && (typeof role !== "string" || role.length === 0)) {
    res.status(400).json({ error: "Invalid role" }); return;
  }

  const schoolId = schoolIdOf(req);
  const [existing] = await db.select().from(usersTable).where(and(eq(usersTable.id, id), eq(usersTable.schoolId, schoolId)));
  if (!existing) { res.status(404).json({ error: "User not found" }); return; }
  // Same gate as /role and DELETE: approving carries an optional role change, so
  // without this an admin could "approve" an owner account and demote it on the way.
  // Freischalten selbst verleiht die Rechte der bestehenden Rolle (z. B. per
  // OIDC-Gruppe vorbelegt) -- auch das darf nur, wer diese Rechte selbst hat.
  if (!(await canManageAccount(req.user!, existing, schoolId))) {
    res.status(403).json({ error: "Insufficient permissions to modify this user" }); return;
  }

  if (role) {
    // Ein Rollenwechsel ist hier derselbe Vorgang wie in /role und verlangt
    // deshalb dieselbe Berechtigung. Ohne diese Pruefung reicht allein
    // "users.approve", um jede Rolle innerhalb der eigenen Rechte zu
    // vergeben -- auch ohne "users.assign_role" zu besitzen.
    const hasAssignPermission = (req.user!.permissions ?? []).includes("users.assign_role");
    if (!hasAssignPermission) {
      res.status(403).json({ error: "Insufficient permissions to assign this role" }); return;
    }
    const check = await checkAssignRole(req.user!, role, schoolId);
    if (check !== "ok") {
      const [status, error] = ASSIGN_ERRORS[check];
      res.status(status).json({ error }); return;
    }
  }

  const newRole = role ?? existing.role;

  // Derselbe Rahmen wie in /role: ein Rollenwechsel gehoert ins Protokoll, und
  // die Aussperrsicherung muss auch hier greifen. Die Route kann ein bereits
  // freigeschaltetes Konto herabstufen, also auch die letzte Traegerin einer
  // wesentlichen Berechtigung -- ohne die Pruefung waere sie der Umweg um die
  // Sperre, die /role durchsetzt.
  let updated: typeof existing | undefined;
  try {
    await db.transaction(async (tx) => {
      const rows = await tx
        .update(usersTable)
        .set({ isApproved: true, approvedBy: req.user!.userId, role: newRole, updatedAt: new Date() })
        .where(and(eq(usersTable.id, id), eq(usersTable.schoolId, schoolId)))
        .returning();
      updated = rows[0];
      await logRoleChangeTx(tx, {
        schoolId, actorId: req.user!.userId, targetUserId: id, action: "approve",
        before: existing.role, after: newRole,
      });
      await assertAdminReachable(tx, schoolId);
    });
  } catch (err) {
    if (err instanceof LockoutError) { res.status(409).json({ error: err.message }); return; }
    throw err;
  }
  invalidateUserCache(id);
  res.json(safeUser(updated!));
});

router.patch("/:id/role", requireAuth, requirePermission("users.assign_role"), async (req: AuthRequest, res) => {
  const { id } = req.params as { id: string };
  const { role } = req.body as { role?: unknown };

  if (typeof role !== "string" || role.length === 0) {
    res.status(400).json({ error: "Invalid role" }); return;
  }
  if (req.user!.userId === id) {
    res.status(403).json({ error: "Cannot change your own role" }); return;
  }

  const schoolId = schoolIdOf(req);
  const [existing] = await db.select().from(usersTable).where(and(eq(usersTable.id, id), eq(usersTable.schoolId, schoolId)));
  if (!existing) { res.status(404).json({ error: "User not found" }); return; }

  // Requester must be allowed to modify this target AND allowed to assign the new role.
  const check = await checkAssignRole(req.user!, role, schoolId);
  if (check === "unknown_role" || check === "inactive_role") {
    const [status, error] = ASSIGN_ERRORS[check];
    res.status(status).json({ error }); return;
  }
  if (check !== "ok" || !(await canManageAccount(req.user!, existing, schoolId))) {
    res.status(403).json({ error: "Insufficient permissions to change this user's role" }); return;
  }

  let updated: typeof existing | undefined;
  try {
    await db.transaction(async (tx) => {
      const rows = await tx
        .update(usersTable)
        .set({ role, updatedAt: new Date() })
        .where(and(eq(usersTable.id, id), eq(usersTable.schoolId, schoolId)))
        .returning();
      updated = rows[0];
      await logRoleChangeTx(tx, {
        schoolId, actorId: req.user!.userId, targetUserId: id, action: "assign_role",
        before: existing.role, after: role,
      });
      // In derselben Transaktion, damit zwei gleichzeitige Herabstufungen
      // nicht gemeinsam den letzten Verwalter entfernen.
      await assertAdminReachable(tx, schoolId);
    });
  } catch (err) {
    if (err instanceof LockoutError) { res.status(409).json({ error: err.message }); return; }
    throw err;
  }
  if (!updated) { res.status(404).json({ error: "User not found" }); return; }
  invalidateUserCache(id);
  res.json(safeUser(updated));
});

// Korrigiert einen falsch eingegebenen Namen. Anders als PATCH /auth/profile
// (einmalig, ohne Berechtigungspruefung, Ziel aus der Sitzung) liegt hier ein
// Ziel im Pfad plus Berechtigung vor. Jede Aenderung landet im Profilprotokoll.
router.patch("/:id/profile", requireAuth, requirePermission("users.correct_profile"), async (req: AuthRequest, res) => {
  const { id } = req.params as { id: string };
  const schoolId = schoolIdOf(req);

  // Sonst liesse sich der Einmal-Charakter aus PATCH /auth/profile ueber
  // diesen Weg umgehen: wer die Berechtigung traegt, koennte sein eigenes,
  // bereits bestaetigtes Konto beliebig oft "korrigieren".
  if (req.user!.userId === id) {
    res.status(403).json({ error: "Eigenes Konto ist kein zulaessiges Ziel" });
    return;
  }

  const { firstName, lastName, email } = req.body as { firstName?: unknown; lastName?: unknown; email?: unknown };
  if (email !== undefined) {
    res.status(400).json({ error: "E-Mail-Korrektur wird nicht unterstuetzt." });
    return;
  }
  const cleanFirstName = validateProfileName(firstName);
  const cleanLastName = validateProfileName(lastName);
  if (!cleanFirstName || !cleanLastName) {
    res.status(400).json({ error: "Vor- und Nachname erforderlich, bis zu 100 Zeichen, ohne Steuerzeichen oder reine Ziffern." });
    return;
  }

  let correctionError: "not_found" | "forbidden" | undefined;
  let updated: typeof usersTable.$inferSelect | undefined;
  await db.transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(usersTable)
      .where(and(eq(usersTable.id, id), eq(usersTable.schoolId, schoolId)))
      .for("update");
    if (!locked) {
      correctionError = "not_found";
      return;
    }
    if (!(await canManageAccount(req.user!, locked, schoolId))) {
      correctionError = "forbidden";
      return;
    }

    const changes: Partial<typeof usersTable.$inferInsert> = {
      firstName: cleanFirstName,
      lastName: cleanLastName,
      updatedAt: new Date(),
    };
    // Nur ein noch unbestaetigtes Konto wird durch die Korrektur bestaetigt.
    // Ein bereits bestaetigter Name darf seinen Zeitstempel nicht verlieren,
    // wenn nur die Adresse korrigiert wird.
    if (!locked.profileConfirmedAt) {
      changes.profileConfirmedAt = new Date();
    }
    const rows = await tx
      .update(usersTable)
      .set(changes)
      .where(and(eq(usersTable.id, id), eq(usersTable.schoolId, schoolId)))
      .returning();
    updated = rows[0];
    if (locked.firstName !== cleanFirstName) {
      await logProfileChangeTx(tx, { schoolId, actorId: req.user!.userId, targetUserId: id, field: "first_name", before: locked.firstName, after: cleanFirstName });
    }
    if (locked.lastName !== cleanLastName) {
      await logProfileChangeTx(tx, { schoolId, actorId: req.user!.userId, targetUserId: id, field: "last_name", before: locked.lastName, after: cleanLastName });
    }
  });
  if (correctionError === "not_found") {
    res.status(404).json({ error: "User not found" });
    return;
  }
  if (correctionError === "forbidden") {
    res.status(403).json({ error: "Insufficient permissions to correct this user" });
    return;
  }
  invalidateUserCache(id);
  res.json(safeUser(updated!));
});

router.delete("/:id", requireAuth, requirePermission("users.delete"), async (req: AuthRequest, res) => {
  const { id } = req.params as { id: string };
  if (req.user!.userId === id) { res.status(403).json({ error: "Cannot delete your own account" }); return; }
  const schoolId = schoolIdOf(req);
  const [target] = await db.select({ role: usersTable.role, isOwner: usersTable.isOwner }).from(usersTable).where(and(eq(usersTable.id, id), eq(usersTable.schoolId, schoolId)));
  if (!target) { res.status(404).json({ error: "User not found" }); return; }
  if (!(await canManageAccount(req.user!, target, schoolId))) {
    res.status(403).json({ error: "Insufficient permissions to delete this user" }); return;
  }
  let geloescht = 0;
  try {
    await db.transaction(async (tx) => {
      // Push-Geraetetokens entfernen, damit geloeschte Nutzer keine
      // Alarmierungen mehr empfangen.
      await tx.delete(deviceTokensTable).where(eq(deviceTokensTable.userId, id));
      const result = await tx.delete(usersTable).where(and(eq(usersTable.id, id), eq(usersTable.schoolId, schoolId))).returning();
      geloescht = result.length;
      if (geloescht > 0) {
        await logRoleChangeTx(tx, {
          schoolId, actorId: req.user!.userId, targetUserId: id, action: "delete_user",
          before: target.role, after: null,
        });
        if (target.isOwner) await assertOwnerRemains(tx, schoolId);
        await assertAdminReachable(tx, schoolId);
      }
    });
  } catch (err) {
    if (err instanceof LockoutError) { res.status(409).json({ error: err.message }); return; }
    throw err;
  }
  if (geloescht === 0) { res.status(404).json({ error: "User not found" }); return; }
  invalidateUserCache(id);
  res.status(204).send();
});

/**
 * Eigentum vergeben oder entziehen. Nur Eigentuemer, nie am eigenen Konto,
 * und die Schule behaelt mindestens einen Eigentuemer.
 */
router.post("/:id/owner", requireAuth, async (req: AuthRequest, res) => {
  const { id } = req.params as { id: string };
  const { isOwner } = req.body as { isOwner?: unknown };
  if (typeof isOwner !== "boolean") { res.status(400).json({ error: "isOwner muss true oder false sein" }); return; }
  if (!req.user!.isOwner) { res.status(403).json({ error: "Nur Eigentümer können Eigentum übertragen." }); return; }
  if (req.user!.userId === id) { res.status(403).json({ error: "Eigenes Konto ist kein zulässiges Ziel" }); return; }

  const schoolId = schoolIdOf(req);
  let updated: typeof usersTable.$inferSelect | undefined;
  let fehler: "not_found" | "not_approved" | undefined;
  try {
    await db.transaction(async (tx) => {
      const [existing] = await tx.select().from(usersTable)
        .where(and(eq(usersTable.id, id), eq(usersTable.schoolId, schoolId)))
        .for("update");
      if (!existing) { fehler = "not_found"; return; }
      if (isOwner && !existing.isApproved) { fehler = "not_approved"; return; }
      const rows = await tx.update(usersTable).set({ isOwner, updatedAt: new Date() })
        .where(and(eq(usersTable.id, id), eq(usersTable.schoolId, schoolId)))
        .returning();
      updated = rows[0];
      await logRoleChangeTx(tx, {
        schoolId, actorId: req.user!.userId, targetUserId: id, action: isOwner ? "grant_owner" : "revoke_owner",
        before: existing.isOwner, after: isOwner,
      });
      await assertOwnerRemains(tx, schoolId);
    });
  } catch (err) {
    if (err instanceof LockoutError) { res.status(409).json({ error: err.message }); return; }
    throw err;
  }
  if (fehler === "not_found") { res.status(404).json({ error: "User not found" }); return; }
  if (fehler === "not_approved") { res.status(400).json({ error: "Nur freigeschaltete Konten können Eigentümer werden." }); return; }
  invalidateUserCache(id);
  res.json(safeUser(updated!));
});

export default router;
