import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";
import { eq, and, or, isNull, isNotNull, gt, sql } from "drizzle-orm";
import {
  db,
  authTokensTable,
  accountGroupAuditTable,
  userIdentitiesTable,
  usersTable,
  rolesTable,
  sessionsTable,
  userCryptoKeysTable,
  deviceTokensTable,
  notificationsTable,
  dutyTable,
  loaTable,
  shiftMembersTable,
  newsReadsTable,
  missionDismissalsTable,
  schoolDekWrapsTable,
  incidentReportsTable,
  incidentAddendaTable,
  newsTable,
  shiftsTable,
  missionActivityLogTable,
  reportAccessLogTable,
  reportDiscardLogTable,
  privacyRequestsTable,
  roleChangeLogTable,
  profileChangeLogTable,
  identityChangeLogTable,
  cryptoGrantLogTable,
  missionsTable,
  schoolExportsTable,
  chatGroupsTable,
  chatGroupMembersTable,
  chatMessagesTable,
  newsRepliesTable,
  newsReportsTable,
  userBlocksTable,
} from "@workspace/db";
import { assertOwnerRemains, ensureTenantRoles, findTenantRole, LockoutError, permissionsForUser } from "../lib/rolePermissions";
import { BOOTSTRAP_ROLE, DEFAULT_MEMBER_ROLE } from "@workspace/domain";
import {
  requireAuth,
  requireAuthAllowUnconfirmedProfile,
  requireAuthForPasswordChange,
  requireAuthForLogout,
  invalidateUserCache,
  schoolIdOf,
  type AuthRequest,
} from "../middlewares/auth";
import { logRoleChangeTx } from "../lib/roleChangeLog";
import { logError } from "../lib/logger";
import { createSession, resolveSession, revokeSession, revokeSessionById, revokeAllSessionsForUser } from "../lib/sessions";
import { config } from "../config";
import {
  listPublicSchools,
  resolveSchoolId,
  schoolJoinCodeMatches,
  schoolRequiresJoinCode,
} from "../lib/schools";
import { loadAuthProviders } from "../auth/registry";
import type { AuthProfile, AuthProvider, AuthResult, PasswordAuthProvider, RedirectAuthProvider } from "../auth/types";
import { hashLoginProof, verifyLoginProof } from "../auth/providers/local";
import { authFailureSummary } from "../auth/providers/oidc";
import { issueAuthToken, hashAuthToken } from "../lib/authTokens";
import { assertMailerConfig, authLink, createAuthMail, sendMail, verifyMailer } from "../services/mailer";
import { validateProfileName } from "../lib/profileName";
import { normaliseEmail } from "../lib/email";
import { logIdentityChangeTx } from "../lib/identityChangeLog";
import { canChooseAccount, hasMultipleSelectableAccounts, isSelectionCapabilityActive } from "../lib/accountSelectionRules";

const router = Router();

const authLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  message: { error: "Too many login attempts, please try again later." },
});

// Bewusst lockerer als authLimiter: Die Wiederherstellung laeuft bei jedem
// Seitenstart, mit mehreren Tabs auch mehrfach. Fuenf pro Minute wuerden
// legitime Nutzer aussperren. Das Raten eines Tokens mit 256 Bit Entropie
// verhindert nicht der Limiter, sondern die Entropie.
const sessionLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: { error: "Zu viele Anfragen, bitte kurz warten." },
});

// Lockerer als authLimiter: der Bestaetigungsbildschirm ruft einmal auf, ein
// Tippfehler kostet einen zweiten -- fuenf pro Minute waeren hier zu knapp.
const profileLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  message: { error: "Zu viele Anfragen, bitte kurz warten." },
});

const passwordChangeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  message: { error: "Zu viele Anfragen, bitte kurz warten." },
});

const localAccountLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: { error: "Zu viele Anfragen, bitte spaeter erneut versuchen." },
});

const resetIpLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  message: { error: "Zu viele Anfragen, bitte spaeter erneut versuchen." },
});

const resetEmailLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 3,
  keyGenerator: (req) => normaliseEmail(req.body?.email) ?? "ungueltige-adresse",
  message: { error: "Zu viele Anfragen, bitte spaeter erneut versuchen." },
});

// Oeffentliche Meta-Daten (Schul-Waehler, Anmeldewege): Der Einstieg laedt sie
// einmal je Screen-Aufruf. Ein eigener Limiter verhindert, dass jemand den
// Schul-Waehler oder die Provider-Liste im Minutentakt abruft.
const publicInfoLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: { error: "Zu viele Anfragen, bitte kurz warten." },
});

const EMAIL_RESPONSE = "Wenn die Adresse genutzt werden kann, liegt gleich eine E-Mail im Postfach.";
const AUTH_RESPONSE_FLOOR_MS = 400;

const SESSION_COOKIE = "sani-session";
const ACCOUNT_SELECTION_COOKIE = "sani-account-selection";
const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const LINK_SESSION_FRESHNESS_MS = 15 * 60 * 1000;

// Der Server sieht das Passwort nie -- nur den daraus abgeleiteten Proof und
// den Ableitungs-Salt. Die Mindestlaenge des Passworts prueft der Client.
function validProof(value: unknown): value is string {
  return typeof value === "string" && value.length >= 20 && value.length <= 500;
}

function validLoginSalt(value: unknown): value is string {
  return typeof value === "string" && value.length >= 8 && value.length <= 200 && /^[A-Za-z0-9+/=_-]+$/.test(value);
}

function normaliseUsername(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const username = value.trim().toLowerCase();
  return username.length >= 3 && username.length <= 100 && /^[a-z0-9][a-z0-9._-]*$/.test(username) ? username : null;
}

function htmlMailText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
}

async function waitForAuthResponse(startedAt: number): Promise<void> {
  const remaining = AUTH_RESPONSE_FLOOR_MS - (Date.now() - startedAt);
  if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
}

function currentAuthTime(): number {
  return Math.floor(Date.now() / 1000);
}
const NATIVE_HANDOFF_TTL_MS = 2 * 60 * 1000;
const nativeHandoffs = new Map<string, { sessionToken?: string; selection?: AccountSelectionChallenge; verifierHash: string; expiresAt: number }>();

// Web-Handoff im Relay-Modus: Die OIDC-Callback-Antwort geht durch den Relay
// an einen Browser auf der zentralen Domain. Statt dort ein Cookie fuer eine
// andere Herkunft zu setzen, bekommt der Browser einen einmaligen Code und
// navigiert first-party zur Instanz; /api/auth/handoff setzt dort das
// Session- oder Kontowahl-Cookie.
const WEB_HANDOFF_TTL_MS = 2 * 60 * 1000;
const OIDC_BROWSER_COOKIE = "sani-oidc";
const webHandoffs = new Map<string, { sessionToken?: string; selectionToken?: string; bindingHash?: string; expiresAt: number }>();

function createWebHandoff(sessionToken: string, bindingHash?: string): string {
  const now = Date.now();
  for (const [code, handoff] of webHandoffs) {
    if (handoff.expiresAt <= now) webHandoffs.delete(code);
  }
  const code = randomUUID();
  webHandoffs.set(code, {
    sessionToken,
    bindingHash,
    expiresAt: now + WEB_HANDOFF_TTL_MS,
  });
  return code;
}

function createWebSelectionHandoff(selectionToken: string, bindingHash?: string): string {
  const now = Date.now();
  for (const [code, handoff] of webHandoffs) {
    if (handoff.expiresAt <= now) webHandoffs.delete(code);
  }
  const code = randomUUID();
  webHandoffs.set(code, { selectionToken, bindingHash, expiresAt: now + WEB_HANDOFF_TTL_MS });
  return code;
}

// Schul-Zugangscode als Eintrittskarte fuer neue Konten. Ist einer gesetzt,
// muss jedes frisch angelegte Konto ihn nachweisen — fuer lokale Registrierung
// direkt im Formular, fuer den OIDC-Erst-Login ueber einen Zwischen-Screen,
// dessen einmaliges Token hier haengt. Bestehende, auf Freischaltung wartende
// Konten bleiben beim bisherigen Verwalter-Flow.
//
// Selbsthosting: ein gemeinsamer Code aus der Umgebung. Cloud-Betrieb: ein
// Code je Schule aus der schools-Tabelle.
const JOIN_CODE_TTL_MS = 15 * 60 * 1000;
const joinCodeHandoffs = new Map<string, { userId: string; verifierHash?: string; browserBindingHash?: string; expiresAt: number }>();

/** true, wenn diese Schule eine Eintrittskarte verlangt (global oder je Schule). */
async function joinCodeRequiredFor(schoolId: string): Promise<boolean> {
  if (!config.multiTenant) return config.joinCode !== undefined;
  return schoolRequiresJoinCode(schoolId);
}

async function joinCodeMatchesFor(schoolId: string, candidate: unknown): Promise<boolean> {
  if (!config.multiTenant) {
    if (!config.joinCode || typeof candidate !== "string") return false;
    const a = Buffer.from(candidate);
    const b = Buffer.from(config.joinCode);
    return a.length === b.length && timingSafeEqual(a, b);
  }
  return schoolJoinCodeMatches(schoolId, candidate);
}

/**
 * Schul-Kennung eines explizit uebergebenen Werts: im Selbsthosting die
 * SCHOOL_ID aus der Umgebung (der Wert wird ignoriert), im Cloud-Betrieb der
 * Wert selbst, validiert gegen die schools-Tabelle. null, wenn sie fehlt oder
 * ungueltig ist.
 */
async function resolveSchoolContext(schoolId: string | undefined): Promise<string | null> {
  if (!config.multiTenant) {
    return process.env["SCHOOL_ID"]?.trim() || "school";
  }
  if (!schoolId) return null;
  try {
    return await resolveSchoolId(schoolId);
  } catch {
    return null;
  }
}

/** Schul-Kennung dieser Anfrage: Body-Feld oder Query-Parameter `schoolId`. */
async function schoolIdFromRequest(req: AuthRequest): Promise<string | null> {
  const schoolId =
    (typeof req.body?.schoolId === "string" ? req.body.schoolId : undefined) ??
    (typeof req.query?.["schoolId"] === "string" ? req.query["schoolId"] : undefined);
  return resolveSchoolContext(schoolId);
}

// Nonces fuer den nativen Apple-Login: kurzlebig, einmalig verbrauchbar.
// Der Client reicht den Nonce an Apple weiter, Apple spiegelt ihn ins
// Identity-Token; ohne passenden Eintrag wird die Anmeldung nicht akzeptiert.
const APPLE_NONCE_TTL_MS = 10 * 60 * 1000;
const appleNativeNonces = new Map<string, { expiresAt: number }>();

function createNativeHandoff(sessionToken: string, challenge: string): string {
  const now = Date.now();
  for (const [code, handoff] of nativeHandoffs) {
    if (handoff.expiresAt <= now) nativeHandoffs.delete(code);
  }
  const code = randomUUID();
  nativeHandoffs.set(code, {
    sessionToken,
    verifierHash: challenge,
    expiresAt: now + NATIVE_HANDOFF_TTL_MS,
  });
  return code;
}

function createNativeSelectionHandoff(selection: AccountSelectionChallenge, challenge: string): string {
  const now = Date.now();
  for (const [code, handoff] of nativeHandoffs) if (handoff.expiresAt <= now) nativeHandoffs.delete(code);
  const code = randomUUID();
  nativeHandoffs.set(code, { selection, verifierHash: challenge, expiresAt: now + NATIVE_HANDOFF_TTL_MS });
  return code;
}

function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env["NODE_ENV"] === "production" || process.env["COOKIE_SECURE"] === "true",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_MAX_AGE_MS,
    // Relay-Modus: der Browser steht waehrend des Ruecksprungs auf der
    // zentralen Domain. Ohne Domain-Attribut haengt das Cookie dort fest;
    // mit ihm wird es fuer die Herkunft dieser Instanz gesetzt.
    ...(config.cookieDomain ? { domain: config.cookieDomain } : {}),
  };
}

function clearSessionCookie(res: import("express").Response): void {
  res.clearCookie(SESSION_COOKIE, {
    path: "/",
    ...(config.cookieDomain ? { domain: config.cookieDomain } : {}),
  });
}

const JWT_SECRET = process.env["JWT_SECRET"];
if (!JWT_SECRET) {
  throw new Error("JWT_SECRET environment variable is required");
}
if (JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters long");
}

// Im Relay-Modus tragen die OIDC-Starts die Herkunft dieser Instanz im
// state-Praefix, damit der zentrale Callback sie zurueckleiten kann. Ohne
// AUTH_RELAY_BASE_URL bleibt alles beim bisherigen Ablauf.
const relaySettings = config.authRelayBaseUrl && config.allowedOrigins[0]
  ? { baseUrl: config.authRelayBaseUrl, instanceOrigin: config.allowedOrigins[0] }
  : undefined;
const authProviders = loadAuthProviders(relaySettings);
const localProvider = authProviders.find((provider): provider is PasswordAuthProvider => provider.type === "local");
if (localProvider) {
  assertMailerConfig();
}

/**
 * E-Mail-Bestaetigung: ein Link-Token fuer den Klick UND ein 6-stelliger
 * Code zum Eintippen. Beide landen als eigene auth_tokens-Zeile (gehasht),
 * sodass /local/verify beide Wege akzeptiert — der Code ist einfach ein
 * zweites, kurzes Token. Der Link bleibt 24h gueltig, der Code ebenso.
 */
async function issueEmailVerifyTokens(userId: string, expiresAt: Date): Promise<{ token: string; code: string }> {
  const token = randomBytes(32).toString("base64url");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.insert(authTokensTable).values([
    { id: randomUUID(), userId, kind: "email_verify", tokenHash: hashAuthToken(token), expiresAt },
    { id: randomUUID(), userId, kind: "email_verify", tokenHash: hashAuthToken(code), expiresAt },
  ]);
  return { token, code };
}

export function getLocalProvider(): PasswordAuthProvider {
  if (!localProvider) throw new Error("Lokale Konten sind in dieser Installation nicht aktiviert.");
  return localProvider;
}

