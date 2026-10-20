import { describe, expect, it, vi, beforeAll, afterAll } from "vitest";
import request from "../testing/request";
import jwt from "jsonwebtoken";
import { createHash } from "node:crypto";
import { inArray, eq } from "drizzle-orm";
import type { AuthResult } from "../auth/types";

/**
 * Task S3: die Ausstellungswege ueber OIDC-Handoff (nativ), Apple-nativ und
 * das Schul-Zugangscode-Handoff sind schwer ohne echten Fremdanbieter zu
 * testen. Gemockt wird deshalb nur der Anbieter (kein Persistenzanliegen);
 * Sitzung, Nutzer und die sid-Bindung laufen ueber die echte Datenbank.
 */
vi.mock("express-rate-limit", () => ({
  default: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

const { oidcResult, appleVerify } = vi.hoisted(() => ({
  oidcResult: { value: null as AuthResult | null },
  appleVerify: { value: null as (() => Promise<AuthResult>) | null },
}));

vi.mock("../auth/registry", () => ({
  loadAuthProviders: () => [
    {
      key: "oidc-beispiel",
      displayName: "Test-OIDC",
      type: "oidc-redirect" as const,
      beginRedirect: async () => ({ redirectUrl: "https://idp.vitest.beispiel.invalid/authorize" }),
      completeRedirect: async () => {
        if (!oidcResult.value) throw new Error("Kein Testergebnis gesetzt.");
        return oidcResult.value;
      },
    },
    {
      key: "apple",
      displayName: "Apple",
      type: "oidc-redirect" as const,
      beginRedirect: async () => ({ redirectUrl: "https://appleid.apple.com/authorize" }),
      completeRedirect: async () => {
        throw new Error("Im Test nicht verwendet.");
      },
      verifyNativeToken: async () => {
        if (!appleVerify.value) throw new Error("Kein Testergebnis gesetzt.");
        return appleVerify.value();
      },
    },
  ],
}));

const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";
const JWT_SECRET = "test-secret-12345678901234567890123456789012";

describe.skipIf(!DB_URL)("Bearer-Ausstellung ueber OIDC-Handoff, Apple-nativ und Schul-Zugangscode", () => {
  let app: import("express").Express;
  let dbMod: typeof import("@workspace/db");
  let db: typeof import("@workspace/db").db;

  const schoolIds = {
    native: "s3-native-school",
    apple: "s3-apple-school",
    joinCode: "s3-joincode-school",
  };

  beforeAll(async () => {
    process.env["DATABASE_URL"] = DB_URL;
    process.env["JWT_SECRET"] = JWT_SECRET;
    process.env["ALLOWED_ORIGINS"] = "https://sani.test.local";
    process.env["APP_NAME"] = "SchulSaniTest";
    process.env["SCHOOL_JOIN_CODE"] = "geheim-testcode";
    process.env["SCHOOL_ID"] = schoolIds.native;

    dbMod = await import("@workspace/db");
    db = dbMod.db;
    app = (await import("../app")).default;

    await aufraeumen();
  });

  afterAll(async () => {
    await aufraeumen();
  });

  async function aufraeumen() {
    const alleSchulen = Object.values(schoolIds);
    const betroffeneNutzer = await db
      .select({ id: dbMod.usersTable.id })
      .from(dbMod.usersTable)
      .where(inArray(dbMod.usersTable.schoolId, alleSchulen));
    const nutzerIds = betroffeneNutzer.map((u) => u.id);
    if (nutzerIds.length > 0) {
      await db.delete(dbMod.sessionsTable).where(inArray(dbMod.sessionsTable.userId, nutzerIds));
    }
    await db.delete(dbMod.userIdentitiesTable).where(inArray(dbMod.userIdentitiesTable.schoolId, alleSchulen));
    await db.delete(dbMod.usersTable).where(inArray(dbMod.usersTable.schoolId, alleSchulen));
  }

  function decode(token: string): { sid?: string; userId: string } {
    return jwt.verify(token, JWT_SECRET) as { sid?: string; userId: string };
  }

  async function assertSidBindsSession(token: string, expectedUserId: string) {
    const { sid } = decode(token);
    expect(typeof sid).toBe("string");
    const [row] = await db.select().from(dbMod.sessionsTable).where(eq(dbMod.sessionsTable.id, sid!)).limit(1);
    expect(row).toBeDefined();
    expect(row!.userId).toBe(expectedUserId);
    expect(row!.revokedAt).toBeNull();
  }

  it("native-session: das gegen den Uebergabecode getauschte Token ist an die Handoff-Sitzung gebunden", async () => {
    process.env["SCHOOL_ID"] = schoolIds.native;
    const verifier = "test-verifier-native-session";
    const handoffChallenge = createHash("sha256").update(verifier).digest("hex");
    oidcResult.value = {
      subject: "s3-native-subject-1",
      profile: { firstName: "Nadja", lastName: "Native", email: "native-1@vitest.beispiel.invalid", emailVerified: true, phone: "" },
      returnTo: "paramedic-app://login",
      handoffChallenge,
    };

    const callback = await request(app).get("/api/auth/oidc-beispiel/callback").query({ code: "irrelevant", state: "irrelevant" });
    expect(callback.status).toBe(302);
    const location = new URL(callback.headers["location"]!);
    const code = location.searchParams.get("code");
    expect(code).toBeTruthy();

    const nativeSession = await request(app).post("/api/auth/native-session").send({ code, verifier });
    expect(nativeSession.status).toBe(200);
    await assertSidBindsSession(nativeSession.body.token, nativeSession.body.user.id);
  });

  it("apple/native/complete: das ausgestellte Token ist an die neu angelegte Sitzung gebunden", async () => {
    process.env["SCHOOL_ID"] = schoolIds.apple;
    appleVerify.value = async () => ({
      subject: "s3-apple-subject-1",
      profile: { firstName: "Alma", lastName: "Apfel", email: "apple-1@vitest.beispiel.invalid", emailVerified: true, phone: "" },
    });

    const start = await request(app).post("/api/auth/apple/native/start");
    expect(start.status).toBe(200);

    const complete = await request(app)
      .post("/api/auth/apple/native/complete")
      .send({ identityToken: "x".repeat(50), nonce: start.body.nonce });
    expect(complete.status).toBe(200);
    await assertSidBindsSession(complete.body.token, complete.body.user.id);
  });

  it("join-code: das nach Freischaltung ausgestellte Token ist an die neue Sitzung gebunden", async () => {
    process.env["SCHOOL_ID"] = schoolIds.joinCode;
    const jetzt = new Date();
    await db.insert(dbMod.usersTable).values({
      id: "s3-joincode-owner",
      role: "leitung",
      isOwner: true,
      isApproved: true,
      schoolId: schoolIds.joinCode,
      firstName: "Otto",
      lastName: "Owner",
      email: "owner-joincode@vitest.beispiel.invalid",
      createdAt: jetzt,
      updatedAt: jetzt,
    });

    oidcResult.value = {
      subject: "s3-joincode-subject-1",
      profile: { firstName: "Jule", lastName: "Joincode", email: "joincode-1@vitest.beispiel.invalid", emailVerified: true, phone: "" },
    };

    const callback = await request(app).get("/api/auth/oidc-beispiel/callback").query({ code: "irrelevant", state: "irrelevant" });
    expect(callback.status).toBe(302);
    const location = new URL(callback.headers["location"]!);
    const handoff = location.searchParams.get("handoff");
    expect(handoff).toBeTruthy();

    const joinCode = await request(app).post("/api/auth/join-code").send({ handoff, joinCode: "geheim-testcode" });
    expect(joinCode.status).toBe(200);
    await assertSidBindsSession(joinCode.body.token, joinCode.body.user.id);
  });
});
