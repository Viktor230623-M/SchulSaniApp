// Faehigkeitsbereiche: was Verwaltende in der Rollenansicht sehen. Jede
// Stufe ist eine vollstaendige Rechteliste des Bereichs; die Stufen eines
// Bereichs bauen aufeinander auf. Der Server kennt keine Stufen, er prueft nur
// Berechtigungen.
import { PERMISSIONS, type AreaKey, type PermissionKey } from "./permissions";

export interface Label {
  de: string;
  en: string;
}

export interface CapabilityLevel {
  key: string;
  label: Label;
  permissions: readonly PermissionKey[];
}

export interface CapabilityArea {
  key: AreaKey;
  label: Label;
  levels: readonly CapabilityLevel[];
}

export const CUSTOM_LEVEL = "custom";

export const CAPABILITY_AREAS: readonly CapabilityArea[] = [
  {
    key: "missions",
    label: { de: "Einsätze", en: "Missions" },
    levels: [
      { key: "none", label: { de: "Kein Zugriff", en: "No access" }, permissions: [] },
      { key: "alarm", label: { de: "Alarm auslösen", en: "Raise alarms" }, permissions: ["missions.create"] },
      {
        key: "respond",
        label: { de: "Einsätze übernehmen", en: "Respond to missions" },
        permissions: ["missions.create", "missions.respond", "missions.receive_alerts"],
      },
      {
        key: "lead",
        label: { de: "Einsätze leiten", en: "Lead missions" },
        permissions: ["missions.create", "missions.respond", "missions.receive_alerts", "missions.view_all", "missions.moderate"],
      },
    ],
  },
  {
    key: "reports",
    label: { de: "Berichte", en: "Reports" },
    levels: [
      { key: "none", label: { de: "Kein Zugriff", en: "No access" }, permissions: [] },
      { key: "own", label: { de: "Eigene Berichte", en: "Own reports" }, permissions: ["reports.write"] },
      {
        key: "all",
        label: { de: "Alle Berichte", en: "All reports" },
        permissions: ["reports.write", "reports.read_all", "reports.see_patient_info"],
      },
    ],
  },
  {
    key: "duty",
    label: { de: "Dienst", en: "Duty" },
    levels: [
      { key: "none", label: { de: "Nur ansehen", en: "View only" }, permissions: [] },
      { key: "request", label: { de: "Abwesenheit beantragen", en: "Request absence" }, permissions: ["loa.create"] },
      {
        key: "manage",
        label: { de: "Dienst planen", en: "Plan duty" },
        permissions: ["loa.create", "loa.moderate", "roster.manage"],
      },
    ],
  },
  {
    key: "news",
    label: { de: "Neuigkeiten", en: "News" },
    levels: [
      { key: "read", label: { de: "Lesen und vorschlagen", en: "Read and suggest" }, permissions: [] },
      {
        key: "publish",
        label: { de: "Veröffentlichen und freigeben", en: "Publish and review" },
        permissions: ["news.publish_direct", "news.moderate"],
      },
    ],
  },
  {
    key: "team",
    label: { de: "Team", en: "Team" },
    levels: [
      { key: "none", label: { de: "Kein Zugriff", en: "No access" }, permissions: [] },
      { key: "view", label: { de: "Mitglieder sehen", en: "View members" }, permissions: ["users.read_all"] },
      {
        key: "manage",
        label: { de: "Mitglieder verwalten", en: "Manage members" },
        permissions: [
          "users.read_all", "users.read_pending", "users.approve", "users.assign_role",
          "users.correct_profile", "users.delete",
        ],
      },
      {
        key: "admin",
        label: { de: "Mitglieder und Rollen verwalten", en: "Manage members and roles" },
        permissions: [
          "users.read_all", "users.read_pending", "users.approve", "users.assign_role",
          "users.correct_profile", "users.delete", "roles.manage",
        ],
      },
    ],
  },
  {
    key: "statistics",
    label: { de: "Statistik", en: "Statistics" },
    levels: [
      { key: "none", label: { de: "Kein Zugriff", en: "No access" }, permissions: [] },
      { key: "view", label: { de: "Statistik sehen", en: "View statistics" }, permissions: ["activity.view"] },
    ],
  },
  {
    key: "school",
    label: { de: "Schule", en: "School" },
    levels: [
      { key: "none", label: { de: "Kein Zugriff", en: "No access" }, permissions: [] },
      {
        key: "manage",
        label: { de: "Schule verwalten", en: "Manage school" },
        permissions: ["settings.manage", "privacy.manage"],
      },
    ],
  },
];