// Gruppe-zu-Rolle-Abbildung kommt je Anbieter aus der Provider-Konfiguration
// (groupToRoleMap, siehe ../auth/registry), einmalig beim Start geladen und an
// jedem Provider-Objekt haengend -- keine zentrale Datei, kein erneutes Lesen
// bei jeder Anmeldung.
//
// Unbekannte oder fehlende Gruppe fuehrt zu keiner Rolle (kein Ruckfall mehr
// auf "sanitaeter"). Der zugeordnete Rollenschluessel muss als aktive Rolle
// der Schule existieren. Eigentum vergibt nie eine Gruppe.
async function getRoleForUser(groups: string[], providerKey: string, schoolId: string): Promise<string | undefined> {
  const provider = authProviders.find((p) => p.key === providerKey);
  const roleMap = provider?.groupToRoleMap ?? {};

  for (const group of groups) {
    const mapped = roleMap[group];
    if (typeof mapped !== "string") continue;
    const role = await findTenantRole(schoolId, mapped);
    if (role?.isActive) return mapped;
  }

  return undefined;
}

// Baut die Nutzerprojektion, wie sie sowohl Login als auch Sitzungswiederherstellung
// in der Antwort zurueckgeben. Die Rolle wird hier nicht vorbelegt — das bleibt
// Sache der Aufrufer, da Login und Session unterschiedliche Standardwerte nutzen.
async function buildUserResponse(user: { id: string; firstName: string | null; lastName: string | null; email: string | null; username?: string | null; role: string; schoolId: string | null; profileConfirmedAt: Date | null; mustChangePassword?: boolean; hasPassword?: boolean; isOwner?: boolean }) {
  // Die Rechte kommen mit der Anmeldeantwort, damit der Client nicht mehr aus
  // dem Rollennamen ableiten muss, was sichtbar ist. Bereich ist die Schule
  // der Nutzerzeile, nicht der globale Bereich -- sonst ueberschreibt eine
  // entzogene, schulgebundene Berechtigung nie die globale Voreinstellung.
  const isOwner = user.isOwner ?? (await db.select({ isOwner: usersTable.isOwner }).from(usersTable).where(eq(usersTable.id, user.id)).limit(1))[0]?.isOwner ?? false;
  const permissions = await permissionsForUser({ role: user.role, isOwner, schoolId: user.schoolId });
  return {
    user: {
      id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email, username: user.username ?? null, role: user.role,
      isOwner,
      profileConfirmedAt: user.profileConfirmedAt ? user.profileConfirmedAt.toISOString() : null,
      mustChangePassword: user.mustChangePassword ?? false,
      // Lokale Konten haben ein Passwort; OIDC-/Apple-Konten keins. Der Client
      // braucht das, um bei der Kontoloeschung nach dem Passwort zu fragen.
      hasPassword: user.hasPassword ?? false,
    },
    permissions,
  };
}

type AccountChoice = { id: string; firstName: string | null; lastName: string | null; role: string };
type AccountSelectionChallenge = { requiresAccountSelection: true; selectionToken: string; accounts: AccountChoice[] };

async function createAccountSelectionChallenge(userId: string, schoolId: string): Promise<AccountSelectionChallenge | null> {
  const [anchor] = await db.select({ groupId: usersTable.accountGroupId }).from(usersTable)
    .where(and(eq(usersTable.id, userId), eq(usersTable.schoolId, schoolId))).limit(1);
  if (!anchor?.groupId) return null;
  const accounts = await db.select({
    id: usersTable.id,
    firstName: usersTable.firstName,
    lastName: usersTable.lastName,
    role: usersTable.role,
  }).from(usersTable).where(and(
    eq(usersTable.accountGroupId, anchor.groupId),
    eq(usersTable.schoolId, schoolId),
    eq(usersTable.isApproved, true),
  )).orderBy(usersTable.createdAt);
  if (!hasMultipleSelectableAccounts(accounts)) return null;
  const selectionToken = randomBytes(32).toString("base64url");
  await db.insert(authTokensTable).values({
    id: randomUUID(),
    userId,
    kind: "account_selection",
    tokenHash: hashAuthToken(selectionToken),
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
  });
  return { requiresAccountSelection: true, selectionToken, accounts };
}

async function finishAccountSelection(selectionToken: string, accountId: string, res: import("express").Response): Promise<void> {
  if (!selectionToken || selectionToken.length > 200 || !accountId || accountId.length > 100) {
    res.status(400).json({ error: "Kontowahl ist ungültig oder abgelaufen." });
    return;
  }
  const selected = await db.transaction(async (tx) => {
    const [challenge] = await tx.select({ id: authTokensTable.id, userId: authTokensTable.userId, usedAt: authTokensTable.usedAt, expiresAt: authTokensTable.expiresAt })
      .from(authTokensTable).where(and(
        eq(authTokensTable.tokenHash, hashAuthToken(selectionToken)),
        eq(authTokensTable.kind, "account_selection"),
        isNull(authTokensTable.usedAt),
        gt(authTokensTable.expiresAt, new Date()),
      )).for("update").limit(1);
    if (!challenge || !isSelectionCapabilityActive(challenge, new Date())) return null;
    const [anchor] = await tx.select({ id: usersTable.id, groupId: usersTable.accountGroupId, schoolId: usersTable.schoolId })
      .from(usersTable).where(eq(usersTable.id, challenge.userId)).limit(1);
    if (!anchor?.groupId || !anchor.schoolId) return null;
    const [choice] = await tx.select({
      id: usersTable.id,
      groupId: usersTable.accountGroupId,
      schoolId: usersTable.schoolId,
      role: usersTable.role,
      isApproved: usersTable.isApproved,
      firstName: usersTable.firstName,
      lastName: usersTable.lastName,
      email: usersTable.email,
      username: usersTable.username,
      profileConfirmedAt: usersTable.profileConfirmedAt,
      mustChangePassword: usersTable.mustChangePassword,
      passwordHash: usersTable.passwordHash,
      passwordVersion: usersTable.passwordVersion,
    }).from(usersTable).where(and(
      eq(usersTable.id, accountId),
      eq(usersTable.accountGroupId, anchor.groupId),
      eq(usersTable.schoolId, anchor.schoolId),
      eq(usersTable.isApproved, true),
    )).limit(1);
    if (!choice || !canChooseAccount(anchor, choice)) return null;
    const [consumed] = await tx.update(authTokensTable).set({ usedAt: new Date() })
      .where(and(eq(authTokensTable.id, challenge.id), isNull(authTokensTable.usedAt)))
      .returning({ id: authTokensTable.id });
    return consumed ? choice : null;
  });
  if (!selected) {
    res.status(401).json({ error: "Kontowahl ist ungültig oder abgelaufen." });
    return;
  }
  const { token: sessionToken, id: sid } = await createSession(selected.id);
  res.cookie(SESSION_COOKIE, sessionToken, sessionCookieOptions());
  const token = jwt.sign({
    userId: selected.id,
    role: selected.role,
    passwordVersion: selected.passwordVersion,
    authTime: currentAuthTime(),
    sid,
  }, JWT_SECRET!, { expiresIn: "2h" });
  res.json({
    token,
    ...(await buildUserResponse({
      id: selected.id,
      firstName: selected.firstName,
      lastName: selected.lastName,
      email: selected.email,
      username: selected.username,
      role: selected.role,
      schoolId: selected.schoolId,
      profileConfirmedAt: selected.profileConfirmedAt,
      mustChangePassword: selected.mustChangePassword,
      hasPassword: !!selected.passwordHash,
    })),
  });
}

/**
 * Ableitungs-Salts fuer die lokale Anmeldung, oeffentlich -- Salts sind keine
 * Geheimnisse. Ein unbekannter Nutzername liefert dieselbe Antwort wie ein
 * bekannter ohne Kryptoeintrag (Zufalls-Salts), damit die Route keine
 * Konten verraet. Bestandskonten ohne login_salt (bcrypt-Altbestaende) fallen
 * bewusst durch: fuer sie gilt der Passwort-Reset als einziger Weg.
 */
// Ersatz-Salze fuer /params, wenn es keinen echten Wert gibt (unbekannte
// Kennung, Konto ohne Schluesselpaar). Zufaellige Salze verrieten Konten: fuer
// ein bestehendes Konto blieb das Salz bei jedem Aufruf gleich, fuer eine
// unbekannte Kennung wechselte es. Abgeleitet aus einem Server-Geheimnis sind
// sie stabil, aber ohne das Geheimnis nicht von echten zu unterscheiden.
const PARAMS_SALT_KEY = createHmac("sha256", JWT_SECRET).update("auth-params-ersatzsalz-v1").digest();

function ersatzSalz(art: "login" | "enc", schoolId: string, providerKey: string, identifier: string): string {
  return createHmac("sha256", PARAMS_SALT_KEY)
    .update(`${art}\0${schoolId}\0${providerKey}\0${identifier}`)
    .digest()
    .subarray(0, 16)
    .toString("base64");
}

router.get("/params", authLimiter, async (req, res) => {
  const providerKey = typeof req.query["providerKey"] === "string" ? req.query["providerKey"] : "";
  const provider = authProviders.find((candidate) => candidate.key === providerKey);
  if (!provider || provider.type !== "local") {
    res.status(404).json({ error: "Anmeldeweg nicht gefunden." });
    return;
  }

  // Die Kennung wird in zwei Formen gebraucht: unveraendert fuer den
  // Benutzernamen (exakter 1:1-Vergleich) und kleingeschrieben fuer E-Mail und
  // Subjekt, die kanonisch klein gespeichert werden.
  const identifier = typeof req.query["username"] === "string" ? req.query["username"].trim() : "";
  const identifierLower = identifier.toLowerCase();

  const schoolId = await schoolIdFromRequest(req);
  if (!schoolId) {
    res.status(400).json({ error: "Schulkontext fehlt." });
    return;
  }

  let saltLogin = ersatzSalz("login", schoolId, provider.key, identifierLower);
  let saltEnc = ersatzSalz("enc", schoolId, provider.key, identifierLower);
  // Unbekannte Kennungen antworten wie der Regelfall eines eingerichteten
  // Kontos. Die App liest hier nur saltLogin; Schluesseldaten holt sie nach der
  // Anmeldung ueber /crypto/key. Ein bestehendes Konto ohne Schluesselpaar
  // meldet weiter false -- das bleibt als Restsignal (siehe AGENT_HANDOFF).
  let hasKeypair = true;

  if (identifier && identifier.length <= 254) {
    const [user] = await db
      .select({ loginSalt: usersTable.loginSalt, id: usersTable.id })
      .from(usersTable)
      .where(and(
        eq(usersTable.schoolId, schoolId),
        eq(usersTable.authProvider, provider.key),
        // Muss exakt der Suche in auth/providers/local.ts entsprechen, sonst
        // liefert /params ein zufaelliges Salz und die Anmeldung schlaegt
        // trotz richtigem Passwort fehl.
        or(
          sql`lower(${usersTable.externalSubject}) = ${identifierLower}`,
          sql`lower(${usersTable.email}) = ${identifierLower}`,
          eq(usersTable.username, identifier),
        ),
      ))
      .limit(1);
    if (user) {
      if (user.loginSalt) saltLogin = user.loginSalt;
      hasKeypair = false;
      const [cryptoKey] = await db
        .select({ saltEnc: userCryptoKeysTable.saltEnc })
        .from(userCryptoKeysTable)
        .where(eq(userCryptoKeysTable.userId, user.id))
        .limit(1);
      if (cryptoKey) {
        saltEnc = cryptoKey.saltEnc;
        hasKeypair = true;
      }
    }
  }

  res.json({ saltLogin, saltEnc, hasKeypair });
});

router.post("/login", authLimiter, async (req, res) => {
  const providerKey = typeof req.body?.providerKey === "string" ? req.body.providerKey : "";
  const provider = authProviders.find((candidate) => candidate.key === providerKey);
  if (!provider || provider.type !== "local") {
    res.status(404).json({ error: "Anmeldeweg nicht gefunden." });
    return;
  }

  const username = typeof req.body?.username === "string" ? req.body.username : "";
  // Der Login-Proof ist der Argon2id-abgeleitete Wert, nie das Passwort.
  const proof = typeof req.body?.proof === "string" ? req.body.proof : "";
  if (!username || !validProof(proof) || username.length > 254) {
    res.status(400).json({ error: "Anmeldedaten sind ungueltig." });
    return;
  }

  const schoolId = await schoolIdFromRequest(req);
  if (!schoolId) {
    res.status(400).json({ error: "Schulkontext fehlt." });
    return;
  }

  try {
    const result = await provider.authenticate({ username, password: proof, schoolId });
    const [user] = await db.select().from(usersTable).where(and(
        eq(usersTable.schoolId, schoolId),
        eq(usersTable.authProvider, provider.key),
        eq(usersTable.externalSubject, result.subject),
      )).limit(1);
    if (!user || !user.isApproved) {
      res.status(403).json({ error: "Dein Account wartet auf Freischaltung durch einen Administrator." });
      return;
    }
    if (!user.emailVerifiedAt) {
      res.status(403).json({ error: "Bitte bestaetige zuerst deine E-Mail-Adresse.", code: "EMAIL_NOT_VERIFIED" });
      return;
    }

    const selection = await createAccountSelectionChallenge(user.id, schoolId);
    if (selection) {
      res.json(selection);
      return;
    }

    const { token: sessionToken, id: sid } = await createSession(user.id);
    res.cookie(SESSION_COOKIE, sessionToken, sessionCookieOptions());
    const token = jwt.sign({
      userId: user.id,
      role: user.role,
      passwordVersion: user.passwordVersion,
      authTime: currentAuthTime(),
      sid,
    }, JWT_SECRET, { expiresIn: "2h" });
    res.json({
      token,
      ...(await buildUserResponse({
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        username: user.username,
        role: user.role,
        schoolId: user.schoolId,
        profileConfirmedAt: user.profileConfirmedAt,
        mustChangePassword: result.mustChangePassword,
        hasPassword: !!user.passwordHash,
      })),
    });
  } catch {
    res.status(401).json({ error: "Anmeldung fehlgeschlagen." });
  }
});

