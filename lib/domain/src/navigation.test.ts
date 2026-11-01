import { describe, expect, it } from "vitest";
import { templatePermissions } from "./capabilities";
import { PERMISSION_KEYS } from "./permissions";
import { visibleTabs } from "./navigation";

describe("visibleTabs", () => {
  it("zeigt Lehrkraeften Einsaetze, Neuigkeiten und Chat", () => {
    expect(visibleTabs(templatePermissions("lehrkraft"))).toEqual(["missions", "news", "chat"]);
  });

  it("zeigt Sanitaetern den operativen Teil ohne Verwaltung", () => {
    expect(visibleTabs(templatePermissions("sanitaeter"))).toEqual(["missions", "reports", "duty", "news", "chat"]);
  });

  it("zeigt der Leitung alle sechs Tabs", () => {
    expect(visibleTabs(templatePermissions("leitung"))).toEqual(["missions", "reports", "duty", "news", "chat", "manage"]);
    expect(visibleTabs([...PERMISSION_KEYS])).toHaveLength(6);
  });

  it("zeigt Verwaltung schon fuer eine einzelne Verwaltungsaufgabe", () => {
    expect(visibleTabs(["activity.view"])).toContain("manage");
    expect(visibleTabs(["reports.read_all"])).not.toContain("manage");
    expect(visibleTabs(["reports.read_all", "reports.see_patient_info"])).toContain("manage");
  });

  it("hat ohne Rechte immer noch einen Startbildschirm", () => {
    expect(visibleTabs([])).toEqual(["missions", "news", "chat"]);
  });
});
