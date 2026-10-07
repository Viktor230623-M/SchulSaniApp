import { and, inArray, lt } from "drizzle-orm";
import { db, missionsTable } from "@workspace/db";

/**
 * Archiviert offene und angenommene Einsaetze aus frueheren Kalendertagen.
 * Lief frueher bei jedem GET /missions; jetzt einmal pro Stunde fuer alle Schulen.
 */
export async function archiveStaleMissions(now: Date = new Date()): Promise<number> {
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const rows = await db.update(missionsTable)
    .set({ status: "archived" })
    .where(and(inArray(missionsTable.status, ["pending", "accepted"]), lt(missionsTable.requestedAt, todayStart)))
    .returning({ id: missionsTable.id });
  return rows.length;
}
