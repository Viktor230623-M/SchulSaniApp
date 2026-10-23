import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ values: vi.fn(async (_value: unknown) => undefined) }));
vi.mock("@workspace/db", () => ({
  db: { insert: () => ({ values: mocks.values }) },
  crashReportsTable: {},
}));

import { logCrash } from "./crashLog";

describe("logCrash", () => {
  beforeEach(() => vi.clearAllMocks());

  it("redacts sensitive markers before database persistence", async () => {
    const marker = "persist-secret-a91c";
    await logCrash({
      appVersion: "2.1.0",
      platform: "ios",
      error: {
        name: "TypeError",
        message: `Bearer ${marker}; person@example.test; api_key=${marker}; https://x.test/?access_token=${marker}`,
        stack: `at App.tsx:12?password=${marker}\naccess_token=${marker}`,
      },
      count: 1,
    });

    const stored = mocks.values.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(stored.errorName).toBe("TypeError");
    expect(stored.errorMessage).toContain("[REDACTED]");
    expect(stored.errorStack).toContain("App.tsx:12");
    expect(JSON.stringify(stored)).not.toContain(marker);
    expect(JSON.stringify(stored)).not.toContain("person@example.test");
  });
});
