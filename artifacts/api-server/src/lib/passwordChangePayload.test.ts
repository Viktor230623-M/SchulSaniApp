import { describe, expect, it } from "vitest";
import { createPasswordChangePayload } from "../../../paramedic-app/services/crypto/passwordChangePayload";

describe("sign in password changes remain separate from encryption keys", () => {
  it("sends only login proof fields and never replaces crypto key ciphertext", () => {
    expect(createPasswordChangePayload("old-proof", "new-proof", "new-login-salt")).toEqual({
      currentProof: "old-proof",
      newProof: "new-proof",
      newLoginSalt: "new-login-salt",
    });
  });
});
