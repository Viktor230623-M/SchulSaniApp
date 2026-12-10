import { randomUUID } from "crypto";
import { Router } from "express";
import { and, desc, eq, inArray, notInArray, or, sql, type SQL } from "drizzle-orm";
import { db, incidentReportsTable, missionsTable, missionActivityLogTable, usersTable, type Mission } from "@workspace/db";
import { requireAuth, requirePermission, schoolIdOf, type AuthRequest } from "../middlewares/auth";
import { z } from "@workspace/api-zod";
import { validate } from "../middlewares/validate";
import { addDismissal, getDismissedFor, removeDismissal } from "../data/dismissals";
import { notifyOnDutyUsers, notifyUser } from "../services/notifications";
import { serializeMission, type ReportState } from "../lib/missionSerialization";
import { logError } from "../lib/logger";


async function logMissionAction(
  userId: string,
  missionId: string,
  missionTitle: string,
  action: "accepted" | "dismissed" | "completed" | "unanswered",
  schoolId: string
): Promise<void> {
  const now = new Date();
  const [user] = await db
    .select({ firstName: usersTable.firstName, lastName: usersTable.lastName })
    .from(usersTable)
    .where(and(eq(usersTable.id, userId), eq(usersTable.schoolId, schoolId)));
  const userName = user ? `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() : userId;
  const dayKey = now.toISOString().split("T")[0]!;
  const d = new Date(now);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const w1 = new Date(d.getFullYear(), 0, 4);
  const wn = 1 + Math.round(((d.getTime() - w1.getTime()) / 86400000 - 3 + ((w1.getDay() + 6) % 7)) / 7);
  const weekKey = `${d.getFullYear()}-W${String(wn).padStart(2, "0")}`;
  await db.insert(missionActivityLogTable).values({
    id: randomUUID(), schoolId, userId, userName, missionId, missionTitle, action, weekKey, dayKey, createdAt: now,
  }).onConflictDoNothing();
}

const router = Router();

/** Dokumentationsstand je Einsatz mit Erste-Hilfe-Vermerk, aus den verknuepften Berichten. */
export async function reportStatesFor(schoolId: string, missions: readonly Mission[]): Promise<Map<string, ReportState>> {
  const ids = missions.filter((m) => m.documentationRequired).map((m) => m.id);
  const states = new Map<string, ReportState>();
  if (ids.length === 0) return states;
  const rows = await db
    .select({
      missionId: incidentReportsTable.missionId,
      completed: sql<boolean>`bool_or(${incidentReportsTable.status} = 'submitted')`,
    })
    .from(incidentReportsTable)
    .where(and(eq(incidentReportsTable.schoolId, schoolId), inArray(incidentReportsTable.missionId, ids)))
    .groupBy(incidentReportsTable.missionId);
  for (const r of rows) if (r.missionId) states.set(r.missionId, r.completed ? "completed" : "draft");
  return states;
}

async function respond(req: AuthRequest, m: Mission) {
  const states = await reportStatesFor(schoolIdOf(req), [m]);
  return serializeMission(m, req.user!.permissions, states.get(m.id));
}

router.get("/", requireAuth, async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const { userId } = req.user!;
  const perms = req.user!.permissions ?? [];

  // Ohne missions.view_all: eigene Alarme, mir zugewiesene Einsaetze und, wer
  // Einsaetze uebernehmen darf, offene Alarme.
  const mine: SQL[] = [eq(missionsTable.requestedBy, userId), eq(missionsTable.assignedParamedicId, userId)];
  if (perms.includes("missions.respond")) mine.push(eq(missionsTable.status, "pending"));
  const all = await db.select().from(missionsTable)
    .where(and(
      eq(missionsTable.schoolId, schoolId),
      notInArray(missionsTable.status, ["rejected", "archived"]),
      perms.includes("missions.view_all") ? undefined : or(...mine),
    ))
    .orderBy(desc(missionsTable.requestedAt));
  const dismissed = await getDismissedFor(userId, schoolId);
  const visible = all.filter((m) => !dismissed.has(m.id));
  const states = await reportStatesFor(schoolId, visible);
  res.json(visible.map((m) => serializeMission(m, perms, states.get(m.id))));
});

// patientInfo und scheduledFor schicken nur noch aeltere App-Versionen. Sie
// werden angenommen und verworfen (Entscheidung D2), damit ein Alarm nie an
// einem alten Client scheitert.
const missionCreateBody = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  location: z.string().min(1).max(200),
  priority: z.enum(["high", "medium", "low"]).optional(),
  scheduledFor: z.unknown().optional(),
  patientInfo: z.unknown().optional(),
});

router.post("/", requireAuth, requirePermission("missions.create"), validate({ body: missionCreateBody }), async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const { title, description, location, priority } = req.body as z.infer<typeof missionCreateBody>;
  const [created] = await db.insert(missionsTable).values({
    id: randomUUID(),
    title,
    description: description ?? "",
    location,
    priority: priority ?? "medium",
    status: "pending",
    requestedAt: new Date(),
    requestedBy: req.user!.userId,
    schoolId,
  }).returning();

  notifyOnDutyUsers({
    schoolId,
    type: "mission_created",
    title: "Neue Mission",
    body: `${title} - ${location}`,
    priority: priority === "high" ? "high" : "normal",
    relatedId: created!.id,
  }).catch((err) => logError("Mission notification failed", err, { requestId: res.locals.requestId }));

  res.status(201).json(serializeMission(created!, req.user!.permissions));
});

router.post("/:id/accept", requireAuth, requirePermission("missions.respond"), async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const missionId = req.params.id as string;
  // Pruefen und Schreiben in einer Anweisung: Zwei gleichzeitige Annahmen
  // duerfen nicht beide den Status "pending" lesen und dann nacheinander
  // schreiben. Die zweite UPDATE wartet auf die Zeilensperre der ersten,
  // prueft die Bedingung danach erneut und trifft keine Zeile mehr.
  const [m] = await db.update(missionsTable)
    .set({ status: "accepted", assignedParamedicId: req.user!.userId, acceptedAt: new Date() })
    .where(and(eq(missionsTable.id, missionId), eq(missionsTable.schoolId, schoolId), eq(missionsTable.status, "pending")))
    .returning();
  if (!m) {
    const [existing] = await db.select({ id: missionsTable.id }).from(missionsTable)
      .where(and(eq(missionsTable.id, missionId), eq(missionsTable.schoolId, schoolId)));
    if (!existing) { res.status(404).json({ error: "Not found" }); return; }
    res.status(409).json({ error: "Mission is not pending" });
    return;
  }

  notifyUser(m.requestedBy ?? "unknown", {
    schoolId,
    type: "mission_assigned",
    title: "Mission angenommen",
    body: `Deine Mission "${m.title}" wurde angenommen`,
    relatedId: m.id,
  }).catch((err) => logError("Mission notification failed", err, { requestId: res.locals.requestId }));

  logMissionAction(req.user!.userId, m.id, m.title, "accepted", schoolId).catch((err) => logError("Mission activity logging failed", err, { requestId: res.locals.requestId }));

  res.json(serializeMission(m, req.user!.permissions));
});

router.post("/:id/dismiss", requireAuth, requirePermission("missions.respond"), async (req: AuthRequest, res) => {
  const missionId = req.params.id as string;
  const schoolId = schoolIdOf(req);
  const [existing] = await db.select({ id: missionsTable.id }).from(missionsTable).where(and(eq(missionsTable.id, missionId), eq(missionsTable.schoolId, schoolId)));
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  await addDismissal(req.user!.userId, missionId, schoolId);
  const [mission] = await db.select({ title: missionsTable.title }).from(missionsTable).where(and(eq(missionsTable.id, missionId), eq(missionsTable.schoolId, schoolId)));
  if (mission) logMissionAction(req.user!.userId, missionId, mission.title, "dismissed", schoolId).catch((err) => logError("Mission activity logging failed", err, { requestId: res.locals.requestId }));
  res.json({ success: true, missionId });
});

router.post("/:id/undismiss", requireAuth, requirePermission("missions.respond"), async (req: AuthRequest, res) => {
  const missionId = req.params.id as string;
  const schoolId = schoolIdOf(req);
  const [existing] = await db.select({ id: missionsTable.id }).from(missionsTable).where(and(eq(missionsTable.id, missionId), eq(missionsTable.schoolId, schoolId)));
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  await removeDismissal(req.user!.userId, missionId, schoolId);
  res.json({ success: true, missionId });
});

router.post("/:id/arrive", requireAuth, requirePermission("missions.respond"), async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const { userId } = req.user!;
  const missionId = req.params.id as string;
  const [m] = await db.update(missionsTable)
    .set({ arrivedAt: new Date() })
    .where(and(
      eq(missionsTable.id, missionId), eq(missionsTable.schoolId, schoolId), eq(missionsTable.status, "accepted"),
      eq(missionsTable.assignedParamedicId, userId), sql`${missionsTable.arrivedAt} IS NULL`,
    ))
    .returning();
  if (m) { res.json(await respond(req, m)); return; }

  const [existing] = await db.select().from(missionsTable)
    .where(and(eq(missionsTable.id, missionId), eq(missionsTable.schoolId, schoolId)));
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  if (existing.assignedParamedicId !== userId) { res.status(403).json({ error: "Forbidden" }); return; }
  if (existing.status !== "accepted") { res.status(409).json({ error: "Mission is not accepted" }); return; }
  // Bereits vor Ort: wiederholtes Tippen aendert den ersten Zeitpunkt nicht.
  res.json(await respond(req, existing));
});

router.post("/:id/reject", requireAuth, requirePermission("missions.moderate"), async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const missionId = req.params.id as string;
  const [m] = await db.update(missionsTable).set({ status: "rejected" })
    .where(and(eq(missionsTable.id, missionId), eq(missionsTable.schoolId, schoolId), inArray(missionsTable.status, ["pending", "accepted"])))
    .returning();
  if (m) { res.json(serializeMission(m, req.user!.permissions)); return; }
  const [existing] = await db.select({ id: missionsTable.id }).from(missionsTable)
    .where(and(eq(missionsTable.id, missionId), eq(missionsTable.schoolId, schoolId)));
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  res.status(409).json({ error: "Mission is already closed" });
});

// Abschluss mit einer Entscheidung: Erste Hilfe geleistet (dann ist ein Bericht
// faellig) oder ein Grund, warum keine noetig war. Freitext nimmt der Einsatz
// nicht mehr auf; aeltere Clients schicken `notes`, das verworfen wird.
const missionCompleteBody = z.discriminatedUnion("firstAidGiven", [
  z.object({ firstAidGiven: z.literal(true) }),
  z.object({ firstAidGiven: z.literal(false), closeReason: z.enum(["no_help_needed", "false_alarm"]) }),
]);

router.post("/:id/complete", requireAuth, validate({ body: missionCompleteBody }), async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const { userId } = req.user!;
  const missionId = req.params.id as string;
  const perms = req.user!.permissions ?? [];
  const isModerator = perms.includes("missions.moderate");
  const canRespond = perms.includes("missions.respond");
  if (!isModerator && !canRespond) { res.status(403).json({ error: "Forbidden" }); return; }
  const decision = req.body as z.infer<typeof missionCompleteBody>;

  // Pruefen und Schreiben in einer Anweisung, wie beim Annehmen: ein zweiter
  // Abschluss trifft keine Zeile mehr und ueberschreibt die Entscheidung nicht.
  const [m] = await db.update(missionsTable)
    .set({
      status: "completed",
      completedAt: new Date(),
      completedBy: userId,
      documentationRequired: decision.firstAidGiven,
      closeReason: decision.firstAidGiven ? null : decision.closeReason,
    })
    .where(and(
      eq(missionsTable.id, missionId),
      eq(missionsTable.schoolId, schoolId),
      isModerator
        ? inArray(missionsTable.status, ["pending", "accepted"])
        : and(eq(missionsTable.status, "accepted"), eq(missionsTable.assignedParamedicId, userId)),
    ))
    .returning();

  if (!m) {
    const [existing] = await db.select().from(missionsTable)
      .where(and(eq(missionsTable.id, missionId), eq(missionsTable.schoolId, schoolId)));
    if (!existing) { res.status(404).json({ error: "Not found" }); return; }
    if (!isModerator && existing.assignedParamedicId !== userId) {
      res.status(403).json({ error: "Forbidden – only the assigned responder or leadership can complete this mission" });
      return;
    }
    res.status(409).json({ error: "Mission cannot be completed in its current state" });
    return;
  }

  if (decision.firstAidGiven) {
    // Schon angelegte Berichte zu diesem Einsatz werden damit Dokumentation (D1).
    await db.update(incidentReportsTable)
      .set({ documentationRequired: true, documentationRequiredAt: m.completedAt })
      .where(and(
        eq(incidentReportsTable.schoolId, schoolId),
        eq(incidentReportsTable.missionId, m.id),
        eq(incidentReportsTable.documentationRequired, false),
      ));
  }

  if (m.assignedParamedicId && m.assignedParamedicId !== userId) {
    notifyUser(m.assignedParamedicId, {
      schoolId,
      type: "mission_completed",
      title: "Mission abgeschlossen",
      body: `Die Mission "${m.title}" wurde abgeschlossen`,
      relatedId: m.id,
    }).catch((err) => logError("Mission notification failed", err, { requestId: res.locals.requestId }));
  }
  if (m.assignedParamedicId) {
    logMissionAction(m.assignedParamedicId, m.id, m.title, "completed", schoolId).catch((err) => logError("Mission activity logging failed", err, { requestId: res.locals.requestId }));
  }

  res.json(await respond(req, m));
});

export default router;
