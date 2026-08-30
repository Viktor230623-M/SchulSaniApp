import { randomUUID } from "crypto";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import {
  chatGroupsTable,
  chatGroupMembersTable,
  chatMessagesTable,
  db,
  newsReportsTable,
  userBlocksTable,
  usersTable,
} from "@workspace/db";
import {
  requireAuth,
  requirePermission,
  schoolIdOf,
  type AuthRequest,
} from "../middlewares/auth";
import { createNotificationForMultipleUsers } from "../services/notifications";
import { z } from "@workspace/api-zod";
import { validate } from "../middlewares/validate";

const router = Router();

const MAX_MEMBERS = 50;
const MAX_TEXT = 200;
const MAX_MESSAGE = 2000;
const MESSAGE_PAGE = 200;

// Chatbeitraege kommen in kurzer Folge; das Limit faengt Flut und Bots ab,
// ohne ein normales Gespraech zu behindern.
const messageLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  message: { error: "Zu viele Nachrichten, bitte kurz warten." },
});

// Meldungen landen in derselben Mod-Queue wie News-Meldungen; das Limit
// drosselt Massenmeldungen.
const reportLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 20,
  message: { error: "Zu viele Meldungen, bitte spaeter erneut." },
});

const groupBody = z.object({
  title: z.string().min(1).max(MAX_TEXT),
  memberIds: z.array(z.string()).max(MAX_MEMBERS).nullish(),
});

const memberBody = z.object({
  userId: z.string().min(1),
});

const messageBody = z.object({
  content: z.string().min(1).max(MAX_MESSAGE),
});

const reportBody = z.object({
  reason: z.string().min(1).max(500),
});

function resolveName(
  row: { firstName: string | null; lastName: string | null },
  id: string,
): string {
  return `${row.firstName ?? ""} ${row.lastName ?? ""}`.trim() || id;
}

// Mitgliedschaft ist das Einlasstor: wer nicht in der Gruppe steht, sieht
// weder Nachrichten noch darf er schreiben. Verwaltung (roster.manage) darf
// Gruppen verwalten, aber Nachrichten bleiben trotzdem Gruppenintern.
async function istMitglied(
  schoolId: string,
  groupId: string,
  userId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: chatGroupMembersTable.id })
    .from(chatGroupMembersTable)
    .where(
      and(
        eq(chatGroupMembersTable.groupId, groupId),
        eq(chatGroupMembersTable.userId, userId),
        eq(chatGroupMembersTable.schoolId, schoolId),
      ),
    );
  return !!row;
}

// Autoren, deren Nachrichten der Nutzer selbst nicht sehen will (Guideline
// 1.2, Block-Funktion) — gleicher Mechanismus wie bei News.
async function blockedAuthorIds(
  userId: string,
  schoolId: string,
): Promise<Set<string>> {
  const rows = await db
    .select({ blockedId: userBlocksTable.blockedId })
    .from(userBlocksTable)
    .where(
      and(
        eq(userBlocksTable.blockerId, userId),
        eq(userBlocksTable.schoolId, schoolId),
      ),
    );
  return new Set(rows.map((r) => r.blockedId));
}

async function loadGroupWithMembers(schoolId: string, groupId: string) {
  const [group] = await db
    .select()
    .from(chatGroupsTable)
    .where(
      and(
        eq(chatGroupsTable.id, groupId),
        eq(chatGroupsTable.schoolId, schoolId),
      ),
    );
  if (!group) return null;
  const members = await db
    .select()
    .from(chatGroupMembersTable)
    .where(
      and(
        eq(chatGroupMembersTable.schoolId, schoolId),
        eq(chatGroupMembersTable.groupId, groupId),
      ),
    )
    .orderBy(asc(chatGroupMembersTable.createdAt));
  return { ...group, members };
}

