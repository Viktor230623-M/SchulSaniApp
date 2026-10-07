import { describe, expect, it } from "vitest";
import { templatePermissions } from "./capabilities";
import { PERMISSION_KEYS } from "./permissions";
import { visibleTabs } from "./navigation";

describe("visibleTabs", () => {
  it("zeigt Lehrkraeften nur Einsaetze und Neuigkeiten", () => {
    expect(visibleTabs(templatePermissions("lehrkraft"))).toEqual(["missions", "news"]);
  });

  it("zeigt Sanitaetern den operativen Teil ohne Verwaltung", () => {
    expect(visibleTabs(templatePermissions("sanitaeter"))).toEqual(["missions", "reports", "duty", "news"]);
  });

  it("zeigt der Leitung alle fuenf Tabs", () => {
    expect(visibleTabs(templatePermissions("leitung"))).toEqual(["missions", "reports", "duty", "news", "manage"]);
    expect(visibleTabs([...PERMISSION_KEYS])).toHaveLength(5);
  });

  it("zeigt Verwaltung schon fuer eine einzelne Verwaltungsaufgabe", () => {
    expect(visibleTabs(["activity.view"])).toContain("manage");
    expect(visibleTabs(["reports.read_all"])).not.toContain("manage");
    expect(visibleTabs(["reports.read_all", "reports.see_patient_info"])).toContain("manage");
  });

  it("hat ohne Rechte immer noch einen Startbildschirm", () => {
    expect(visibleTabs([])).toEqual(["missions", "news"]);
  });
});
