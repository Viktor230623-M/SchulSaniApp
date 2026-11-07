import { describe, expect, it } from "vitest";
import { canChooseAccount, hasMultipleSelectableAccounts, isSelectionCapabilityActive } from "./accountSelectionRules";

describe("verified account selection rules", () => {
  it("offers a chooser only when two or more accounts are linked", () => {
    expect(hasMultipleSelectableAccounts([])).toBe(false);
    expect(hasMultipleSelectableAccounts([{ id: "one" }])).toBe(false);
    expect(hasMultipleSelectableAccounts([{ id: "one" }, { id: "two" }])).toBe(true);
  });

  it("allows only approved accounts in the same explicit group and school", () => {
    const anchor = { id: "verified", groupId: "person-group", schoolId: "school-a" };
    expect(canChooseAccount(anchor, { ...anchor, id: "second", isApproved: true })).toBe(true);
    expect(canChooseAccount(anchor, { ...anchor, id: "pending", isApproved: false })).toBe(false);
    expect(canChooseAccount(anchor, { id: "other-person", groupId: "other-group", schoolId: "school-a", isApproved: true })).toBe(false);
    expect(canChooseAccount(anchor, { id: "other-school", groupId: "person-group", schoolId: "school-b", isApproved: true })).toBe(false);
    expect(canChooseAccount(anchor, { ...anchor, isApproved: true })).toBe(true);
  });

  it("rejects expired and already consumed one time capabilities", () => {
    const now = new Date("2026-11-06T12:00:00Z");
    expect(isSelectionCapabilityActive({ usedAt: null, expiresAt: new Date(now.getTime() + 1) }, now)).toBe(true);
    expect(isSelectionCapabilityActive({ usedAt: null, expiresAt: now }, now)).toBe(false);
    expect(isSelectionCapabilityActive({ usedAt: new Date(now.getTime() - 1000), expiresAt: new Date(now.getTime() + 1000) }, now)).toBe(false);
  });
});
