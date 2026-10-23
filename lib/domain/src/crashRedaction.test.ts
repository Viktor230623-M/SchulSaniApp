import { describe, expect, it } from "vitest";
import { redactCrashText } from "./crashRedaction";

describe("redactCrashText", () => {
  it("redacts credentials and personal data while preserving useful diagnostics", () => {
    const secretMarker = "marker-secret-7f12";
    const input = [
      `Bearer ${secretMarker}`,
      `eyJhbGciOiJIUzI1NiJ9.${secretMarker}.signaturepart123`,
      "person@example.test",
      `https://example.test/path?token=${secretMarker}&view=private-value`,
      `api_key=${secretMarker} password: '${secretMarker}'`,
      "TypeError at App.tsx:12",
    ].join(" | ");

    const redacted = redactCrashText(input, 2000);

    expect(redacted).not.toContain(secretMarker);
    expect(redacted).not.toContain("person@example.test");
    expect(redacted).toContain("TypeError at App.tsx:12");
    expect(redacted).toContain("token=[REDACTED]");
    expect(redacted).toContain("api_key=[REDACTED]");
  });

  it("bounds the resulting text", () => {
    expect(redactCrashText("x".repeat(50), 12)).toHaveLength(12);
  });
});
