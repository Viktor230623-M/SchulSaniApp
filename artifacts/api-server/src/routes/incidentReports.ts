import { randomUUID } from "crypto";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { db, incidentAddendaTable, incidentReportsTable, missionsTable, reportDiscardLogTable, schoolDeksTable, usersTable } from "@workspace/db";
import { z } from "@workspace/api-zod";
import { validate } from "../middlewares/validate";
import { requireAuth, requirePermission, schoolIdOf, type AuthRequest } from "../middlewares/auth";
import { notifyUser } from "../services/notifications";
import { logReportAccess } from "../lib/reportAccessLog";
import { withoutReportPlaintext } from "../lib/reportSerialization";
import { loadRolePermissions } from "../lib/rolePermissions";
import { logError } from "../lib/logger";

// Der Server sieht den Inhalt eines Einsatzprotokolls nie im Klartext: Alle
// Gesundheitsfelder liegen nur als Chiffrat (content_encrypted) vor, das der
// Client mit dem schulweiten Datenschluessel erzeugt. Diese Route verwaltet
// ausschliesslich Metadaten und das Chiffrat.
const MAX_CONTENT_LENGTH = 200_000;

function isValidContent(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_CONTENT_LENGTH && /^[A-Za-z0-9+/=_-]+$/.test(value);
}

function isValidKeyVersion(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 100000;
}

// Ein Chiffrat verweist auf einen DEK per Version. Existiert diese Version
// fuer die Schule nicht, waere die Zeile unentschluesselbar -- vor allem bei
// unveraenderlichen Nachtraegen faengt das ein defekter Export sonst nie ab.
async function schoolKeyVersionExists(schoolId: string, version: number): Promise<boolean> {
  const [row] = await db
    .select({ version: schoolDeksTable.version })
    .from(schoolDeksTable)
    .where(and(eq(schoolDeksTable.schoolId, schoolId), eq(schoolDeksTable.version, version)));
  return !!row;
}

function canAccessReport(
  report: typeof incidentReportsTable.$inferSelect,
  userId: string,
  perms: readonly string[]
): boolean {
  if (perms.includes("reports.read_all")) return true;
  const responderIds = (report.responderIdsJson as string[] | null) ?? [];
  return report.authorId === userId || responderIds.includes(userId);
}

// Entwurf bearbeiten, einreichen oder verwerfen: Autor mit reports.write oder
// reports.read_all. Wer das Schreibrecht verloren hat, aendert nichts mehr.
function canWriteDraft(
  report: typeof incidentReportsTable.$inferSelect,
  userId: string,
  perms: readonly string[]
): boolean {
  if (perms.includes("reports.read_all")) return true;
  return report.authorId === userId && perms.includes("reports.write");
}

const MAX_RESPONDERS = 30;

/** Helfer-IDs aus dem Rumpf; null bei ungueltiger Form. */
function parseResponders(value: unknown, fallback: string): string[] | null {
  if (!Array.isArray(value)) return [fallback];
  if (value.length > MAX_RESPONDERS) return null;
  if (!value.every((v) => typeof v === "string" && v.length > 0 && v.length <= 100)) return null;
  return [...new Set(value as string[])];
}

// Neu hinzugefuegte Helfer muessen zur Schule gehoeren. Bereits gespeicherte
// Kennungen bleiben erlaubt, damit ein Bericht nach einer Kontoloeschung
// (Pseudonym "geloescht") weiter bearbeitet werden kann.
async function respondersInSchool(schoolId: string, responders: string[], alreadyStored: string[] = []): Promise<boolean> {
  const added = responders.filter((id) => !alreadyStored.includes(id));
  if (added.length === 0) return true;
  const found = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(and(eq(usersTable.schoolId, schoolId), inArray(usersTable.id, added)));
  return found.length === added.length;
}

