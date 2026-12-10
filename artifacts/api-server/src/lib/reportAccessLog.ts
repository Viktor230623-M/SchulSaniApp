import { randomUUID } from "crypto";
import { db, reportAccessLogTable } from "@workspace/db";

export type ReportAccessAction = "list" | "detail" | "pdf" | "export";

/**
 * Haelt fest, wer ein Einsatzprotokoll gelesen hat.
 *
 * Aufrufer koennen den Promise abwarten, damit sensible Exportantworten erst
 * nach erfolgreicher Auditierung ausgeliefert werden.
 */
export function logReportAccess(input: {
  schoolId: string;
  userId: string;
  userName?: string | null;
  reportId?: string | null;
  action: ReportAccessAction;
  patientVisible: boolean;
  count?: number;
}): Promise<void> {
  return db
    .insert(reportAccessLogTable)
    .values({
      id: randomUUID(),
      schoolId: input.schoolId,
      userId: input.userId,
      userName: input.userName ?? null,
      reportId: input.reportId ?? null,
      action: input.action,
      patientVisible: input.patientVisible,
      resultCount: input.count ?? null,
    })
    .then(() => undefined);
}
