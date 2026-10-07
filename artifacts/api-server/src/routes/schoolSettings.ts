import { Router } from "express";
import { eq } from "drizzle-orm";
import { db, schoolSettingsTable } from "@workspace/db";
import { DEFAULT_REPORT_VITALS, VITAL_KEYS } from "@workspace/domain";
import { z } from "@workspace/api-zod";
import { requireAuth, requirePermission, schoolIdOf, type AuthRequest } from "../middlewares/auth";
import { validate } from "../middlewares/validate";

// Schuleinstellungen fuer den Bericht. Lesen darf jedes Mitglied (der Editor
// braucht die Liste), aendern nur settings.manage. Pflichtangaben sind hier
// bewusst nicht einstellbar.
const router = Router();

router.get("/report-vitals", requireAuth, async (req: AuthRequest, res) => {
  const [row] = await db.select({ reportVitals: schoolSettingsTable.reportVitals })
    .from(schoolSettingsTable)
    .where(eq(schoolSettingsTable.schoolId, schoolIdOf(req)));
  res.json({ vitals: row?.reportVitals ?? [...DEFAULT_REPORT_VITALS] });
});

const vitalsBody = z.object({ vitals: z.array(z.enum(VITAL_KEYS)).max(VITAL_KEYS.length) });

router.put("/report-vitals", requireAuth, requirePermission("settings.manage"), validate({ body: vitalsBody }), async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  // Reihenfolge des Katalogs, ohne Doppelte: der Editor zeigt sie so an.
  const chosen = new Set((req.body as z.infer<typeof vitalsBody>).vitals);
  const vitals = VITAL_KEYS.filter((k) => chosen.has(k));
  await db.insert(schoolSettingsTable)
    .values({ schoolId, reportVitals: vitals })
    .onConflictDoUpdate({ target: schoolSettingsTable.schoolId, set: { reportVitals: vitals, updatedAt: new Date() } });
  res.json({ vitals });
});

export default router;
