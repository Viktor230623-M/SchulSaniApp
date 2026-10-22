import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createLocalJWKSet,
  decodeProtectedHeader,
  errors,
  exportJWK,
  exportPKCS8,
  generateKeyPair,
  jwtVerify,
  SignJWT,
  type JWTPayload,
} from "jose";

// Apple-Anmeldung mit echter Kryptografie: Tokens werden mit einem im Test
// erzeugten Schluessel signiert, nur der JWKS-Abruf bei Apple ist durch eine
// lokale Schluesselmenge ersetzt. Keine echten Apple-Daten.

const { jwksHolder } = vi.hoisted(() => ({
  jwksHolder: { value: null as null | ((...args: never[]) => unknown) },
}));

vi.mock("jose", async (importOriginal) => {
  const actual = await importOriginal<typeof import("jose")>();
  return {
    ...actual,
    createRemoteJWKSet: vi.fn(() => (...args: never[]) => {
      if (!jwksHolder.value) throw new Error("Testaufbau: JWKS fehlt");
      return jwksHolder.value(...args);
    }),
  };
});

import { AppleAuthError, authFailureSummary, createOidcRedirectProvider } from "./oidc";

const BUNDLE_ID = "com.example.schulsani.app";
const SERVICES_ID = "com.example.schulsani.web";
const TEAM_ID = "TEAMID1234";
const KEY_ID = "KEYID12345";
const APPLE = "https://appleid.apple.com";
const KID = "apple-test-kid";

type KeyPair = Awaited<ReturnType<typeof generateKeyPair>>;
let appleKeys: KeyPair;
let fremdKeys: KeyPair;
let clientSecretKeys: KeyPair;
let tmp: string;
let p8Path: string;

beforeAll(async () => {
  appleKeys = await generateKeyPair("RS256", { extractable: true });
  fremdKeys = await generateKeyPair("RS256", { extractable: true });
  clientSecretKeys = await generateKeyPair("ES256", { extractable: true });
  const jwk = { ...(await exportJWK(appleKeys.publicKey)), kid: KID, alg: "RS256", use: "sig" };
  jwksHolder.value = createLocalJWKSet({ keys: [jwk] }) as never;
  tmp = await mkdtemp(join(tmpdir(), "apple-auth-test-"));
  p8Path = join(tmp, "AuthKey_TEST.p8");
  await writeFile(p8Path, await exportPKCS8(clientSecretKeys.privateKey), { mode: 0o600 });
});

afterAll(async () => {
  await rm(tmp, { recursive: true, force: true });
});

function appleProvider(overrides: Partial<Parameters<typeof createOidcRedirectProvider>[0]> = {}) {
  return createOidcRedirectProvider({
    key: "apple",
    displayName: "Apple",
    issuerUrl: APPLE,
    clientId: SERVICES_ID,
    redirectUri: "https://sani.example.test/api/auth/apple/callback",
    scopes: ["openid", "email", "name"],
    clientSecretMode: "apple-jwt",
    appleTeamId: TEAM_ID,
    appleKeyId: KEY_ID,
    applePrivateKeyPath: p8Path,
    appleNativeClientId: BUNDLE_ID,
    responseMode: "form_post",
    ...overrides,
  });
}

interface TokenOptions {
  claims?: JWTPayload & Record<string, unknown>;
  audience?: string;
  issuer?: string;
  expiresIn?: string | number;
  key?: CryptoKey;
  kid?: string;
}

async function appleToken(opts: TokenOptions = {}): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ email: "abc123@privaterelay.appleid.com", email_verified: "true", is_private_email: "true", ...opts.claims })
    .setProtectedHeader({ alg: "RS256", kid: opts.kid ?? KID })
    .setIssuer(opts.issuer ?? APPLE)
    .setAudience(opts.audience ?? BUNDLE_ID)
    .setSubject(typeof opts.claims?.sub === "string" ? opts.claims.sub : "000123.abcdef.0001")
    .setIssuedAt(now - 10)
    .setExpirationTime(opts.expiresIn ?? now + 600)
    .sign(opts.key ?? appleKeys.privateKey);
}

async function expectAppleError(promise: Promise<unknown>, code: string): Promise<void> {
  const err = await promise.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(AppleAuthError);
  expect((err as AppleAuthError).code).toBe(code);
}

