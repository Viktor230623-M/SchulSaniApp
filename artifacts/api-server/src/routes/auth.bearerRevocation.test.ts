import { describe, expect, it, vi, beforeAll, afterEach } from "vitest";
import request from "../testing/request";
import jwt from "jsonwebtoken";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { eq } from "drizzle-orm";

/**
 * Regressionsvertrag Task S3: Bearer-Token sind an eine widerrufbare
 * sessions-Zeile gebunden. Route- und Persistenzaussagen laufen gegen die
 * echte Test-Datenbank (Vorgabe der Aufgabe), nicht gegen eine Attrappe.
 */
vi.mock("express-rate-limit", () => ({
  default: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

// Kein echter SMTP-Versand im Test: assertMailerConfig (beim lokalen Anbieter
// beim Modul-Laden aufgerufen) muss durchlaufen, sendMail darf nichts tun.
vi.mock("../services/mailer", async () => {
  const actual = await vi.importActual<typeof import("../services/mailer")>("../services/mailer");
  return {
    ...actual,
    assertMailerConfig: () => {},
    verifyMailer: async () => {},
    sendMail: async () => {},
  };
});

const hier = dirname(fileURLToPath(import.meta.url));
const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";

describe.skipIf(!DB_URL)("Bearer-Widerruf bei Logout", () => {
  let app: import("express").Express;
  let dbMod: typeof import("@workspace/db");
  let db: typeof import("@workspace/db").db;
  let hashLoginProof: typeof import("../auth/providers/local").hashLoginProof;

  const emailCounter = { n: 0 };
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    process.env["DATABASE_URL"] = DB_URL;
    process.env["JWT_SECRET"] = "test-secret-12345678901234567890123456789012";
    process.env["ALLOWED_ORIGINS"] = "https://sani.test.local";
    process.env["APP_NAME"] = "SchulSaniTest";
    process.env["SCHOOL_ID"] = "school";
    process.env["AUTH_PROVIDERS_PATH"] = resolve(hier, "fixtures", "auth-providers.local-only.json");

    dbMod = await import("@workspace/db");
    db = dbMod.db;
    ({ hashLoginProof } = await import("../auth/providers/local"));
    app = (await import("../app")).default;
  });

  afterEach(async () => {
    if (createdUserIds.length === 0) return;
    for (const id of createdUserIds.splice(0)) {
      await db.delete(dbMod.sessionsTable).where(eq(dbMod.sessionsTable.userId, id));
      await db.delete(dbMod.usersTable).where(eq(dbMod.usersTable.id, id));
    }
  });

  async function createLocalUser(overrides: Partial<{ mustChangePassword: boolean; emailLess: boolean; unverified: boolean }> = {}) {
    emailCounter.n += 1;
    const id = `s3-bearer-${Date.now()}-${emailCounter.n}`;
    const identifier = `${id}@vitest.beispiel.invalid`;
    const proof = `proof-wert-${id}-hinreichend-lang`;
    const jetzt = new Date();
    await db.insert(dbMod.usersTable).values({
      id,
      authProvider: "local",
      externalSubject: identifier,
      email: overrides.emailLess ? null : identifier,
      emailVerifiedAt: overrides.emailLess || overrides.unverified ? null : jetzt,
      username: overrides.emailLess ? identifier : null,
      passwordHash: hashLoginProof(proof),
      loginSalt: "salt-fuer-diesen-nutzer",
      passwordVersion: 0,
      role: "sanitaeter",
      schoolId: "school",
      isApproved: true,
      profileConfirmedAt: jetzt,
      mustChangePassword: overrides.mustChangePassword ?? false,
      createdAt: jetzt,
      updatedAt: jetzt,
    });
    createdUserIds.push(id);
    return { id, email: identifier, proof };
  }

  async function login(email: string, proof: string) {
    const res = await request(app).post("/api/auth/login").send({ providerKey: "local", username: email, proof });
    expect(res.status).toBe(200);
    return res;
  }

  it("allows an approved username only account without a mailbox", async () => {
    const user = await createLocalUser({ emailLess: true });
    const res = await login(user.email, user.proof);
    expect(res.body.user.email).toBeNull();
  });

  it("still requires verification when an email address is stored", async () => {
    const user = await createLocalUser({ unverified: true });
    const res = await request(app).post("/api/auth/login").send({ providerKey: "local", username: user.email, proof: user.proof });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("EMAIL_NOT_VERIFIED");
  });

  function decode(token: string): { sid?: string; userId: string } {
    return jwt.verify(token, "test-secret-12345678901234567890123456789012") as { sid?: string; userId: string };
  }

  it("bindet das Login-Token an eine echte, unwiderrufene sessions-Zeile", async () => {
    const user = await createLocalUser();
    const res = await login(user.email, user.proof);
    expect(res.status).toBe(200);
    const { sid } = decode(res.body.token);
    expect(typeof sid).toBe("string");

    const [row] = await db.select().from(dbMod.sessionsTable).where(eq(dbMod.sessionsTable.id, sid!)).limit(1);
    expect(row).toBeDefined();
    expect(row!.userId).toBe(user.id);
    expect(row!.revokedAt).toBeNull();
  });

  it("widerruft das Bearer-Token bei Logout -- Wiederverwendung schlaegt mit token_revoked fehl", async () => {
    const user = await createLocalUser();
    const loginRes = await login(user.email, user.proof);
    const token = loginRes.body.token as string;
    const cookie = loginRes.headers["set-cookie"];

    const before = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    expect(before.status).toBe(200);

    const logoutRes = await request(app)
      .post("/api/auth/logout")
      .set("Authorization", `Bearer ${token}`)
      .set("Cookie", cookie);
    expect(logoutRes.status).toBe(200);

    const after = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    expect(after.status).toBe(401);
    expect(after.body.code).toBe("token_revoked");
  });

  it("widerruft das Bearer-Token bei Logout auch ohne Sitzungscookie", async () => {
    const user = await createLocalUser();
    const loginRes = await login(user.email, user.proof);
    const token = loginRes.body.token as string;

    const logoutRes = await request(app).post("/api/auth/logout").set("Authorization", `Bearer ${token}`);
    expect(logoutRes.status).toBe(200);

    // Nicht nur die Wirkung, auch die Ursache pruefen: die Zeile hinter der
    // sid des Tokens selbst traegt jetzt revokedAt.
    const sid = (jwt.decode(token) as { sid: string }).sid;
    const [row] = await db.select({ revokedAt: dbMod.sessionsTable.revokedAt })
      .from(dbMod.sessionsTable).where(eq(dbMod.sessionsTable.id, sid));
    expect(row?.revokedAt).not.toBeNull();

    const after = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    expect(after.status).toBe(401);
    expect(after.body.code).toBe("token_revoked");
  });

  it("Passwortwechsel entwertet das vorherige Bearer-Token", async () => {
    const user = await createLocalUser();
    const loginRes = await login(user.email, user.proof);
    const oldToken = loginRes.body.token as string;

    const changeRes = await request(app)
      .post("/api/auth/password/change")
      .set("Authorization", `Bearer ${oldToken}`)
      .send({ currentProof: user.proof, newProof: `${user.proof}-neu-genug-lang`, newLoginSalt: "neuer-salt-lang-genug" });
    expect(changeRes.status).toBe(200);

    const after = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${oldToken}`);
    expect(after.status).toBe(401);
    expect(after.body.code).toBe("token_revoked");

    const newToken = changeRes.body.token as string;
    const stillWorks = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${newToken}`);
    expect(stillWorks.status).toBe(200);
  });

  it("Sitzungswiederherstellung (Cookie) stellt ein Token mit korrekt gebundener sid aus", async () => {
    const user = await createLocalUser();
    const loginRes = await login(user.email, user.proof);
    const cookie = loginRes.headers["set-cookie"];

    const restoreRes = await request(app).get("/api/auth/session").set("Cookie", cookie);
    expect(restoreRes.status).toBe(200);
    const { sid } = decode(restoreRes.body.token);
    expect(typeof sid).toBe("string");

    const [row] = await db.select().from(dbMod.sessionsTable).where(eq(dbMod.sessionsTable.id, sid!)).limit(1);
    expect(row).toBeDefined();
    expect(row!.userId).toBe(user.id);
    expect(row!.revokedAt).toBeNull();
  });

  it("ein gueltiges, sitzungsgebundenes Bearer-Token durchlaeuft weiterhin die bestehenden Gates", async () => {
    const user = await createLocalUser();
    const loginRes = await login(user.email, user.proof);
    const res = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${loginRes.body.token}`);
    expect(res.status).toBe(200);
    expect(res.body.userId).toBe(user.id);
  });
});
