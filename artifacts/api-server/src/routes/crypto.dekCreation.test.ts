import express from "express";
import request from "../testing/request";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  versions: [] as Array<{ schoolId: string; version: number }>,
  wraps: [] as Array<{ schoolId: string; userId: string; dekVersion: number; wrappedDek: string }>,
}));

vi.mock("@workspace/db", async () => {
  const { pgTable, text, integer } = await import("drizzle-orm/pg-core");
  const usersTable = pgTable("users", {
    id: text("id"),
    firstName: text("first_name"),
    lastName: text("last_name"),
  });
  const schoolDeksTable = pgTable("school_deks", {
    schoolId: text("school_id"),
    version: integer("version"),
  });
  const schoolDekWrapsTable = pgTable("school_dek_wraps", {
    id: text("id"),
    schoolId: text("school_id"),
    dekVersion: integer("dek_version"),
    userId: text("user_id"),
    wrappedDek: text("wrapped_dek"),
    grantedBy: text("granted_by"),
  });
  const userCryptoKeysTable = pgTable("user_crypto_keys", { userId: text("user_id") });

  function rowsFor(table: unknown) {
    if (table === usersTable) return [{ firstName: "Test", lastName: "Owner" }];
    if (table === schoolDeksTable) {
      return state.versions
        .filter((row) => row.schoolId === "school-a")
        .sort((left, right) => right.version - left.version)
        .slice(0, 1);
    }
    return [];
  }

  let transactionTail: Promise<void> = Promise.resolve();
  const db: any = {
    select: () => {
      let table: unknown;
      const chain: any = {
        from(value: unknown) { table = value; return chain; },
        where() { return chain; },
        orderBy() { return chain; },
        limit() { return Promise.resolve(rowsFor(table)); },
        then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
          return Promise.resolve(rowsFor(table)).then(resolve, reject);
        },
      };
      return chain;
    },
    insert: (table: unknown) => {
      let values: Record<string, unknown> = {};
      const chain: any = {
        values(value: Record<string, unknown>) { values = value; return chain; },
        onConflictDoNothing() { return chain; },
        returning() {
          if (table === schoolDeksTable) {
            const schoolId = String(values.schoolId);
            const version = Number(values.version);
            if (state.versions.some((row) => row.schoolId === schoolId && row.version === version)) {
              return Promise.resolve([]);
            }
            state.versions.push({ schoolId, version });
            return Promise.resolve([{ version }]);
          }
          if (table === schoolDekWrapsTable) {
            const schoolId = String(values.schoolId);
            const userId = String(values.userId);
            const dekVersion = Number(values.dekVersion);
            if (state.wraps.some((row) => row.schoolId === schoolId && row.userId === userId && row.dekVersion === dekVersion)) {
              return Promise.resolve([]);
            }
            state.wraps.push({ schoolId, userId, dekVersion, wrappedDek: String(values.wrappedDek) });
            return Promise.resolve([{ id: values.id }]);
          }
          return Promise.resolve([]);
        },
      };
      return chain;
    },
    transaction: async (callback: (tx: any) => Promise<unknown>) => {
      const previous = transactionTail;
      let release: () => void = () => {};
      transactionTail = new Promise<void>((resolve) => { release = resolve; });
      await previous;
      const versionsBefore = [...state.versions];
      const wrapsBefore = [...state.wraps];
      try {
        return await callback(db);
      } catch (error) {
        state.versions.splice(0, state.versions.length, ...versionsBefore);
        state.wraps.splice(0, state.wraps.length, ...wrapsBefore);
        throw error;
      } finally {
        release();
      }
    },
  };
  return { db, usersTable, userCryptoKeysTable, schoolDeksTable, schoolDekWrapsTable };
});

vi.mock("../middlewares/auth", () => ({
  requireAuth: (req: any, _res: unknown, next: () => void) => {
    req.user = { userId: "user-a", permissions: ["reports.read_all"], schoolId: "school-a" };
    next();
  },
  requireAuthAllowUnconfirmedProfile: (_req: unknown, _res: unknown, next: () => void) => next(),
  requirePermission: () => (_req: unknown, _res: unknown, next: () => void) => next(),
  schoolIdOf: () => "school-a",
}));

vi.mock("../lib/userCrypto", () => ({
  isValidCryptoBlob: () => true,
  isValidKeyVersion: (value: unknown) => typeof value === "number" && Number.isInteger(value) && value > 0,
  isValidSalt: () => true,
  logCryptoGrant: vi.fn(),
  schoolUserOrNull: vi.fn(),
  upsertDekWrap: vi.fn(),
  upsertUserCryptoKey: vi.fn(),
}));

import cryptoRouter from "./crypto";

const app = express();
app.use(express.json());
app.use("/api/crypto", cryptoRouter);

describe("POST /crypto/dek version creation", () => {
  beforeEach(() => {
    state.versions.splice(0);
    state.wraps.splice(0);
  });

  it("creates only the next version and its first wrap", async () => {
    const response = await request(app).post("/api/crypto/dek").send({ dekVersion: 1, wrappedDek: "new-wrap" });

    expect(response.status).toBe(201);
    expect(state.versions).toEqual([{ schoolId: "school-a", version: 1 }]);
    expect(state.wraps).toEqual([{ schoolId: "school-a", userId: "user-a", dekVersion: 1, wrappedDek: "new-wrap" }]);
  });

  it("rejects a stale version without replacing the existing user wrap", async () => {
    state.versions.push({ schoolId: "school-a", version: 1 });
    state.wraps.push({ schoolId: "school-a", userId: "user-a", dekVersion: 1, wrappedDek: "original-wrap" });

    const response = await request(app).post("/api/crypto/dek").send({ dekVersion: 1, wrappedDek: "unrelated-wrap" });

    expect(response.status).toBe(409);
    expect(state.wraps).toEqual([{ schoolId: "school-a", userId: "user-a", dekVersion: 1, wrappedDek: "original-wrap" }]);
  });

  it("rejects skipped versions before writing any key material", async () => {
    const response = await request(app).post("/api/crypto/dek").send({ dekVersion: 3, wrappedDek: "unrelated-wrap" });

    expect(response.status).toBe(409);
    expect(state.versions).toEqual([]);
    expect(state.wraps).toEqual([]);
  });

  it("rolls back a version insert if an orphaned wrap already occupies it", async () => {
    state.wraps.push({ schoolId: "school-a", userId: "user-a", dekVersion: 1, wrappedDek: "original-wrap" });

    const response = await request(app).post("/api/crypto/dek").send({ dekVersion: 1, wrappedDek: "unrelated-wrap" });

    expect(response.status).toBe(409);
    expect(state.versions).toEqual([]);
    expect(state.wraps).toEqual([{ schoolId: "school-a", userId: "user-a", dekVersion: 1, wrappedDek: "original-wrap" }]);
  });

  it("allows only one of two concurrent initializers to create a version", async () => {
    const results = await Promise.all([
      request(app).post("/api/crypto/dek").send({ dekVersion: 1, wrappedDek: "first-wrap" }),
      request(app).post("/api/crypto/dek").send({ dekVersion: 1, wrappedDek: "second-wrap" }),
    ]);

    expect(results.map((response) => response.status).sort()).toEqual([201, 409]);
    expect(state.versions).toHaveLength(1);
    expect(state.wraps).toHaveLength(1);
  });
});
