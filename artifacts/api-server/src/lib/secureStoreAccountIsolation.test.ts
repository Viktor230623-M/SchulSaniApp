import { describe, expect, it } from "vitest";
import { keyMaterialStorageKey } from "../../../paramedic-app/services/crypto/keyMaterialStorageKey";

describe("account scoped encrypted key cache names", () => {
  it("isolates account cache entries and never embeds an account ID", async () => {
    const digest = async (value: string) => `sha256-${Array.from(value, (char) => char.charCodeAt(0).toString(16)).join("")}`;
    const keyA = await keyMaterialStorageKey("account-a", digest);
    const keyB = await keyMaterialStorageKey("account-b", digest);

    expect(keyA).not.toBe(keyB);
    expect(keyA).not.toContain("account-a");
    expect(keyB).not.toContain("account-b");
  });
});
