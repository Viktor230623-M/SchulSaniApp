import { describe, expect, it } from "vitest";
import { permissionsBeyondActor, withinAuthority } from "./roleAssignment";
import { V2_ROLE_PERMISSIONS as katalog } from "./permissionMatrix.fixture";

// Regel gegen die Rechte nach Migration 0028. Die Datenbank kann je Schule
// abweichen; dafuer gibt es users.roleEscalation.http.test.ts und
// roles.v2.http.test.ts.
const actor = (role: string) => ({ permissions: [...(katalog[role] ?? [])] });
const darf = (von: string, ziel: string) => withinAuthority(actor(von), katalog[ziel] ?? []);

describe("withinAuthority (Teilmengenregel)", () => {
  it("Leitung darf alle Vorlagen und Altrollen vergeben", () => {
    for (const ziel of Object.keys(katalog)) expect(darf("leitung", ziel), ziel).toBe(true);
  });

  it("sanitaeter_leitung_admin darf niemanden zum admin oder zur Leitung machen (Audit H3)", () => {
    expect(darf("sanitaeter_leitung_admin", "admin")).toBe(false);
    expect(darf("sanitaeter_leitung_admin", "leitung")).toBe(false);
    expect(permissionsBeyondActor(katalog["sanitaeter_leitung_admin"]!, katalog["admin"]!)).toEqual(
      expect.arrayContaining(["users.approve", "users.delete", "news.moderate"]),
    );
  });

  it("Rollen innerhalb der eigenen Rechte bleiben vergebbar", () => {
    expect(darf("sanitaeter_leitung_admin", "sanitaeter")).toBe(true);
    expect(darf("sanitaeter_leitung_admin", "lehrkraft")).toBe(true);
  });

  it("missions.receive_alerts zaehlt nicht als Befugnis: admin darf Sanitaeter vergeben", () => {
    expect(katalog["admin"]).not.toContain("missions.receive_alerts");
    expect(darf("admin", "sanitaeter")).toBe(true);
  });

  it("admin kann keine Leitung vergeben, weil roles.manage fehlt", () => {
    expect(darf("admin", "leitung")).toBe(false);
    expect(permissionsBeyondActor(katalog["admin"]!, katalog["leitung"]!)).toEqual(["roles.manage"]);
  });

  it("Rollen ohne Verwaltungsrechte duerfen nichts Privilegiertes vergeben", () => {
    expect(darf("sanitaeter", "lehrkraft")).toBe(true);
    expect(darf("lehrkraft", "sanitaeter")).toBe(false);
    expect(darf("sanitaeter", "teacher")).toBe(false);
  });

  it("Eigentuemer duerfen alles, ohne Rechteliste", () => {
    expect(withinAuthority({ isOwner: true }, katalog["leitung"]!)).toBe(true);
  });

  it("fehlende Rechteliste beim Handelnden heisst: keine Befugnis", () => {
    expect(withinAuthority({}, katalog["lehrkraft"]!)).toBe(false);
  });
});
