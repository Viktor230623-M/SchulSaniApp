import { randomUUID } from "crypto";
import jwt from "jsonwebtoken";
import { Router } from "express";
import { and, asc, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db, incidentAddendaTable, incidentReportsTable, schoolExportsTable, schoolSettingsTable, missionsTable } from "@workspace/db";
import { requireAuth, requirePermission, schoolIdOf, type AuthRequest } from "../middlewares/auth";
import { hasReportPlaintext, withoutReportPlaintext } from "../lib/reportSerialization";
import { EXPORT_INTERVALS, type ExportInterval } from "../lib/exportIntervals";
import { z } from "@workspace/api-zod";
import { validate } from "../middlewares/validate";

const _jwtSecret = process.env["JWT_SECRET"];
if (!_jwtSecret || _jwtSecret.length < 32) throw new Error("JWT_SECRET must be at least 32 characters");
const JWT_SECRET: string = _jwtSecret;

const confirmBody = z.object({ receipt: z.string().min(1).max(4096) }).strict();
const RECEIPT_AUDIENCE = "school-export-confirmation";

function createBundleReceipt(exportId: string, userId: string, schoolId: string): string {
  return jwt.sign({ purpose: "export-bundle", exportId, userId, schoolId }, JWT_SECRET, {
    audience: RECEIPT_AUDIENCE,
    expiresIn: "30m",
  });
}

function isBundleReceiptValid(receipt: string, exportId: string, userId: string, schoolId: string): boolean {
  try {
    const payload = jwt.verify(receipt, JWT_SECRET, { audience: RECEIPT_AUDIENCE });
    return typeof payload !== "string" &&
      payload["purpose"] === "export-bundle" &&
      payload["exportId"] === exportId &&
      payload["userId"] === userId &&
      payload["schoolId"] === schoolId;
  } catch {
    return false;
  }
}

// Die PDF-Erzeugung liegt mit der Ende-zu-Ende-Verschluesselung beim Client:
// Der Server kann die Inhalte nicht lesen und liefert deshalb nur das
// verschluesselte Buendel aus. Erst der bestaetigte Download gibt die
// Loeschung der exportierten Protokolle frei (Uebergabe an den
// Verantwortlichen). Abgebrochene Downloads zaehlen nicht: die Protokolle
// bleiben erhalten, der Export bleibt erneut ladbar.

async function withMissionTitles(reports: typeof incidentReportsTable.$inferSelect[]) {
  const missionIds = [...new Set(reports.map((r) => r.missionId).filter((m): m is string => !!m))];
  const byId = new Map<string, string>();
  if (missionIds.length > 0) {
    const missions = await db
      .select({ id: missionsTable.id, title: missionsTable.title })
      .from(missionsTable)
      .where(inArray(missionsTable.id, missionIds));
    for (const m of missions) byId.set(m.id, m.title);
  }
  return reports.map((r) => ({ ...r, missionTitle: r.missionId ? byId.get(r.missionId) ?? null : null }));
}

// In Haeppchen abfragen, damit ein grosses Buendel nicht an der
// Parametergrenze von Postgres scheitert.
const EXPORT_IDS_BATCH = 500;

type BundleAddendum = {
  id: string;
  reportId: string;
  authorId: string;
  contentEncrypted: string;
  contentKeyVersion: number;
  createdAt: Date;
};

/**
 * Nachtraege aller Protokolle des Buendels, in einem Zug statt je Protokoll.
 * Sie gehoeren ins Buendel, weil die Bestaetigung die Protokolle loescht und
 * der Fremdschluessel (ON DELETE CASCADE) die Nachtraege mitnimmt: was hier
 * fehlt, ist danach nicht mehr da.
 *
 * Der Zuschnitt haengt allein an den uebergebenen Protokoll-Kennungen, und die
 * stammen aus der bereits schul- und zeitgebundenen Abfrage des Buendels.
 */
async function addendaById(addendumIds: string[]): Promise<Map<string, BundleAddendum[]>> {
  const byReport = new Map<string, BundleAddendum[]>();
  for (let i = 0; i < addendumIds.length; i += EXPORT_IDS_BATCH) {
    const rows = await db
      .select({
        id: incidentAddendaTable.id,
        reportId: incidentAddendaTable.reportId,
        authorId: incidentAddendaTable.authorId,
        contentEncrypted: incidentAddendaTable.contentEncrypted,
        contentKeyVersion: incidentAddendaTable.contentKeyVersion,
        createdAt: incidentAddendaTable.createdAt,
      })
      .from(incidentAddendaTable)
      .where(inArray(incidentAddendaTable.id, addendumIds.slice(i, i + EXPORT_IDS_BATCH)))
      .orderBy(asc(incidentAddendaTable.createdAt));
    for (const row of rows) {
      const liste = byReport.get(row.reportId);
      if (liste) liste.push(row);
      else byReport.set(row.reportId, [row]);
    }
  }
  return byReport;
}

