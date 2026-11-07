import { describe, expect, it } from "vitest";
import { templatePermissions } from "./capabilities";
import { PERMISSION_KEYS } from "./permissions";
import { visibleTabs } from "./navigation";

describe("visibleTabs", () => {
  it("zeigt Lehrkraeften nur Einsaetze und Neuigkeiten", () => {
    expect(visibleTabs(templatePermissions("lehrkraft"))).toEqual(["missions", "news", "chat"]);
  });

  it("zeigt Sanitaetern den operativen Teil ohne Verwaltung", () => {
    expect(visibleTabs(templatePermissions("sanitaeter"))).toEqual(["missions", "reports", "duty", "news", "chat"]);
  });

  it("zeigt auch der Leitung nur die fuenf festen Haupttabs", () => {
    expect(visibleTabs(templatePermissions("leitung"))).toEqual(["missions", "reports", "duty", "news", "chat"]);
    expect(visibleTabs([...PERMISSION_KEYS])).toHaveLength(5);
  });

  it("zeigt die Verwaltungsnavigation unabhaengig von Haupttabs nach Rechten", () => {
    expect(visibleTabs(["activity.view"])).toEqual(["missions", "news", "chat"]);
    expect(visibleTabs(["reports.read_all"])).toEqual(["missions", "reports", "news", "chat"]);
    expect(visibleTabs(["reports.read_all", "reports.see_patient_info"])).toEqual(["missions", "reports", "news", "chat"]);
  });

  it("hat ohne Rechte immer noch einen Startbildschirm", () => {
    expect(visibleTabs([])).toEqual(["missions", "news", "chat"]);
  });
});