describe("Apple nativ: verifyNativeToken", () => {
  const nonce = "native-nonce-abc";

  it("akzeptiert ein gueltiges Token der App (Erst-Login mit Name und Relay-Adresse)", async () => {
    const provider = appleProvider();
    const result = await provider.verifyNativeToken!({
      identityToken: await appleToken({ claims: { nonce } }),
      nonce,
      fullName: { givenName: "Alma", familyName: "Apfel" },
    });
    expect(result.subject).toBe("000123.abcdef.0001");
    expect(result.profile).toMatchObject({
      firstName: "Alma",
      lastName: "Apfel",
      email: "abc123@privaterelay.appleid.com",
      emailVerified: true,
    });
  });

  it("wiederkehrender Login ohne Name und ohne E-Mail liefert leere Felder statt Fehler", async () => {
    const provider = appleProvider();
    const token = await new SignJWT({ nonce })
      .setProtectedHeader({ alg: "RS256", kid: KID })
      .setIssuer(APPLE)
      .setAudience(BUNDLE_ID)
      .setSubject("000123.abcdef.0001")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(appleKeys.privateKey);
    const result = await provider.verifyNativeToken!({ identityToken: token, nonce });
    expect(result.subject).toBe("000123.abcdef.0001");
    expect(result.profile).toMatchObject({ firstName: "", lastName: "", email: "", emailVerified: false });
  });

  it("eine vom Client mitgeschickte Adresse gilt nie als geprueft", async () => {
    const provider = appleProvider();
    const token = await new SignJWT({ nonce })
      .setProtectedHeader({ alg: "RS256", kid: KID })
      .setIssuer(APPLE)
      .setAudience(BUNDLE_ID)
      .setSubject("000123.abcdef.0001")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(appleKeys.privateKey);
    const result = await provider.verifyNativeToken!({ identityToken: token, nonce, email: "fremd@example.test" });
    expect(result.profile.email).toBe("fremd@example.test");
    expect(result.profile.emailVerified).toBe(false);
  });

  it("lehnt ein Token fuer die Services-ID (Web-Zielgruppe) auf dem nativen Weg ab", async () => {
    await expectAppleError(
      appleProvider().verifyNativeToken!({ identityToken: await appleToken({ claims: { nonce }, audience: SERVICES_ID }), nonce }),
      "APPLE_AUDIENCE_INVALID",
    );
  });

  it("lehnt fremden Aussteller ab", async () => {
    await expectAppleError(
      appleProvider().verifyNativeToken!({ identityToken: await appleToken({ claims: { nonce }, issuer: "https://evil.example.test" }), nonce }),
      "APPLE_ISSUER_INVALID",
    );
  });

  it("lehnt abgelaufenes Token ab", async () => {
    await expectAppleError(
      appleProvider().verifyNativeToken!({
        identityToken: await appleToken({ claims: { nonce }, expiresIn: Math.floor(Date.now() / 1000) - 120 }),
        nonce,
      }),
      "APPLE_TOKEN_EXPIRED",
    );
  });

  it("lehnt ein kaputtes Token ab", async () => {
    await expectAppleError(appleProvider().verifyNativeToken!({ identityToken: "kein.jwt", nonce }), "APPLE_TOKEN_MALFORMED");
  });

  it("lehnt eine falsche Signatur unter Apples Schluessel-ID ab", async () => {
    await expectAppleError(
      appleProvider().verifyNativeToken!({ identityToken: await appleToken({ claims: { nonce }, key: fremdKeys.privateKey }), nonce }),
      "APPLE_SIGNATURE_INVALID",
    );
  });

  it("lehnt eine unbekannte Schluessel-ID ab", async () => {
    await expectAppleError(
      appleProvider().verifyNativeToken!({ identityToken: await appleToken({ claims: { nonce }, kid: "unbekannt" }), nonce }),
      "APPLE_SIGNATURE_INVALID",
    );
  });

  it("lehnt ein symmetrisch signiertes Token ab", async () => {
    const hs = await new SignJWT({ nonce })
      .setProtectedHeader({ alg: "HS256", kid: KID })
      .setIssuer(APPLE)
      .setAudience(BUNDLE_ID)
      .setSubject("x")
      .setExpirationTime("5m")
      .sign(new TextEncoder().encode("a".repeat(32)));
    await expectAppleError(appleProvider().verifyNativeToken!({ identityToken: hs, nonce }), "APPLE_SIGNATURE_INVALID");
  });

  it("lehnt falschen und fehlenden Nonce ab", async () => {
    const provider = appleProvider();
    await expectAppleError(
      provider.verifyNativeToken!({ identityToken: await appleToken({ claims: { nonce: "anderer" } }), nonce }),
      "APPLE_NONCE_INVALID",
    );
    await expectAppleError(provider.verifyNativeToken!({ identityToken: await appleToken(), nonce }), "APPLE_NONCE_INVALID");
  });

  it("lehnt ein Token ohne sub ab", async () => {
    const token = await new SignJWT({ nonce })
      .setProtectedHeader({ alg: "RS256", kid: KID })
      .setIssuer(APPLE)
      .setAudience(BUNDLE_ID)
      .setExpirationTime("5m")
      .sign(appleKeys.privateKey);
    await expectAppleError(appleProvider().verifyNativeToken!({ identityToken: token, nonce }), "APPLE_SUBJECT_MISSING");
  });

  it("meldet fehlende appleNativeClientId als Konfigurationsfehler", async () => {
    await expectAppleError(
      appleProvider({ appleNativeClientId: undefined }).verifyNativeToken!({ identityToken: await appleToken({ claims: { nonce } }), nonce }),
      "APPLE_CONFIG_INVALID",
    );
  });

  it("meldet nicht abrufbare Apple-Schluessel als eigene Kategorie", async () => {
    const vorher = jwksHolder.value;
    jwksHolder.value = () => { throw new errors.JWKSTimeout(); };
    try {
      await expectAppleError(
        appleProvider().verifyNativeToken!({ identityToken: await appleToken({ claims: { nonce } }), nonce }),
        "APPLE_KEYS_UNAVAILABLE",
      );
    } finally {
      jwksHolder.value = vorher;
    }
  });
});