const router = Router();
const INTERVALS = EXPORT_INTERVALS;

/** Nur Rollen mit voller Protokoll-Einsicht duerfen den Export verwalten. */
const EXPORT_PERMS = requirePermission("reports.read_all", "reports.see_patient_info");

async function getSettings(schoolId: string) {
  const [row] = await db
    .select()
    .from(schoolSettingsTable)
    .where(eq(schoolSettingsTable.schoolId, schoolId));
  return row;
}

// GET / — Einstellungen + Export-Historie
router.get("/", requireAuth, EXPORT_PERMS, async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);

  const settings = await getSettings(schoolId);
  const exports = await db
    .select()
    .from(schoolExportsTable)
    .where(eq(schoolExportsTable.schoolId, schoolId))
    .orderBy(desc(schoolExportsTable.createdAt));

  res.json({
    interval: settings?.exportInterval ?? "semiannual",
    lastExportAt: settings?.lastExportAt ?? null,
    exports,
  });
});

// PATCH / — Intervall setzen
router.patch("/", requireAuth, EXPORT_PERMS, async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const interval = req.body?.["interval"] as string;

  if (!INTERVALS.includes(interval as ExportInterval)) {
    res.status(400).json({ error: "interval muss semiannual, annual oder five_years sein" });
    return;
  }

  await db
    .insert(schoolSettingsTable)
    .values({ schoolId, exportInterval: interval as ExportInterval })
    .onConflictDoUpdate({
      target: schoolSettingsTable.schoolId,
      set: { exportInterval: interval as ExportInterval, updatedAt: new Date() },
    });

  res.json({ interval: interval as ExportInterval });
});

// POST / — Export jetzt erzeugen (manuell, unabhängig vom Intervall)
router.post("/", requireAuth, EXPORT_PERMS, async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const now = new Date();

  const id = randomUUID();

  const exportInfo = await db.transaction(async (tx) => {
    // Shared with the scheduled job so overlapping export paths cannot reuse
    // a stale lastExportAt and create duplicate bundles.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${"export:" + schoolId}, 0))`);
    const [settings] = await tx
      .select({ lastExportAt: schoolSettingsTable.lastExportAt })
      .from(schoolSettingsTable)
      .where(eq(schoolSettingsTable.schoolId, schoolId));
    const fromAt = settings?.lastExportAt ?? null;
    const reports = await tx
      .select({ id: incidentReportsTable.id })
      .from(incidentReportsTable)
      .where(and(
        eq(incidentReportsTable.schoolId, schoolId),
        eq(incidentReportsTable.status, "submitted"),
        fromAt ? gte(incidentReportsTable.submittedAt, fromAt) : undefined,
        lt(incidentReportsTable.submittedAt, now),
      ))
      .for("update");
    const reportIds = reports.map((report) => report.id);
    if (reportIds.length === 0) return null;

    const addenda = await tx
      .select({ id: incidentAddendaTable.id })
      .from(incidentAddendaTable)
      .where(inArray(incidentAddendaTable.reportId, reportIds));
    const addendumIds = addenda.map((addendum) => addendum.id);

    await tx.insert(schoolExportsTable).values({
      id,
      schoolId,
      fromAt,
      toAt: now,
      reportCount: reportIds.length,
      reportIds,
      addendumIds,
      status: "ready",
    });
    await tx
      .insert(schoolSettingsTable)
      .values({ schoolId, lastExportAt: now })
      .onConflictDoUpdate({
        target: schoolSettingsTable.schoolId,
        set: { lastExportAt: now, updatedAt: new Date() },
      });
    return { reportCount: reportIds.length };
  });

  if (!exportInfo) {
    res.status(400).json({ error: "Keine eingereichten Protokolle seit dem letzten Export" });
    return;
  }
  res.status(201).json({ id, ...exportInfo, status: "ready" });
});