// GET /chat/groups — alle Gruppen der Schule mit Mitgliedszaehler und
// Kennzeichnung, ob der Anfragende Mitglied ist. Gruppen sind keine Geheimnis:
// die Liste zeigt, welche Dienstgruppen es gibt; die Nachrichten bleiben
// dennoch den Mitgliedern vorbehalten.
router.get("/groups", requireAuth, async (req: AuthRequest, res) => {
  const { userId } = req.user!;
  const schoolId = schoolIdOf(req);
  const groups = await db
    .select()
    .from(chatGroupsTable)
    .where(eq(chatGroupsTable.schoolId, schoolId))
    .orderBy(asc(chatGroupsTable.createdAt));
  if (groups.length === 0) {
    res.json([]);
    return;
  }
  const members = await db
    .select()
    .from(chatGroupMembersTable)
    .where(
      and(
        eq(chatGroupMembersTable.schoolId, schoolId),
        inArray(
          chatGroupMembersTable.groupId,
          groups.map((g) => g.id),
        ),
      ),
    );
  res.json(
    groups.map((g) => {
      const mine = members.filter(
        (m) => m.groupId === g.id && m.userId === userId,
      );
      return {
        ...g,
        memberCount: members.filter((m) => m.groupId === g.id).length,
        isMember: mine.length > 0,
        isMuted: mine.some((m) => m.muted === true),
        members: members
          .filter((m) => m.groupId === g.id)
          .map((m) => ({
            userId: m.userId,
            userName: m.userName,
            muted: m.muted === true,
          })),
      };
    }),
  );
});

