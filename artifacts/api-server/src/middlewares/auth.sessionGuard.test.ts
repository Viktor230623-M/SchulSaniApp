import { describe, expect, it, vi, beforeAll, afterAll } from "vitest";
import express, { type Express } from "express";
import request from "../testing/request";
import { eq } from "drizzle-orm";
import { DrizzleQueryError } from "drizzle-orm/errors";
import jwt from "jsonwebtoken";
import type { AuthRequest } from "./auth";

/**
 * Fail-closed-Pruefung des sid-Claims in requireAuth (Task S3): erst nach
 * Signaturpruefung wird die reale sessions-Zeile verlangt. Das ist ein
 * Persistenzanliegen, deshalb echte Datenbank statt Attrappe.
 */
const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";
const JWT_SECRET = "test-secret-12345678901234567890123456789012";

describe.skipIf(!DB_URL)("requireAuth -- sid-Sperre", () => {
  let dbMod: typeof import("@workspace/db");
  let db: typeof import("@workspace/db").db;
  let auth: typeof import("./auth");
  let sessions: typeof import("../lib/sessions");
  let app: Express;

  const userId = "s3-guard-user";
  const otherUserId = "s3-guard-other";

  beforeAll(async () => {
    process.env["DATABASE_URL"] = DB_URL;
    process.env["JWT_SECRET"] = JWT_SECRET;
    dbMod = await import("@workspace/db");
    db = dbMod.db;
    auth = await import("./auth");
    sessions = await import("../lib/sessions");

    const jetzt = new Date();
    await db.delete(dbMod.sessionsTable).where(eq(dbMod.sessionsTable.userId, userId));
    await db.delete(dbMod.sessionsTable).where(eq(dbMod.sessionsTable.userId, otherUserId));
    await db.delete(dbMod.usersTable).where(eq(dbMod.usersTable.id, userId));
    await db.delete(dbMod.usersTable).where(eq(dbMod.usersTable.id, otherUserId));
    await db.insert(dbMod.usersTable).values([
      {
        id: userId, schoolId: "school", role: "sanitaeter", isApproved: true,
        profileConfirmedAt: jetzt, passwordVersion: 0,
        firstName: "Guard", lastName: "User", createdAt: jetzt, updatedAt: jetzt,
      },
      {
        id: otherUserId, schoolId: "school", role: "sanitaeter", isApproved: true,
        profileConfirmedAt: jetzt, passwordVersion: 0,
        firstName: "Other", lastName: "User", createdAt: jetzt, updatedAt: jetzt,
      },
    ]);

    app = express();
    app.get("/protected", auth.requireAuth, (req: AuthRequest, res) => {
      res.json({ userId: req.user!.userId });
    });
  });

  afterAll(async () => {
    await db.delete(dbMod.sessionsTable).where(eq(dbMod.sessionsTable.userId, userId));
    await db.delete(dbMod.sessionsTable).where(eq(dbMod.sessionsTable.userId, otherUserId));
    await db.delete(dbMod.usersTable).where(eq(dbMod.usersTable.id, userId));
    await db.delete(dbMod.usersTable).where(eq(dbMod.usersTable.id, otherUserId));
  });

  function legacyTokenWithoutSid(): string {
    return jwt.sign({ userId, role: "sanitaeter", passwordVersion: 0 }, JWT_SECRET, { expiresIn: "2h" });
  }

  function tokenWithSid(uid: string, sid: string): string {
    return jwt.sign({ userId: uid, role: "sanitaeter", passwordVersion: 0, sid }, JWT_SECRET, { expiresIn: "2h" });
  }

  it("weist ein signiertes Legacy-Token ohne sid mit token_reissue_required ab", async () => {
    const res = await request(app).get("/protected").set("Authorization", `Bearer ${legacyTokenWithoutSid()}`);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("token_reissue_required");
  });

  it("weist ein Token mit nicht existierender sid mit token_revoked ab", async () => {
    const res = await request(app).get("/protected").set("Authorization", `Bearer ${tokenWithSid(userId, "sid-existiert-nicht")}`);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("token_revoked");
  });

  it("weist ein Token mit widerrufener sid mit token_revoked ab", async () => {
    const created = await sessions.createSession(userId);
    await sessions.revokeSessionById(created.id);
    const res = await request(app).get("/protected").set("Authorization", `Bearer ${tokenWithSid(userId, created.id)}`);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("token_revoked");
  });

  it("weist ein Token ab, dessen Sitzung per Gleitfrist abgelaufen ist", async () => {
    const created = await sessions.createSession(userId);
    await db.update(dbMod.sessionsTable)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(dbMod.sessionsTable.id, created.id));
    const res = await request(app).get("/protected").set("Authorization", `Bearer ${tokenWithSid(userId, created.id)}`);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("token_revoked");
  });

  it("weist ein Token ab, dessen Sitzung die absolute Frist ueberschritten hat", async () => {
    const created = await sessions.createSession(userId);
    await db.update(dbMod.sessionsTable)
      .set({ absoluteExpiresAt: new Date(Date.now() - 1000) })
      .where(eq(dbMod.sessionsTable.id, created.id));
    const res = await request(app).get("/protected").set("Authorization", `Bearer ${tokenWithSid(userId, created.id)}`);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("token_revoked");
  });

  it("weist ein Token ab, dessen sid einem anderen Nutzer gehoert", async () => {
    const created = await sessions.createSession(otherUserId);
    const res = await request(app).get("/protected").set("Authorization", `Bearer ${tokenWithSid(userId, created.id)}`);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("token_revoked");
  });

  it("loggt bei einem Datenbankfehler waehrend der sid-Pruefung weder sid noch Query-Parameter", async () => {
    const created = await sessions.createSession(userId);
    const sid = created.id;
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const selectSpy = vi.spyOn(db, "select").mockImplementationOnce(() => {
      throw new DrizzleQueryError(
        'select "user_id", "revoked_at" from "sessions" where "id" = $1 limit $2',
        [sid, 1],
      );
    });
    try {
      const res = await request(app).get("/protected").set("Authorization", `Bearer ${tokenWithSid(userId, sid)}`);
      expect(res.status).toBe(500);
      expect(res.body).toEqual({ error: "Internal server error" });

      const logged = consoleErrorSpy.mock.calls
        .flat()
        .map((arg) => (arg instanceof Error ? `${arg.message} ${String(arg.stack)}` : String(arg)))
        .join("\n");
      expect(logged).not.toContain(sid);
      expect(logged).not.toContain("params:");
      expect(logged).not.toContain("Failed query");
    } finally {
      selectSpy.mockRestore();
      consoleErrorSpy.mockRestore();
    }
  });

  it("laesst ein gueltiges, sitzungsgebundenes Token durch", async () => {
    const created = await sessions.createSession(userId);
    const res = await request(app).get("/protected").set("Authorization", `Bearer ${tokenWithSid(userId, created.id)}`);
    expect(res.status).toBe(200);
    expect(res.body.userId).toBe(userId);
  });
});
