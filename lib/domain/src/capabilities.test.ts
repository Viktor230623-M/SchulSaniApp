import { describe, expect, it } from "vitest";
import {
  ADVANCED_PERMISSIONS,
  CAPABILITY_AREAS,
  CUSTOM_LEVEL,
  ROLE_TEMPLATES,
  applyLevel,
  levelFor,
  templatePermissions,
} from "./capabilities";
import { ESSENTIAL_PERMISSIONS, OWNER_ONLY_PERMISSIONS, PERMISSIONS, isValidPermission } from "./permissions";

describe("Berechtigungskatalog", () => {
  it("hat eindeutige Schluessel", () => {
    const keys = PERMISSIONS.map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("kennt notifications.view_all nicht mehr", () => {
    expect(isValidPermission("notifications.view_all")).toBe(false);
  });

  it("haelt die Aussperrsicherung und die Eigentuemer-Regel fest", () => {
    expect(ESSENTIAL_PERMISSIONS).toEqual(["users.assign_role", "roles.manage"]);
    expect(OWNER_ONLY_PERMISSIONS).toEqual(["roles.manage"]);
  });
});

describe("Faehigkeitsbereiche", () => {
  it("ordnet jede Stufe nur Rechten des eigenen Bereichs zu", () => {
    for (const area of CAPABILITY_AREAS) {
      for (const level of area.levels) {
        for (const key of level.permissions) {
          expect(PERMISSIONS.find((p) => p.key === key)?.area, `${area.key}/${level.key}/${key}`).toBe(area.key);
        }
      }
    }
  });

  it("baut die Stufen eines Bereichs aufeinander auf", () => {
    for (const area of CAPABILITY_AREAS) {
      for (let i = 1; i < area.levels.length; i++) {
        const lower = area.levels[i - 1]!.permissions;
        const upper = area.levels[i]!.permissions;
        expect(lower.every((p) => upper.includes(p)), `${area.key}: ${area.levels[i]!.key}`).toBe(true);
      }
    }
  });

  it("laesst nur loa.self_approve fuer die erweiterte Ansicht uebrig", () => {
    expect(ADVANCED_PERMISSIONS).toEqual(["loa.self_approve"]);
  });

  it("erkennt die Stufe und meldet abweichende Listen als benutzerdefiniert", () => {
    expect(levelFor("missions", ["missions.create"])).toBe("alarm");
    expect(levelFor("missions", [])).toBe("none");
    expect(levelFor("missions", ["missions.view_all"])).toBe(CUSTOM_LEVEL);
    expect(levelFor("duty", ["loa.create", "loa.moderate", "roster.manage", "loa.self_approve"])).toBe("manage");
  });

  it("setzt einen Bereich, ohne andere Bereiche oder erweiterte Rechte anzufassen", () => {
    const before = ["reports.write", "loa.self_approve", "missions.view_all"];
    const after = applyLevel(before, "missions", "alarm");
    expect(after).toEqual(["missions.create", "reports.write", "loa.self_approve"]);
  });
});

describe("Rollenvorlagen", () => {
  it("geben Leitung alle Rechte ausser den erweiterten", () => {
    const all = PERMISSIONS.map((p) => p.key).filter((k) => !ADVANCED_PERMISSIONS.includes(k));
    expect(templatePermissions("leitung")).toEqual(all);
  });

  it("geben Sanitaetern nur den operativen Teil", () => {
    expect(templatePermissions("sanitaeter")).toEqual([
      "missions.create", "missions.respond", "missions.receive_alerts", "reports.write", "loa.create",
    ]);
  });

  it("lassen Lehrkraefte nur alarmieren", () => {
    expect(templatePermissions("lehrkraft")).toEqual(["missions.create"]);
  });

  it("setzen jeden Bereich auf eine existierende Stufe", () => {
    for (const template of ROLE_TEMPLATES) {
      for (const area of CAPABILITY_AREAS) {
        expect(area.levels.some((l) => l.key === template.levels[area.key]), `${template.key}/${area.key}`).toBe(true);
      }
    }
  });
});
