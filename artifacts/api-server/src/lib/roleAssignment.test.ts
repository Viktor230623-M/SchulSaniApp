import { describe, expect, it } from "vitest";
import { permissionsBeyondActor, roleWithinAuthority } from "./roleAssignment";
import { DEFAULT_ROLE_PERMISSIONS } from "./permissions";

// Regel gegen den mitgelieferten Katalog. Die Datenbank kann pro Schule
// abweichen; dafuer gibt es users.roleEscalation.http.test.ts.
const katalog = DEFAULT_ROLE_PERMISSIONS;
const actor = (role: string) => ({ role, permissions: [...(katalog[role] ?? [])] });
const darf = (von: string, ziel: string) => roleWithinAuthority(actor(von), ziel, katalog[ziel] ?? []);

describe("roleWithinAuthority (Teilmengenregel)", () => {
  it("sanitaeter_leitung_admin darf niemanden zum admin machen (Audit H3)", () => {
    expect(darf("sanitaeter_leitung_admin", "admin")).toBe(false);
    expect(permissionsBeyondActor(katalog["sanitaeter_leitung_admin"]!, katalog["admin"]!)).toEqual(
      expect.arrayContaining(["users.approve", "users.delete", "news.moderate"]),
    );
  });

  it("sanitaeter_leitung_admin darf Rollen innerhalb der eigenen Rechte vergeben", () => {
    expect(darf("sanitaeter_leitung_admin", "sanitaeter")).toBe(true);
    expect(darf("sanitaeter_leitung_admin", "sanitaeter_leitung")).toBe(true);
  });

  it("niemand ausser owner vergibt owner", () => {
    for (const rolle of ["admin", "sanitaeter_leitung_admin", "sanitaeter_leitung", "teacher", "sanitaeter"]) {
      expect(darf(rolle, "owner")).toBe(false);
    }
    expect(darf("owner", "owner")).toBe(true);
  });

  it("owner-Sonderfall haelt auch, wenn eine andere Rolle per Katalog alle Rechte traegt", () => {
    const allmaechtig = { role: "admin", permissions: [...katalog["owner"]!] };
    expect(roleWithinAuthority(allmaechtig, "owner", katalog["owner"]!)).toBe(false);
  });

  it("missions.receive_alerts zaehlt nicht als Befugnis: admin darf sanitaeter vergeben", () => {
    expect(katalog["admin"]).not.toContain("missions.receive_alerts");
    expect(darf("admin", "sanitaeter")).toBe(true);
    expect(darf("admin", "sanitaeter_leitung")).toBe(true);
  });

  it("Rollen ohne Rechte duerfen nichts Privilegiertes vergeben", () => {
    expect(darf("sanitaeter", "teacher")).toBe(false);
    expect(darf("teacher", "sanitaeter_leitung")).toBe(false); // reports.read_all fehlt teacher
  });

  it("fehlende Rechteliste beim Handelnden heisst: keine Befugnis", () => {
    expect(roleWithinAuthority({ role: "admin" }, "teacher", katalog["teacher"]!)).toBe(false);
  });
});