// Hangt den Missionstitel an, damit der Client "Protokoll <Einsatztitel>"
// anzeigen kann, ohne die Mission separat laden zu muessen.
type ReportLike = { missionId?: string | null };
async function withMissionTitles<T extends ReportLike>(
  schoolId: string,
  reports: T[]
): Promise<(T & { missionTitle: string | null })[]> {
  const missionIds = [...new Set(reports.map((r) => r.missionId).filter((m): m is string => !!m))];
  if (missionIds.length === 0) return reports.map((r) => ({ ...r, missionTitle: null }));

  const missions = await db
    .select({ id: missionsTable.id, title: missionsTable.title })
    .from(missionsTable)
    .where(and(eq(missionsTable.schoolId, schoolId), inArray(missionsTable.id, missionIds)));
  const byId = new Map(missions.map((m) => [m.id, m.title]));
  return reports.map((r) => ({ ...r, missionTitle: r.missionId ? (byId.get(r.missionId) ?? null) : null }));
}

// Nachtraege eines Protokolls, aelteste zuerst. Nur Chiffrat plus die vom
// Server gefuehrten Angaben -- Autor und Zeitpunkt stehen in der Zeile, nicht
// im verschluesselten Inhalt.
async function addendaOf(reportId: string) {
  return db
    .select({
      id: incidentAddendaTable.id,
      reportId: incidentAddendaTable.reportId,
      authorId: incidentAddendaTable.authorId,
      contentEncrypted: incidentAddendaTable.contentEncrypted,
      contentKeyVersion: incidentAddendaTable.contentKeyVersion,
      createdAt: incidentAddendaTable.createdAt,
    })
    .from(incidentAddendaTable)
    .where(eq(incidentAddendaTable.reportId, reportId))
    .orderBy(asc(incidentAddendaTable.createdAt));
}

const router = Router();
const reportCreateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  message: { error: "Zu viele Protokolle, bitte kurz warten." },
});
const addendumLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  keyGenerator: (req) => (req as AuthRequest).user?.userId ?? req.ip ?? "unknown",
  message: { error: "Zu viele Nachtraege, bitte kurz warten." },
});
const MAX_ADDENDA_PER_REPORT = 50;

// GET / — list reports (scope by access). Nur Metadaten plus Chiffrat; die
// Klartextfelder sind Teil von content_encrypted und bleiben auf dem Geraet.
router.get("/", requireAuth, async (req: AuthRequest, res) => {
  const { userId } = req.user!;
  const schoolId = schoolIdOf(req);
  const perms: readonly string[] = req.user!.permissions ?? [];
  const { missionId, status, mine, archived } = req.query;

  // Archiv ist ein Filter, keine Loeschung: ohne ?archived=true nur aktive Berichte.
  let all = await db
    .select()
    .from(incidentReportsTable)
    .where(and(
      eq(incidentReportsTable.schoolId, schoolId),
      archived === "true" ? isNotNull(incidentReportsTable.archivedAt) : isNull(incidentReportsTable.archivedAt),
    ))
    .orderBy(desc(incidentReportsTable.createdAt));

  if (missionId) all = all.filter((r) => r.missionId === missionId);
  if (status) all = all.filter((r) => r.status === status);

  const accessible = all.filter((r) => {
    if (mine === "true") return r.authorId === userId;
    return canAccessReport(r, userId, perms);
  });

  // Ob der Aufrufer Inhalte entschluesseln kann, entscheidet sein Client an
  // der Schluesselverteilung (DEK-Umschlag) -- der Server sieht es nicht.
  await logReportAccess({
    schoolId,
    userId,
    action: "list",
    patientVisible: false,
    count: accessible.length,
  });

  const withTitles = await withMissionTitles(schoolId, accessible);
  res.json(withTitles.map((report) => withoutReportPlaintext(report)));
});

