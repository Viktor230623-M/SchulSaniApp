import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "../testing/request";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { eq, sql } from "drizzle-orm";

const hier = dirname(fileURLToPath(import.meta.url));
const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";
const SCHOOL = "dekgrant-school";
const OWNER = "dekgrant-owner";
const STAFF = "dekgrant-staff";
const TARGET = "dekgrant-target";
const OTHER_TARGET = "dekgrant-other-target";
const VERSION = 1;
const ORIGINAL_WRAP = "original-ciphertext-value";
const ORIGINAL_GRANTER = OWNER;

describe.skipIf(!DB_URL)("DEK grant PostgreSQL regression", () => {
  let app: import("express").Express;
  let dbMod: typeof import("@workspace/db");
  let db: typeof import("@workspace/db").db;
  let signToken: typeof import("../middlewares/auth").signToken;
  let revokeSessionById: typeof import("../lib/sessions").revokeSessionById;
  let createSession: typeof import("../lib/sessions").createSession;
  const sid: Record<string, string> = {};

  const token = (userId: string) => `Bearer ${signToken({ userId, role: "leitung", passwordVersion: 0, sid: sid[userId]! })}`;
  const postGrant = (userId = OWNER, recover = false, targetUserId = TARGET, wrappedDek = "replacement-ciphertext-value") => request(app).post("/api/crypto/dek/grant").set("Authorization", token(userId)).send({
    targetUserId,
    wrappedDek,
    dekVersion: VERSION,
    ...(recover ? { recover: true } : {}),
  });

  async function cleanup() {
    await db.execute(sql`DELETE FROM crypto_grant_log WHERE school_id = ${SCHOOL}`);
    await db.execute(sql`DELETE FROM school_dek_wraps WHERE school_id = ${SCHOOL}`);
    await db.execute(sql`DELETE FROM school_deks WHERE school_id = ${SCHOOL}`);
    await db.execute(sql`DELETE FROM role_permissions WHERE role_id IN (SELECT id FROM roles WHERE school_id = ${SCHOOL})`);
    await db.execute(sql`DELETE FROM roles WHERE school_id = ${SCHOOL}`);
    await db.execute(sql`DELETE FROM sessions WHERE user_id IN (${OWNER}, ${STAFF}, ${TARGET})`);
    await db.execute(sql`DELETE FROM users WHERE id IN (${OWNER}, ${STAFF}, ${TARGET}, ${OTHER_TARGET})`);
  }

  beforeAll(async () => {
    process.env["DATABASE_URL"] = DB_URL;
    process.env["AUTH_PROVIDERS_PATH"] = resolve(hier, "fixtures/auth-providers.oidc-only.json");
    dbMod = await import("@workspace/db");
    db = dbMod.db;
    const auth = await import("../middlewares/auth");
    signToken = auth.signToken;
    ({ revokeSessionById, createSession } = await import("../lib/sessions"));
    const { ensureTenantRoles, invalidateRolePermissions } = await import("../lib/rolePermissions");
    app = (await import("../app")).default;
    await cleanup();
    await ensureTenantRoles(SCHOOL);
    invalidateRolePermissions();
    auth.invalidateAllRoleCaches();

    const now = new Date();
    await db.insert(dbMod.usersTable).values([
      {
        id: OWNER, schoolId: SCHOOL, role: "leitung", isOwner: true, isApproved: true,
        username: OWNER, email: `${OWNER}@test.local`, profileConfirmedAt: now,
        firstName: "Test", lastName: "Owner", createdAt: now, updatedAt: now,
      },
      {
        id: STAFF, schoolId: SCHOOL, role: "leitung", isOwner: false, isApproved: true,
        username: STAFF, email: `${STAFF}@test.local`, profileConfirmedAt: now,
        firstName: "Test", lastName: "Staff", createdAt: now, updatedAt: now,
      },
      {
        id: TARGET, schoolId: SCHOOL, role: "sanitaeter", isApproved: true,
        username: TARGET, email: `${TARGET}@test.local`, profileConfirmedAt: now,
        firstName: "Test", lastName: "Target", createdAt: now, updatedAt: now,
      },
    ]);
    sid[OWNER] = (await createSession(OWNER)).id;
    sid[STAFF] = (await createSession(STAFF)).id;
    await db.insert(dbMod.usersTable).values({
      id: OTHER_TARGET, schoolId: "dekgrant-other-school", role: "sanitaeter", isApproved: true,
      username: OTHER_TARGET, email: `${OTHER_TARGET}@test.local`, profileConfirmedAt: now,
      firstName: "Test", lastName: "Other", createdAt: now, updatedAt: now,
    });
  });

  beforeEach(async () => {
    sid[OWNER] = (await createSession(OWNER)).id;
    sid[STAFF] = (await createSession(STAFF)).id;
    await db.delete(dbMod.schoolDekWrapsTable).where(eq(dbMod.schoolDekWrapsTable.schoolId, SCHOOL));
    await db.delete(dbMod.cryptoGrantLogTable).where(eq(dbMod.cryptoGrantLogTable.schoolId, SCHOOL));
    await db.insert(dbMod.schoolDeksTable).values({ schoolId: SCHOOL, version: VERSION }).onConflictDoNothing();
    await db.insert(dbMod.schoolDekWrapsTable).values({
      id: "dekgrant-existing-wrap",
      schoolId: SCHOOL,
      userId: TARGET,
      dekVersion: VERSION,
      wrappedDek: ORIGINAL_WRAP,
      grantedBy: ORIGINAL_GRANTER,
    });
  });

  afterAll(cleanup);

  it("returns conflict and preserves the existing wrapped ciphertext and grantor", async () => {
    const response = await postGrant();
    expect(response.status).toBe(409);

    const [stored] = await db.select().from(dbMod.schoolDekWrapsTable).where(eq(dbMod.schoolDekWrapsTable.id, "dekgrant-existing-wrap"));
    expect(stored).toMatchObject({ wrappedDek: ORIGINAL_WRAP, grantedBy: ORIGINAL_GRANTER });
    const auditRows = await db.select().from(dbMod.cryptoGrantLogTable).where(eq(dbMod.cryptoGrantLogTable.schoolId, SCHOOL));
    expect(auditRows).toHaveLength(0);
  });

  it("rejects a non-owner recovery request without changing the saved wrap", async () => {
    const normalGrant = await postGrant(STAFF);
    expect(normalGrant.status).toBe(409);

    const response = await postGrant(STAFF, true);
    expect(response.status).toBe(403);

    const [stored] = await db.select().from(dbMod.schoolDekWrapsTable).where(eq(dbMod.schoolDekWrapsTable.id, "dekgrant-existing-wrap"));
    expect(stored).toMatchObject({ wrappedDek: ORIGINAL_WRAP, grantedBy: ORIGINAL_GRANTER });
  });

  it("allows only one of two concurrent normal grants to create the recipient wrap", async () => {
    await db.delete(dbMod.schoolDekWrapsTable).where(eq(dbMod.schoolDekWrapsTable.schoolId, SCHOOL));

    const responses = await Promise.all([
      postGrant(OWNER, false, TARGET, "concurrent-ciphertext-a"),
      postGrant(OWNER, false, TARGET, "concurrent-ciphertext-b"),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    const wraps = await db.select().from(dbMod.schoolDekWrapsTable).where(eq(dbMod.schoolDekWrapsTable.schoolId, SCHOOL));
    expect(wraps).toHaveLength(1);
    expect(["concurrent-ciphertext-a", "concurrent-ciphertext-b"]).toContain(wraps[0]!.wrappedDek);
    const auditRows = await db.select().from(dbMod.cryptoGrantLogTable).where(eq(dbMod.cryptoGrantLogTable.schoolId, SCHOOL));
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]).toMatchObject({ action: "grant", actorId: OWNER, targetUserId: TARGET });
  });

  it("does not resolve a target user in another tenant", async () => {
    const response = await postGrant(OWNER, false, OTHER_TARGET);

    expect(response.status).toBe(404);
    expect(await db.select().from(dbMod.schoolDekWrapsTable).where(eq(dbMod.schoolDekWrapsTable.userId, OTHER_TARGET))).toHaveLength(0);
    expect(await db.select().from(dbMod.cryptoGrantLogTable).where(eq(dbMod.cryptoGrantLogTable.schoolId, SCHOOL))).toHaveLength(0);
  });

  it("rejects a grant from a revoked account session", async () => {
    await revokeSessionById(sid[OWNER]!);

    const response = await postGrant();

    expect(response.status).toBe(401);
    expect(await db.select().from(dbMod.schoolDekWrapsTable).where(eq(dbMod.schoolDekWrapsTable.id, "dekgrant-existing-wrap"))).toHaveLength(1);
    expect(await db.select().from(dbMod.cryptoGrantLogTable).where(eq(dbMod.cryptoGrantLogTable.schoolId, SCHOOL))).toHaveLength(0);
  });

  it("allows explicit owner recovery and records the replacement", async () => {
    const response = await postGrant(OWNER, true);
    expect(response.status).toBe(201);

    const [stored] = await db.select().from(dbMod.schoolDekWrapsTable).where(eq(dbMod.schoolDekWrapsTable.id, "dekgrant-existing-wrap"));
    expect(stored).toMatchObject({ wrappedDek: "replacement-ciphertext-value", grantedBy: OWNER });
    const auditRows = await db.select().from(dbMod.cryptoGrantLogTable).where(eq(dbMod.cryptoGrantLogTable.schoolId, SCHOOL));
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]).toMatchObject({ action: "recover", actorId: OWNER, targetUserId: TARGET });
  });
});