router.get("/account-selection/current", authLimiter, async (req, res) => {
  const selectionToken = typeof req.cookies?.[ACCOUNT_SELECTION_COOKIE] === "string" ? req.cookies[ACCOUNT_SELECTION_COOKIE] : "";
  if (!selectionToken) { res.status(401).json({ error: "Kontowahl ist abgelaufen." }); return; }
  const [challenge] = await db.select({ userId: authTokensTable.userId }).from(authTokensTable).where(and(
    eq(authTokensTable.tokenHash, hashAuthToken(selectionToken)),
    eq(authTokensTable.kind, "account_selection"),
    isNull(authTokensTable.usedAt),
    gt(authTokensTable.expiresAt, new Date()),
  )).limit(1);
  if (!challenge) { res.status(401).json({ error: "Kontowahl ist abgelaufen." }); return; }
  const [anchor] = await db.select({ groupId: usersTable.accountGroupId, schoolId: usersTable.schoolId }).from(usersTable).where(eq(usersTable.id, challenge.userId)).limit(1);
  if (!anchor?.groupId || !anchor.schoolId) { res.status(401).json({ error: "Kontowahl ist abgelaufen." }); return; }
  const accounts = await db.select({ id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, role: usersTable.role })
    .from(usersTable).where(and(
      eq(usersTable.accountGroupId, anchor.groupId),
      eq(usersTable.schoolId, anchor.schoolId),
      eq(usersTable.isApproved, true),
    )).orderBy(usersTable.createdAt);
  res.json({ requiresAccountSelection: accounts.length > 1, accounts });
});

router.post("/account-selection/complete", authLimiter, async (req, res) => {
  const bodyToken = typeof req.body?.selectionToken === "string" ? req.body.selectionToken : "";
  const cookieToken = typeof req.cookies?.[ACCOUNT_SELECTION_COOKIE] === "string" ? req.cookies[ACCOUNT_SELECTION_COOKIE] : "";
  const selectionToken = bodyToken || cookieToken;
  const accountId = typeof req.body?.accountId === "string" ? req.body.accountId : "";
  if (cookieToken) res.clearCookie(ACCOUNT_SELECTION_COOKIE, { path: "/api/auth/account-selection" });
  await finishAccountSelection(selectionToken, accountId, res);
});

router.get("/accounts/group/candidates", requireAuthAllowUnconfirmedProfile, async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const actorId = req.user!.userId;
  const [actor] = await db.select({ isOwner: usersTable.isOwner }).from(usersTable)
    .where(and(eq(usersTable.id, actorId), eq(usersTable.schoolId, schoolId))).limit(1);
  if (!actor?.isOwner) { res.status(403).json({ error: "Nur der Eigentümer darf Konten verknüpfen." }); return; }
  const accounts = await db.select({
    id: usersTable.id,
    firstName: usersTable.firstName,
    lastName: usersTable.lastName,
    role: usersTable.role,
  }).from(usersTable).where(and(
    eq(usersTable.schoolId, schoolId),
    eq(usersTable.isApproved, true),
    sql`${usersTable.id} <> ${actorId}`,
  )).orderBy(usersTable.createdAt);
  res.json({ accounts });
});

// An owner explicitly approves that two school accounts belong to the same
// person. No email or display name is used as proof and cross school links fail.
router.post("/accounts/group/link", requireAuthAllowUnconfirmedProfile, async (req: AuthRequest, res) => {
  const targetUserId = typeof req.body?.targetUserId === "string" ? req.body.targetUserId : "";
  if (!targetUserId || targetUserId.length > 100) {
    res.status(400).json({ error: "Konto ist ungültig." });
    return;
  }
  const schoolId = schoolIdOf(req);
  const actorId = req.user!.userId;
  const result = await db.transaction(async (tx) => {
    const [actor] = await tx.select({ id: usersTable.id, isOwner: usersTable.isOwner, schoolId: usersTable.schoolId, accountGroupId: usersTable.accountGroupId })
      .from(usersTable).where(and(eq(usersTable.id, actorId), eq(usersTable.schoolId, schoolId))).for("update").limit(1);
    if (!actor?.isOwner) return "not-owner" as const;
    const [target] = await tx.select({ id: usersTable.id, schoolId: usersTable.schoolId, accountGroupId: usersTable.accountGroupId })
      .from(usersTable).where(and(eq(usersTable.id, targetUserId), eq(usersTable.schoolId, schoolId))).for("update").limit(1);
    if (!target) return "missing" as const;
    if (actor.id === target.id) return "self" as const;
    if (actor.accountGroupId && target.accountGroupId && actor.accountGroupId !== target.accountGroupId) return "already-linked" as const;
    const groupId = actor.accountGroupId ?? target.accountGroupId ?? randomUUID();
    if (!actor.accountGroupId) await tx.update(usersTable).set({ accountGroupId: groupId, updatedAt: new Date() }).where(eq(usersTable.id, actor.id));
    if (!target.accountGroupId) await tx.update(usersTable).set({ accountGroupId: groupId, updatedAt: new Date() }).where(eq(usersTable.id, target.id));
    await tx.insert(accountGroupAuditTable).values({
      id: randomUUID(), schoolId, groupId, actorId, targetUserId, action: "owner_link",
    });
    return "linked" as const;
  });
  if (result === "not-owner") { res.status(403).json({ error: "Nur der Eigentümer darf Konten verknüpfen." }); return; }
  if (result === "missing") { res.status(404).json({ error: "Konto wurde nicht gefunden." }); return; }
  if (result === "self") { res.status(400).json({ error: "Wähle ein anderes Konto aus." }); return; }
  if (result === "already-linked") { res.status(409).json({ error: "Diese Konten gehören bereits zu unterschiedlichen Personengruppen." }); return; }
  res.json({ ok: true });
});

function localAccountUnavailable(res: import("express").Response): boolean {
  if (localProvider) return false;
  res.status(404).json({ error: "Lokale Konten sind in dieser Installation nicht aktiviert." });
  return true;
}