// GET /:id/bundle — verschluesseltes Buendel, ohne Seiteneffekt. Der Client
// entschluesselt lokal und erzeugt das PDF; erst danach bestaetigt er.
router.get("/:id/bundle", requireAuth, EXPORT_PERMS, async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const userId = req.user!.userId;

  const [exp] = await db
    .select()
    .from(schoolExportsTable)
    .where(and(eq(schoolExportsTable.id, (req.params.id as string)), eq(schoolExportsTable.schoolId, schoolId)));

  if (!exp) { res.status(404).json({ error: "Not found" }); return; }
  if (exp.status === "downloaded") { res.status(409).json({ error: "Export bereits heruntergeladen" }); return; }

  if (exp.reportIds.length === 0) {
    res.status(409).json({ error: "Keine Protokolle in diesem Export" });
    return;
  }
  const reports = await db
    .select()
    .from(incidentReportsTable)
    .where(and(
      eq(incidentReportsTable.schoolId, schoolId),
      eq(incidentReportsTable.status, "submitted"),
      inArray(incidentReportsTable.id, exp.reportIds),
    ))
    .orderBy(incidentReportsTable.createdAt);

  if (reports.length === 0) {
    res.status(409).json({ error: "Keine Protokolle in diesem Export" });
    return;
  }
  if (reports.some((report) => hasReportPlaintext(report))) {
    res.status(409).json({ error: "Export erst nach der Datenmigration moeglich" });
    return;
  }

  const nachtraege = await addendaById(exp.addendumIds);

  res.json({
    id: exp.id,
    fromAt: exp.fromAt?.toISOString() ?? null,
    toAt: exp.toAt.toISOString(),
    confirmationReceipt: createBundleReceipt(exp.id, userId, schoolId),
    reports: (await withMissionTitles(reports)).map((report) => ({
      ...withoutReportPlaintext(report),
      addenda: nachtraege.get(report.id) ?? [],
    })),
  });
});

// POST /:id/confirm — der Client hat das Buendel entschluesselt und das PDF
// gespeichert. Erst jetzt gilt der Export als uebergeben und die Protokolle
// werden vom Server geloescht.
router.post("/:id/confirm", requireAuth, EXPORT_PERMS, validate({ body: confirmBody }), async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const { userId } = req.user!;
  const { receipt } = req.body as z.infer<typeof confirmBody>;

  if (!isBundleReceiptValid(receipt, req.params.id as string, userId, schoolId)) {
    res.status(409).json({ error: "Exportpaket muss vor der Bestaetigung geladen werden." });
    return;
  }

  const [exp] = await db
    .select()
    .from(schoolExportsTable)
    .where(and(eq(schoolExportsTable.id, (req.params.id as string)), eq(schoolExportsTable.schoolId, schoolId)));

  if (!exp) { res.status(404).json({ error: "Not found" }); return; }
  if (exp.status === "downloaded") { res.status(409).json({ error: "Export bereits heruntergeladen" }); return; }

  if (exp.reportIds.length === 0) {
    res.status(409).json({ error: "Keine Protokolle in diesem Export" });
    return;
  }

  const now = new Date();
  const outcome = await db.transaction(async (tx) => {
    const reports = await tx.select({ id: incidentReportsTable.id })
      .from(incidentReportsTable)
      .where(and(
        eq(incidentReportsTable.schoolId, schoolId),
        eq(incidentReportsTable.status, "submitted"),
        inArray(incidentReportsTable.id, exp.reportIds),
      ))
      .for("update");
    if (reports.length !== exp.reportIds.length) return "changed" as const;

    const addenda = await tx.select({ id: incidentAddendaTable.id })
      .from(incidentAddendaTable)
      .where(inArray(incidentAddendaTable.reportId, exp.reportIds));
    const actualAddendumIds = addenda.map((addendum) => addendum.id).sort();
    if (JSON.stringify(actualAddendumIds) !== JSON.stringify([...exp.addendumIds].sort())) {
      return "changed" as const;
    }

    const [updatedExport] = await tx.update(schoolExportsTable)
      .set({ status: "downloaded", downloadedAt: now, downloadedBy: userId })
      .where(and(eq(schoolExportsTable.id, exp.id), eq(schoolExportsTable.status, "ready")))
      .returning({ id: schoolExportsTable.id });
    if (!updatedExport) return "changed" as const;

    await tx.delete(incidentReportsTable)
      .where(and(
        eq(incidentReportsTable.schoolId, schoolId),
        eq(incidentReportsTable.status, "submitted"),
        inArray(incidentReportsTable.id, exp.reportIds),
      ));
    return "deleted" as const;
  });

  if (outcome === "changed") {
    res.status(409).json({ error: "Protokolle oder Nachtraege haben sich seit dem Export geaendert." });
    return;
  }

  res.json({ ok: true });
});

export default router;
