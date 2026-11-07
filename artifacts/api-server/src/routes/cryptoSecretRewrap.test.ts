import express from "express";
import request from "../testing/request";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { state } = vi.hoisted(() => ({
  state: {
    key: { userId: "account-a", publicKey: "public-key-a", encryptedPrivateKey: "old-cipher", saltEnc: "old-salt", keyVersion: 1 },
    configuredAt: null as Date | null,
    updates: [] as string[],
    conflict: false,
    wraps: [{ userId: "account-a", wrappedDek: "existing-dek-wrap" }],
    tables: {} as Record<string, any>,
  },
}));

vi.mock("@workspace/db", async () => {
  const { pgTable, text, integer, timestamp } = await import("drizzle-orm/pg-core");
  const userCryptoKeysTable = pgTable("user_crypto_keys", {
    userId: text("user_id"), publicKey: text("public_key"), encryptedPrivateKey: text("encrypted_private_key"),
    saltEnc: text("salt_enc"), keyVersion: integer("key_version"), updatedAt: timestamp("updated_at"),
  });
  const usersTable = pgTable("users", { id: text("id"), cryptoSecretConfiguredAt: timestamp("crypto_secret_configured_at"), updatedAt: timestamp("updated_at") });
  const schoolDekWrapsTable = pgTable("school_dek_wraps", { userId: text("user_id"), wrappedDek: text("wrapped_dek") });
  const schoolDeksTable = pgTable("school_deks", { schoolId: text("school_id"), version: integer("version") });
  state.tables = { userCryptoKeysTable, usersTable, schoolDekWrapsTable, schoolDeksTable };

  const db: any = {
    update: (table: any) => ({
      set: (values: any) => ({
        where: () => {
          const name = table === userCryptoKeysTable ? "userCryptoKeys" : table === usersTable ? "users" : "other";
          state.updates.push(name);
          if (table === userCryptoKeysTable) {
            if (state.conflict) return { returning: async () => [] };
            state.key = { ...state.key, encryptedPrivateKey: values.encryptedPrivateKey, saltEnc: values.saltEnc, keyVersion: state.key.keyVersion + 1 };
            return { returning: async () => [{ userId: state.key.userId }] };
          }
          if (table === usersTable) state.configuredAt = values.cryptoSecretConfiguredAt;
          return Promise.resolve();
        },
      }),
    }),
    transaction: async (callback: (tx: any) => Promise<unknown>) => callback(db),
  };
  return { db, userCryptoKeysTable, usersTable, schoolDekWrapsTable, schoolDeksTable };
});

vi.mock("../middlewares/auth", () => ({
  requireAuth: (req: any, _res: any, next: () => void) => { req.user = { userId: "account-a" }; next(); },
  requireAuthAllowUnconfirmedProfile: (req: any, _res: any, next: () => void) => { req.user = { userId: "account-a" }; next(); },
  requirePermission: () => (_req: any, _res: any, next: () => void) => next(),
  schoolIdOf: () => "school-a",
}));

vi.mock("../lib/userCrypto", () => ({
  isValidCryptoBlob: () => true,
  isValidKeyVersion: () => true,
  isValidSalt: () => true,
  logCryptoGrant: vi.fn(),
  schoolUserOrNull: vi.fn(),
  upsertDekWrap: vi.fn(),
}));

import cryptoRouter from "./crypto";

const app = express();
app.use(express.json());
app.use("/api/crypto", cryptoRouter);

describe("account encryption secret rewrap", () => {
  beforeEach(() => {
    state.key = { userId: "account-a", publicKey: "public-key-a", encryptedPrivateKey: "old-cipher", saltEnc: "old-salt", keyVersion: 1 };
    state.configuredAt = null;
    state.updates = [];
    state.conflict = false;
    state.wraps = [{ userId: "account-a", wrappedDek: "existing-dek-wrap" }];
  });

  it("updates only the private key ciphertext and KDF salt while preserving the public key and DEK wraps", async () => {
    const response = await request(app).put("/api/crypto/key/rewrap").send({
      expectedKeyVersion: 1,
      encryptedPrivateKey: "new-cipher",
      saltEnc: "new-salt",
    });

    expect(response.status).toBe(200);
    expect(state.key).toEqual({ userId: "account-a", publicKey: "public-key-a", encryptedPrivateKey: "new-cipher", saltEnc: "new-salt", keyVersion: 2 });
    expect(state.wraps).toEqual([{ userId: "account-a", wrappedDek: "existing-dek-wrap" }]);
    expect(state.updates).toEqual(["userCryptoKeys", "users"]);
    expect(state.configuredAt).toBeInstanceOf(Date);
  });

  it("keeps the existing key and setup marker intact when the expected key version is stale", async () => {
    state.conflict = true;
    const response = await request(app).put("/api/crypto/key/rewrap").send({
      expectedKeyVersion: 1,
      encryptedPrivateKey: "new-cipher",
      saltEnc: "new-salt",
    });

    expect(response.status).toBe(409);
    expect(state.key).toEqual({ userId: "account-a", publicKey: "public-key-a", encryptedPrivateKey: "old-cipher", saltEnc: "old-salt", keyVersion: 1 });
    expect(state.configuredAt).toBeNull();
    expect(state.updates).toEqual(["userCryptoKeys"]);
  });
});