// POST /chat/groups — Gruppe anlegen (Dienstplan-Verwaltung).
router.post(
  "/groups",
  requireAuth,
  requirePermission("roster.manage"),
  validate({ body: groupBody }),
  async (req: AuthRequest, res) => {
    const schoolId = schoolIdOf(req);
    const { title, memberIds } = req.body as {
      title: string;
      memberIds?: string[];
    };
    const saubererTitel = (title ?? "").trim();
    if (!saubererTitel) {
      res.status(400).json({ error: "title required" });
      return;
    }
    const id = randomUUID();
    await db.insert(chatGroupsTable).values({
      id,
      schoolId,
      title: saubererTitel,
      createdBy: req.user!.userId,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const clean = Array.from(
      new Set((memberIds ?? []).filter((x) => typeof x === "string")),
    ).slice(0, MAX_MEMBERS);
    if (clean.length > 0) {
      const users = await db
        .select({
          id: usersTable.id,
          firstName: usersTable.firstName,
          lastName: usersTable.lastName,
        })
        .from(usersTable)
        .where(
          and(eq(usersTable.schoolId, schoolId), inArray(usersTable.id, clean)),
        );
      if (users.length > 0) {
        await db.insert(chatGroupMembersTable).values(
          users.map((u) => ({
            id: randomUUID(),
            schoolId,
            groupId: id,
            userId: u.id,
            userName: resolveName(u, u.id),
            createdAt: new Date(),
          })),
        );
      }
    }
    res.status(201).json(await loadGroupWithMembers(schoolId, id));
  },
);

router.patch(
  "/groups/:id",
  requireAuth,
  requirePermission("roster.manage"),
  validate({ body: groupBody.partial({ memberIds: true }) }),
  async (req: AuthRequest, res) => {
    const schoolId = schoolIdOf(req);
    const { title } = req.body as { title?: string };
    const [updated] = await db
      .update(chatGroupsTable)
      .set({ title: (title ?? "").trim() || undefined, updatedAt: new Date() })
      .where(
        and(
          eq(chatGroupsTable.id, req.params.id as string),
          eq(chatGroupsTable.schoolId, schoolId),
        ),
      )
      .returning();
    if (!updated) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.json(await loadGroupWithMembers(schoolId, updated.id));
  },
);

// DELETE /chat/groups/:id — Gruppe samt Nachrichten entfernen (Dienstplan-
// Verwaltung). Keine Tombstones: eine geloeschte Gruppe ist geloescht.
router.delete(
  "/groups/:id",
  requireAuth,
  requirePermission("roster.manage"),
  async (req: AuthRequest, res) => {
    const schoolId = schoolIdOf(req);
    const groupId = req.params.id as string;
    const deleted = await db
      .delete(chatGroupsTable)
      .where(
        and(
          eq(chatGroupsTable.id, groupId),
          eq(chatGroupsTable.schoolId, schoolId),
        ),
      )
      .returning();
    if (deleted.length === 0) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    await db
      .delete(chatGroupMembersTable)
      .where(
        and(
          eq(chatGroupMembersTable.groupId, groupId),
          eq(chatGroupMembersTable.schoolId, schoolId),
        ),
      );
    await db
      .delete(chatMessagesTable)
      .where(
        and(
          eq(chatMessagesTable.groupId, groupId),
          eq(chatMessagesTable.schoolId, schoolId),
        ),
      );
    res.status(204).end();
  },
);

// POST /chat/groups/:id/members — Mitglied hinzufuegen (Dienstplan-Verwaltung).
router.post(
  "/groups/:id/members",
  requireAuth,
  requirePermission("roster.manage"),
  validate({ body: memberBody }),
  async (req: AuthRequest, res) => {
    const schoolId = schoolIdOf(req);
    const group = await loadGroupWithMembers(schoolId, req.params.id as string);
    if (!group) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (group.members.length >= MAX_MEMBERS) {
      res.status(400).json({ error: "member limit reached" });
      return;
    }
    const [user] = await db
      .select({
        id: usersTable.id,
        firstName: usersTable.firstName,
        lastName: usersTable.lastName,
      })
      .from(usersTable)
      .where(
        and(
          eq(usersTable.id, (req.body as { userId: string }).userId),
          eq(usersTable.schoolId, schoolId),
        ),
      );
    if (!user) {
      res.status(400).json({ error: "user not found in this school" });
      return;
    }
    await db
      .insert(chatGroupMembersTable)
      .values({
        id: randomUUID(),
        schoolId,
        groupId: group.id,
        userId: user.id,
        userName: resolveName(user, user.id),
        createdAt: new Date(),
      })
      .onConflictDoNothing();
    res.status(201).json(await loadGroupWithMembers(schoolId, group.id));
  },
);

// DELETE /chat/groups/:id/members/:userId — Mitglied entfernen (Dienstplan-
// Verwaltung).
router.delete(
  "/groups/:id/members/:userId",
  requireAuth,
  requirePermission("roster.manage"),
  async (req: AuthRequest, res) => {
    const schoolId = schoolIdOf(req);
    const deleted = await db
      .delete(chatGroupMembersTable)
      .where(
        and(
          eq(chatGroupMembersTable.groupId, req.params.id as string),
          eq(chatGroupMembersTable.userId, req.params.userId as string),
          eq(chatGroupMembersTable.schoolId, schoolId),
        ),
      )
      .returning();
    if (deleted.length === 0) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.json(await loadGroupWithMembers(schoolId, req.params.id as string));
  },
);

// POST /chat/groups/:id/join — Selbstbeitritt, wie beim Dienstplan (join).
// Jede:r aus der Schule darf einer Dienstgruppe beitreten; raus geht es
// denselben Weg (leave), ohne Verwaltung.
router.post("/groups/:id/join", requireAuth, async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const group = await loadGroupWithMembers(schoolId, req.params.id as string);
  if (!group) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if (group.members.length >= MAX_MEMBERS) {
    res.status(400).json({ error: "member limit reached" });
    return;
  }
  const [user] = await db
    .select({
      id: usersTable.id,
      firstName: usersTable.firstName,
      lastName: usersTable.lastName,
    })
    .from(usersTable)
    .where(
      and(
        eq(usersTable.id, req.user!.userId),
        eq(usersTable.schoolId, schoolId),
      ),
    );
  if (!user) {
    res.status(400).json({ error: "user not found in this school" });
    return;
  }
  await db
    .insert(chatGroupMembersTable)
    .values({
      id: randomUUID(),
      schoolId,
      groupId: group.id,
      userId: user.id,
      userName: resolveName(user, user.id),
      createdAt: new Date(),
    })
    .onConflictDoNothing();
  res.status(201).json(await loadGroupWithMembers(schoolId, group.id));
});

// POST /chat/groups/:id/leave — selbst austragen.
router.post("/groups/:id/leave", requireAuth, async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const deleted = await db
    .delete(chatGroupMembersTable)
    .where(
      and(
        eq(chatGroupMembersTable.groupId, req.params.id as string),
        eq(chatGroupMembersTable.userId, req.user!.userId),
        eq(chatGroupMembersTable.schoolId, schoolId),
      ),
    )
    .returning();
  if (deleted.length === 0) {
    res.status(404).json({ error: "Not a member" });
    return;
  }
  res.json(await loadGroupWithMembers(schoolId, req.params.id as string));
});

