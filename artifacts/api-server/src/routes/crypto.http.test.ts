import express from "express";
import request from "../testing/request";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  select: vi.fn(),
  schoolUserOrNull: vi.fn(),
  insertDekWrapIfAbsent: vi.fn(),
  upsertDekWrap: vi.fn(),
  logCryptoGrant: vi.fn(),
  isOwner: false,
}));

vi.mock("@workspace/db", () => ({
  db: { transaction: mocks.transaction, select: mocks.select },
  userCryptoKeysTable: {},
  schoolDeksTable: {},
  schoolDekWrapsTable: {},
  usersTable: {},
}));

vi.mock("../middlewares/auth", () => ({
  requireAuth: (req: { user?: unknown }, _res: unknown, next: () => void) => {
    req.user = { userId: "admin-a", isOwner: mocks.isOwner };
    next();
  },
  requireAuthAllowUnconfirmedProfile: (_req: unknown, _res: unknown, next: () => void) => next(),
  requirePermission: () => (_req: unknown, _res: unknown, next: () => void) => next(),
  schoolIdOf: () => "school-a",
}));

vi.mock("../lib/userCrypto", () => ({
  isValidCryptoBlob: () => true,
  isValidKeyVersion: () => true,
  isValidSalt: () => true,
  logCryptoGrant: mocks.logCryptoGrant,
  schoolUserOrNull: mocks.schoolUserOrNull,
  insertDekWrapIfAbsent: mocks.insertDekWrapIfAbsent,
  upsertDekWrap: mocks.upsertDekWrap,
  upsertUserCryptoKey: vi.fn(),
}));

import cryptoRouter from "./crypto";

const app = express();
app.use(express.json());
app.use("/api/crypto", cryptoRouter);

describe("legacy plaintext report endpoints", () => {
  it.each([
    ["GET", "/api/crypto/legacy-reports"],
    ["GET", "/api/crypto/legacy-reports/legacy-1"],
    ["PUT", "/api/crypto/legacy-reports/legacy-1"],
  ])("returns 404 for %s %s", async (method, path) => {
    const response = await request(app)[method.toLowerCase() as "get" | "put"](path).send({});
    expect(response.status).toBe(404);
    expect(response.text).toContain(`Cannot ${method} ${path}`);
  });
});

describe("DEK grants", () => {
  const tx = {};

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isOwner = false;
    mocks.select.mockReturnValue({
      from: () => ({ where: async () => [{ firstName: "Admin", lastName: "One" }] }),
    });
    mocks.schoolUserOrNull.mockResolvedValue({ id: "user-b", name: "Target User" });
    mocks.transaction.mockImplementation(async (work: (tx: unknown) => Promise<unknown>) => work(tx));
  });

  const grant = (body: Record<string, unknown>) => request(app).post("/api/crypto/dek/grant").send({
    targetUserId: "user-b",
    wrappedDek: "wrapped-value",
    dekVersion: 1,
    ...body,
  });

  it("returns conflict without audit or replacement when a normal grant finds an existing wrap", async () => {
    mocks.insertDekWrapIfAbsent.mockResolvedValue(false);

    const response = await grant({});

    expect(response.status).toBe(409);
    expect(mocks.insertDekWrapIfAbsent).toHaveBeenCalledOnce();
    expect(mocks.upsertDekWrap).not.toHaveBeenCalled();
    expect(mocks.logCryptoGrant).not.toHaveBeenCalled();
  });

  it("audits and returns created for a fresh normal grant", async () => {
    mocks.insertDekWrapIfAbsent.mockResolvedValue(true);

    const response = await grant({});

    expect(response.status).toBe(201);
    expect(mocks.insertDekWrapIfAbsent).toHaveBeenCalledOnce();
    expect(mocks.upsertDekWrap).not.toHaveBeenCalled();
    expect(mocks.logCryptoGrant).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "grant" }));
  });

  it("allows explicit recovery to replace and audits it as recovery", async () => {
    mocks.isOwner = true;
    mocks.upsertDekWrap.mockResolvedValue(undefined);

    const response = await grant({ recover: true });

    expect(response.status).toBe(201);
    expect(mocks.insertDekWrapIfAbsent).not.toHaveBeenCalled();
    expect(mocks.upsertDekWrap).toHaveBeenCalledOnce();
    expect(mocks.logCryptoGrant).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "recover" }));
  });

  it("rejects recovery from a non-owner even when they have grant permission", async () => {
    mocks.insertDekWrapIfAbsent.mockResolvedValue(true);

    const response = await grant({ recover: true });

    expect(response.status).toBe(403);
    expect(mocks.insertDekWrapIfAbsent).not.toHaveBeenCalled();
    expect(mocks.upsertDekWrap).not.toHaveBeenCalled();
    expect(mocks.logCryptoGrant).not.toHaveBeenCalled();
  });
});
