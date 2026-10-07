// Berechtigungskatalog: die einzige Quelle fuer die Schluessel, die der
// Server prueft. Server und App lesen ihn von hier.

export type AreaKey = "missions" | "reports" | "duty" | "news" | "team" | "statistics" | "school";

export interface PermissionDef {
  key: string;
  area: AreaKey;
  description: string;
  /** Muss in jeder Schule bei mindestens einem freigeschalteten Konto liegen (Aussperrsicherung). */
  essential: boolean;
  /** Nur Eigentuemer duerfen sie einer Rolle hinzufuegen. */
  ownerOnly: boolean;
}

// Keine Typangabe am Array: `readonly PermissionDef[]` wuerde die Literale zu
// `string` verbreitern und PermissionKey waere wertlos.
export const PERMISSIONS = [
  { key: "missions.create", area: "missions", description: "Einen Alarm auslösen", essential: false, ownerOnly: false },
  { key: "missions.respond", area: "missions", description: "Einsätze annehmen, vor Ort melden und abschließen", essential: false, ownerOnly: false },
  { key: "missions.receive_alerts", area: "missions", description: "Alarme per Push erhalten", essential: false, ownerOnly: false },
  { key: "missions.view_all", area: "missions", description: "Alle Einsätze sehen", essential: false, ownerOnly: false },
  { key: "missions.moderate", area: "missions", description: "Einsätze abbrechen oder für andere abschließen", essential: false, ownerOnly: false },
  { key: "reports.write", area: "reports", description: "Eigene Einsatzberichte schreiben", essential: false, ownerOnly: false },
  { key: "reports.read_all", area: "reports", description: "Alle Einsatzberichte lesen, Entwürfe anderer bearbeiten, archivieren", essential: false, ownerOnly: false },
  { key: "reports.see_patient_info", area: "reports", description: "Patientendaten sehen, Schlüssel verteilen, exportieren", essential: false, ownerOnly: false },
  { key: "loa.create", area: "duty", description: "Eine eigene Abwesenheit beantragen", essential: false, ownerOnly: false },
  { key: "loa.moderate", area: "duty", description: "Abwesenheiten genehmigen oder ablehnen", essential: false, ownerOnly: false },
  { key: "loa.self_approve", area: "duty", description: "Die eigene Abwesenheit selbst genehmigen", essential: false, ownerOnly: false },
  { key: "roster.manage", area: "duty", description: "Den Dienstplan bearbeiten", essential: false, ownerOnly: false },
  { key: "news.publish_direct", area: "news", description: "Beiträge ohne Freigabe veröffentlichen", essential: false, ownerOnly: false },
  { key: "news.moderate", area: "news", description: "Beiträge anderer freigeben oder ablehnen", essential: false, ownerOnly: false },
  { key: "users.read_all", area: "team", description: "Alle Mitglieder sehen", essential: false, ownerOnly: false },
  { key: "users.read_pending", area: "team", description: "Neue Anmeldungen sehen", essential: false, ownerOnly: false },
  { key: "users.approve", area: "team", description: "Neue Mitglieder freischalten", essential: false, ownerOnly: false },
  { key: "users.assign_role", area: "team", description: "Die Rolle eines Mitglieds ändern", essential: true, ownerOnly: false },
  { key: "users.correct_profile", area: "team", description: "Namen oder E-Mail-Adresse korrigieren", essential: false, ownerOnly: false },
  { key: "users.delete", area: "team", description: "Mitglieder entfernen", essential: false, ownerOnly: false },
  { key: "roles.manage", area: "team", description: "Rollen anlegen, ändern, deaktivieren und löschen", essential: true, ownerOnly: true },
  { key: "activity.view", area: "statistics", description: "Einsatzstatistik je Mitglied sehen", essential: false, ownerOnly: false },
  { key: "settings.manage", area: "school", description: "Schuleinstellungen ändern", essential: false, ownerOnly: false },
  { key: "privacy.manage", area: "school", description: "Datenschutzanfragen bearbeiten", essential: false, ownerOnly: false },
] as const satisfies readonly PermissionDef[];

export type PermissionKey = (typeof PERMISSIONS)[number]["key"];

export const PERMISSION_KEYS: readonly PermissionKey[] = PERMISSIONS.map((p) => p.key);

export function isValidPermission(key: string): key is PermissionKey {
  return (PERMISSION_KEYS as readonly string[]).includes(key);
}

export const ESSENTIAL_PERMISSIONS: readonly PermissionKey[] =
  PERMISSIONS.filter((p) => p.essential).map((p) => p.key);

export const OWNER_ONLY_PERMISSIONS: readonly PermissionKey[] =
  PERMISSIONS.filter((p) => p.ownerOnly).map((p) => p.key);

/**
 * Steuern nur, was ein Konto empfaengt, und schalten weder Daten noch
 * Handlungen frei. Sie zaehlen bei der Teilmengenregel nicht mit: Die
 * Push-Nachricht eines Alarms traegt nur Titel und Ort.
 */
export const NON_PRIVILEGED_PERMISSIONS: ReadonlySet<string> = new Set<PermissionKey>(["missions.receive_alerts"]);