function areaOf(key: AreaKey): CapabilityArea {
  const area = CAPABILITY_AREAS.find((a) => a.key === key);
  if (!area) throw new Error(`Unbekannter Bereich: ${key}`);
  return area;
}

/** Rechte des Bereichs, die eine Stufe festlegt. */
function levelPermissionsOf(area: CapabilityArea): Set<string> {
  return new Set(area.levels.flatMap((l) => l.permissions));
}

/** Rechte, die zu keiner Stufe gehoeren und nur in der erweiterten Ansicht stehen. */
export const ADVANCED_PERMISSIONS: readonly PermissionKey[] = PERMISSIONS
  .map((p) => p.key)
  .filter((key) => !CAPABILITY_AREAS.some((a) => levelPermissionsOf(a).has(key)));

/** Stufe eines Bereichs fuer eine Rechteliste, oder CUSTOM_LEVEL, wenn keine passt. */
export function levelFor(areaKey: AreaKey, permissions: readonly string[]): string {
  const area = areaOf(areaKey);
  const relevant = levelPermissionsOf(area);
  const held = new Set(permissions.filter((p) => relevant.has(p)));
  const match = area.levels.find((l) => l.permissions.length === held.size && l.permissions.every((p) => held.has(p)));
  return match?.key ?? CUSTOM_LEVEL;
}

/** Setzt einen Bereich auf eine Stufe; Rechte anderer Bereiche und erweiterte Rechte bleiben. */
export function applyLevel(permissions: readonly string[], areaKey: AreaKey, levelKey: string): PermissionKey[] {
  const area = areaOf(areaKey);
  const level = area.levels.find((l) => l.key === levelKey);
  if (!level) throw new Error(`Unbekannte Stufe ${levelKey} im Bereich ${areaKey}`);
  const relevant = levelPermissionsOf(area);
  const kept = permissions.filter((p) => !relevant.has(p));
  return sortPermissions([...kept, ...level.permissions]);
}

export function sortPermissions(permissions: Iterable<string>): PermissionKey[] {
  const set = new Set(permissions);
  return PERMISSIONS.map((p) => p.key).filter((key) => set.has(key));
}

export type TemplateKey = "leitung" | "sanitaeter" | "lehrkraft";

export interface RoleTemplate {
  key: TemplateKey;
  name: Label;
  color: string;
  sortOrder: number;
  levels: Readonly<Record<AreaKey, string>>;
}

export const ROLE_TEMPLATES: readonly RoleTemplate[] = [
  {
    key: "leitung",
    name: { de: "Leitung", en: "Lead" },
    color: "#2563EB",
    sortOrder: 10,
    levels: { missions: "lead", reports: "all", duty: "manage", news: "publish", team: "admin", statistics: "view", school: "manage" },
  },
  {
    key: "sanitaeter",
    name: { de: "Sanitäter", en: "First aider" },
    color: "#16A34A",
    sortOrder: 20,
    levels: { missions: "respond", reports: "own", duty: "request", news: "read", team: "none", statistics: "none", school: "none" },
  },
  {
    key: "lehrkraft",
    name: { de: "Lehrkraft", en: "Teacher" },
    color: "#EA580C",
    sortOrder: 30,
    levels: { missions: "alarm", reports: "none", duty: "none", news: "read", team: "none", statistics: "none", school: "none" },
  },
];

export function isTemplateKey(key: string): key is TemplateKey {
  return ROLE_TEMPLATES.some((t) => t.key === key);
}

export function templatePermissions(key: TemplateKey): PermissionKey[] {
  const template = ROLE_TEMPLATES.find((t) => t.key === key);
  if (!template) throw new Error(`Unbekannte Vorlage: ${key}`);
  let permissions: PermissionKey[] = [];
  for (const area of CAPABILITY_AREAS) {
    permissions = applyLevel(permissions, area.key, template.levels[area.key]);
  }
  return permissions;
}

/** Rolle, die der erste Anmeldende einer leeren Schule erhaelt (zusaetzlich Eigentuemer). */
export const BOOTSTRAP_ROLE: TemplateKey = "leitung";
/** Rolle neuer Konten, wenn keine Gruppenzuordnung greift. */
export const DEFAULT_MEMBER_ROLE: TemplateKey = "sanitaeter";