// POST /chat/groups/:id/mute — eigene Stummschaltung. Stummgeschaltete
// Mitglieder erhalten fuer neue Nachrichten dieser Gruppe keinen Push.
router.post("/groups/:id/mute", requireAuth, async (req: AuthRequest, res) => {
  const { userId } = req.user!;
  const schoolId = schoolIdOf(req);
  const muted = req.body?.muted === true;
  const [updated] = await db
    .update(chatGroupMembersTable)
    .set({ muted })
    .where(
      and(
        eq(chatGroupMembersTable.groupId, req.params.id as string),
        eq(chatGroupMembersTable.userId, userId),
        eq(chatGroupMembersTable.schoolId, schoolId),
      ),
    )
    .returning();
  if (!updated) {
    res.status(404).json({ error: "Nur Mitglieder koennen stummschalten." });
    return;
  }
  res.json({ ok: true, muted });
});

// GET /chat/groups/:id/messages — Nachrichten der Gruppe, aelteste zuerst.
// Nur Mitglieder sehen den Verlauf; blockierte Autoren verschwinden aus der
// eigenen Ansicht; entfernte Nachrichten sieht nur das Mod-Team.
router.get(
  "/groups/:id/messages",
  requireAuth,
  async (req: AuthRequest, res) => {
    const { userId } = req.user!;
    const schoolId = schoolIdOf(req);
    const groupId = req.params.id as string;
    if (!(await istMitglied(schoolId, groupId, userId))) {
      res
        .status(403)
        .json({ error: "Nur Mitglieder koennen diese Gruppe lesen." });
      return;
    }
    const canModerate = (req.user!.permissions ?? []).includes("news.moderate");
    const blocked = await blockedAuthorIds(userId, schoolId);
    const rows = await db
      .select()
      .from(chatMessagesTable)
      .where(
        and(
          eq(chatMessagesTable.groupId, groupId),
          eq(chatMessagesTable.schoolId, schoolId),
        ),
      )
      .orderBy(desc(chatMessagesTable.createdAt))
      .limit(MESSAGE_PAGE);
    const ordered = rows.reverse();
    res.json(
      ordered
        .filter(
          (m) =>
            m.status === "visible" || (canModerate && m.status === "removed"),
        )
        .filter((m) => !blocked.has(m.authorId))
        .map((m) => ({ ...m, isMine: m.authorId === userId })),
    );
  },
);

// POST /chat/groups/:id/messages — Nachricht schreiben. Nur Mitglieder; die
// uebrigen Gruppenmitglieder bekommen einen inhaltsleeren Push (die App holt
// die Details selbst — kein Chatinhalt in den Payloads).
router.post(
  "/groups/:id/messages",
  requireAuth,
  messageLimiter,
  validate({ body: messageBody }),
  async (req: AuthRequest, res) => {
    const { userId } = req.user!;
    const schoolId = schoolIdOf(req);
    const groupId = req.params.id as string;
    if (!(await istMitglied(schoolId, groupId, userId))) {
      res
        .status(403)
        .json({ error: "Nur Mitglieder koennen in diese Gruppe schreiben." });
      return;
    }
    const [group] = await db
      .select()
      .from(chatGroupsTable)
      .where(
        and(
          eq(chatGroupsTable.id, groupId),
          eq(chatGroupsTable.schoolId, schoolId),
        ),
      );
    if (!group) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const content = (req.body as { content: string }).content.trim();
    const [user] = await db
      .select({
        firstName: usersTable.firstName,
        lastName: usersTable.lastName,
      })
      .from(usersTable)
      .where(and(eq(usersTable.id, userId), eq(usersTable.schoolId, schoolId)));
    const message = {
      id: randomUUID(),
      schoolId,
      groupId,
      authorId: userId,
      authorName: resolveName(
        user ?? { firstName: null, lastName: null },
        userId,
      ),
      content,
      status: "visible" as const,
      removedById: null,
      removedAt: null,
      createdAt: new Date(),
    };
    const [created] = await db
      .insert(chatMessagesTable)
      .values(message)
      .returning();
    const members = await db
      .select({
        userId: chatGroupMembersTable.userId,
        muted: chatGroupMembersTable.muted,
      })
      .from(chatGroupMembersTable)
      .where(
        and(
          eq(chatGroupMembersTable.groupId, groupId),
          eq(chatGroupMembersTable.schoolId, schoolId),
        ),
      );
    // Push nur an nicht stummgeschaltete andere Mitglieder: ohne das Mute
    // flutete jede Nachricht alle Gruppenmitglieder.
    const empfaenger = members
      .filter((m) => m.userId !== userId && m.muted !== true)
      .map((m) => m.userId);
    if (empfaenger.length > 0) {
      createNotificationForMultipleUsers(empfaenger, {
        schoolId,
        type: "chat",
        title: group.title,
        body: content.length > 120 ? `${content.slice(0, 120)}…` : content,
        relatedId: groupId,
      }).catch(console.error);
    }
    res.status(201).json({ ...created, isMine: true });
  },
);

