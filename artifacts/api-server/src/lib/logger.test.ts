import { beforeEach, describe, expect, it, vi } from "vitest";
import { logError } from "./logger";

describe("logError", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("protokolliert nur die Fehlerklasse und keine vertraulichen Fehlerdetails", () => {
    const write = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const sensitive = [
      "person@example.test",
      "Ada Beispiel",
      "bearer-token-123",
      "verschluesselter-inhalt",
      "params: school-secret",
    ];
    const error = new Error(`SELECT * FROM users WHERE email = ${sensitive.join(" | ")}`);

    logError("auth account lookup failed", error, { requestId: "request-123" });

    expect(write).toHaveBeenCalledTimes(1);
    const line = String(write.mock.calls[0]?.[0]);
    const record = JSON.parse(line) as Record<string, unknown>;
    expect(record).toMatchObject({
      level: "error",
      msg: "auth account lookup failed",
      requestId: "request-123",
      errorKind: "Error",
    });
    expect(record).not.toHaveProperty("message");
    for (const value of sensitive) expect(line).not.toContain(value);
  });
});
