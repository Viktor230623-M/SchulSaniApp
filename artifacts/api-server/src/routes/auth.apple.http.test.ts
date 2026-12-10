import { describe, expect, it, vi, beforeAll, afterAll } from "vitest";
import request from "../testing/request";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { and, eq, inArray } from "drizzle-orm";
import { createLocalJWKSet, exportJWK, exportPKCS8, generateKeyPair, SignJWT } from "jose";
import { BOOTSTRAP_ROLE, DEFAULT_MEMBER_ROLE } from "@workspace/domain";

/**
 * Apple-Anmeldung ueber die echten Routen, den echten Apple-Adapter und die
 * echte Datenbank. Ersetzt ist nur Apples Seite: JWKS (lokale Testschluessel)
 * und Discovery/Token-Endpunkt (fetch). Alle Tokens sind synthetisch.
 */
vi.mock("express-rate-limit", () => ({
  default: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

const { holder } = vi.hoisted(() => ({
  holder: {
    jwks: null as null | ((...args: never[]) => unknown),
    p8Path: "",
  },
}));

vi.mock("jose", async (importOriginal) => {
  const actual = await importOriginal<typeof import("jose")>();
  return {
    ...actual,
    createRemoteJWKSet: () => (...args: never[]) => holder.jwks!(...args),
  };
});

const BUNDLE_ID = "com.example.schulsani.app";
const SERVICES_ID = "com.example.schulsani.web";
const APPLE = "https://appleid.apple.com";
const KID = "apple-route-test-kid";
const ORIGIN = "https://sani.apple-test.local";

vi.mock("../auth/registry", async () => {
  const { createOidcRedirectProvider } = await import("../auth/providers/oidc");
  return {
    loadAuthProviders: () => [
      {
        ...createOidcRedirectProvider({
          key: "apple",
          displayName: "Apple",
          issuerUrl: APPLE,
          clientId: SERVICES_ID,
          redirectUri: `${ORIGIN}/api/auth/apple/callback`,
          scopes: ["openid", "email", "name"],
          clientSecretMode: "apple-jwt",
          appleTeamId: "TEAMID1234",
          appleKeyId: "KEYID12345",
          applePrivateKeyPath: holder.p8Path,
          appleNativeClientId: BUNDLE_ID,
          responseMode: "form_post",
        }),
        groupToRoleMap: {},
      },
    ],
  };
});

const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";

describe.skipIf(!DB_URL)("Sign in with Apple ueber die Routen", () => {
  let app: import("express").Express;
  let dbMod: typeof import("@workspace/db");
  let db: typeof import("@workspace/db").db;
  let appleKey: CryptoKey;
  let tmp: string;

  const SCHULE = "apple-route-schule";
  const ANDERE_SCHULE = "apple-route-andere-schule";

  beforeAll(async () => {
    const appleKeys = await generateKeyPair("RS256", { extractable: true });
    appleKey = appleKeys.privateKey;
    holder.jwks = createLocalJWKSet({
      keys: [{ ...(await exportJWK(appleKeys.publicKey)), kid: KID, alg: "RS256", use: "sig" }],
    }) as never;
    const secretKeys = await generateKeyPair("ES256", { extractable: true });
    tmp = await mkdtemp(join(tmpdir(), "apple-route-test-"));
    holder.p8Path = join(tmp, "AuthKey_TEST.p8");
    await writeFile(holder.p8Path, await exportPKCS8(secretKeys.privateKey), { mode: 0o600 });

    process.env["DATABASE_URL"] = DB_URL;
    process.env["JWT_SECRET"] = "test-secret-12345678901234567890123456789012";
    process.env["ALLOWED_ORIGINS"] = ORIGIN;
    process.env["APP_NAME"] = "SchulSaniTest";
    delete process.env["SCHOOL_JOIN_CODE"];
    process.env["SCHOOL_ID"] = SCHULE;

    dbMod = await import("@workspace/db");
    db = dbMod.db;
    app = (await import("../app")).default;

    await aufraeumen();
    const jetzt = new Date();
    // Jede Schule hat schon eine freigeschaltete Eigentuemerin: ein Apple-Login
    // darf daraus nie eine zweite Eigentuemerschaft machen.
    await db.insert(dbMod.usersTable).values([SCHULE, ANDERE_SCHULE].map((schoolId) => ({
      id: `apple-route-owner-${schoolId}`,
      role: BOOTSTRAP_ROLE,
      isOwner: true,
      isApproved: true,
      schoolId,
      firstName: "Olga",
      lastName: "Owner",
      email: `owner@${schoolId}.invalid`,
      emailVerifiedAt: jetzt,
      createdAt: jetzt,
      updatedAt: jetzt,
    })));
  });

  afterAll(async () => {
    await aufraeumen();
    await rm(tmp, { recursive: true, force: true });
  });

  async function aufraeumen() {
    const schulen = [SCHULE, ANDERE_SCHULE];
    const nutzer = await db.select({ id: dbMod.usersTable.id }).from(dbMod.usersTable).where(inArray(dbMod.usersTable.schoolId, schulen));
    const ids = nutzer.map((n) => n.id);
    if (ids.length > 0) {
      await db.delete(dbMod.sessionsTable).where(inArray(dbMod.sessionsTable.userId, ids));
      await db.delete(dbMod.identityChangeLogTable).where(inArray(dbMod.identityChangeLogTable.userId, ids));
    }
    await db.delete(dbMod.userIdentitiesTable).where(inArray(dbMod.userIdentitiesTable.schoolId, schulen));
    await db.delete(dbMod.usersTable).where(inArray(dbMod.usersTable.schoolId, schulen));
  }

  async function token(opts: { sub: string; nonce?: string; aud?: string; email?: string | null }): Promise<string> {
    const claims: Record<string, unknown> = {};
    if (opts.nonce) claims["nonce"] = opts.nonce;
    if (opts.email) {
      claims["email"] = opts.email;
      claims["email_verified"] = "true";
    }
    return new SignJWT(claims)
      .setProtectedHeader({ alg: "RS256", kid: KID })
      .setIssuer(APPLE)
      .setAudience(opts.aud ?? BUNDLE_ID)
      .setSubject(opts.sub)
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(appleKey);
  }

  async function nativeLogin(opts: {
    sub: string;
    email?: string | null;
    aud?: string;
    body?: Record<string, unknown>;
    schoolId?: string;
  }) {
    const start = await request(app).post("/api/auth/apple/native/start");
    expect(start.status).toBe(200);
    const nonce: string = start.body.nonce;
    const identityToken = await token({ sub: opts.sub, nonce, aud: opts.aud, email: opts.email });
    return {
      nonce,
      identityToken,
      res: await request(app)
        .post("/api/auth/apple/native/complete")
        .send({ identityToken, nonce, schoolId: opts.schoolId ?? SCHULE, ...opts.body }),
    };
  }

  async function nutzerZuSub(sub: string, schoolId = SCHULE) {
    const [row] = await db
      .select({ user: dbMod.usersTable })
      .from(dbMod.userIdentitiesTable)
      .innerJoin(dbMod.usersTable, eq(dbMod.usersTable.id, dbMod.userIdentitiesTable.userId))
      .where(and(
        eq(dbMod.userIdentitiesTable.schoolId, schoolId),
        eq(dbMod.userIdentitiesTable.authProvider, "apple"),
        eq(dbMod.userIdentitiesTable.externalSubject, sub),
      ));
    return row?.user;
  }

  async function freischalten(userId: string) {
    await db.update(dbMod.usersTable).set({ isApproved: true }).where(eq(dbMod.usersTable.id, userId));
  }

  it("Erst-Login nativ: neues Konto mit Name und Relay-Adresse, Mitglied statt Eigentuemer, wartet auf Freischaltung", async () => {
    const { res } = await nativeLogin({
      sub: "apple-sub-erst",
      email: "erst@privaterelay.appleid.com",
      body: { fullName: { givenName: "Alma", familyName: "Apfel" } },
    });
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/Freischaltung/);

    const user = await nutzerZuSub("apple-sub-erst");
    expect(user).toMatchObject({
      firstName: "Alma",
      lastName: "Apfel",
      email: "erst@privaterelay.appleid.com",
      isOwner: false,
      isApproved: false,
      role: DEFAULT_MEMBER_ROLE,
    });
    expect(user!.emailVerifiedAt).not.toBeNull();
  });

  it("Wiederkehrender Login ohne Name und E-Mail: gleiches Konto, Name und Adresse bleiben", async () => {
    const vorher = await nutzerZuSub("apple-sub-erst");
    await freischalten(vorher!.id);

    const { res } = await nativeLogin({ sub: "apple-sub-erst", email: null });
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(vorher!.id);
    expect(typeof res.body.token).toBe("string");

    const nachher = await nutzerZuSub("apple-sub-erst");
    expect(nachher).toMatchObject({ firstName: "Alma", lastName: "Apfel", email: "erst@privaterelay.appleid.com" });
  });

  it("Eine ungepruefte Client-Adresse ersetzt die gespeicherte, bestaetigte Adresse nicht", async () => {
    const vorher = await nutzerZuSub("apple-sub-erst");
    const { res } = await nativeLogin({ sub: "apple-sub-erst", email: null, body: { email: "angreifer@example.test" } });
    expect(res.status).toBe(200);

    const nachher = await nutzerZuSub("apple-sub-erst");
    expect(nachher!.email).toBe("erst@privaterelay.appleid.com");
    expect(nachher!.emailVerifiedAt?.toISOString()).toBe(vorher!.emailVerifiedAt?.toISOString());
  });

  it("Nonce ist einmalig: derselbe Nonce wird kein zweites Mal angenommen", async () => {
    const { res, identityToken, nonce } = await nativeLogin({ sub: "apple-sub-erst", email: null });
    expect(res.status).toBe(200);
    const replay = await request(app).post("/api/auth/apple/native/complete").send({ identityToken, nonce, schoolId: SCHULE });
    expect(replay.status).toBe(401);
  });

  it("Token der Services-ID auf dem nativen Weg: 401 und Kategorie im Log, kein Token im Log", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { res, identityToken } = await nativeLogin({ sub: "apple-sub-erst", aud: SERVICES_ID, email: "erst@privaterelay.appleid.com" });
      expect(res.status).toBe(401);
      const zeilen = spy.mock.calls.map((args) => args.map(String).join(" "));
      expect(zeilen.some((z) => z.includes("APPLE_AUDIENCE_INVALID"))).toBe(true);
      expect(zeilen.some((z) => z.includes(identityToken) || z.includes("erst@privaterelay"))).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });

  it("Bestehendes Konto mit bestaetigter gleicher Adresse wird verknuepft statt verdoppelt", async () => {
    const jetzt = new Date();
    await db.insert(dbMod.usersTable).values({
      id: "apple-route-bestand",
      role: DEFAULT_MEMBER_ROLE,
      isApproved: true,
      schoolId: SCHULE,
      firstName: "Bea",
      lastName: "Bestand",
      email: "bea@example.test",
      emailVerifiedAt: jetzt,
      createdAt: jetzt,
      updatedAt: jetzt,
    });

    const { res } = await nativeLogin({ sub: "apple-sub-bea", email: "Bea@example.test" });
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe("apple-route-bestand");
    const verknuepft = await nutzerZuSub("apple-sub-bea");
    expect(verknuepft).toMatchObject({ id: "apple-route-bestand", firstName: "Bea", isOwner: false, role: DEFAULT_MEMBER_ROLE });
  });

  it("Gleiche Adresse nur vom Client behauptet: kein stilles Zusammenfuehren (409)", async () => {
    const { res } = await nativeLogin({ sub: "apple-sub-fremd", email: null, body: { email: "bea@example.test" } });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("EMAIL_IN_USE");
    expect(await nutzerZuSub("apple-sub-fremd")).toBeUndefined();
  });

  it("Eine vom Client genannte fremde Schule wird ignoriert (Einzelschulbetrieb)", async () => {
    const hier = await nutzerZuSub("apple-sub-erst", SCHULE);
    const { res } = await nativeLogin({ sub: "apple-sub-erst", email: "erst@privaterelay.appleid.com", schoolId: ANDERE_SCHULE });
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(hier!.id);
    expect(await nutzerZuSub("apple-sub-erst", ANDERE_SCHULE)).toBeUndefined();
  });

  it("Gleiche Apple-ID an einer anderen Schule ist ein eigenes, gesperrtes Konto", async () => {
    process.env["SCHOOL_ID"] = ANDERE_SCHULE;
    try {
      const { res } = await nativeLogin({ sub: "apple-sub-erst", email: "erst@privaterelay.appleid.com", schoolId: ANDERE_SCHULE });
      expect(res.status).toBe(403);
    } finally {
      process.env["SCHOOL_ID"] = SCHULE;
    }
    const hier = await nutzerZuSub("apple-sub-erst", SCHULE);
    const dort = await nutzerZuSub("apple-sub-erst", ANDERE_SCHULE);
    expect(dort).toBeDefined();
    expect(dort!.id).not.toBe(hier!.id);
    expect(dort).toMatchObject({ schoolId: ANDERE_SCHULE, isOwner: false, isApproved: false, role: DEFAULT_MEMBER_ROLE });
  });

  it("Web: Apples form_post-Ruecksprung stellt die Anmeldung first-party fertig", async () => {
    // Schon /start liest Apples Discovery-Dokument: die Attrappe muss vorher
    // stehen, sonst haengt der Test am echten Netz.
    let idToken = "";
    vi.stubGlobal("fetch", vi.fn(async (url: string | URL) => {
      const u = url.toString();
      if (u === `${APPLE}/.well-known/openid-configuration`) {
        return new Response(JSON.stringify({
          issuer: APPLE,
          authorization_endpoint: `${APPLE}/auth/authorize`,
          token_endpoint: `${APPLE}/auth/token`,
          jwks_uri: `${APPLE}/auth/keys`,
        }), { status: 200 });
      }
      if (u === `${APPLE}/auth/token`) return new Response(JSON.stringify({ id_token: idToken }), { status: 200 });
      return new Response("not found", { status: 404 });
    }));
    try {
      const start = await request(app).get("/api/auth/apple/start");
      expect(start.status).toBe(302);
      const startCookies = ([] as string[]).concat(start.headers["set-cookie"] ?? []);
      const browserCookie = startCookies.find((cookie) => cookie.startsWith("sani-oidc="));
      expect(browserCookie).toMatch(/HttpOnly/i);
      const authorize = new URL(start.headers["location"]!);
      expect(authorize.searchParams.get("client_id")).toBe(SERVICES_ID);
      const state = authorize.searchParams.get("state")!;
      const nonce = authorize.searchParams.get("nonce")!;

      // Dieselbe Apple-ID wie im nativen Erst-Login: Apple vergibt fuer App und
      // Services-ID derselben Gruppe denselben sub.
      idToken = await token({ sub: "apple-sub-erst", nonce, aud: SERVICES_ID, email: "erst@privaterelay.appleid.com" });
      const callback = await request(app)
        .post("/api/auth/apple/callback")
        .set("Origin", APPLE)
        .set("Referer", `${APPLE}/`)
        .type("form")
        .send({ state, code: "einmal-code" });
      expect(callback.status).toBe(302);
      const handoffLocation = new URL(callback.headers["location"]!);
      expect(handoffLocation.origin).toBe(ORIGIN);
      expect(handoffLocation.pathname).toBe("/api/auth/handoff");
      const handoffCode = handoffLocation.searchParams.get("code");
      expect(handoffCode).toBeTruthy();

      const deniedLanding = await request(app)
        .get(handoffLocation.pathname)
        .query({ code: handoffCode });
      expect(deniedLanding.status).toBe(401);
      expect(([] as string[]).concat(deniedLanding.headers["set-cookie"] ?? [])
        .some((cookie) => cookie.startsWith("sani-session="))).toBe(false);

      const landing = await request(app)
        .get(handoffLocation.pathname)
        .query({ code: handoffCode })
        .set("Cookie", browserCookie!.split(";")[0]!);
      expect(landing.status).toBe(302);
      expect(landing.headers["location"]).toBe(ORIGIN);
      const cookies = ([] as string[]).concat(landing.headers["set-cookie"] ?? []);
      const sessionCookie = cookies.find((cookie) => cookie.startsWith("sani-session="));
      expect(sessionCookie).toMatch(/HttpOnly/i);

      // Derselbe state ein zweites Mal: verbraucht.
      const replay = await request(app)
        .post("/api/auth/apple/callback")
        .set("Origin", APPLE)
        .type("form")
        .send({ state, code: "einmal-code" });
      expect(replay.status).toBe(401);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