describe("Apple Web: Redirect mit Services-ID", () => {
  const fetchMock = vi.fn();
  let tokenResponse: () => Response;

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (url: string | URL) => {
      const u = url.toString();
      if (u === `${APPLE}/.well-known/openid-configuration`) {
        return new Response(JSON.stringify({
          issuer: APPLE,
          authorization_endpoint: `${APPLE}/auth/authorize`,
          token_endpoint: `${APPLE}/auth/token`,
          jwks_uri: `${APPLE}/auth/keys`,
        }), { status: 200 });
      }
      if (u === `${APPLE}/auth/token`) return tokenResponse();
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  async function begin(provider: ReturnType<typeof appleProvider>) {
    const url = new URL((await provider.beginRedirect()).redirectUrl);
    return { url, state: url.searchParams.get("state")!, nonce: url.searchParams.get("nonce")! };
  }

  it("schickt die Services-ID, form_post und die registrierte Redirect-URI an Apple", async () => {
    const { url } = await begin(appleProvider());
    expect(url.origin + url.pathname).toBe(`${APPLE}/auth/authorize`);
    expect(url.searchParams.get("client_id")).toBe(SERVICES_ID);
    expect(url.searchParams.get("redirect_uri")).toBe("https://sani.example.test/api/auth/apple/callback");
    expect(url.searchParams.get("response_mode")).toBe("form_post");
    expect(url.searchParams.get("scope")).toBe("openid email name");
  });

  it("tauscht den Code mit ES256-Client-Secret und akzeptiert das Token der Services-ID", async () => {
    const provider = appleProvider();
    const { state, nonce } = await begin(provider);
    const idToken = await appleToken({ claims: { nonce }, audience: SERVICES_ID });
    tokenResponse = () => new Response(JSON.stringify({ id_token: idToken }), { status: 200 });

    const result = await provider.completeRedirect({
      state,
      code: "einmal-code",
      // Apple schickt den Namen nur beim Erst-Login als Formularfeld.
      user: JSON.stringify({ name: { firstName: "Wera", lastName: "Web" } }),
    });
    expect(result.subject).toBe("000123.abcdef.0001");
    expect(result.profile).toMatchObject({ firstName: "Wera", lastName: "Web", email: "abc123@privaterelay.appleid.com", emailVerified: true });

    const [, init] = fetchMock.mock.calls.find(([u]) => String(u) === `${APPLE}/auth/token`)!;
    const body = new URLSearchParams(String((init as RequestInit).body));
    expect(body.get("client_id")).toBe(SERVICES_ID);
    expect(body.get("redirect_uri")).toBe("https://sani.example.test/api/auth/apple/callback");
    expect(body.get("grant_type")).toBe("authorization_code");
    const secret = body.get("client_secret")!;
    expect(decodeProtectedHeader(secret)).toMatchObject({ alg: "ES256", kid: KEY_ID });
    const { payload } = await jwtVerify(secret, clientSecretKeys.publicKey, { issuer: TEAM_ID, audience: APPLE, subject: SERVICES_ID });
    expect(payload.exp! - payload.iat!).toBeLessThanOrEqual(60 * 60);
  });

  it("lehnt auf dem Web-Weg ein Token mit der Bundle-ID als Zielgruppe ab", async () => {
    const provider = appleProvider();
    const { state, nonce } = await begin(provider);
    const idToken = await appleToken({ claims: { nonce }, audience: BUNDLE_ID });
    tokenResponse = () => new Response(JSON.stringify({ id_token: idToken }), { status: 200 });
    await expectAppleError(provider.completeRedirect({ state, code: "c" }), "APPLE_AUDIENCE_INVALID");
  });

  it("lehnt falschen Nonce und wiederverwendeten state ab", async () => {
    const provider = appleProvider();
    const { state } = await begin(provider);
    const idToken = await appleToken({ claims: { nonce: "fremd" }, audience: SERVICES_ID });
    tokenResponse = () => new Response(JSON.stringify({ id_token: idToken }), { status: 200 });
    await expectAppleError(provider.completeRedirect({ state, code: "c" }), "APPLE_NONCE_INVALID");
    await expect(provider.completeRedirect({ state, code: "c" })).rejects.toThrow(/State/);
  });

  it("ungeprueft bleibt eine Adresse, die nur im Formularrumpf steht", async () => {
    const provider = appleProvider();
    const { state, nonce } = await begin(provider);
    const idToken = await new SignJWT({ nonce })
      .setProtectedHeader({ alg: "RS256", kid: KID })
      .setIssuer(APPLE)
      .setAudience(SERVICES_ID)
      .setSubject("000123.abcdef.0001")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(appleKeys.privateKey);
    tokenResponse = () => new Response(JSON.stringify({ id_token: idToken }), { status: 200 });
    const result = await provider.completeRedirect({ state, code: "c", user: JSON.stringify({ email: "fremd@example.test" }) });
    expect(result.profile).toMatchObject({ email: "fremd@example.test", emailVerified: false });
  });

  it("meldet Apples OAuth-Fehler beim Code-Tausch als APPLE_CODE_EXCHANGE_FAILED", async () => {
    const provider = appleProvider();
    const { state } = await begin(provider);
    tokenResponse = () => new Response(JSON.stringify({ error: "invalid_client" }), { status: 400 });
    const err = await provider.completeRedirect({ state, code: "c" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppleAuthError);
    expect((err as AppleAuthError).code).toBe("APPLE_CODE_EXCHANGE_FAILED");
    expect((err as Error).message).toContain("invalid_client");
  });
});

describe("authFailureSummary", () => {
  it("schreibt weder Fehlertext noch Token-Payload oder E-Mail ins Log", () => {
    const joseErr = new errors.JWTClaimValidationFailed(
      'unexpected "aud" claim value for person@example.test and token geheim-token',
      { sub: "000123.geheim", email: "person@example.test" },
      "aud",
      "check_failed",
    );
    const summary = authFailureSummary(joseErr);
    expect(summary).toBe("ERR_JWT_CLAIM_VALIDATION_FAILED");
    expect(summary).not.toContain("person@example.test");
    expect(summary).not.toContain("000123.geheim");
    expect(summary).not.toContain("geheim-token");
    expect(authFailureSummary(new AppleAuthError("APPLE_NONCE_INVALID", "person@example.test"))).toBe("APPLE_NONCE_INVALID");
    expect(authFailureSummary(new Error("person@example.test"))).toBe("Error");
  });
});