// GET /:id — single report
// Auswahl der Helfer im Bericht. Bewusst nicht /users: wer Berichte schreibt,
// sieht nur Kennung und Namen der Mitglieder, die Einsaetze uebernehmen oder
// Berichte schreiben -- keine E-Mail, Rolle, Rechte oder Kontodaten.
router.get("/responder-candidates", requireAuth, requirePermission("reports.write"), async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const [rows, permissions] = await Promise.all([
    db.select({ id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, role: usersTable.role, isOwner: usersTable.isOwner })
      .from(usersTable)
      .where(and(eq(usersTable.schoolId, schoolId), eq(usersTable.isApproved, true))),
    loadRolePermissions(schoolId),
  ]);
  const candidates = rows
    .filter((u) => u.isOwner || (permissions[u.role] ?? []).some((p) => p === "missions.respond" || p === "reports.write"))
    .map((u) => ({ id: u.id, name: `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() }))
    .filter((u) => u.name.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name, "de"));
  res.json(candidates);
});

router.get("/:id", requireAuth, async (req: AuthRequest, res) => {
  const { userId } = req.user!;
  const schoolId = schoolIdOf(req);
  const perms: readonly string[] = req.user!.permissions ?? [];
  const [report] = await db
    .select()
    .from(incidentReportsTable)
    .where(and(eq(incidentReportsTable.id, (req.params.id as string)), eq(incidentReportsTable.schoolId, schoolId)));

  if (!report) { res.status(404).json({ error: "Not found" }); return; }
  if (!canAccessReport(report, userId, perms)) { res.status(403).json({ error: "Forbidden" }); return; }

  await logReportAccess({
    schoolId,
    userId,
    reportId: report.id,
    action: "detail",
    patientVisible: false,
  });

  const [withTitle] = await withMissionTitles(schoolId, [report]);
  res.json({ ...withoutReportPlaintext(withTitle), addenda: await addendaOf(report.id) });
});

// POST / — create draft. Der Client verschluesselt den gesamten Inhalt und
// schickt nur Metadaten plus Chiffrat; der Titel liegt im Chiffrat.
router.post("/", requireAuth, requirePermission("reports.write"), reportCreateLimiter, async (req: AuthRequest, res) => {
  const { userId } = req.user!;
  const schoolId = schoolIdOf(req);
  const body = req.body as Record<string, unknown>;

  const contentEncrypted = isValidContent(body["contentEncrypted"]) ? body["contentEncrypted"] : null;
  const contentKeyVersion = isValidKeyVersion(body["contentKeyVersion"]) ? body["contentKeyVersion"] : null;
  if (!contentEncrypted || !contentKeyVersion) {
    res.status(400).json({ error: "contentEncrypted und contentKeyVersion sind erforderlich." });
    return;
  }
  if (!(await schoolKeyVersionExists(schoolId, contentKeyVersion))) {
    res.status(400).json({ error: "Schluesselversion existiert nicht fuer diese Schule." });
    return;
  }

  const missionId = typeof body["missionId"] === "string" ? body["missionId"] : null;
  const suppliedClientDraftId = body["clientDraftId"];
  const clientDraftId = suppliedClientDraftId === undefined ? null :
    typeof suppliedClientDraftId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(suppliedClientDraftId)
      ? suppliedClientDraftId
      : null;
  if (suppliedClientDraftId !== undefined && !clientDraftId) {
    res.status(400).json({ error: "clientDraftId muss eine UUID sein." });
    return;
  }

  if (clientDraftId) {
    const [existing] = await db.select().from(incidentReportsTable).where(and(
      eq(incidentReportsTable.id, clientDraftId),
      eq(incidentReportsTable.schoolId, schoolId),
    ));
    if (existing) {
      if (existing.authorId !== userId) {
        res.status(409).json({ error: "clientDraftId wird bereits verwendet." });
        return;
      }
      const [withTitle] = await withMissionTitles(schoolId, [existing]);
      res.json(withoutReportPlaintext(withTitle));
      return;
    }
  }

  let missionNeedsDocumentation = false;
  if (missionId) {
    const [mission] = await db.select().from(missionsTable).where(and(eq(missionsTable.id, missionId), eq(missionsTable.schoolId, schoolId)));
    if (!mission) { res.status(404).json({ error: "Mission not found" }); return; }
    missionNeedsDocumentation = mission.documentationRequired === true;
  }
  if (body["documentationRequired"] !== undefined && body["documentationRequired"] !== true) {
    res.status(400).json({ error: "documentationRequired kann nur gesetzt, nicht zurueckgenommen werden." });
    return;
  }
  const documentationRequired = body["documentationRequired"] === true || missionNeedsDocumentation;

  const now = new Date();
  const id = clientDraftId ?? randomUUID();

  const incidentAt = body["incidentAt"] ? new Date(body["incidentAt"] as string) : now;
  if (isNaN(incidentAt.getTime())) {
    res.status(400).json({ error: "incidentAt muss ein gueltiges Datum sein." });
    return;
  }

  const responders = parseResponders(body["responders"], userId);
  if (!responders) { res.status(400).json({ error: "responders muss eine Liste von Nutzer-IDs sein." }); return; }
  if (!(await respondersInSchool(schoolId, responders))) {
    res.status(400).json({ error: "responders enthaelt Konten, die nicht zu dieser Schule gehoeren." });
    return;
  }

  const report: typeof incidentReportsTable.$inferInsert = {
    id,
    schoolId,
    missionId,
    authorId: userId,
    status: "draft",
    location: typeof body["location"] === "string" ? body["location"].slice(0, 200) : null,
    incidentAt,
    responderIdsJson: responders,
    contentEncrypted,
    contentKeyVersion,
    createdAt: now,
    updatedAt: now,
    submittedAt: null,
    documentationRequired,
    documentationRequiredAt: documentationRequired ? now : null,
  };

  await db.insert(incidentReportsTable).values(report);
  const [withTitle] = await withMissionTitles(schoolId, [report]);
  res.status(201).json(withoutReportPlaintext(withTitle));
});

// PUT /:id — update draft
router.put("/:id", requireAuth, async (req: AuthRequest, res) => {
  const { userId } = req.user!;
  const schoolId = schoolIdOf(req);
  const perms: readonly string[] = req.user!.permissions ?? [];
  const [existing] = await db
    .select()
    .from(incidentReportsTable)
    .where(and(eq(incidentReportsTable.id, (req.params.id as string)), eq(incidentReportsTable.schoolId, schoolId)));

  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  if (existing.status !== "draft") { res.status(400).json({ error: "Report is already submitted and locked" }); return; }

  if (!canWriteDraft(existing, userId, perms)) { res.status(403).json({ error: "Forbidden" }); return; }

  const body = req.body as Record<string, unknown>;
  if (body["documentationRequired"] !== undefined && body["documentationRequired"] !== true) {
    res.status(400).json({ error: "documentationRequired kann nur gesetzt, nicht zurueckgenommen werden." });
    return;
  }
  const expectedUpdatedAt = typeof body["updatedAt"] === "string" ? new Date(body["updatedAt"]) : null;
  if (!expectedUpdatedAt || isNaN(expectedUpdatedAt.getTime())) {
    res.status(400).json({ error: "updatedAt ist fuer Entwurfsaenderungen erforderlich." });
    return;
  }
  if (!existing.updatedAt || existing.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
    res.status(409).json({ error: "Das Protokoll wurde inzwischen geaendert. Bitte neu laden." });
    return;
  }
  const updates: Partial<typeof incidentReportsTable.$inferInsert> = { updatedAt: new Date() };

  const contentEncrypted = isValidContent(body["contentEncrypted"]) ? body["contentEncrypted"] : null;
  const contentKeyVersion = isValidKeyVersion(body["contentKeyVersion"]) ? body["contentKeyVersion"] : null;
  if (contentKeyVersion && !(await schoolKeyVersionExists(schoolId, contentKeyVersion))) {
    res.status(400).json({ error: "Schluesselversion existiert nicht fuer diese Schule." });
    return;
  }
  if (contentEncrypted) updates.contentEncrypted = contentEncrypted;
  if (contentKeyVersion) updates.contentKeyVersion = contentKeyVersion;

  if (body["location"] !== undefined) updates.location = typeof body["location"] === "string" ? body["location"].slice(0, 200) : null;
  if (body["incidentAt"] !== undefined) {
    const incidentAt = new Date(body["incidentAt"] as string);
    if (isNaN(incidentAt.getTime())) {
      res.status(400).json({ error: "incidentAt muss ein gueltiges Datum sein." });
      return;
    }
    updates.incidentAt = incidentAt;
  }
  if (body["responders"] !== undefined) {
    const responders = parseResponders(body["responders"], userId);
    if (!responders) { res.status(400).json({ error: "responders muss eine Liste von Nutzer-IDs sein." }); return; }
    if (!(await respondersInSchool(schoolId, responders, (existing.responderIdsJson as string[] | null) ?? []))) {
      res.status(400).json({ error: "responders enthaelt Konten, die nicht zu dieser Schule gehoeren." });
      return;
    }
    updates.responderIdsJson = responders;
  }
  if (body["documentationRequired"] === true && !existing.documentationRequired) {
    updates.documentationRequired = true;
    updates.documentationRequiredAt = updates.updatedAt;
  }

  const [updated] = await db
    .update(incidentReportsTable)
    .set(updates)
    .where(and(
      eq(incidentReportsTable.id, (req.params.id as string)),
      eq(incidentReportsTable.schoolId, schoolId),
      eq(incidentReportsTable.updatedAt, existing.updatedAt),
    ))
    .returning();

  if (!updated) {
    res.status(409).json({ error: "Das Protokoll wurde inzwischen geaendert. Bitte neu laden." });
    return;
  }

  const [withTitle] = await withMissionTitles(schoolId, [updated]);
  res.json(withoutReportPlaintext(withTitle));
});

// POST /:id/submit — submit and lock. Pflichtfelder prueft der Client vor dem
// Verschluesseln; der Server kann sie nicht mehr lesen.
router.post("/:id/submit", requireAuth, async (req: AuthRequest, res) => {
  const { userId } = req.user!;
  const schoolId = schoolIdOf(req);
  const perms: readonly string[] = req.user!.permissions ?? [];
  const [existing] = await db
    .select()
    .from(incidentReportsTable)
    .where(and(eq(incidentReportsTable.id, (req.params.id as string)), eq(incidentReportsTable.schoolId, schoolId)));

  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  if (existing.status !== "draft") { res.status(400).json({ error: "Already submitted" }); return; }

  if (!canWriteDraft(existing, userId, perms)) { res.status(403).json({ error: "Forbidden" }); return; }

  if (!existing.contentEncrypted) {
    res.status(400).json({ error: "Inhalt ist noch nicht verschluesselt." });
    return;
  }

  const now = new Date();

  const [report] = await db
    .update(incidentReportsTable)
    .set({
      status: "submitted", submittedAt: now, updatedAt: now,
      documentationRequired: true,
      documentationRequiredAt: sql`coalesce(${incidentReportsTable.documentationRequiredAt}, ${now})`,
    })
    .where(and(
      eq(incidentReportsTable.id, (req.params.id as string)),
      eq(incidentReportsTable.schoolId, schoolId),
      eq(incidentReportsTable.status, "draft"),
    ))
    .returning();

  if (!report) {
    res.status(409).json({ error: "Das Protokoll wurde inzwischen eingereicht." });
    return;
  }

  // If linked to a mission, complete it
  if (report.missionId) {
    const [mission] = await db
      .select()
      .from(missionsTable)
      .where(and(eq(missionsTable.id, report.missionId), eq(missionsTable.schoolId, schoolId)));

    if (mission && (mission.status === "accepted" || mission.status === "archived")
      && (perms.includes("missions.moderate") || (perms.includes("missions.respond") && mission.assignedParamedicId === userId))) {
      // Ein eingereichter Bericht belegt Erste Hilfe. Der Server uebernimmt nur
      // Status und Zeitpunkte, keine Inhalte.
      await db
        .update(missionsTable)
        .set({ status: "completed", completedAt: now, completedBy: userId, documentationRequired: true, closeReason: null })
        .where(and(
          eq(missionsTable.id, report.missionId),
          eq(missionsTable.schoolId, schoolId),
          perms.includes("missions.moderate")
            ? inArray(missionsTable.status, ["accepted", "archived"])
            : and(inArray(missionsTable.status, ["accepted", "archived"]), eq(missionsTable.assignedParamedicId, userId)),
        ));
    }

    if (mission) {
      // Report submission notifications are independent of mission close rights.
      notifyUser(mission.requestedBy ?? "unknown", {
        schoolId,
        type: "mission_completed",
        title: "Einsatzprotokoll eingereicht",
        body: `Protokoll für "${mission.title}" wurde abgegeben`,
        relatedId: mission.id,
      }).catch((err) => logError("Mission completion notification failed", err, { requestId: res.locals.requestId }));
    }
  }

  res.json(withoutReportPlaintext(report));
});

// Archiv: nur abgeschlossene Berichte, nur reports.read_all, umkehrbar. Die
// Aufbewahrung bleibt davon unberuehrt.
async function setArchived(req: AuthRequest, res: import("express").Response, archive: boolean) {
  const schoolId = schoolIdOf(req);
  const reportId = req.params.id as string;
  const [report] = await db
    .update(incidentReportsTable)
    .set(archive ? { archivedAt: new Date(), archivedBy: req.user!.userId } : { archivedAt: null, archivedBy: null })
    .where(and(
      eq(incidentReportsTable.id, reportId),
      eq(incidentReportsTable.schoolId, schoolId),
      eq(incidentReportsTable.status, "submitted"),
      archive ? isNull(incidentReportsTable.archivedAt) : isNotNull(incidentReportsTable.archivedAt),
    ))
    .returning();
  if (!report) {
    const [existing] = await db.select({ id: incidentReportsTable.id }).from(incidentReportsTable)
      .where(and(eq(incidentReportsTable.id, reportId), eq(incidentReportsTable.schoolId, schoolId)));
    if (!existing) { res.status(404).json({ error: "Not found" }); return; }
    res.status(409).json({ error: archive ? "Nur abgeschlossene, nicht archivierte Berichte koennen archiviert werden." : "Der Bericht ist nicht archiviert." });
    return;
  }
  const [withTitle] = await withMissionTitles(schoolId, [report]);
  res.json(withoutReportPlaintext(withTitle));
}

router.post("/:id/archive", requireAuth, requirePermission("reports.read_all"), (req: AuthRequest, res) => setArchived(req, res, true));
router.post("/:id/unarchive", requireAuth, requirePermission("reports.read_all"), (req: AuthRequest, res) => setArchived(req, res, false));

// POST /:id/discard — Entwurf verwerfen. Ein Entwurf ohne Ereignisbezug gehoert
// dem Autor. Ein geschuetzter Entwurf (Entscheidung D1) ist Dokumentation: nur
// reports.read_all mit Begruendung, die im Verwerfungsprotokoll bleibt.
const discardBody = z.object({ reason: z.string().trim().min(3).max(500).optional() });

router.post("/:id/discard", requireAuth, validate({ body: discardBody }), async (req: AuthRequest, res) => {
  const { userId } = req.user!;
  const schoolId = schoolIdOf(req);
  const perms: readonly string[] = req.user!.permissions ?? [];
  const reportId = req.params.id as string;
  const { reason } = req.body as z.infer<typeof discardBody>;

  const outcome = await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(incidentReportsTable)
      .where(and(eq(incidentReportsTable.id, reportId), eq(incidentReportsTable.schoolId, schoolId)))
      .for("update");
    if (!existing) return { status: 404, error: "Not found" } as const;
    if (!canWriteDraft(existing, userId, perms)) return { status: 403, error: "Forbidden" } as const;
    if (existing.status !== "draft") return { status: 409, error: "Abgeschlossene Berichte koennen nicht verworfen werden." } as const;

    const [linked] = existing.missionId
      ? await tx.select({ doc: missionsTable.documentationRequired }).from(missionsTable)
        .where(and(eq(missionsTable.id, existing.missionId), eq(missionsTable.schoolId, schoolId)))
      : [];
    const isProtected = existing.documentationRequired || linked?.doc === true;
    if (isProtected) {
      if (!perms.includes("reports.read_all")) return { status: 403, error: "Geschuetzte Entwuerfe verwirft nur die Leitung." } as const;
      if (!reason) return { status: 400, error: "Fuer geschuetzte Entwuerfe ist eine Begruendung erforderlich." } as const;
      await tx.insert(reportDiscardLogTable).values({
        id: randomUUID(), schoolId, reportId, missionId: existing.missionId, actorId: userId, reason, createdAt: new Date(),
      });
    }
    await tx.delete(incidentReportsTable)
      .where(and(eq(incidentReportsTable.id, reportId), eq(incidentReportsTable.schoolId, schoolId)));
    return { status: 200 } as const;
  });

  if (outcome.status !== 200) { res.status(outcome.status).json({ error: outcome.error }); return; }
  res.json({ success: true, id: reportId });
});

// POST /:id/addendum — Nachtrag nach dem Sperren. Der Nachtrag wird als
// eigene, unveraenderliche Zeile abgelegt; das Chiffrat des Protokolls bleibt
// dabei unberuehrt. Autor und Zeitpunkt setzt der Server.
router.post("/:id/addendum", requireAuth, addendumLimiter, async (req: AuthRequest, res) => {
  const { userId } = req.user!;
  const schoolId = schoolIdOf(req);
  const perms: readonly string[] = req.user!.permissions ?? [];
  const [existing] = await db
    .select()
    .from(incidentReportsTable)
    .where(and(eq(incidentReportsTable.id, (req.params.id as string)), eq(incidentReportsTable.schoolId, schoolId)));

  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  if (!canAccessReport(existing, userId, perms)) { res.status(403).json({ error: "Forbidden" }); return; }
  // Ein Nachtrag ist als unveraenderliche Zeile gedacht, die ein eingereichtes
  // Protokoll ergaenzt. Bei einem Entwurf gibt es dafuer keinen Platz: der
  // Entwurf selbst ist noch aenderbar.
  if (existing.status !== "submitted") {
    res.status(409).json({ error: "Nachtraege sind erst nach dem Einreichen moeglich." });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const contentEncrypted = isValidContent(body["contentEncrypted"]) ? body["contentEncrypted"] : null;
  const contentKeyVersion = isValidKeyVersion(body["contentKeyVersion"]) ? body["contentKeyVersion"] : null;
  if (!contentEncrypted || !contentKeyVersion) {
    res.status(400).json({ error: "contentEncrypted und contentKeyVersion sind erforderlich." });
    return;
  }
  if (!(await schoolKeyVersionExists(existing.schoolId, contentKeyVersion))) {
    res.status(400).json({ error: "Schluesselversion existiert nicht fuer diese Schule." });
    return;
  }

  const [{ value: addendaCount }] = await db
    .select({ value: count() })
    .from(incidentAddendaTable)
    .where(eq(incidentAddendaTable.reportId, existing.id));
  if (addendaCount >= MAX_ADDENDA_PER_REPORT) {
    res.status(409).json({ error: "Maximale Anzahl an Nachtraegen fuer dieses Protokoll erreicht." });
    return;
  }

  // Schluessel, Autor, Zeitpunkt und Protokollbezug kommen ausschliesslich vom
  // Server. Gleichnamige Felder im Rumpf werden nicht gelesen; aeltere Clients
  // schicken zusaetzlich updatedAt, das seit der Trennung ohne Bedeutung ist.
  try {
    await db.insert(incidentAddendaTable).values({
      id: randomUUID(),
      reportId: existing.id,
      authorId: userId,
      contentEncrypted,
      contentKeyVersion,
      createdAt: new Date(),
    });
  } catch (err) {
    if ((err as { code?: string }).code === "23505") {
      res.status(409).json({ error: "Dieser Nachtrag wurde bereits gespeichert." });
      return;
    }
    throw err;
  }

  const [withTitle] = await withMissionTitles(schoolId, [existing]);
  res.json({ ...withoutReportPlaintext(withTitle), addenda: await addendaOf(existing.id) });
});

export default router;
