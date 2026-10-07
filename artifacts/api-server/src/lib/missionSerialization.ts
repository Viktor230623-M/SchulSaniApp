// Einzige Stelle, an der ein Einsatz die API verlaesst. Jede Route, die eine
// missions-Zeile ausliefert (Liste, Anlegen, Annehmen, Ablehnen, Abschliessen),
// geht hier durch -- sonst rutscht ueber ein `.returning()` wieder die volle
// Zeile mit Patientendaten an Nutzer ohne Berechtigung.
import type { Mission } from "@workspace/db";

export const PATIENT_INFO_PERMISSION = "reports.see_patient_info";

export function canSeeMissionPatientInfo(permissions: readonly string[] | undefined): boolean {
  return (permissions ?? []).includes(PATIENT_INFO_PERMISSION);
}

export interface MissionResponse {
  id: string;
  title: string;
  description: string;
  location: string;
  priority: Mission["priority"];
  status: Mission["status"];
  requestedAt: Date;
  requestedBy: string | null;
  scheduledFor: Date;
  assignedParamedicId: string | null;
  translationsJson: string | null;
  // Nur mit reports.see_patient_info. Abschlussnotizen sind ebenso
  // Freitext ueber den Patienten und folgen derselben Regel.
  patientInfo?: string | null;
  notes?: string | null;
}

// Allow-List statt Feld-Loeschen: eine kuenftig ergaenzte Spalte erscheint
// erst in der Antwort, wenn sie hier bewusst eingetragen wird.
export function serializeMission(m: Mission, permissions: readonly string[] | undefined): MissionResponse {
  const out: MissionResponse = {
    id: m.id,
    title: m.title,
    description: m.description,
    location: m.location,
    priority: m.priority,
    status: m.status,
    requestedAt: m.requestedAt,
    requestedBy: m.requestedBy,
    scheduledFor: m.scheduledFor,
    assignedParamedicId: m.assignedParamedicId,
    translationsJson: m.translationsJson,
  };
  if (canSeeMissionPatientInfo(permissions)) {
    out.patientInfo = m.patientInfo;
    out.notes = m.notes;
  }
  return out;
}
