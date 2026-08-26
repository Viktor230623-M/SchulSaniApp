import { describe, expect, it } from "vitest";
import { extractAppleNotificationPayload, normaliseAppleEvents } from "./appleNotifications";

describe("Apple Sign in with Apple server notifications", () => {
  it("extracts the documented payload envelope", () => {
    expect(extractAppleNotificationPayload({ payload: "jws" })).toBe("jws");
  });

  it("keeps compatibility with the signedPayload envelope", () => {
    expect(extractAppleNotificationPayload({ signedPayload: "jws" })).toBe("jws");
  });

  it("rejects a missing or non-string envelope", () => {
    expect(extractAppleNotificationPayload({})).toBeNull();
    expect(extractAppleNotificationPayload({ payload: 123 })).toBeNull();
    expect(extractAppleNotificationPayload(null)).toBeNull();
  });

  it("normalises the current object-shaped events claim", () => {
    expect(normaliseAppleEvents({
      events: { type: "consent-revoked", subtype: "", sub: "apple-subject", email: "relay@example.com" },
    })).toEqual({
      type: "consent-revoked",
      subtype: "",
      sub: "apple-subject",
      email: "relay@example.com",
    });
  });

  it("normalises a JSON-string events claim", () => {
    expect(normaliseAppleEvents({
      events: JSON.stringify({ type: "email-disabled", sub: "apple-subject" }),
    })).toEqual({
      type: "email-disabled",
      subtype: undefined,
      sub: "apple-subject",
      email: undefined,
    });
  });

  it("normalises an array-shaped events claim", () => {
    expect(normaliseAppleEvents({
      events: [{ type: "account-deleted", sub: "apple-subject" }],
    })).toMatchObject({ type: "account-deleted", sub: "apple-subject" });
  });

  it("keeps compatibility with legacy top-level notification fields", () => {
    expect(normaliseAppleEvents({ notificationType: "account-deleted", subtype: "user" })).toEqual({
      type: "account-deleted",
      subtype: "user",
      sub: undefined,
      email: undefined,
    });
  });
});
