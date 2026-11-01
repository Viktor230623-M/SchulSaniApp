// Welche Tabs ein Konto sieht. Nur Darstellung: jede Aktion prueft der Server
// selbst. Grundlage: docs/product/SCHULSANIAPP_V2_SIMPLIFICATION.md, Abschnitt 2.

export const TAB_KEYS = ["missions", "reports", "duty", "news", "chat", "manage"] as const;
export type TabKey = (typeof TAB_KEYS)[number];

const any = (held: ReadonlySet<string>, ...keys: string[]) => keys.some((k) => held.has(k));

/** Verwaltung lohnt sich, sobald eine dieser Aufgaben erlaubt ist. */
export function canSeeManagement(permissions: readonly string[]): boolean {
  const held = new Set(permissions);
  return any(held, "users.read_all", "users.read_pending", "roles.manage", "settings.manage", "privacy.manage", "activity.view")
    || (held.has("reports.read_all") && held.has("reports.see_patient_info"));
}

export function visibleTabs(permissions: readonly string[]): TabKey[] {
  const held = new Set(permissions);
  const tabs: TabKey[] = ["missions"];
  if (any(held, "reports.write", "reports.read_all")) tabs.push("reports");
  if (any(held, "missions.respond", "loa.create", "loa.moderate", "roster.manage")) tabs.push("duty");
  tabs.push("news");
  tabs.push("chat");
  if (canSeeManagement(permissions)) tabs.push("manage");
  return tabs;
}
