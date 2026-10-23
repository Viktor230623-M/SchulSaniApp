import { beforeEach, describe, expect, it, vi } from "vitest";

const { insert, values, onConflictDoNothing, returning, onConflictDoUpdate } = vi.hoisted(() => ({
  insert: vi.fn(),
  values: vi.fn(),
  onConflictDoNothing: vi.fn(),
  returning: vi.fn(),
  onConflictDoUpdate: vi.fn(),
}));

vi.mock("@workspace/db", () => ({
  db: {},
  userCryptoKeysTable: { userId: "userId", keyVersion: "keyVersion" },
  cryptoGrantLogTable: {},
  schoolDeksTable: {},
  schoolDekWrapsTable: {
    id: "id",
    schoolId: "schoolId",
    userId: "userId",
    dekVersion: "dekVersion",
  },
  usersTable: {},
}));

vi.mock("drizzle-orm", () => ({
  and: vi.fn(),
  desc: vi.fn(),
  eq: vi.fn(),
  sql: vi.fn(),
}));

import { insertDekWrapIfAbsent, upsertDekWrap } from "./userCrypto";

describe("DEK wrap writes", () => {
  const tx = { insert };
  const input = {
    schoolId: "school-a",
    userId: "user-a",
    dekVersion: 3,
    wrappedDek: "wrapped-value",
    grantedBy: "admin-a",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    insert.mockReturnValue({ values });
    values.mockReturnValue({ onConflictDoNothing, onConflictDoUpdate });
    onConflictDoNothing.mockReturnValue({ returning });
  });

  it("uses the unique key to atomically refuse an existing wrap", async () => {
    returning.mockResolvedValue([]);

    await expect(insertDekWrapIfAbsent(tx as never, input)).resolves.toBe(false);

    expect(onConflictDoNothing).toHaveBeenCalledWith({
      target: ["schoolId", "userId", "dekVersion"],
    });
    expect(returning).toHaveBeenCalledWith({ id: "id" });
    expect(onConflictDoUpdate).not.toHaveBeenCalled();
  });

  it("reports successful insertion when no wrap existed", async () => {
    returning.mockResolvedValue([{ id: "new-wrap" }]);

    await expect(insertDekWrapIfAbsent(tx as never, input)).resolves.toBe(true);
  });

  it("keeps replacement as an explicit upsert operation for recovery", async () => {
    onConflictDoUpdate.mockResolvedValue(undefined);

    await upsertDekWrap(tx as never, input);

    expect(onConflictDoUpdate).toHaveBeenCalledWith(expect.objectContaining({
      target: ["schoolId", "userId", "dekVersion"],
      set: { wrappedDek: input.wrappedDek, grantedBy: input.grantedBy },
    }));
  });
});