// DELETE /chat/messages/:id — Nachricht entfernen. Autor selbst oder Mod
// (news.moderate); entfernt heisst status 'removed', die Zeile bleibt fuer den
// Abarbeitungs-Nachweis stehen.
router.delete("/messages/:id", requireAuth, async (req: AuthRequest, res) => {
  const { userId } = req.user!;
  const schoolId = schoolIdOf(req);
  const canModerate = (req.user!.permissions ?? []).includes("news.moderate");
  const [message] = await db
    .select()
    .from(chatMessagesTable)
    .where(
      and(
        eq(chatMessagesTable.id, req.params.id as string),
        eq(chatMessagesTable.schoolId, schoolId),
      ),
    );
  if (!message) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if (message.authorId !== userId && !canModerate) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  const [updated] = await db
    .update(chatMessagesTable)
    .set({
      status: "removed",
      removedById: userId,
      removedAt: new Date(),
    })
    .where(eq(chatMessagesTable.id, message.id))
    .returning();
  res.json({ id: updated.id, status: updated.status });
});

// POST /chat/messages/:id/report — Nachricht melden (Guideline 1.2). Nur
// Mitglieder der Gruppe koennen ihre eigenen Nachrichten melden — fremde
// Inhalte sind fuer sie unsichtbar, also nicht meldbar.
router.post(
  "/messages/:id/report",
  requireAuth,
  reportLimiter,
  validate({ body: reportBody }),
  async (req: AuthRequest, res) => {
    const { userId } = req.user!;
    const schoolId = schoolIdOf(req);
    const [message] = await db
      .select()
      .from(chatMessagesTable)
      .where(
        and(
          eq(chatMessagesTable.id, req.params.id as string),
          eq(chatMessagesTable.schoolId, schoolId),
        ),
      );
    if (!message) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (!(await istMitglied(schoolId, message.groupId, userId))) {
      res.status(403).json({
        error: "Nur Mitglieder koennen Nachrichten dieser Gruppe melden.",
      });
      return;
    }
    if (message.authorId === userId) {
      res
        .status(400)
        .json({ error: "Eigene Nachrichten koennen nicht gemeldet werden." });
      return;
    }
    if (message.status !== "visible") {
      res
        .status(400)
        .json({ error: "Nur sichtbare Nachrichten koennen gemeldet werden." });
      return;
    }
    const inserted = await db
      .insert(newsReportsTable)
      .values({
        id: randomUUID(),
        schoolId,
        targetType: "chat_message",
        targetId: message.id,
        reporterId: userId,
        reason: (req.body as { reason: string }).reason.trim(),
        status: "open" as const,
        createdAt: new Date(),
      })
      .onConflictDoNothing({
        target: [
          newsReportsTable.targetType,
          newsReportsTable.targetId,
          newsReportsTable.reporterId,
        ],
      })
      .returning();
    if (inserted.length === 0) {
      res
        .status(409)
        .json({ error: "Du hast diese Nachricht bereits gemeldet." });
      return;
    }
    res.status(201).json(inserted[0]);
  },
);

export default router;