router.post("/local/register", localAccountLimiter, async (req, res) => {
  if (localAccountUnavailable(res)) return;
  const email = normaliseEmail(req.body?.email);
  const proof = req.body?.proof;
  const loginSalt = req.body?.loginSalt;
  const rawUsername = req.body?.username;
  const username = rawUsername === undefined || rawUsername === "" ? null : normaliseUsername(rawUsername);
  const firstName = typeof req.body?.firstName === "string" ? req.body.firstName.trim() : "";
  const lastName = typeof req.body?.lastName === "string" ? req.body.lastName.trim() : "";
  if (!email || !validProof(proof) || !validLoginSalt(loginSalt) || (rawUsername !== undefined && rawUsername !== "" && !username) || firstName.length > 100 || lastName.length > 100) {
    res.status(400).json({ error: "E-Mail und Passwort sind ungueltig." });
    return;
  }

  const schoolId = await schoolIdFromRequest(req);
  if (!schoolId) {
    res.status(400).json({ error: "Schulkontext fehlt." });
    return;
  }

  // Eintrittskarte der Schule: Verlangt die Schule einen Zugangscode, kommt
  // ein Konto nur mit dem richtigen Code zustande. Die Registrierung verraet
  // dabei nicht, ob der Code fehlt oder falsch ist — beides heisst 403.
  if (!(await joinCodeMatchesFor(schoolId, req.body?.joinCode))) {
    if (await joinCodeRequiredFor(schoolId)) {
      res.status(403).json({ error: "Der Schul-Zugangscode fehlt oder ist falsch." });
      return;
    }
  }

  try {
    assertMailerConfig();
  } catch {
    res.status(503).json({ error: "E-Mail-Versand ist derzeit nicht konfiguriert." });
    return;
  }

  const startedAt = Date.now();
  try {
    await verifyMailer();
  } catch {
    res.status(503).json({ error: "E-Mail-Versand ist derzeit nicht erreichbar." });
    return;
  }
  const [account] = await db.select({
    id: usersTable.id,
    email: usersTable.email,
    authProvider: usersTable.authProvider,
    emailVerifiedAt: usersTable.emailVerifiedAt,
    username: usersTable.username,
  }).from(usersTable).where(and(eq(usersTable.email, email), eq(usersTable.schoolId, schoolId))).limit(1);
  const [usernameAccount] = username ? await db.select({ id: usersTable.id }).from(usersTable).where(and(eq(usersTable.schoolId, schoolId), eq(usersTable.username, username))).limit(1) : [];

  let mail: { to: string; subject: string; text: string; html: string } | undefined;
  let pendingRegistration: {
    userId: string;
    token: string;
    code: string;
    passwordHash: string;
    loginSalt: string;
    email: string;
    username: string | null;
    firstName: string;
    lastName: string;
    schoolId: string;
  } | undefined;
  try {
    if (usernameAccount && usernameAccount.id !== account?.id) {
      // E-Mail und Passwort bleiben absichtlich ohne Seiteneffekt: Der
      // Registrierungsversuch darf keine bestehende Kennung verraten.
    } else if (account?.authProvider === getLocalProvider().key && !account.emailVerifiedAt) {
      const { token, code } = await issueEmailVerifyTokens(account.id, new Date(Date.now() + 24 * 60 * 60 * 1000));
      const branded = createAuthMail({ kind: "verify", link: authLink("email-bestaetigen", token), code });
      mail = { to: account.email ?? email, ...branded };
    } else if (account) {
      const text = "Es wurde versucht, mit dieser E-Mail-Adresse ein Konto anzulegen. Wenn du das nicht warst, musst du nichts tun.";
      mail = { to: account.email ?? email, subject: "Registrierungsversuch mit deiner E-Mail-Adresse", text, html: htmlMailText(text) };
    } else {
      const userId = randomUUID();
      const token = randomBytes(32).toString("base64url");
      const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
      const passwordHash = await hashLoginProof(proof);
      pendingRegistration = { userId, token, code, passwordHash, loginSalt, email, username, firstName, lastName, schoolId };
      const branded = createAuthMail({ kind: "verify", link: authLink("email-bestaetigen", token), code });
      mail = { to: email, ...branded };
    }
  } catch (err) {
    logError("Lokale Registrierung konnte nicht abgeschlossen werden", err);
    await waitForAuthResponse(startedAt);
    res.status(503).json({ error: "Registrierung konnte nicht abgeschlossen werden." });
    return;
  }

  if (pendingRegistration) {
    const { userId, token, code, passwordHash, loginSalt, email: registrationEmail, username: registrationUsername, firstName: registrationFirstName, lastName: registrationLastName, schoolId: registrationSchoolId } = pendingRegistration;
    await db.transaction(async (tx) => {
      await tx.insert(usersTable).values({
        id: userId,
        authProvider: getLocalProvider().key,
        externalSubject: registrationEmail,
        email: registrationEmail,
        emailVerifiedAt: null,
        username: registrationUsername,
        firstName: registrationFirstName,
        lastName: registrationLastName,
        passwordHash,
        loginSalt,
        role: DEFAULT_MEMBER_ROLE,
        schoolId: registrationSchoolId,
        // Mit Schul-Zugangscode ist die Registrierung die Eintrittskarte: das
        // Konto ist sofort nutzbar (E-Mail-Bestaetigung kommt trotzdem).
        isApproved: await joinCodeRequiredFor(registrationSchoolId),
        profileConfirmedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const verifyExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      await tx.insert(authTokensTable).values([
        { id: randomUUID(), userId, kind: "email_verify", tokenHash: hashAuthToken(token), expiresAt: verifyExpiresAt },
        { id: randomUUID(), userId, kind: "email_verify", tokenHash: hashAuthToken(code), expiresAt: verifyExpiresAt },
      ]);
      // Jedes Konto hat eine primaere Identitaet (Spec Schritt 1) -- das
      // lokale Konto genauso wie die OIDC-Konten aus reconcileAccount. Sonst
      // zeigte die Anmeldeliste bei frischen lokalen Konten nichts an.
      await tx.insert(userIdentitiesTable).values({
        id: `primary-${userId}`,
        userId,
        schoolId: registrationSchoolId,
        authProvider: getLocalProvider().key,
        externalSubject: registrationEmail,
        emailAtLink: registrationEmail,
      });
    });
  }

  if (mail) {
    try {
      await sendMail(mail);
    } catch (err) {
      // Die Antwort bleibt absichtlich identisch. Die bestehende Adresse kann
      // die Nachricht über den erneuten Versand wieder anfordern.
      logError("Registrierungs-Mail konnte nicht versendet werden", err);
    }
  }

  await waitForAuthResponse(startedAt);
  res.status(202).json({ message: EMAIL_RESPONSE });
});

router.post("/local/verify", localAccountLimiter, async (req, res) => {
  if (localAccountUnavailable(res)) return;
  const token = typeof req.body?.token === "string" ? req.body.token : "";
  if (!token || token.length > 200) {
    res.status(400).json({ error: "Bestaetigungslink ist ungueltig oder abgelaufen." });
    return;
  }
  const verifiedUserId = await db.transaction(async (tx) => {
    const [candidate] = await tx.select({ id: authTokensTable.id, userId: authTokensTable.userId }).from(authTokensTable).innerJoin(usersTable, eq(usersTable.id, authTokensTable.userId)).where(and(eq(authTokensTable.tokenHash, hashAuthToken(token)), eq(authTokensTable.kind, "email_verify"), isNull(authTokensTable.usedAt), gt(authTokensTable.expiresAt, new Date()), eq(usersTable.authProvider, getLocalProvider().key))).limit(1);
    if (!candidate) {
      // Token bereits verbraucht oder abgelaufen — pruefen ob E-Mail
      // bereits verifiziert ist (z.B. durch Email-Client-Prefetch).
      const [alreadyVerified] = await tx.select({ id: usersTable.id, emailVerifiedAt: usersTable.emailVerifiedAt, isApproved: usersTable.isApproved }).from(authTokensTable).innerJoin(usersTable, eq(usersTable.id, authTokensTable.userId)).where(and(eq(authTokensTable.tokenHash, hashAuthToken(token)), eq(authTokensTable.kind, "email_verify"), eq(usersTable.authProvider, getLocalProvider().key))).limit(1);
      if (alreadyVerified?.emailVerifiedAt) return { userId: alreadyVerified.id, isApproved: alreadyVerified.isApproved };
      return null;
    }
    const [consumed] = await tx.update(authTokensTable).set({ usedAt: new Date() }).where(and(eq(authTokensTable.id, candidate.id), isNull(authTokensTable.usedAt))).returning({ id: authTokensTable.id });
    if (!consumed) return null;
    const [updated] = await tx.update(usersTable).set({ emailVerifiedAt: new Date(), updatedAt: new Date() }).where(and(eq(usersTable.id, candidate.userId), eq(usersTable.authProvider, getLocalProvider().key))).returning({ id: usersTable.id, isApproved: usersTable.isApproved });
    return updated ? { userId: candidate.userId, isApproved: updated.isApproved } : null;
  });
  if (!verifiedUserId) {
    res.status(400).json({ error: "Bestaetigungslink ist ungueltig oder abgelaufen." });
    return;
  }
  invalidateUserCache(verifiedUserId.userId);
  res.json({
    ok: true,
    isApproved: verifiedUserId.isApproved,
    message: verifiedUserId.isApproved
      ? "E-Mail-Adresse bestaetigt. Du kannst dich jetzt anmelden."
      : "E-Mail-Adresse bestaetigt. Ein Verwalter muss dein Konto noch freischalten.",
  });
});

router.post("/local/verify/resend", localAccountLimiter, async (req, res) => {
  if (localAccountUnavailable(res)) return;
  const email = normaliseEmail(req.body?.email);
  if (!email) {
    res.status(400).json({ error: "E-Mail ist ungueltig." });
    return;
  }
  try {
    assertMailerConfig();
  } catch {
    res.status(503).json({ error: "E-Mail-Versand ist derzeit nicht konfiguriert." });
    return;
  }    const startedAt = Date.now();
    try {
      await verifyMailer();
    } catch {
      res.status(503).json({ error: "E-Mail-Versand ist derzeit nicht erreichbar." });
      return;
    }
    const resendSchoolId = await schoolIdFromRequest(req);
    if (!resendSchoolId) {
      res.status(400).json({ error: "Schulkontext fehlt." });
      return;
    }
    const [user] = await db.select({ id: usersTable.id, email: usersTable.email, emailVerifiedAt: usersTable.emailVerifiedAt }).from(usersTable).where(and(eq(usersTable.email, email), eq(usersTable.authProvider, getLocalProvider().key), eq(usersTable.schoolId, resendSchoolId))).limit(1);
  let mail: { to: string; subject: string; text: string; html: string } | undefined;
  if (user && !user.emailVerifiedAt) {
    const { token, code } = await issueEmailVerifyTokens(user.id, new Date(Date.now() + 24 * 60 * 60 * 1000));
    const branded = createAuthMail({ kind: "verify", link: authLink("email-bestaetigen", token), code });
    mail = { to: user.email ?? email, ...branded };
  }
  await waitForAuthResponse(startedAt);
  if (mail) void sendMail(mail).catch((err) => logError("Bestaetigungs-Mail konnte nicht versendet werden", err));
  res.status(202).json({ message: EMAIL_RESPONSE });
});

router.post("/local/password/forgot", resetIpLimiter, resetEmailLimiter, async (req, res) => {
  if (localAccountUnavailable(res)) return;
  const email = normaliseEmail(req.body?.email);
  if (!email) {
    res.status(400).json({ error: "E-Mail ist ungueltig." });
    return;
  }
  try {
    assertMailerConfig();
  } catch {
    res.status(503).json({ error: "E-Mail-Versand ist derzeit nicht konfiguriert." });
    return;
  }

  const startedAt = Date.now();
  try {
    await verifyMailer();
  } catch {
    res.status(503).json({ error: "E-Mail-Versand ist derzeit nicht erreichbar." });
    return;
  }
  await hashLoginProof(email);
  const forgotSchoolId = await schoolIdFromRequest(req);
  if (!forgotSchoolId) {
    res.status(400).json({ error: "Schulkontext fehlt." });
    return;
  }
  // Reset nur fuer bestaetigte Adressen. Eine unbestaetigte Adresse gehoert
  // moeglicherweise gar nicht dem Kontoinhaber (Verwalter-Korrektur, noch
  // nicht bestaetigt); eine Reset-Mail dorthin waere eine Uebernahmekette.
  const [user] = await db.select({ id: usersTable.id, email: usersTable.email, emailVerifiedAt: usersTable.emailVerifiedAt }).from(usersTable).where(and(eq(usersTable.email, email), eq(usersTable.authProvider, getLocalProvider().key), eq(usersTable.schoolId, forgotSchoolId))).limit(1);
  let mail: { to: string; subject: string; text: string; html: string } | undefined;
  if (user && user.emailVerifiedAt) {
    const token = await issueAuthToken(user.id, "password_reset", new Date(Date.now() + 60 * 60 * 1000));
    const branded = createAuthMail({ kind: "reset", link: authLink("passwort-zuruecksetzen", token) });
    mail = { to: email, ...branded };
  }
  await waitForAuthResponse(startedAt);
  if (mail) void sendMail(mail).catch((err) => logError("Passwort-Reset-Mail konnte nicht versendet werden", err));
  res.status(202).json({ message: EMAIL_RESPONSE });
});

router.post("/local/password/reset", localAccountLimiter, async (req, res) => {
  if (localAccountUnavailable(res)) return;
  const token = typeof req.body?.token === "string" ? req.body.token : "";
  const proof = req.body?.proof;
  const loginSalt = req.body?.loginSalt;
  if (!token || token.length > 200 || !validProof(proof) || !validLoginSalt(loginSalt)) {
    res.status(400).json({ error: "Link oder Passwort ist ungueltig." });
    return;
  }
  const updated = await db.transaction(async (tx) => {
    const [candidate] = await tx.select({ id: authTokensTable.id, userId: authTokensTable.userId }).from(authTokensTable).innerJoin(usersTable, eq(usersTable.id, authTokensTable.userId)).where(and(eq(authTokensTable.tokenHash, hashAuthToken(token)), eq(authTokensTable.kind, "password_reset"), isNull(authTokensTable.usedAt), gt(authTokensTable.expiresAt, new Date()), eq(usersTable.authProvider, getLocalProvider().key))).limit(1);
    if (!candidate) return false;
    const [consumed] = await tx.update(authTokensTable).set({ usedAt: new Date() }).where(and(eq(authTokensTable.id, candidate.id), isNull(authTokensTable.usedAt))).returning({ id: authTokensTable.id });
    if (!consumed) return false;
    const passwordHash = await hashLoginProof(proof);
    const [changed] = await tx.update(usersTable).set({ passwordHash, loginSalt, passwordVersion: sql`${usersTable.passwordVersion} + 1`, mustChangePassword: false, oneTimePasswordExpiresAt: null, updatedAt: new Date() }).where(and(eq(usersTable.id, candidate.userId), eq(usersTable.authProvider, getLocalProvider().key))).returning({ id: usersTable.id });
    if (!changed) return false;
    await tx.update(authTokensTable).set({ usedAt: new Date() }).where(and(eq(authTokensTable.userId, candidate.userId), eq(authTokensTable.kind, "password_reset"), isNull(authTokensTable.usedAt)));
    await tx.update(sessionsTable).set({ revokedAt: new Date() }).where(and(eq(sessionsTable.userId, candidate.userId), isNull(sessionsTable.revokedAt)));
    return candidate.userId;
  });
  if (!updated) {
    res.status(400).json({ error: "Link ist ungueltig oder abgelaufen." });
    return;
  }
  invalidateUserCache(updated);
  res.json({ ok: true });
});

router.post("/password/change", passwordChangeLimiter, requireAuthForPasswordChange, async (req: AuthRequest, res) => {
  const { currentProof, newProof, newLoginSalt } = req.body as {
    currentProof?: unknown; newProof?: unknown; newLoginSalt?: unknown;
  };
  if (!validProof(currentProof) || !validProof(newProof) || !validLoginSalt(newLoginSalt) || currentProof === newProof) {
    res.status(400).json({ error: "Aktueller und neuer Proof sind ungueltig." });
    return;
  }
  const [user] = await db.select({ passwordHash: usersTable.passwordHash, passwordVersion: usersTable.passwordVersion, role: usersTable.role, firstName: usersTable.firstName, lastName: usersTable.lastName, email: usersTable.email, username: usersTable.username, schoolId: usersTable.schoolId, profileConfirmedAt: usersTable.profileConfirmedAt }).from(usersTable).where(eq(usersTable.id, req.user!.userId)).limit(1);
  if (!user?.passwordHash || !verifyLoginProof(currentProof, user.passwordHash)) {
    res.status(401).json({ error: "Ungültige Zugangsdaten" });
    return;
  }
  const passwordHash = await hashLoginProof(newProof);
  const [updated] = await db.update(usersTable).set({ passwordHash, loginSalt: newLoginSalt, passwordVersion: sql`${usersTable.passwordVersion} + 1`, mustChangePassword: false, oneTimePasswordExpiresAt: null, updatedAt: new Date() }).where(eq(usersTable.id, req.user!.userId)).returning();
  await revokeAllSessionsForUser(req.user!.userId);
  const { token: sessionToken, id: sid } = await createSession(req.user!.userId);
  res.cookie(SESSION_COOKIE, sessionToken, sessionCookieOptions());
  invalidateUserCache(req.user!.userId);
  const token = jwt.sign({ userId: req.user!.userId, role: user.role, passwordVersion: user.passwordVersion + 1, authTime: currentAuthTime(), sid }, JWT_SECRET, { expiresIn: "2h" });
  res.json({ token, ...(await buildUserResponse({ id: req.user!.userId, ...user, profileConfirmedAt: user.profileConfirmedAt, mustChangePassword: false, hasPassword: !!user.passwordHash })) });
});

router.post("/native-session", sessionLimiter, async (req, res) => {
  const code = typeof req.body?.code === "string" ? req.body.code : "";
  if (!code || code.length > 100) {
    res.status(400).json({ error: "Uebergabecode ist ungueltig." });
    return;
  }

  const verifier = typeof req.body?.verifier === "string" ? req.body.verifier : "";
  const handoff = nativeHandoffs.get(code);
  if (!handoff || !verifier) {
    res.status(401).json({ error: "Uebergabecode ist abgelaufen." });
    return;
  }
  if (handoff.expiresAt <= Date.now()) {
    nativeHandoffs.delete(code);
    res.status(401).json({ error: "Uebergabecode ist abgelaufen." });
    return;
  }

  const actualVerifierHash = createHash("sha256").update(verifier).digest();
  const expectedVerifierHash = Buffer.from(handoff.verifierHash, "hex");
  if (
    expectedVerifierHash.length !== actualVerifierHash.length ||
    !timingSafeEqual(actualVerifierHash, expectedVerifierHash)
  ) {
    res.status(401).json({ error: "Uebergabecode ist ungueltig." });
    return;
  }
  nativeHandoffs.delete(code);

  if (handoff.selection) {
    res.json({ accountSelection: handoff.selection });
    return;
  }
  const sessionToken = handoff.sessionToken;
  if (!sessionToken) {
    res.status(401).json({ error: "Uebergabecode ist abgelaufen." });
    return;
  }

  const resolved = await resolveSession(sessionToken);
  if (!resolved) {
    res.status(401).json({ error: "Sitzung ist abgelaufen." });
    return;
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, resolved.userId)).limit(1);
  if (!user || !user.isApproved) {
    await revokeSession(sessionToken);
    res.status(401).json({ error: "Sitzung ist abgelaufen." });
    return;
  }

  const role = user.role;
  const token = jwt.sign({
    userId: user.id,
    role,
    passwordVersion: user.passwordVersion,
    authTime: Math.floor(resolved.authenticatedAt.getTime() / 1000),
    sid: resolved.id,
  }, JWT_SECRET, { expiresIn: "2h" });
  res.json({
    token,
    ...(await buildUserResponse({
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      username: user.username,
      role,
      schoolId: user.schoolId,
      profileConfirmedAt: user.profileConfirmedAt,
      mustChangePassword: user.mustChangePassword,
      hasPassword: !!user.passwordHash,
    })),
  });
});

router.get("/handoff", sessionLimiter, async (req, res) => {
  const code = typeof req.query["code"] === "string" ? req.query["code"] : "";
  if (!code || code.length > 100) {
    res.status(400).json({ error: "Uebergabecode ist ungueltig." });
    return;
  }
  const handoff = webHandoffs.get(code);
  if (!handoff || handoff.expiresAt <= Date.now()) {
    webHandoffs.delete(code);
    res.status(401).json({ error: "Uebergabecode ist abgelaufen." });
    return;
  }
  const browserBinding = req.cookies?.[OIDC_BROWSER_COOKIE];
      res.clearCookie(OIDC_BROWSER_COOKIE, { path: "/api/auth" });
  if (handoff.bindingHash) {
    const actual = createHash("sha256").update(typeof browserBinding === "string" ? browserBinding : "").digest();
    const expected = Buffer.from(handoff.bindingHash, "hex");
    if (!browserBinding || actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      res.status(401).json({ error: "Anmeldevorgang nicht im startenden Browser fortgesetzt." });
      return;
    }
  }
  webHandoffs.delete(code);
  if (handoff.selectionToken) {
    res.cookie(ACCOUNT_SELECTION_COOKIE, handoff.selectionToken, {
      httpOnly: true,
      secure: process.env["NODE_ENV"] === "production" || process.env["COOKIE_SECURE"] === "true",
      sameSite: "lax",
      path: "/api/auth/account-selection",
      maxAge: 5 * 60 * 1000,
    });
    res.redirect(new URL("/login?chooseAccount=1", config.allowedOrigins[0] ?? "http://localhost").toString());
    return;
  }
  if (!handoff.sessionToken) {
    res.status(401).json({ error: "Uebergabecode ist abgelaufen." });
    return;
  }
  const resolved = await resolveSession(handoff.sessionToken);
  if (!resolved) {
    res.status(401).json({ error: "Sitzung ist abgelaufen." });
    return;
  }
  // First-party auf der Instanz: der Browser ist jetzt auf der eigenen
  // Herkunft, das Cookie landet dort und nicht auf der Relay-Domain.
  res.cookie(SESSION_COOKIE, handoff.sessionToken, sessionCookieOptions());
  res.redirect(config.allowedOrigins[0] ?? "/");
});

router.post("/logout", requireAuthForLogout, async (req: AuthRequest, res) => {
  const rawToken = req.cookies?.[SESSION_COOKIE];
  if (rawToken) await revokeSession(rawToken);
  // Widerruft die Sitzung des Bearer-Tokens selbst -- auch, wenn keine (oder
  // eine andere) Sitzungscookie mitgeschickt wurde.
  await revokeSessionById(req.user!.sid);
  clearSessionCookie(res);
  res.clearCookie("sani-token");
  res.json({ message: "Logged out" });
});

// Platzhalter fuer anonymisierte Referenzen auf ein geloeschtes Konto. Die
// Schuldaten (Protokolle, News, Schichten, Logs) bleiben erhalten, nur die
// Verbindung zur Person entfaellt.
const DELETED_USER = "geloescht";

/**
 * Selbst-Loeschung des eigenen Kontos (DSGVO Art. 17, App-Store-Richtlinie
 * 5.1.1(v)). Nur eigene Daten werden entfernt oder anonymisiert; Protokolle
 * und Berichte der Schule bleiben beim Verantwortlichen bestehen. Wie beim
 * Entfernen eines Anmeldewegs muss die Sitzung frisch sein, damit ein
 * unbeaufsichtigtes Geraet nicht reicht, um das Konto still zu kappen.
 */
router.post("/account/delete", authLimiter, requireAuth, async (req: AuthRequest, res) => {
  const authTime = req.user?.authTime ?? req.user?.iat;
  if (!authTime || Date.now() - authTime * 1000 > LINK_SESSION_FRESHNESS_MS) {
    res.status(403).json({ error: "Bitte melde dich erneut an, bevor du dein Konto loeschst.", code: "LINK_SESSION_STALE" });
    return;
  }

  const userId = req.user!.userId;
  const schoolId = schoolIdOf(req);
  const proof = req.body?.proof;

  // Kontoloeschung ist endgueltig: Wer sein Konto loeschen will, muss sein
  // Passwort kennen (lokale Konten). OIDC-/Apple-Konten tragen keinen Hash;
  // dort gilt die frische Sitzung allein. Der Check laeuft vor der Transaktion,
  // damit ein falsches Passwort nichts in Gang setzt.
  const [candidate] = await db
    .select({ passwordHash: usersTable.passwordHash })
    .from(usersTable)
    .where(and(eq(usersTable.id, userId), eq(usersTable.schoolId, schoolId)))
    .limit(1);
  if (candidate?.passwordHash) {
    if (!validProof(proof)) {
      res.status(400).json({ error: "Passwort ist ungueltig.", code: "PASSWORD_REQUIRED" });
      return;
    }
    if (!verifyLoginProof(proof, candidate.passwordHash)) {
      res.status(403).json({ error: "Das Passwort ist falsch. Dein Konto bleibt bestehen.", code: "PASSWORD_WRONG" });
      return;
    }
  }

  try {
    await db.transaction(async (tx) => {
      const [user] = await tx
        .select({ id: usersTable.id, role: usersTable.role, isOwner: usersTable.isOwner, firstName: usersTable.firstName, lastName: usersTable.lastName })
        .from(usersTable)
        .where(and(eq(usersTable.id, userId), eq(usersTable.schoolId, schoolId)))
        .for("update")
        .limit(1);
      if (!user) return;

      // Eigene Zeilen entfernen: Geraete, Sitzungen, Benachrichtigungen,
      // Dienststatus, Abwesenheiten, Schicht-Mitgliedschaften, Lesemarken,
      // Einsatz-Ausblendungen und DEK-Umschlaege (Zugriff auf die
      // Verschluesselung erlischt mit dem Konto).
      await tx.delete(deviceTokensTable).where(eq(deviceTokensTable.userId, userId));
      await tx.delete(sessionsTable).where(eq(sessionsTable.userId, userId));
      await tx.delete(notificationsTable).where(eq(notificationsTable.userId, userId));
      await tx.delete(dutyTable).where(eq(dutyTable.userId, userId));
      await tx.delete(loaTable).where(eq(loaTable.userId, userId));
      await tx.delete(shiftMembersTable).where(eq(shiftMembersTable.userId, userId));
      await tx.delete(newsReadsTable).where(eq(newsReadsTable.userId, userId));
      await tx.delete(missionDismissalsTable).where(eq(missionDismissalsTable.userId, userId));
      await tx.delete(schoolDekWrapsTable).where(eq(schoolDekWrapsTable.userId, userId));

      // Chat und Antworten (Bestand aus 0032, die Oberflaeche dazu ist noch
      // nicht in main): eigene Nachrichten, Antworten, Gruppenmitgliedschaften
      // und Sperren in beide Richtungen sind persoenliche Kommunikation und
      // gehen mit dem Konto.
      await tx.delete(chatMessagesTable).where(eq(chatMessagesTable.authorId, userId));
      await tx.delete(newsRepliesTable).where(eq(newsRepliesTable.authorId, userId));
      await tx.delete(chatGroupMembersTable).where(eq(chatGroupMembersTable.userId, userId));
      await tx.delete(userBlocksTable).where(or(eq(userBlocksTable.blockerId, userId), eq(userBlocksTable.blockedId, userId)));

      // Schuldaten anonymisieren statt loeschen: die Schule bleibt Verantwortliche
      // und ihre Protokolle duerfen nicht verschwinden, nur weil jemand geht.
      await tx.update(incidentReportsTable)
        .set({ authorId: DELETED_USER, responderIdsJson: sql`(${incidentReportsTable.responderIdsJson}::jsonb - ${userId})::json` })
        .where(and(eq(incidentReportsTable.authorId, userId), eq(incidentReportsTable.schoolId, schoolId)));
      await tx.update(incidentReportsTable)
        .set({ responderIdsJson: sql`(${incidentReportsTable.responderIdsJson}::jsonb - ${userId})::json` })
        .where(and(sql`${incidentReportsTable.responderIdsJson}::jsonb ? ${userId}`, eq(incidentReportsTable.schoolId, schoolId)));
      // Nachtraege sind unveraenderliche Zeilen -- sie bleiben stehen, nur der
      // Autorenverweis wird wie bei den Protokollen anonymisiert.
      await tx.update(incidentAddendaTable).set({ authorId: DELETED_USER }).where(eq(incidentAddendaTable.authorId, userId));
      await tx.update(newsTable).set({ authorId: DELETED_USER }).where(eq(newsTable.authorId, userId));
      // Anmeldungen zu Treffen sind Teilnahme-Spuren: mit dem Konto entfernt
      // werden sie aus allen Meeting-Listen der Schule. Der Beitrag selbst und
      // die Anmeldungen anderer bleiben bestehen.
      await tx.update(newsTable)
        .set({
          meetingSignupsJson: sql`(
            select json_agg(s)::json
            from jsonb_array_elements(${newsTable.meetingSignupsJson}::jsonb) s
            where s->>'userId' <> ${userId}
          )`,
        })
        .where(and(
          eq(newsTable.schoolId, schoolId),
          isNotNull(newsTable.meetingSignupsJson),
          sql`exists (select 1 from jsonb_array_elements(${newsTable.meetingSignupsJson}::jsonb) s where s->>'userId' = ${userId})`,
        ));
      await tx.update(shiftsTable).set({ createdBy: DELETED_USER }).where(eq(shiftsTable.createdBy, userId));
      await tx.update(missionsTable).set({ assignedParamedicId: null }).where(eq(missionsTable.assignedParamedicId, userId));
      await tx.update(missionsTable).set({ requestedBy: null }).where(eq(missionsTable.requestedBy, userId));
      await tx.update(missionsTable).set({ completedBy: null }).where(eq(missionsTable.completedBy, userId));
      await tx.update(incidentReportsTable).set({ archivedBy: DELETED_USER })
        .where(and(eq(incidentReportsTable.archivedBy, userId), eq(incidentReportsTable.schoolId, schoolId)));
      await tx.update(reportDiscardLogTable).set({ actorId: DELETED_USER }).where(eq(reportDiscardLogTable.actorId, userId));
      await tx.update(missionActivityLogTable).set({ userId: DELETED_USER, userName: null }).where(eq(missionActivityLogTable.userId, userId));
      await tx.update(reportAccessLogTable).set({ userId: DELETED_USER, userName: null }).where(eq(reportAccessLogTable.userId, userId));
      await tx.update(roleChangeLogTable).set({ actorId: DELETED_USER, actorName: null }).where(eq(roleChangeLogTable.actorId, userId));
      await tx.update(roleChangeLogTable).set({ targetUserId: DELETED_USER }).where(eq(roleChangeLogTable.targetUserId, userId));
      await tx.update(profileChangeLogTable).set({ actorId: DELETED_USER }).where(eq(profileChangeLogTable.actorId, userId));
      await tx.update(profileChangeLogTable).set({ targetUserId: DELETED_USER }).where(eq(profileChangeLogTable.targetUserId, userId));
      await tx.update(identityChangeLogTable).set({ userId: DELETED_USER }).where(eq(identityChangeLogTable.userId, userId));
      await tx.update(privacyRequestsTable).set({ requesterId: DELETED_USER, requesterEmail: null }).where(eq(privacyRequestsTable.requesterId, userId));
      await tx.update(privacyRequestsTable).set({ handledBy: DELETED_USER }).where(eq(privacyRequestsTable.handledBy, userId));
      await tx.update(cryptoGrantLogTable).set({ actorId: DELETED_USER, actorName: null }).where(eq(cryptoGrantLogTable.actorId, userId));
      await tx.update(cryptoGrantLogTable).set({ targetUserId: DELETED_USER }).where(eq(cryptoGrantLogTable.targetUserId, userId));
      await tx.update(usersTable).set({ approvedBy: DELETED_USER }).where(and(eq(usersTable.approvedBy, userId), eq(usersTable.schoolId, schoolId)));
      await tx.update(loaTable).set({ reviewedBy: DELETED_USER }).where(eq(loaTable.reviewedBy, userId));
      await tx.update(schoolDekWrapsTable).set({ grantedBy: DELETED_USER }).where(eq(schoolDekWrapsTable.grantedBy, userId));
      await tx.update(schoolExportsTable).set({ downloadedBy: DELETED_USER }).where(eq(schoolExportsTable.downloadedBy, userId));
      await tx.update(chatGroupsTable).set({ createdBy: DELETED_USER }).where(eq(chatGroupsTable.createdBy, userId));
      await tx.update(chatMessagesTable).set({ removedById: DELETED_USER }).where(eq(chatMessagesTable.removedById, userId));
      await tx.update(newsRepliesTable).set({ removedById: DELETED_USER }).where(eq(newsRepliesTable.removedById, userId));
      await tx.update(newsReportsTable).set({ resolvedById: DELETED_USER }).where(eq(newsReportsTable.resolvedById, userId));
      // Meldungen bleiben fuer die Moderation stehen, nur der Meldende wird
      // anonymisiert. Je Inhalt ist ein Meldender eindeutig: hat schon ein
      // geloeschtes Konto denselben Inhalt gemeldet, faellt die doppelte
      // Meldung weg, statt an der Eindeutigkeit zu scheitern.
      await tx.delete(newsReportsTable).where(and(
        eq(newsReportsTable.reporterId, userId),
        sql`exists (select 1 from news_reports o where o.target_type = ${newsReportsTable.targetType}
          and o.target_id = ${newsReportsTable.targetId} and o.reporter_id = ${DELETED_USER})`,
      ));
      await tx.update(newsReportsTable).set({ reporterId: DELETED_USER }).where(eq(newsReportsTable.reporterId, userId));

      // Rechenschaftsnachweis: die Loeschung selbst bleibt als Protokolleintrag
      // stehen, damit nicht unklar ist, wann und durch wen das Konto ging.
      await logRoleChangeTx(tx, {
        schoolId,
        actorId: userId,
        actorName: `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || null,
        targetUserId: userId,
        action: "delete_user",
        before: user.role,
        after: null,
      });

      // Benutzerzeile zuletzt loeschen; Kaskaden raeumen Anmeldewege, Tokens
      // und Schluesselmaterial ab. Eigene Rollen-Zeilen koennen danach nicht
      // mehr blockieren, deshalb wird der Eintrag vorher geschrieben.
      await tx.delete(usersTable).where(eq(usersTable.id, userId));
      // Ohne freigeschalteten Eigentuemer macht der naechste externe Login den
      // Anmeldenden zum Eigentuemer (Bootstrap). Der letzte Eigentuemer muss
      // deshalb erst uebertragen, wie bei DELETE /users/:id.
      if (user.isOwner) await assertOwnerRemains(tx, schoolId);
    });
  } catch (err) {
    if (err instanceof LockoutError) {
      res.status(409).json({ error: "Du bist der letzte Eigentümer dieser Schule. Übertrage das Eigentum zuerst unter Verwaltung → Mitglieder.", code: "LAST_OWNER" });
      return;
    }
    throw err;
  }

  invalidateUserCache(userId);
  clearSessionCookie(res);
  res.status(204).send();
});

/**
 * Bestaetigt den einmal vom Nutzer gesetzten Namen. Kein Ziel im Rumpf --
 * die Sitzung bestimmt allein, wessen Konto betroffen ist. Ein zweiter Aufruf
 * durch ein bereits bestaetigtes Konto ist kein Erfolg mehr, sondern 409: der
 * Name ist danach nur noch ueber die Verwalter-Korrektur aenderbar (PATCH
 * /users/:id/profile), damit sich die Zuordnung an Einsatzprotokollen nicht
 * nachtraeglich verwischen laesst.
 */
router.patch("/profile", profileLimiter, requireAuthAllowUnconfirmedProfile, async (req: AuthRequest, res) => {
  const { firstName, lastName } = req.body as { firstName?: unknown; lastName?: unknown };
  const cleanFirstName = validateProfileName(firstName);
  const cleanLastName = validateProfileName(lastName);
  if (!cleanFirstName || !cleanLastName) {
    res.status(400).json({ error: "Vor- und Nachname erforderlich, bis zu 100 Zeichen, ohne Steuerzeichen oder reine Ziffern." });
    return;
  }

  const userId = req.user!.userId;
  const [existing] = await db
    .select({ role: usersTable.role, schoolId: usersTable.schoolId, profileConfirmedAt: usersTable.profileConfirmedAt })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);
  if (!existing) {
    res.status(404).json({ error: "Konto nicht gefunden" });
    return;
  }
  if (existing.profileConfirmedAt) {
    res.status(409).json({ error: "Name bereits bestaetigt" });
    return;
  }

  const [updated] = await db
    .update(usersTable)
    .set({ firstName: cleanFirstName, lastName: cleanLastName, profileConfirmedAt: new Date(), updatedAt: new Date() })
    .where(eq(usersTable.id, userId))
    .returning();
  invalidateUserCache(userId);

  res.json(
    await buildUserResponse({
      id: userId, firstName: updated!.firstName, lastName: updated!.lastName, email: updated!.email,
      username: updated!.username,
      role: updated!.role,
      schoolId: updated!.schoolId,
      profileConfirmedAt: updated!.profileConfirmedAt,
      hasPassword: !!updated!.passwordHash,
    }),
  );
});

router.get("/me", requireAuth, (req: AuthRequest, res) => {
  res.json({ userId: req.user!.userId, role: req.user!.role, permissions: req.user!.permissions ?? [] });
});

/**
 * Stellt eine Sitzung aus dem httpOnly-Cookie wieder her.
 *
 * Einziger Endpunkt, der das Sitzungscookie auswertet. Er tauscht es gegen ein
 * frisches, kurzlebiges Bearer-Token; alle Datenrouten akzeptieren ausschliesslich
 * dieses Token. Der Nutzerzustand wird dabei neu geladen, damit eine entzogene
 * Freischaltung sofort wirkt und nicht erst nach Ablauf des Bearer-Tokens.
 */
router.get("/session", sessionLimiter, async (req, res) => {
  const rawToken = req.cookies?.[SESSION_COOKIE];
  if (!rawToken) {
    res.status(401).json({ error: "Keine Sitzung" });
    return;
  }

  const resolved = await resolveSession(rawToken);
  if (!resolved) {
    clearSessionCookie(res);
    res.status(401).json({ error: "Sitzung abgelaufen" });
    return;
  }

  const rows = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.id, resolved.userId))
    .limit(1);

  const user = rows[0];
  if (!user || !user.isApproved) {
    await revokeSession(rawToken);
    clearSessionCookie(res);
    res.status(401).json({ error: "Sitzung abgelaufen" });
    return;
  }

  const role = user.role;
  const token = jwt.sign({
    userId: user.id,
    role,
    passwordVersion: user.passwordVersion,
    authTime: Math.floor(resolved.authenticatedAt.getTime() / 1000),
    sid: resolved.id,
  }, JWT_SECRET, { expiresIn: "2h" });

  res.json({
    token,
    ...(await buildUserResponse({
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      username: user.username,
      role,
      schoolId: user.schoolId,
      profileConfirmedAt: user.profileConfirmedAt,
      mustChangePassword: user.mustChangePassword,
      hasPassword: !!user.passwordHash,
    })),
  });
});

/**
 * Anmeldewege dieser Installation, oeffentlich abrufbar -- ohne Geheimnisse,
 * ohne Client-Secret, ohne interne URLs. Kein Anmeldezwang auf dieser Route:
 * ein Anmeldebildschirm muss wissen koennen, welche Wege es ueberhaupt gibt,
 * bevor sich jemand angemeldet hat.
 */
router.get("/providers", publicInfoLimiter, async (req, res) => {
  // Cloud-Betrieb: die Schule bestimmt, ob ein Zugangscode noetig ist — der
  // Client fragt mit ?schoolId= und bekommt die passende Antwort.
  const schoolId = await schoolIdFromRequest(req);
  res.json({
    providers: authProviders.map((p) => ({ key: p.key, displayName: p.displayName, type: p.type })),
    // Der Client zeigt den Schul-Code-Screen nur, wenn die Instanz einen
    // verlangt. Ob einer gesetzt ist, verraet nichts ueber seinen Wert.
    joinCodeRequired: schoolId ? await joinCodeRequiredFor(schoolId) : config.joinCode !== undefined,
  });
});

/**
 * Aktive Schulen im Cloud-Betrieb, oeffentlich — der Schul-Waehler braucht
 * id und name, bevor eine Anmeldung beginnt. Im Selbsthosting liefert die
 * Instanz ihre eigene Schule, damit auch dort die Schul-ID-Anmeldung geht.
 */
router.get("/schools", publicInfoLimiter, async (_req, res) => {
  if (!config.multiTenant) {
    const schoolId = process.env["SCHOOL_ID"]?.trim() || "school";
    const schoolName = process.env["SCHOOL_NAME"]?.trim() || config.appName;
    res.json({
      multiTenant: false,
      schools: [{ id: schoolId, name: schoolName, joinCodeRequired: config.joinCode !== undefined }],
    });
    return;
  }
  res.json({ multiTenant: config.multiTenant, schools: await listPublicSchools() });
});

router.get("/identities", requireAuth, async (req: AuthRequest, res) => {
  const rows = await db
    .select({
      id: userIdentitiesTable.id,
      providerKey: userIdentitiesTable.authProvider,
      createdAt: userIdentitiesTable.createdAt,
      lastUsedAt: userIdentitiesTable.lastUsedAt,
    })
    .from(userIdentitiesTable)
    .where(eq(userIdentitiesTable.userId, req.user!.userId));

  const providerByKey = new Map(authProviders.map((provider) => [provider.key, provider]));
  res.json({
    identities: rows.map((row) => {
      const provider = providerByKey.get(row.providerKey);
      return {
        id: row.id,
        providerKey: row.providerKey,
        displayName: provider?.displayName ?? "Nicht mehr verfügbar",
        type: provider?.type ?? "unknown",
        createdAt: row.createdAt.toISOString(),
        lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
      };
    }),
  });
});

/**
 * Entfernt einen verknuepften Anmeldeweg. Nur eigene Identitaeten sind
 * erreichbar, und die letzte bleibt stehen -- ohne diesen Weg waere das Konto
 * ohne Zugang, die Aussperrsicherung wie bei den Rollen aus R5. Verknuepfen
 * und Entfernen stehen deshalb unter derselben Frischeregel wie das
 * Hinzufuegen: ein unbeaufsichtigtes, angemeldetes Geraet soll nicht
 * ausreichen, einen Zugang lautlos zu kappen.
 */
router.delete("/identities/:id", authLimiter, requireAuth, async (req: AuthRequest, res) => {
  const authTime = req.user?.authTime ?? req.user?.iat;
  if (!authTime || Date.now() - authTime * 1000 > LINK_SESSION_FRESHNESS_MS) {
    res.status(403).json({ error: "Bitte melde dich erneut an, bevor du einen Anmeldeweg entfernst.", code: "LINK_SESSION_STALE" });
    return;
  }

  const identityId = req.params["id"] as string;
  const outcome = await db.transaction(async (tx) => {
    // Nutzerzeile sperren: zwei gleichzeitige Entfernungen muessen nacheinander
    // zaehlen, sonst raeumt die zweite die letzte Identitaet weg, die die erste
    // noch gesehen hat -- Konto ohne Zugang.
    await tx.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.id, req.user!.userId)).for("update");
    const [identity] = await tx
      .select({ id: userIdentitiesTable.id, providerKey: userIdentitiesTable.authProvider })
      .from(userIdentitiesTable)
      .where(and(
        eq(userIdentitiesTable.id, identityId),
        eq(userIdentitiesTable.userId, req.user!.userId),
      ))
      .limit(1);
    if (!identity) return "not_found" as const;

    const [{ count }] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(userIdentitiesTable)
      .where(eq(userIdentitiesTable.userId, req.user!.userId));
    if (count <= 1) return "last_identity" as const;

    await tx.delete(userIdentitiesTable).where(eq(userIdentitiesTable.id, identityId));
    // Die Identitaet ist ein Zugangsschluessel: alte Bearer-Tokens und
    // Sitzungen duerfen nach dem Entfernen nicht weiter gelten.
    await tx.update(usersTable)
      .set({ passwordVersion: sql`${usersTable.passwordVersion} + 1`, updatedAt: new Date() })
      .where(eq(usersTable.id, req.user!.userId));
    await tx.update(sessionsTable)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessionsTable.userId, req.user!.userId), isNull(sessionsTable.revokedAt)));
    await logIdentityChangeTx(tx, {
      schoolId: req.user!.schoolId ?? null,
      userId: req.user!.userId,
      providerKey: identity.providerKey,
      action: "unlink",
    });
    return "ok" as const;
  });

  if (outcome === "not_found") {
    res.status(404).json({ error: "Anmeldeweg nicht gefunden." });
    return;
  }
  if (outcome === "last_identity") {
    res.status(409).json({ error: "Der letzte Anmeldeweg kann nicht entfernt werden." });
    return;
  }
  invalidateUserCache(req.user!.userId);
  res.status(204).send();
});

router.post("/link/:provider/start", authLimiter, requireAuth, async (req: AuthRequest, res) => {
  const provider = authProviders.find((p) => p.key === req.params["provider"]);
  if (!provider || provider.type !== "oidc-redirect") {
    res.status(404).json({ error: "Anmeldeweg nicht gefunden." });
    return;
  }

  const authTime = req.user?.authTime ?? req.user?.iat;
  if (!authTime || Date.now() - authTime * 1000 > LINK_SESSION_FRESHNESS_MS) {
    res.status(403).json({ error: "Bitte melde dich erneut an, bevor du einen Anmeldeweg verknuepfst.", code: "LINK_SESSION_STALE" });
    return;
  }

  const returnTo = typeof req.body?.returnTo === "string" ? req.body.returnTo : undefined;
  if (returnTo && !isAllowedLinkReturnUrl(returnTo)) {
    res.status(400).json({ error: "Ruecksprungziel ist nicht zulaessig." });
    return;
  }

  try {
    const linkUserId = req.user!.userId;
    const { token: sessionToken } = await createSession(linkUserId, new Date(), {
      lifetimeMs: LINK_SESSION_FRESHNESS_MS,
      absoluteLifetimeMs: LINK_SESSION_FRESHNESS_MS,
    });
    res.cookie(SESSION_COOKIE, sessionToken, sessionCookieOptions());
    // Im Cloud-Betrieb muss der Ruecksprung wissen, in welcher Schule das
    // Konto liegt (der Link ist an ein Konto gebunden, nicht an eine
    // Schule der Anfrage). Im Selbsthosting faellt der Wert weg.
    const { redirectUrl } = await provider.beginRedirect({
      returnTo,
      linkUserId,
      schoolId: req.user!.schoolId ?? undefined,
    });
    res.json({ redirectUrl });
  } catch (err) {
    logError("OIDC-Verknuepfung konnte nicht gestartet werden", err);
    res.status(503).json({ error: "Anmeldedienst nicht erreichbar. Bitte später erneut versuchen." });
  }
});

/**
 * Startet den Weiterleitungs-Ablauf eines OIDC-Anmeldewegs. Ein unbekannter
 * oder nicht-weiterleitungsbasierter Schluessel liefert 404 -- ohne Hinweis
 * darauf, ob der Schluessel grundsaetzlich existiert oder falsch konfiguriert
 * ist, damit sich daraus kein Rateraum fuer Konfigurationsdetails ergibt.
 */
router.get("/:provider/start", authLimiter, async (req, res) => {
  const provider = authProviders.find((p) => p.key === req.params["provider"]);
  if (!provider || provider.type !== "oidc-redirect") {
    res.status(404).json({ error: "Anmeldeweg nicht gefunden." });
    return;
  }

  try {
    const returnTo = typeof req.query["returnTo"] === "string" ? req.query["returnTo"] : undefined;
    const handoffChallenge = typeof req.query["handoffChallenge"] === "string" ? req.query["handoffChallenge"] : undefined;
    if (returnTo && (!isAllowedNativeReturnUrl(returnTo) || !handoffChallenge || !/^[a-f0-9]{64}$/i.test(handoffChallenge))) {
      res.status(400).json({ error: "Ruecksprungziel ist nicht zulaessig." });
      return;
    }
    // Cloud-Betrieb: die Schule reist im state mit, damit der Ruecksprung
    // weiss, in welchem Mandanten das Konto entsteht. Selbsthosting ignoriert
    // den Wert (schoolIdFromRequest faellt auf die Umgebung zurueck).
    const schoolId = config.multiTenant
      ? (typeof req.query["schoolId"] === "string" ? req.query["schoolId"] : undefined)
      : undefined;
    const { redirectUrl, browserBinding } = await provider.beginRedirect({ returnTo, handoffChallenge, schoolId, bindBrowser: !returnTo });
    if (browserBinding) {
      res.cookie(OIDC_BROWSER_COOKIE, browserBinding, {
        httpOnly: true,
        secure: process.env["NODE_ENV"] === "production" || process.env["COOKIE_SECURE"] === "true",
        sameSite: "lax",
        path: "/api/auth",
        // OIDC state can live for 10 minutes; the join-code handoff then lives
        // for 15 more. Keep the browser binding valid for the full combined window.
        maxAge: 30 * 60 * 1000,
      });
    }
    res.redirect(redirectUrl);
  } catch (err) {
    logError("OIDC-Weiterleitung konnte nicht gestartet werden", err);
    res.status(503).json({ error: "Anmeldedienst nicht erreichbar. Bitte später erneut versuchen." });
  }
});

/**
 * Rueckweg eines OIDC-Anmeldewegs. `completeRedirect` prueft State, Nonce und
 * ID-Token (Signatur, Aussteller, Zielgruppe, Ablauf ueber JWKS); schlaegt das
 * fehl, bricht die Anmeldung ab -- kein Rueckfall auf einen anderen Weg.
 *
 * Kontowiedererkennung laeuft ueber das Tripel (Schule, Anbieter, Subjekt),
 * nie ueber die E-Mail-Adresse: eine fremde Identitaet mit zufaellig gleicher
 * Mailadresse darf sich nicht an ein bestehendes Konto haengen.
 *
 * Am Ende wird eine httpOnly-
 * Sitzungscookie (`createSession`, unveraendert), das der Client anschliessend
 * ueber GET /auth/session gegen Token und Nutzerprojektion eintauscht.
 */
function isAllowedLinkReturnUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.username || url.password || url.search || url.hash) return false;
    if (url.protocol === "paramedic-app:" && url.hostname === "settings" && ["", "/"].includes(url.pathname)) return true;
    if (url.protocol === "exp:" && /^\/(--\/)?settings\/?$/.test(url.pathname)) {
      const host = url.hostname.toLowerCase();
      return host === "localhost" || host === "127.0.0.1" || host.startsWith("10.") || host.startsWith("192.168.") || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || host.endsWith(".exp.direct") || host.endsWith(".exp.host");
    }
    return config.allowedOrigins.includes(url.origin) && url.pathname === "/settings";
  } catch {
    return false;
  }
}

function isAllowedNativeReturnUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol === "paramedic-app:" && url.hostname === "login" && ["", "/"].includes(url.pathname) && !url.username && !url.password && !url.search && !url.hash) {
      return true;
    }
    if (url.protocol !== "exp:" || !/^\/(--\/)?login\/?$/.test(url.pathname) || url.username || url.password || url.search || url.hash) {
      return false;
    }
    const host = url.hostname.toLowerCase();
    const privateHost = host === "localhost" || host === "127.0.0.1" || host.startsWith("10.") || host.startsWith("192.168.") || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
    return privateHost || host.endsWith(".exp.direct") || host.endsWith(".exp.host");
  } catch {
    return false;
  }
}

/**
 * Ein Konto mit derselben Adresse besteht, taugt aber nicht zur Verknuepfung:
 * die Adresse ist dort nie bestaetigt worden. Zwei Konten mit einer Adresse
 * legt die Datenbank nicht an, also endet die Anmeldung hier.
 */
class EmailBelongsToOtherAccount extends Error {}

/** Kennung dieses Falls im Ruecksprung; der Anmeldebildschirm textet ihn aus. */
const EMAIL_CONFLICT_PARAM = "email-konflikt";
const EMAIL_CONFLICT_MESSAGE =
  "Zu dieser E-Mail-Adresse gibt es bereits ein Konto, dessen Adresse nie bestaetigt wurde. Bestaetige sie zuerst ueber den Link in der Registrierungsmail oder wende dich an die Betreuung.";

/**
 * Findet oder legt das Konto fuer eine verifizierte externe Identitaet an.
 *
 * Wiedererkennung zuerst ueber das Tripel (Schule, Anbieter, Subjekt). Greift
 * das nicht, zaehlt die E-Mail-Adresse -- aber nur, wenn beide Seiten sie
 * bestaetigt haben: der Anbieter im Token und das bestehende Konto in
 * email_verified_at. Sonst genuegte ein Konto mit fremder Adresse, um deren
 * naechste Anmeldung ueber einen anderen Weg abzufangen.
 *
 * Derselbe Ablauf dient dem OIDC-Rueckweg und dem nativen Apple-Login; beide
 * liefern eine verifizierte Identitaet, die sich nur im Weg unterscheidet.
 */
async function reconcileAccount(
  providerKey: string,
  subject: string,
  profile: AuthProfile,
  schoolId: string,
): Promise<{ userId: string; role: string; isApproved: boolean; firstName: string; lastName: string; email: string | null }> {
  const kontoSpalten = {
    id: usersTable.id,
    role: usersTable.role,
    isApproved: usersTable.isApproved,
    firstName: usersTable.firstName,
    lastName: usersTable.lastName,
    email: usersTable.email,
    emailVerifiedAt: usersTable.emailVerifiedAt,
  };

  const [existing] = await db
    .select({ identityId: userIdentitiesTable.id, ...kontoSpalten })
    .from(userIdentitiesTable)
    .innerJoin(usersTable, eq(usersTable.id, userIdentitiesTable.userId))
    .where(
      and(
        eq(userIdentitiesTable.schoolId, schoolId),
        eq(userIdentitiesTable.authProvider, providerKey),
        eq(userIdentitiesTable.externalSubject, subject),
      ),
    )
    .limit(1);

  const claimEmail = normaliseEmail(profile.email);
  // Bestandskonten tragen die Adresse teils in der Schreibweise des Anbieters;
  // verglichen wird deshalb kleingeschrieben, geschrieben normalisiert.
  const [sameEmail] = existing || !claimEmail
    ? []
    : await db
        .select(kontoSpalten)
        .from(usersTable)
        .where(and(eq(usersTable.schoolId, schoolId), sql`lower(${usersTable.email}) = ${claimEmail}`))
        .limit(1);

  if (sameEmail && !(profile.emailVerified === true && sameEmail.emailVerifiedAt)) {
    throw new EmailBelongsToOtherAccount(sameEmail.id);
  }

  const account = existing ?? sameEmail;
  const userId = account?.id ?? crypto.randomUUID();

  // Erster Login ohne freigeschalteten Eigentuemer: die Installation ist frisch
  // und der Anmeldende ist der Eigentuemer. Der Web-Installer legt den
  // Eigentuemer zwar selbst an, aber ein manuell aufgesetzter Server ohne
  // Installer-Schritt kommt hierher. Nur ein verifizierter externer Login
  // zaehlt; reconcileAccount laeuft ausschliesslich fuer OIDC und den nativen
  // Apple-Login, nie fuer ein ungeprueftes lokales Konto.
  let role: string;
  let isApproved: boolean;
  let isOwner = false;
  if (account) {
    role = account.role;
    isApproved = account.isApproved;
  } else {
    await ensureTenantRoles(schoolId);
    const [approvedOwner] = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(and(eq(usersTable.schoolId, schoolId), eq(usersTable.isOwner, true), eq(usersTable.isApproved, true)))
      .limit(1);
    if (approvedOwner) {
      role = (await getRoleForUser(profile.groups ?? [], providerKey, schoolId)) ?? DEFAULT_MEMBER_ROLE;
      isApproved = false;
    } else {
      role = BOOTSTRAP_ROLE;
      isApproved = true;
      isOwner = true;
    }
  }

  // Apple liefert den Namen nur beim ersten Login. Vorhandene Profildaten
  // duerfen bei einem spaeteren Ruecksprung nicht durch leere Claims ersetzt
  // werden. Beim Verknuepfen zaehlt der Name des bestehenden Kontos zuerst --
  // der ist unter Umstaenden schon bestaetigt worden.
  let firstName: string;
  let lastName: string;
  if (sameEmail) {
    firstName = sameEmail.firstName || profile.firstName || "";
    lastName = sameEmail.lastName || profile.lastName || "";
  } else {
    // Apple liefert subject als opaque User-ID (random hash). Das taugt nicht
    // als Vorname. Ist kein Name da, bleibt das Feld leer und die App fordert
    // den Nutzer mit dem Name-bestaetigen-Screen zur Eingabe auf.
    const givenName = profile.firstName && profile.firstName.length > 0 ? profile.firstName : undefined;
    const familyName = profile.lastName && profile.lastName.length > 0 ? profile.lastName : undefined;
    firstName = givenName || existing?.firstName || "";
    lastName = familyName || existing?.lastName || "";
  }
  // Unbestaetigte Google-Adressen bleiben leer. Eine bestehende Adresse bleibt
  // erhalten, wenn ein spaeterer Ruecksprung keinen verifizierten Claim liefert:
  // eine ungepruefte Adresse (Apple-Formularrumpf, Angabe der App) fuellt nur
  // ein leeres Feld und erbt nie die Bestaetigung der gespeicherten.
  const claimVerified = Boolean(claimEmail) && profile.emailVerified === true;
  const email = claimVerified ? claimEmail : account?.email ?? claimEmail ?? null;
  const emailVerifiedAt = claimVerified ? new Date() : account?.email ? account.emailVerifiedAt : null;
  const phone = profile.phone;

  await db.transaction(async (tx) => {
    await tx.insert(usersTable).values({
      id: userId,
      authProvider: providerKey,
      externalSubject: subject,
      firstName,
      lastName,
      email,
      emailVerifiedAt,
      phone,
      role,
      isOwner,
      isApproved,
      schoolId,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: usersTable.id,
      set: { firstName, lastName, email, emailVerifiedAt, updatedAt: new Date() },
    });

    if (existing?.identityId) {
      await tx.update(userIdentitiesTable)
        .set({ lastUsedAt: new Date() })
        .where(eq(userIdentitiesTable.id, existing.identityId));
      return;
    }

    await tx.insert(userIdentitiesTable).values({
      // Das verknuepfte Konto hat seine primaere Identitaet schon; die zweite
      // braucht einen eigenen Schluessel.
      id: sameEmail ? `identity-${crypto.randomUUID()}` : `primary-${userId}`,
      userId,
      schoolId,
      authProvider: providerKey,
      externalSubject: subject,
      emailAtLink: email,
      lastUsedAt: new Date(),
    });
    if (sameEmail) {
      await logIdentityChangeTx(tx, { schoolId, userId, providerKey, action: "link" });
    }
  });

  return { userId, role, isApproved, firstName, lastName, email };
}

async function completeOidcCallback(req: import("express").Request, res: import("express").Response): Promise<void> {
  const provider = authProviders.find((p) => p.key === req.params["provider"]);
  if (!provider || provider.type !== "oidc-redirect") {
    res.status(404).json({ error: "Anmeldeweg nicht gefunden." });
    return;
  }

  const query: Record<string, string> = {};
  const callbackValues = req.method === "POST" ? req.body : req.query;
  for (const [key, value] of Object.entries(callbackValues ?? {})) {
    if (typeof value === "string") query[key] = value;
  }

  let authResult: AuthResult;
  try {
    authResult = await provider.completeRedirect(query);
  } catch (err) {
    console.error(`OIDC-Anmeldung abgebrochen (${provider.key}): ${authFailureSummary(err)}`);
    res.status(401).json({ error: "Anmeldung fehlgeschlagen." });
    return;
  }

  const { subject, profile } = authResult;
  // Cloud-Betrieb: die Schule kommt aus dem state des Anmeldewegs; die
  // Route selbst traegt sie nicht. Selbsthosting faellt auf die Umgebung zurueck.
  const schoolId = await resolveSchoolContext(authResult.schoolId);
  if (!schoolId) {
    res.status(400).json({ error: "Schulkontext fehlt." });
    return;
  }

  if (authResult.returnTo && !authResult.handoffChallenge) {
    res.status(400).json({ error: "Native Weiterleitung ist unvollstaendig." });
    return;
  }  try {
    if (authResult.linkUserId) {
      const linkResult = await db.transaction(async (tx) => {
        const linkUserId = authResult.linkUserId!;
        const [target] = await tx
          .select({ id: usersTable.id, isApproved: usersTable.isApproved })
          .from(usersTable)
          .where(eq(usersTable.id, linkUserId))
          .limit(1);
        if (!target || !target.isApproved) return "missing-target" as const;

        const [identity] = await tx
          .select({ id: userIdentitiesTable.id, userId: userIdentitiesTable.userId })
          .from(userIdentitiesTable)
          .where(and(
            eq(userIdentitiesTable.schoolId, schoolId),
            eq(userIdentitiesTable.authProvider, provider.key),
            eq(userIdentitiesTable.externalSubject, subject),
          ))
          .limit(1);
        if (identity && identity.userId !== linkUserId) return "collision" as const;

        if (identity) {
          await tx.update(userIdentitiesTable)
            .set({ lastUsedAt: new Date() })
            .where(eq(userIdentitiesTable.id, identity.id));
          return "success" as const;
        }

        const inserted = await tx.insert(userIdentitiesTable).values({
          id: `identity-${crypto.randomUUID()}`,
          userId: linkUserId,
          schoolId,
          authProvider: provider.key,
          externalSubject: subject,
          emailAtLink: profile.email || null,
          lastUsedAt: new Date(),
        }).onConflictDoNothing().returning({ id: userIdentitiesTable.id });
        if (inserted.length > 0) {
          // Nur der Neu-Eintrag zaehlt: eine bereits verknuepfte Identitaet,
          // die nur lastUsedAt aktualisiert, ist keine Aenderung.
          await logIdentityChangeTx(tx, {
            schoolId,
            userId: linkUserId,
            providerKey: provider.key,
            action: "link",
          });
          return "success" as const;
        }
        return "collision" as const;
      });

      if (linkResult === "missing-target") {
        res.status(401).json({ error: "Verknuepfung ist nicht mehr gueltig." });
        return;
      }
      if (linkResult === "collision") {
        if (authResult.returnTo) {
          const landingUrl = new URL(authResult.returnTo);
          landingUrl.searchParams.set("link", "collision");
          res.redirect(landingUrl.toString());
        } else {
          res.status(409).json({ error: "Dieser Anmeldeweg gehoert bereits zu einem anderen Konto. Wende dich an die Betreuung." });
        }
        return;
      }

      if (authResult.returnTo) {
        const landingUrl = new URL(authResult.returnTo);
        landingUrl.searchParams.set("link", "success");
        res.redirect(landingUrl.toString());
      } else {
        res.json({ ok: true });
      }
      return;
    }    const account = await reconcileAccount(provider.key, subject, profile, schoolId);

    // Schule mit Zugangscode: ein nicht freigeschaltetes Konto wartet
    // auf den Code, nicht auf einen Verwalter — auch ein Konto aus einem
    // abgebrochenen frueheren Versuch. Ein frisches einmaliges Token verweist
    // auf den Schul-Code-Screen, dort wird das Konto erst freigeschaltet. Im
    // nativen Ablauf reist der Handoff als Query-Parameter zurueck in die App.
    if ((await joinCodeRequiredFor(schoolId)) && !account.isApproved) {
      const token = randomBytes(32).toString("base64url");
      joinCodeHandoffs.set(token, {
        userId: account.userId,
        verifierHash: authResult.handoffChallenge,
        browserBindingHash: authResult.returnTo ? undefined : authResult.browserBindingHash,
        expiresAt: Date.now() + JOIN_CODE_TTL_MS,
      });
      if (authResult.returnTo) {
        const landingUrl = new URL(authResult.returnTo);
        landingUrl.searchParams.set("joinCode", "1");
        landingUrl.searchParams.set("handoff", token);
        res.redirect(landingUrl.toString());
        return;
      }
      const landing = new URL("/schul-code?handoff=" + encodeURIComponent(token), config.allowedOrigins[0] ?? "http://localhost");
      res.redirect(landing.toString());
      return;
    }

    if (!account.isApproved) {
      // Web-Flow: kein rohes JSON im Redirect-Rueckweg, sondern der
      // Freischaltungs-Screen der App. Der native Handoff (returnTo) reist
      // als fehler-Parameter zurueck in die App, die den Zustand anzeigt.
      const landing = new URL("/freischaltung-warten?via=oidc", config.allowedOrigins[0] ?? "http://localhost");
      if (authResult.returnTo) {
        const landingUrl = new URL(authResult.returnTo);
        landingUrl.searchParams.set("fehler", "freischaltung");
        res.redirect(landingUrl.toString());
        return;
      }
      res.redirect(landing.toString());
      return;
    }

    const selection = await createAccountSelectionChallenge(account.userId, schoolId);
    if (selection) {
      if (authResult.returnTo) {
        const handoffCode = createNativeSelectionHandoff(selection, authResult.handoffChallenge!);
        const landingUrl = new URL(authResult.returnTo);
        landingUrl.searchParams.set("code", handoffCode);
        res.redirect(landingUrl.toString());
        return;
      }
      if (relaySettings) {
        const handoffCode = createWebSelectionHandoff(selection.selectionToken, authResult.browserBindingHash);
        res.redirect(`${config.allowedOrigins[0]}/api/auth/handoff?code=${handoffCode}`);
        return;
      }
      const handoffCode = createWebSelectionHandoff(selection.selectionToken, authResult.browserBindingHash);
      res.redirect(`${config.allowedOrigins[0]}/api/auth/handoff?code=${handoffCode}`);
      return;
    }

    const { token: sessionToken } = await createSession(account.userId);
    if (authResult.returnTo) {
      const handoffCode = createNativeHandoff(sessionToken, authResult.handoffChallenge!);
      const landingUrl = new URL(authResult.returnTo);
      landingUrl.searchParams.set("code", handoffCode);
      res.redirect(landingUrl.toString());
      return;
    }

    // Always issue web sessions through a first-party, browser-bound handoff.
    const handoffCode = createWebHandoff(sessionToken, authResult.browserBindingHash);
    res.redirect(`${config.allowedOrigins[0]}/api/auth/handoff?code=${handoffCode}`);
  } catch (err) {
    if (err instanceof EmailBelongsToOtherAccount) {
      // Die blockierte Adresse reist mit: Die App bietet an, die
      // Bestaetigungsmail fuer das bestehende Konto erneut anzufordern.
      const konfliktEmail = authResult.profile.email || "";
      if (authResult.returnTo) {
        const landingUrl = new URL(authResult.returnTo);
        landingUrl.searchParams.set("fehler", EMAIL_CONFLICT_PARAM);
        if (konfliktEmail) landingUrl.searchParams.set("email", konfliktEmail);
        res.redirect(landingUrl.toString());
        return;
      }
      const landing = new URL(`/login?fehler=${EMAIL_CONFLICT_PARAM}`, config.allowedOrigins[0] ?? "http://localhost");
      if (konfliktEmail) landing.searchParams.set("email", konfliktEmail);
      res.redirect(landing.toString());
      return;
    }
    logError("OIDC-Anmeldung: Kontoabgleich fehlgeschlagen", err);
    if (authResult.returnTo) {
      const landingUrl = new URL(authResult.returnTo);
      landingUrl.searchParams.set("fehler", "fehlgeschlagen");
      res.redirect(landingUrl.toString());
      return;
    }
    res.status(500).json({ error: "Anmeldung fehlgeschlagen." });
  }
}

router.get("/:provider/callback", authLimiter, completeOidcCallback);
router.post("/:provider/callback", authLimiter, completeOidcCallback);

/**
 * Nativer Apple-Login: Die App fragt zuerst einen Nonce an, reicht ihn an
 * Apple weiter und schickt das zurueckkommende Identity-Token hierher.
 */
router.post("/apple/native/start", authLimiter, (_req, res) => {
  const now = Date.now();
  for (const [nonce, entry] of appleNativeNonces) {
    if (entry.expiresAt <= now) appleNativeNonces.delete(nonce);
  }
  const nonce = randomBytes(24).toString("base64url");
  appleNativeNonces.set(nonce, { expiresAt: now + APPLE_NONCE_TTL_MS });
  res.json({ nonce });
});

router.post("/apple/native/complete", authLimiter, async (req, res) => {
  const identityToken = typeof req.body?.identityToken === "string" ? req.body.identityToken : "";
  const nonce = typeof req.body?.nonce === "string" ? req.body.nonce : "";
  if (!identityToken || identityToken.length > 10_000 || !nonce || nonce.length > 200) {
    res.status(400).json({ error: "Anmeldung fehlgeschlagen." });
    return;
  }

  const entry = appleNativeNonces.get(nonce);
  // Einmalig verbrauchen -- ein zweiter Versuch mit demselben Nonce darf
  // nicht greifen, unabhaengig davon, ob die Verifikation gelingt.
  appleNativeNonces.delete(nonce);
  if (!entry || entry.expiresAt <= Date.now()) {
    res.status(401).json({ error: "Anmeldung fehlgeschlagen." });
    return;
  }

  // Alle OIDC-Anbieter haben verifyNativeToken — der native Apple-Login darf
  // nur an den Apple-Anbieter gehen, nicht an den ersten Redirect-Anbieter.
  const provider = authProviders.find(
    (candidate): candidate is RedirectAuthProvider =>
      candidate.type === "oidc-redirect" && candidate.key === "apple" && Boolean(candidate.verifyNativeToken),
  );
  const verifyNativeToken = provider?.verifyNativeToken;
  if (!provider || !verifyNativeToken) {
    res.status(404).json({ error: "Anmeldeweg nicht gefunden." });
    return;
  }

  const rawFullName = req.body?.fullName;
  const fullName =
    rawFullName && typeof rawFullName === "object"
      ? {
          givenName: typeof rawFullName["givenName"] === "string" ? rawFullName["givenName"] : undefined,
          familyName: typeof rawFullName["familyName"] === "string" ? rawFullName["familyName"] : undefined,
        }
      : undefined;
  const email = typeof req.body?.email === "string" ? req.body.email : undefined;

  let authResult: AuthResult;
  try {
    authResult = await verifyNativeToken({ identityToken, nonce, fullName, email });
  } catch (err) {
    console.error(`Apple-Anmeldung abgebrochen: ${authFailureSummary(err)}`);
    res.status(401).json({ error: "Anmeldung fehlgeschlagen." });
    return;
  }

  try {
    const schoolId = await schoolIdFromRequest(req);
    if (!schoolId) {
      res.status(400).json({ error: "Schulkontext fehlt." });
      return;
    }
    const account = await reconcileAccount(provider.key, authResult.subject, authResult.profile, schoolId);

    // Schule mit Zugangscode: die App wechselt auf den Schul-Code-Screen,
    // der das einmalige Handoff-Token einloest — auch bei einem Konto aus einem
    // abgebrochenen frueheren Versuch.
    if ((await joinCodeRequiredFor(schoolId)) && !account.isApproved) {
      const token = randomBytes(32).toString("base64url");
      joinCodeHandoffs.set(token, { userId: account.userId, expiresAt: Date.now() + JOIN_CODE_TTL_MS });
      res.status(403).json({ error: "Der Schul-Zugangscode fehlt.", code: "JOIN_CODE_REQUIRED", handoff: token });
      return;
    }

    if (!account.isApproved) {
      res.status(403).json({ error: "Dein Account wartet auf Freischaltung durch einen Administrator." });
      return;
    }

    const selection = await createAccountSelectionChallenge(account.userId, schoolId);
    if (selection) {
      res.json(selection);
      return;
    }

    const [user] = await db.select({
      passwordVersion: usersTable.passwordVersion,
      profileConfirmedAt: usersTable.profileConfirmedAt,
      mustChangePassword: usersTable.mustChangePassword,
      passwordHash: usersTable.passwordHash,
    }).from(usersTable).where(eq(usersTable.id, account.userId)).limit(1);
    if (!user) {
      res.status(500).json({ error: "Anmeldung fehlgeschlagen." });
      return;
    }

    const { token: sessionToken, id: sid } = await createSession(account.userId);
    res.cookie(SESSION_COOKIE, sessionToken, sessionCookieOptions());
    const token = jwt.sign({
      userId: account.userId,
      role: account.role,
      passwordVersion: user.passwordVersion,
      authTime: currentAuthTime(),
      sid,
    }, JWT_SECRET, { expiresIn: "2h" });
    res.json({
      token,
      ...(await buildUserResponse({
        id: account.userId,
        firstName: account.firstName,
        lastName: account.lastName,
        email: account.email,
        username: null,
        role: account.role,
        schoolId,
        profileConfirmedAt: user.profileConfirmedAt,
        mustChangePassword: user.mustChangePassword,
        hasPassword: !!user.passwordHash,
      })),
    });
  } catch (err) {
    if (err instanceof EmailBelongsToOtherAccount) {
      res.status(409).json({ error: EMAIL_CONFLICT_MESSAGE, code: "EMAIL_IN_USE", email: authResult.profile.email || undefined });
      return;
    }
    logError("Apple-Anmeldung: Kontoabgleich fehlgeschlagen", err);
    res.status(500).json({ error: "Anmeldung fehlgeschlagen." });
  }
});

/**
 * Loest das Schul-Zugangscode-Handoff ein: Der OIDC- oder Apple-Login hat ein
 * frisches Konto angelegt, das auf die Eintrittskarte der Schule wartet. Mit
 * dem richtigen Code wird es freigeschaltet und bekommt wie bei jedem anderen
 * Login eine Sitzung; ohne oder mit falschem Code bleibt es gesperrt.
 *
 * Das Token ist einmalig und haengt an genau dem Konto, das der Anmeldeweg
 * gerade angelegt hat — es ist nicht uebertragbar und nach Ablauf wertlos.
 */
router.post("/join-code", authLimiter, async (req, res) => {
  const handoff = typeof req.body?.handoff === "string" ? req.body.handoff : "";
  if (!handoff || handoff.length > 200) {
    res.status(400).json({ error: "Der Schul-Zugangscode fehlt." });
    return;
  }

  const entry = joinCodeHandoffs.get(handoff);
  if (!entry || entry.expiresAt <= Date.now()) {
    joinCodeHandoffs.delete(handoff);
    res.status(401).json({ error: "Der Schul-Zugangscode ist abgelaufen. Bitte melde dich erneut an." });
    return;
  }
  if (entry.verifierHash) {
    const verifier = typeof req.body?.verifier === "string" ? req.body.verifier : "";
    const actual = createHash("sha256").update(verifier).digest();
    const expected = Buffer.from(entry.verifierHash, "hex");
    if (!verifier || actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      res.status(401).json({ error: "Der Anmeldevorgang ist abgelaufen. Bitte melde dich erneut an." });
      return;
    }
  }
  if (entry.browserBindingHash) {
    const browserBinding = req.cookies?.[OIDC_BROWSER_COOKIE];
    const actual = createHash("sha256").update(typeof browserBinding === "string" ? browserBinding : "").digest();
    const expected = Buffer.from(entry.browserBindingHash, "hex");
    if (!browserBinding || actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      res.status(401).json({ error: "Bitte setze die Anmeldung im Browser fort, in dem du sie gestartet hast." });
      return;
    }
  }

  // Die Eintrittskarte haengt an der Schule des Kontos, nicht an der Instanz:
  // im Cloud-Betrieb koennen verschiedene Schulen verschiedene Codes haben.
  const [handoffUser] = await db
    .select({ schoolId: usersTable.schoolId })
    .from(usersTable)
    .where(eq(usersTable.id, entry.userId))
    .limit(1);
  if (!handoffUser?.schoolId || !(await joinCodeMatchesFor(handoffUser.schoolId, req.body?.joinCode))) {
    // Falscher Code kostet den Vorgang nicht: Das Handoff bleibt erhalten,
    // damit ein Tippfehler nicht den ganzen Login ruiniert. Der Limiter deckt
    // Versuche ab.
    res.status(403).json({ error: "Der Schul-Zugangscode ist falsch." });
    return;
  }
  joinCodeHandoffs.delete(handoff);
  if (entry.browserBindingHash) res.clearCookie(OIDC_BROWSER_COOKIE, { path: "/api/auth" });

  const [approved] = await db
    .update(usersTable)
    .set({ isApproved: true, updatedAt: new Date() })
    .where(and(eq(usersTable.id, entry.userId), eq(usersTable.isApproved, false)))
    .returning({ id: usersTable.id });
  if (!approved) {
    res.status(401).json({ error: "Der Schul-Zugangscode ist abgelaufen. Bitte melde dich erneut an." });
    return;
  }
  invalidateUserCache(entry.userId);

  const { token: sessionToken, id: sid } = await createSession(entry.userId);
  res.cookie(SESSION_COOKIE, sessionToken, sessionCookieOptions());

  const [user] = await db
    .select({
      id: usersTable.id,
      firstName: usersTable.firstName,
      lastName: usersTable.lastName,
      email: usersTable.email,
      username: usersTable.username,
      role: usersTable.role,
      schoolId: usersTable.schoolId,
      profileConfirmedAt: usersTable.profileConfirmedAt,
      mustChangePassword: usersTable.mustChangePassword,
      passwordVersion: usersTable.passwordVersion,
      passwordHash: usersTable.passwordHash,
    })
    .from(usersTable)
    .where(eq(usersTable.id, entry.userId))
    .limit(1);
  if (!user) {
    res.status(500).json({ error: "Anmeldung fehlgeschlagen." });
    return;
  }

  const role = user.role;
  const token = jwt.sign({
    userId: user.id,
    role,
    passwordVersion: user.passwordVersion,
    authTime: currentAuthTime(),
    sid,
  }, JWT_SECRET, { expiresIn: "2h" });
  res.json({
    token,
    ...(await buildUserResponse({
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      username: user.username,
      role,
      schoolId: user.schoolId,
      profileConfirmedAt: user.profileConfirmedAt,
      mustChangePassword: user.mustChangePassword,
      hasPassword: !!user.passwordHash,
    })),
  });
});


export default router;
