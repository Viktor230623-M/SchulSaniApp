import type {
  ActivityLog,
  ChatGroupItem,
  ChatContact,
  ChatReadReceipt,
  ChatHistoryPage,
  ChatMemberCandidate,
  ChatMessageItem,
  LegacyChatMessage,
  ActivitySummary,
  DutyStatus,
  IncidentReport,
  LOARequest,
  Mission,
  MissionActivityLog,
  MissionCompletion,
  MissionPriority,
  NewsItem,
  NotificationItem,
  ReportAddendum,
  RoleInfo,
  RosterCandidate,
  Shift,
  User,
  PermissionDef,
} from "@/models";
import * as keyManager from "./crypto/keyManager";
import { ChatHistoryApiError, isUnreadableChatMessageError } from "./chatHistoryErrors.mjs";
import { describeChatRequestFailure, describeChatSendFailure } from "./chatValidationErrors.mjs";
import { buildChatSendPayload } from "./chatSendRequest.mjs";
import * as secureStore from "./crypto/secureStore";
import { rewrapPrivateKey, WrongEncryptionSecretError } from "./crypto/rewrapPrivateKey";
import { createPasswordChangePayload } from "./crypto/passwordChangePayload";
import { parseDekWrapResponse, type DekWrap } from "./crypto/dekResponse";
import { parseCryptoKeyStatusResponse, resolveCryptoLockedState } from "./crypto/cryptoKeyResponse";
import { clearIncidentDraftsForUser } from "./incidentDraftStore";
import { fromBase64, toBase64 } from "./crypto/encoding";
import { loadSodium } from "./crypto/sodium";
import { APP_ORIGIN } from "@/constants/routes";
import { parseSessionRestoreResponse } from "./sessionRestoreResponse";
import {
  isV2Content,
  normalizeReportContent,
  type AddendumKind,
  type ReportContentV2,
  type SectionKey,
} from "@workspace/domain";

const API_BASE = `${APP_ORIGIN}/api`;

/** Anmeldeweg dieser Installation, wie ihn GET /auth/providers liefert. */
export interface AppStatus {
  minVersion: { ios: string; android: string };
  killSwitch: boolean;
  maintenance: boolean;
  checkedAt: string;
}

export interface AuthProviderInfo {
  key: string;
  displayName: string;
  type: "local" | "oidc-redirect";
}

/** Antwort von GET /auth/providers: Wege plus Flag, ob ein Schul-Code noetig ist. */
export interface AuthProvidersResult {
  providers: AuthProviderInfo[];
  joinCodeRequired: boolean;
}

/** Schule im Cloud-Betrieb, wie sie GET /auth/schools liefert. */
export interface PublicSchool {
  id: string;
  name: string;
  joinCodeRequired: boolean;
}

export interface SchoolsResult {
  multiTenant: boolean;
  schools: PublicSchool[];
}

export interface AuthIdentityInfo {
  id: string;
  providerKey: string;
  displayName: string;
  type: AuthProviderInfo["type"] | "unknown";
  createdAt: string;
  lastUsedAt: string | null;
}

export type PrivacyRequestType = "access" | "rectification" | "erasure" | "restriction" | "portability" | "objection";
export type PrivacyRequestStatus = "pending" | "in_review" | "fulfilled" | "rejected";

export interface PrivacyRequest {
  id: string;
  schoolId: string;
  requesterId: string;
  requesterEmail: string | null;
  requestType: PrivacyRequestType;
  subjectName: string;
  subjectRelation: string | null;
  status: PrivacyRequestStatus;
  handledBy: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

let authToken: string | null = null;

export interface AccountSelectionChoice { id: string; firstName: string | null; lastName: string | null; role: string }
export interface AccountSelectionChallenge { requiresAccountSelection: true; selectionToken?: string; accounts: AccountSelectionChoice[] }
export interface AccountGroupCandidate { id: string; firstName: string | null; lastName: string | null; role: string }
let pendingAccountSelection: AccountSelectionChallenge | null = null;

export function setPendingAccountSelection(challenge: AccountSelectionChallenge | null): void {
  pendingAccountSelection = challenge;
}

export function getPendingAccountSelection(): AccountSelectionChallenge | null {
  return pendingAccountSelection;
}

export function setAuthToken(token: string | null) {
  authToken = token;
}

/** Die Sitzung ist da, aber der Entschluesselungs-Key fehlt noch (Reload, OIDC). */
export class UnlockRequiredError extends Error {
  constructor() {
    super("Verschluesselung ist gesperrt");
    this.name = "UnlockRequiredError";
  }
}

// --- Ende-zu-Ende-Verschluesselung -----------------------------------------
// Der Server sieht nur Chiffrat. Der schulweite Datenschluessel (DEK) wird
// hier mit dem eigenen privaten Schluessel geoeffnet und pro Version gecacht;
// die Inhalte werden lokal ver-/entschluesselt (secretbox).

let dekCache = new Map<number, Uint8Array>();
let chatKeyCache = new Map<string, { keyVersion: number; key: Uint8Array }>();

export function clearChatKeyCache(): void {
  chatKeyCache = new Map();
}

async function getChatKey(groupId: string, keyVersion: number): Promise<Uint8Array> {
  const cached = chatKeyCache.get(`${groupId}:${keyVersion}`);
  if (cached) return cached.key;
  const keypair = keyManager.getKeypair();
  if (!keypair) throw new UnlockRequiredError();
  const response = await apiFetch(`${API_BASE}/chat/groups/${encodeURIComponent(groupId)}/key?keyVersion=${keyVersion}`, { headers: headers() });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || typeof data.wrappedKey !== "string" || data.keyVersion !== keyVersion) {
    throw new Error(data.error ?? "Chat-Schluessel ist nicht verfuegbar.");
  }
  const key = await keyManager.unwrapDek(data.wrappedKey, keypair);
  if (key.byteLength !== 32) throw new Error("Chat-Schluessel ist ungueltig.");
  chatKeyCache.set(`${groupId}:${keyVersion}`, { keyVersion, key });
  return key;
}

async function newChatKey(): Promise<Uint8Array> {
  const sodium = await loadSodium();
  return sodium.randombytes_buf(32);
}

async function wrapChatKeyForMembers(key: Uint8Array, memberIds: string[]) {
  const publicKeys = await ApiService.listSchoolPublicKeys();
  const wraps: { userId: string; wrappedKey: string }[] = [];
  for (const userId of memberIds) {
    const recipient = publicKeys.find((entry) => entry.userId === userId);
    if (!recipient) throw new Error("Ein Gruppenmitglied hat noch keinen Verschluesselungsschluessel.");
    await keyManager.assertPublicKeyPinned(userId, recipient.publicKey);
    wraps.push({ userId, wrappedKey: await keyManager.wrapFor(key, recipient.publicKey) });
  }
  return wraps;
}

export function clearDekCache(): void {
  dekCache = new Map();
}

async function setStoreCryptoLocked(locked: boolean): Promise<void> {
  const { useAppStore } = await import("@/store/useAppStore");
  useAppStore.getState().setCryptoLocked(locked);
}

async function currentUserId(): Promise<string> {
  const { useAppStore } = await import("@/store/useAppStore");
  const userId = useAppStore.getState().user?.id;
  if (!userId) throw new Error("Anmeldung erforderlich.");
  return userId;
}

/**
 * Gleicht den Entsperr-Zustand mit dem Server ab. Die App verlangt die
 * Entsperrung, sobald der KEK dieser Sitzung fehlt -- auch wenn noch gar kein
 * Schluesselpaar existiert (frisches OIDC-Konto): Dann zeigt der Entsperr-Screen
 * den Einrichtungsmodus und erzeugt das Paar. Nur eine brauchbare Serverantwort
 * entscheidet; bei Netzfehler bleibt der Zustand unveraendert, statt den Nutzer
 * faelschlich zu sperren.
 */
export async function syncCryptoLockState(userId?: string): Promise<void> {
  let locked = true;
  try {
    const resp = await apiFetch(`${API_BASE}/crypto/key`, { headers: headers() });
    locked = await resolveCryptoLockedState(resp, () => keyManager.isUnlocked());
  } catch {
    // An existing device key can still restore from cached encrypted material.
  }
  if (locked && userId) {
    try {
      if (await ensureCryptoUnlockedWithDeviceKey(userId)) return;
    } catch {
      // Keep the recovery route available when native crypto or storage fails.
    }
  }
  await setStoreCryptoLocked(locked);
}

async function myDekWraps(): Promise<DekWrap[]> {
  const resp = await apiFetch(`${API_BASE}/crypto/dek`, { headers: headers() });
  return (await parseDekWrapResponse(resp)).wraps;
}

async function getDek(version?: number): Promise<{ dek: Uint8Array; dekVersion: number }> {
  const kp = keyManager.getKeypair();
  if (!kp) throw new UnlockRequiredError();
  const wraps = await myDekWraps();
  const wrap = version ? wraps.find((w) => w.dekVersion === version) : wraps[0];
  if (!wrap) {
    throw new Error("Kein Datenschluessel fuer dieses Konto. Ein Verwalter muss dir den Zugriff freigeben.");
  }
  const cached = dekCache.get(wrap.dekVersion);
  if (cached) return { dek: cached, dekVersion: wrap.dekVersion };
  const dek = await keyManager.unwrapDek(wrap.wrappedDek, kp);
  dekCache.set(wrap.dekVersion, dek);
  return { dek, dekVersion: wrap.dekVersion };
}

type EncryptedReportRow = Record<string, unknown> & {
  contentEncrypted?: string | null;
  contentKeyVersion?: number | null;
  responderIdsJson?: unknown;
  missionTitle?: string | null;
  addenda?: unknown;
};

/** Nachtrag, wie ihn der Server fuehrt: eigene Zeile, Inhalt nur als Chiffrat. */
interface EncryptedAddendumRow {
  id: string;
  reportId: string;
  authorId: string;
  contentEncrypted: string;
  contentKeyVersion: number | null;
  createdAt: string;
}

/**
 * Loest die einzeln verschluesselten Nachtragszeilen auf. Autor und Zeitpunkt
 * stammen aus der Serverzeile, nicht aus dem Chiffrat -- nur sie sind vom
 * Server gesetzt und damit belastbar.
 */
async function decryptAddenda(rows: EncryptedAddendumRow[], strict: boolean): Promise<ReportAddendum[]> {
  const out: ReportAddendum[] = [];
  for (const row of rows) {
    try {
      const { dek } = await getDek(row.contentKeyVersion ?? undefined);
      const inhalt = (await keyManager.decryptJson(row.contentEncrypted, dek)) as Partial<ReportAddendum>;
      out.push({
        authorId: row.authorId,
        authorName: inhalt.authorName ?? "?",
        text: inhalt.text ?? "",
        createdAt: row.createdAt,
        kind: inhalt.kind === "correction" ? "correction" : "addendum",
        ...(inhalt.section ? { section: inhalt.section } : {}),
      });
    } catch (err) {
      // Ein unlesbarer Nachtrag darf das Protokoll nicht mitreissen; im Export
      // muss er dagegen auffallen, statt still zu fehlen.
      if (strict || err instanceof UnlockRequiredError) throw err;
      console.warn("[protokoll] Nachtrag nicht entschluesselbar:", row.id);
    }
  }
  return out;
}

/**
 * Loest den Chiffrat-Teil eines Protokolls auf und mischt ihn in das Objekt.
 * Im strikten Modus (Export) schlaegt eine nicht entschluesselbare Zeile fehl,
 * statt still nur Metadaten zu liefern -- sonst koennte ein Export mit leerem
 * PDF bestaetigt und die Protokolle geloescht werden.
 */
async function decryptReport<T extends EncryptedReportRow>(row: T, strict = false): Promise<T> {
  // Die Chiffrat-Zeilen der Nachtraege gehoeren nicht ins Modell: sie werden
  // hier aufgeloest und ersetzen das Feld durch die lesbaren Nachtraege.
  const nachtragszeilen = Array.isArray(row.addenda) ? (row.addenda as EncryptedAddendumRow[]) : [];
  const meta = {
    ...row,
    addenda: undefined,
    responderIds: Array.isArray(row.responderIdsJson) ? row.responderIdsJson : [],
  } as T;
  if (!row.contentEncrypted && nachtragszeilen.length === 0) return meta;
  try {
    const { dek } = await getDek(row.contentKeyVersion ?? undefined);
    const fields = row.contentEncrypted ? await keyManager.decryptJson(row.contentEncrypted, dek) : {};
    // V2 liegt als ein Objekt vor; V1 (flache Felder) wird nur im Speicher
    // umgewandelt, das Chiffrat bleibt unveraendert.
    const incidentAt = typeof row["incidentAt"] === "string" ? (row["incidentAt"] as string) : null;
    const content = normalizeReportContent(fields, { incidentAt });
    if (!content.incident.location && typeof row["location"] === "string") content.incident.location = row["location"] as string;
    const voll = (isV2Content(fields)
      ? { ...meta, content }
      : { ...meta, ...(fields as object), content }) as T & { addenda?: ReportAddendum[] | null };
    // Bestandsprotokolle tragen ihre Nachtraege noch im Inhalt; die eigenen
    // Zeilen kommen chronologisch dahinter.
    const bestand = Array.isArray(voll.addenda) ? voll.addenda : [];
    const eigenstaendig = await decryptAddenda(nachtragszeilen, strict);
    if (bestand.length > 0 || eigenstaendig.length > 0) voll.addenda = [...bestand, ...eigenstaendig];
    return voll;
  } catch (err) {
    if (err instanceof UnlockRequiredError) throw err;
    if (strict) throw new Error("Bericht konnte nicht entschluesselt werden.");
    // Ohne DEK-Zugriff nur Metadaten; die Protokoll-Liste bleibt bedienbar.
    return meta;
  }
}

/** Verschluesselt einen einzelnen Nachtrag; Autor und Zeit setzt der Server. */
async function encryptAddendumPayload(inhalt: { kind: AddendumKind; section?: SectionKey; authorName: string; text: string }): Promise<{
  contentEncrypted: string;
  contentKeyVersion: number;
}> {
  const { dek, dekVersion } = await getDek();
  return { contentEncrypted: await keyManager.encryptJson(inhalt, dek), contentKeyVersion: dekVersion };
}

/** Fehler mit Zusatzdaten, etwa dem Handoff des Schul-Zugangscode-Vorgangs. */
export class AuthError extends Error {
  readonly handoff?: string;
  readonly email?: string;
  constructor(message: string, handoff?: string, email?: string) {
    super(message);
    this.name = "AuthError";
    this.handoff = handoff;
    this.email = email;
  }
}

// Standard-Timeout fuer alle API-Aufrufe. Ohne Zeitlimit bleibt eine
// haengende Anfrage (Treppenhaus, Funkloch) ein endloser Lade-Spinner.
const FETCH_TIMEOUT_MS = 15_000;

export async function fetchWithTimeout(url: string, init?: RequestInit, timeoutMs = FETCH_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  // Uebernommenes Signal (z. B. Restore-Session) muss trotzdem den eigenen
  // Abbruch ausloesen — AbortSignal.any gibt es in Hermes nicht sicher.
  const fremdes = init?.signal;
  const onAbort = () => controller.abort();
  fremdes?.addEventListener("abort", onAbort);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    fremdes?.removeEventListener("abort", onAbort);
    clearTimeout(timeout);
  }
}

async function apiFetch(url: string, init?: RequestInit): Promise<Response> {
  // App und API liegen beide unter EXPO_PUBLIC_DOMAIN, weshalb fetch das Cookie
  // schon im Standardmodus "same-origin" mitschickt. Explizit gesetzt, damit ein
  // spaeterer Umzug der API auf eine andere Domain nicht still die Sitzung bricht.
  // cache: no-store, damit der Browser nie eine 304-Antwort ohne Body liefert,
  // die resp.json() nicht mehr lesen kann.
  const resp = await fetchWithTimeout(url, { ...init, credentials: "include", cache: "no-store" });
  if (resp.status === 401) {
    const { useAppStore } = await import("@/store/useAppStore");
    useAppStore.getState().logout();
  }
  return resp;
}

function headers() {
  return {
    "Content-Type": "application/json",
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
  };
}

interface AuthParams {
  saltLogin: string;
  saltEnc: string;
  hasKeypair: boolean;
}

async function fetchAuthParams(providerKey: string, username: string, schoolId?: string): Promise<AuthParams> {
  const params = new URLSearchParams({ providerKey, username });
  if (schoolId) params.set("schoolId", schoolId);
  const url = `${API_BASE}/auth/params?${params}`;
  const resp = await fetchWithTimeout(url, { cache: "no-store" });
  if (!resp.ok) throw new Error("Anmeldewege konnten nicht geladen werden");
  return resp.json();
}

async function fetchAuthParamsForCurrentUser(): Promise<string | null> {
  const { useAppStore } = await import("@/store/useAppStore");
  const user = useAppStore.getState().user;
  const identity = user?.email || user?.id || "";
  if (!identity) return null;
  const params = await fetchAuthParams("local", identity, user?.schoolId ?? undefined);
  return params.saltLogin;
}

/**
 * Entsperrt die lokale Verschluesselung mit Passwort oder Entsperr-Code.
 * Beim allerersten Login (kein Schluesselpaar vorhanden) wird eines erzeugt,
 * der private Schluessel mit dem abgeleiteten KEK verschluesselt und auf dem
 * Server hinterlegt. Der KEK bleibt im Speicher dieser Sitzung.
 */
export async function ensureCryptoUnlocked(secret: string): Promise<void> {
  const userId = await currentUserId();
  // Nur ein Netzfehler darf die Keychain-Ablage einspringen lassen. Ein
  // HTTP-Fehler (401) hat schon das Logout ausgeloest und ist kein Fall fuer
  // den Offline-Pfad. Die Ablage ist ein Notpfad: Wurde das Schluesselpaar
  // auf einem anderen Geraet neu registriert, passt sie nicht mehr und das
  // Entpacken der DEKs scheitert spaeter -- nie still, sondern mit Fehler.
  let resp: Response | null = null;
  let data: Record<string, unknown>;
  let fromKeychain = false;
  try {
    resp = await apiFetch(`${API_BASE}/crypto/key`, { headers: headers() });
    data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  } catch {
    const cached = await secureStore.readKeyMaterial(userId);
    if (!cached) throw new Error("Schluesselmaterial ist offline nicht verfuegbar.");
    data = { hasKeypair: true, ...cached };
    fromKeychain = true;
  }

  // Ohne bestaetigte Serverantwort nie ein neues Schluesselpaar erzeugen:
  // Eine Fehlerantwort (500, kaputtes JSON) wuerde sonst als "noch kein
  // Keypair" gelesen und ein frisches Paar ueber bestehendes Schluessel-
  // material legen -- die alten DEK-Umschlaege waeren unbrauchbar.
  if (!fromKeychain && !resp!.ok) {
    throw new Error("Verschluesselung konnte nicht geladen werden.");
  }

  if (data.hasKeypair) {
    if (
      typeof data.saltEnc !== "string" ||
      typeof data.encryptedPrivateKey !== "string" ||
      typeof data.publicKey !== "string"
    ) {
      throw new Error("Schluesselmaterial ist unvollstaendig.");
    }
    const kek = await keyManager.deriveKey(secret, data.saltEnc);
    let privateKey: Uint8Array;
    try {
      privateKey = await keyManager.decryptWithKey(data.encryptedPrivateKey, kek);
    } catch (cause) {
      if (cause instanceof keyManager.CryptoAuthenticationError) throw new WrongEncryptionSecretError();
      throw cause;
    }
    keyManager.setCryptoSession({
      kek,
      keypair: { publicKey: fromBase64(data.publicKey), privateKey },
      saltEnc: data.saltEnc,
    });
    if (!fromKeychain) {
      await secureStore.writeKeyMaterial(userId, {
        publicKey: data.publicKey,
        encryptedPrivateKey: data.encryptedPrivateKey,
        saltEnc: data.saltEnc,
      });
    }
    await secureStore.writeDeviceUnlockKey(userId, toBase64(kek)).catch(() => {});
    await setStoreCryptoLocked(false);
    return;
  }

  // Nur wenn der Server explizit "kein Keypair" sagt, wird eines erzeugt.
  // Jede andere Antwort (leer, unbekannt) ist ein Vertragsfehler und darf
  // kein bestehendes Schluesselmaterial ueberschreiben.
  if (data.hasKeypair !== false) {
    throw new Error("Schluesselmaterial ist unvollstaendig.");
  }

  // Erst-Login: Schluesselpaar erzeugen und Chiffrat auf dem Server ablegen.
  const saltEnc = await keyManager.generateSalt();
  const kek = await keyManager.deriveKey(secret, saltEnc);
  const kp = await keyManager.generateKeypair();
  const encryptedPrivateKey = await keyManager.encryptWithKey(kp.privateKey, kek);
  const registerResp = await apiFetch(`${API_BASE}/crypto/key`, {
    method: "PUT",
    headers: headers(),
    body: JSON.stringify({
      publicKey: toBase64(kp.publicKey),
      encryptedPrivateKey,
      saltEnc,
    }),
  });
  if (!registerResp.ok) {
    const error = await registerResp.json().catch(() => ({}));
    throw new Error(error.error ?? "Schluesselmaterial konnte nicht gespeichert werden.");
  }
  keyManager.setCryptoSession({ kek, keypair: kp, saltEnc });
  await secureStore.writeKeyMaterial(userId, { publicKey: toBase64(kp.publicKey), encryptedPrivateKey, saltEnc });
  await secureStore.writeDeviceUnlockKey(userId, toBase64(kek)).catch(() => {});
  clearDekCache();
  await setStoreCryptoLocked(false);
}

/** Restores a verified encryption session from this device's Keychain. */
export async function ensureCryptoUnlockedWithDeviceKey(accountUserId?: string): Promise<boolean> {
  const userId = accountUserId ?? await currentUserId();
  const savedKey = await secureStore.readDeviceUnlockKey(userId);
  if (!savedKey) return false;

  let response: Response | null = null;
  let data: Record<string, unknown>;
  try {
    response = await apiFetch(`${API_BASE}/crypto/key`, { headers: headers() });
    data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  } catch {
    const cached = await secureStore.readKeyMaterial(userId);
    if (!cached) throw new Error("Schluesselmaterial ist offline nicht verfuegbar.");
    data = { hasKeypair: true, ...cached };
  }
  if (response && !response.ok) throw new Error("Verschluesselung konnte nicht geladen werden.");
  if (data.hasKeypair !== true || typeof data.saltEnc !== "string" ||
      typeof data.encryptedPrivateKey !== "string" || typeof data.publicKey !== "string") {
    return false;
  }

  let kek: Uint8Array;
  try {
    kek = fromBase64(savedKey);
    if (kek.length !== keyManager.KEY_LENGTH) throw new Error("Invalid device key length");
  } catch {
    await secureStore.clearDeviceUnlockKey(userId);
    return false;
  }

  let privateKey: Uint8Array;
  try {
    privateKey = await keyManager.decryptWithKey(data.encryptedPrivateKey, kek);
  } catch (cause) {
    if (!(cause instanceof keyManager.CryptoAuthenticationError)) throw cause;
    await secureStore.clearDeviceUnlockKey(userId);
    return false;
  }

  keyManager.setCryptoSession({
    kek,
    keypair: { publicKey: fromBase64(data.publicKey), privateKey },
    saltEnc: data.saltEnc,
  });
  if (response) {
    await secureStore.writeKeyMaterial(userId, {
      publicKey: data.publicKey,
      encryptedPrivateKey: data.encryptedPrivateKey,
      saltEnc: data.saltEnc,
    });
  }
  await setStoreCryptoLocked(false);
  return true;
}

/** Rewraps this account's existing private key with its separately chosen encryption secret. */
export async function changeCryptoSecret(currentSecret: string, newSecret: string): Promise<void> {
  const userId = await currentUserId();
  const response = await apiFetch(`${API_BASE}/crypto/key`, { headers: headers() });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok || data.hasKeypair !== true || typeof data.publicKey !== "string" ||
      typeof data.encryptedPrivateKey !== "string" || typeof data.saltEnc !== "string" ||
      typeof data.keyVersion !== "number") {
    throw new Error("Schlüsselmaterial ist unvollständig.");
  }

  const rewrapped = await rewrapPrivateKey(data.encryptedPrivateKey, data.saltEnc, currentSecret, newSecret, keyManager);
  const { saltEnc, kek, privateKey, encryptedPrivateKey } = rewrapped;
  const update = await apiFetch(`${API_BASE}/crypto/key/rewrap`, {
    method: "PUT",
    headers: headers(),
    body: JSON.stringify({ expectedKeyVersion: data.keyVersion, encryptedPrivateKey, saltEnc }),
  });
  const updateData = await update.json().catch(() => ({}));
  if (!update.ok) throw new Error(updateData.error ?? "Verschlüsselungsgeheimnis konnte nicht geändert werden.");

  keyManager.setCryptoSession({ kek, keypair: { publicKey: fromBase64(data.publicKey), privateKey }, saltEnc });
  await secureStore.clearBiometricUnlockKey(userId);
  await secureStore.writeKeyMaterial(userId, { publicKey: data.publicKey, encryptedPrivateKey, saltEnc });
  await secureStore.writeDeviceUnlockKey(userId, toBase64(kek)).catch(() => {});
  clearDekCache();
  clearChatKeyCache();
  await setStoreCryptoLocked(false);
}

/** Unlocks the current account with its device-bound, biometric protected KEK. */
export async function ensureCryptoUnlockedWithBiometrics(prompt?: string): Promise<boolean> {
  const { useAppStore } = await import("@/store/useAppStore");
  const userId = useAppStore.getState().user?.id;
  if (!userId) return false;
  const encodedKek = await secureStore.readBiometricUnlockKey(userId, prompt);
  if (!encodedKek) return false;

  const resp = await apiFetch(`${API_BASE}/crypto/key`, { headers: headers() });
  if (!resp.ok) throw new Error("Verschluesselung konnte nicht geladen werden.");
  const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  if (
    data.hasKeypair !== true ||
    typeof data.saltEnc !== "string" ||
    typeof data.encryptedPrivateKey !== "string" ||
    typeof data.publicKey !== "string"
  ) {
    throw new Error("Schluesselmaterial ist unvollstaendig.");
  }

  const kek = fromBase64(encodedKek);
  let privateKey: Uint8Array;
  try {
    privateKey = await keyManager.decryptWithKey(data.encryptedPrivateKey, kek);
  } catch {
    // A password change or key rotation invalidates the old local biometric key.
    await secureStore.clearBiometricUnlockKey(userId);
    throw new Error("Biometrischer Schluessel ist veraltet. Bitte mit deinem Passwort entsperren.");
  }

  keyManager.setCryptoSession({
    kek,
    keypair: { publicKey: fromBase64(data.publicKey), privateKey },
    saltEnc: data.saltEnc,
  });
  await secureStore.writeKeyMaterial(userId, {
    publicKey: data.publicKey,
    encryptedPrivateKey: data.encryptedPrivateKey,
    saltEnc: data.saltEnc,
  });
  await secureStore.writeDeviceUnlockKey(userId, encodedKek).catch(() => {});
  await setStoreCryptoLocked(false);
  return true;
}

const ApiService = {
  /**
   * Holt aus dem httpOnly-Sitzungscookie ein frisches Bearer-Token.
   *
   * Bewusst `fetch` statt `apiFetch`: Letzteres loest bei 401 ein `logout()` aus.
   * Beim Start ist ein 401 aber der Normalfall (niemand angemeldet) und darf
   * keinen Abmeldevorgang anstossen.
   */
  async restoreSession(): Promise<{ user: User; token: string } | null> {
    // Zeitlimit von 8 Sekunden: nicht gegen ein langsames Netz, sondern gegen
    // einen Aufruf, der weder antwortet noch scheitert. Ohne Limit bleibt
    // authStatus in _layout.tsx auf "loading" haengen und die App dauerhaft weiss.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    try {
      const resp = await fetchWithTimeout(`${API_BASE}/auth/session`, {
        method: "GET",
        credentials: "include",
        cache: "no-store",
        signal: controller.signal,
      }, 10_000);
      const data = await parseSessionRestoreResponse(resp);
      if (!data) return null;
      setAuthToken(data.token);
      const user: User = { ...data.user, permissions: data.permissions } as User;
      // Sitzung da, aber der Entschluesselungs-Key fehlt noch (Reload).
      await syncCryptoLockState(user.id);
      return { user, token: data.token };
    } catch {
      // Netzwerkfehler, Serverfehler, ungültige Antworten und Zeitlimit sind
      // vorübergehend: Der Root-Layout zeigt einen Retry statt des Login-Screens.
      throw new Error("Sitzung konnte nicht wiederhergestellt werden.");
    } finally {
      clearTimeout(timeout);
    }
  },

  /**
   * Lokale Anmeldung: Das Passwort verlaesst das Geraet nie. Aus ihm werden
   * lokal zwei unabhaengige Argon2id-Keys abgeleitet (Login-Proof an den
   * Server, Verschuesselungs-Key auf dem Geraet), danach wird das eigene
   * Schluesselpaar entsperrt bzw. beim ersten Login eingerichtet.
   */
  async loginLocal(providerKey: string, username: string, password: string, schoolId?: string): Promise<{ user: User; token: string } | AccountSelectionChallenge> {
    const params = await fetchAuthParams(providerKey, username, schoolId);
    const proof = await keyManager.deriveKey(password, params.saltLogin);
    const resp = await fetchWithTimeout(`${API_BASE}/auth/login`, {
      method: "POST",
      headers: headers(),
      credentials: "include",
      body: JSON.stringify({ providerKey, username, proof: toBase64(proof), ...(schoolId ? { schoolId } : {}) }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Anmeldung fehlgeschlagen");
    if (data.requiresAccountSelection === true && Array.isArray(data.accounts) && typeof data.selectionToken === "string") {
      const challenge = data as AccountSelectionChallenge;
      pendingAccountSelection = challenge;
      return challenge;
    }
    if (typeof data.token !== "string") throw new Error("Anmeldung fehlgeschlagen");
    setAuthToken(data.token);
    await syncCryptoLockState(data.user.id);
    return { user: { ...data.user, permissions: data.permissions ?? [] }, token: data.token };
  },

  async registerLocalAccount(input: { email: string; password: string; username?: string; firstName?: string; lastName?: string; joinCode?: string; schoolId?: string }): Promise<string> {
    // Salt und Proof entstehen lokal; der Server bekommt nur den Proof.
    const saltLogin = await keyManager.generateSalt();
    const proof = await keyManager.deriveKey(input.password, saltLogin);
    const { password: _password, ...rest } = input;
    const resp = await fetchWithTimeout(`${API_BASE}/auth/local/register`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ ...rest, proof: toBase64(proof), loginSalt: saltLogin }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Registrierung fehlgeschlagen");
    return data.message ?? "";
  },

  async verifyLocalEmail(token: string): Promise<{ message: string; isApproved: boolean }> {
    const resp = await fetchWithTimeout(`${API_BASE}/auth/local/verify`, { method: "POST", headers: headers(), body: JSON.stringify({ token }) });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Bestätigungslink ist ungültig oder abgelaufen");
    return { message: data.message ?? "", isApproved: data.isApproved === true };
  },

  async resendLocalVerification(email: string, schoolId?: string): Promise<string> {
    const resp = await fetchWithTimeout(`${API_BASE}/auth/local/verify/resend`, { method: "POST", headers: headers(), body: JSON.stringify({ email, ...(schoolId ? { schoolId } : {}) }) });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Bestätigungs-Mail konnte nicht angefordert werden");
    return data.message ?? "";
  },

  async requestPasswordReset(email: string, schoolId?: string): Promise<string> {
    const resp = await fetchWithTimeout(`${API_BASE}/auth/local/password/forgot`, { method: "POST", headers: headers(), body: JSON.stringify({ email, ...(schoolId ? { schoolId } : {}) }) });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Passwort-Reset konnte nicht angefordert werden");
    return data.message ?? "";
  },

  async resetLocalPassword(token: string, password: string): Promise<void> {
    const saltLogin = await keyManager.generateSalt();
    const proof = await keyManager.deriveKey(password, saltLogin);
    const resp = await fetchWithTimeout(`${API_BASE}/auth/local/password/reset`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ token, proof: toBase64(proof), loginSalt: saltLogin }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Passwort konnte nicht zurückgesetzt werden");
  },

async changePassword(currentPassword: string, newPassword: string): Promise<string> {
    // Auch hier verlassen nur abgeleitete Werte das Geraet. Der private
    // Schluessel wird mit dem neuen KEK neu verschluesselt; der oeffentliche
    // Schluessel bleibt unveraendert.
    const loginSalt = await fetchAuthParamsForCurrentUser();
    if (!loginSalt) throw new Error("Aktuelles Passwort kann nicht geprueft werden.");
    const currentProof = await keyManager.deriveKey(currentPassword, loginSalt);
    const saltLogin = await keyManager.generateSalt();
    const newProof = await keyManager.deriveKey(newPassword, saltLogin);

    const resp = await apiFetch(`${API_BASE}/auth/password/change`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(createPasswordChangePayload(toBase64(currentProof), toBase64(newProof), saltLogin)),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Passwort konnte nicht geändert werden");
    if (typeof data.token !== "string") throw new Error("Neues Sitzungstoken fehlt");
    setAuthToken(data.token);
    await syncCryptoLockState();
    return data.token;
  },

  /** Nativer Apple-Login: fragt einen Einmal-Nonce an, den die App an Apple weitergibt. */
  async startAppleNative(): Promise<string> {
    const resp = await fetchWithTimeout(`${API_BASE}/auth/apple/native/start`, {
      method: "POST",
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || typeof data.nonce !== "string") throw new Error("Anmeldung fehlgeschlagen");
    return data.nonce;
  },

  async completeAppleNative(input: {
    identityToken: string;
    nonce: string;
    fullName?: { givenName?: string; familyName?: string };
    email?: string;
    schoolId?: string;
  }): Promise<{ user: User; token: string } | AccountSelectionChallenge> {
    const resp = await fetchWithTimeout(`${API_BASE}/auth/apple/native/complete`, {
      method: "POST",
      headers: headers(),
      credentials: "include",
      body: JSON.stringify(input),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      // Schul-Zugangscode noetig: die Fehlerantwort traegt den einmaligen
      // Handoff mit, der den Schul-Code-Screen fuettert.
      if (data?.code === "JOIN_CODE_REQUIRED" && typeof data.handoff === "string") {
        throw new AuthError(data.error ?? "Der Schul-Zugangscode fehlt.", data.handoff);
      }
      // E-Mail gehoert zu einem nie bestaetigten Konto: die Adresse reist
      // mit, damit der Anmeldebildschirm die Mail erneut anfordern kann.
      if (data?.code === "EMAIL_IN_USE" && typeof data.email === "string") {
        throw new AuthError(data.error ?? "Anmeldung fehlgeschlagen", undefined, data.email);
      }
      throw new Error(data.error ?? "Anmeldung fehlgeschlagen");
    }
    if (data.requiresAccountSelection === true && Array.isArray(data.accounts) && typeof data.selectionToken === "string") {
      const challenge = data as AccountSelectionChallenge;
      pendingAccountSelection = challenge;
      return challenge;
    }
    if (typeof data.token !== "string") throw new Error("Anmeldung fehlgeschlagen");
    setAuthToken(data.token);
    await syncCryptoLockState(data.user.id);
    return { user: { ...data.user, permissions: data.permissions ?? [] }, token: data.token };
  },

  /**
   * Loest den Schul-Zugangscode eines frischen OIDC/Apple-Kontos ein
   * (POST /auth/join-code). Erfolg ist ein Login wie jeder andere.
   */
  async completeJoinCode(handoff: string, joinCode: string): Promise<{ user: User; token: string }> {
    const resp = await fetchWithTimeout(`${API_BASE}/auth/join-code`, {
      method: "POST",
      headers: headers(),
      credentials: "include",
      body: JSON.stringify({ handoff, joinCode }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Der Schul-Zugangscode ist falsch.");
    if (typeof data.token !== "string") throw new Error("Anmeldung fehlgeschlagen");
    setAuthToken(data.token);
    await syncCryptoLockState(data.user.id);
    return { user: { ...data.user, permissions: data.permissions ?? [] }, token: data.token };
  },

  async completeAccountSelection(accountId: string): Promise<{ user: User; token: string }> {
    const challenge = pendingAccountSelection;
    if (!challenge) throw new Error("Kontowahl ist abgelaufen.");
    keyManager.clearCryptoSession();
    clearDekCache();
    clearChatKeyCache();
    const resp = await fetchWithTimeout(`${API_BASE}/auth/account-selection/complete`, {
      method: "POST",
      headers: headers(),
      credentials: "include",
      body: JSON.stringify({ ...(challenge.selectionToken ? { selectionToken: challenge.selectionToken } : {}), accountId }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || typeof data.token !== "string") throw new Error(data.error ?? "Kontowahl ist fehlgeschlagen.");
    pendingAccountSelection = null;
    setAuthToken(data.token);
    await syncCryptoLockState(data.user.id);
    return { user: { ...data.user, permissions: data.permissions ?? [] }, token: data.token };
  },

  async loadWebAccountSelection(): Promise<AccountSelectionChallenge> {
    const resp = await fetchWithTimeout(`${API_BASE}/auth/account-selection/current`, { credentials: "include", cache: "no-store" });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || data.requiresAccountSelection !== true || !Array.isArray(data.accounts)) {
      throw new Error(data.error ?? "Kontowahl ist abgelaufen.");
    }
    const challenge = data as AccountSelectionChallenge;
    pendingAccountSelection = challenge;
    return challenge;
  },

  async exchangeNativeSession(code: string, verifier: string): Promise<{ user: User; token: string } | { accountSelection: AccountSelectionChallenge } | null> {
    const resp = await fetchWithTimeout(`${API_BASE}/auth/native-session`, {
      method: "POST",
      headers: { ...headers(), "Content-Type": "application/json" },
      body: JSON.stringify({ code, verifier }),
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    if (data?.accountSelection?.requiresAccountSelection === true && Array.isArray(data.accountSelection.accounts) && typeof data.accountSelection.selectionToken === "string") {
      const challenge = data.accountSelection as AccountSelectionChallenge;
      pendingAccountSelection = challenge;
      return { accountSelection: challenge };
    }
    if (typeof data.token !== "string") return null;
    setAuthToken(data.token);
    await syncCryptoLockState(data.user.id);
    return {
      user: { ...data.user, permissions: data.permissions ?? [] },
      token: data.token,
    };
  },

  /**
   * M7 — App-Status (Force-Update/Kill-Switch). Oeffentlicher Endpunkt, kein
   * Login noetig. Wirft bei Netzfehler/Timeout: Der Aufrufer muss dann
   * fail-open entscheiden (App startet normal, wenn der Status nicht
   * abrufbar ist — ein Serverausfall darf die App nicht sperren).
   */
  async getAppStatus(): Promise<AppStatus> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    try {
      const resp = await fetch(`${API_BASE}/app/status`, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!resp.ok) throw new Error("App-Status nicht abrufbar");
      const data = await resp.json();
      return {
        minVersion: {
          ios: data.minVersion?.ios ?? "0.0.0",
          android: data.minVersion?.android ?? "0.0.0",
        },
        killSwitch: data.killSwitch === true,
        maintenance: data.maintenance === true,
        checkedAt: data.checkedAt ?? new Date().toISOString(),
      };
    } finally {
      clearTimeout(timeout);
    }
  },

  /**
   * Anmeldewege dieser Installation. Oeffentlicher Endpunkt, kein Cookie
   * noetig. Wirft bei Netzfehler oder Zeitlimit -- der Aufrufer entscheidet,
   * wie der Anmeldebildschirm bei einem Ausfall dieses Abrufs aussieht.
   */
  async getAuthProviders(schoolId?: string): Promise<AuthProvidersResult> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    try {
      const url = schoolId
        ? `${API_BASE}/auth/providers?schoolId=${encodeURIComponent(schoolId)}`
        : `${API_BASE}/auth/providers`;
      const resp = await fetch(url, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!resp.ok) throw new Error("Anmeldewege konnten nicht geladen werden");
      const data = await resp.json();
      return {
        providers: Array.isArray(data.providers) ? data.providers : [],
        joinCodeRequired: data.joinCodeRequired === true,
      };
    } finally {
      clearTimeout(timeout);
    }
  },

  async getAuthIdentities(): Promise<AuthIdentityInfo[]> {
    const resp = await apiFetch(`${API_BASE}/auth/identities`, { headers: headers() });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Verbundene Anmeldewege konnten nicht geladen werden");
    return Array.isArray(data.identities) ? data.identities : [];
  },

  /** Entfernt einen verknuepften Anmeldeweg (DELETE /auth/identities/:id). */
  async removeAuthIdentity(id: string): Promise<void> {
    const resp = await apiFetch(`${API_BASE}/auth/identities/${id}`, {
      method: "DELETE",
      headers: headers(),
    });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Anmeldeweg konnte nicht entfernt werden");
    }
  },

  async startAuthLink(providerKey: string, returnTo: string): Promise<string> {
    const resp = await apiFetch(`${API_BASE}/auth/link/${encodeURIComponent(providerKey)}/start`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ returnTo }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Anmeldeweg konnte nicht verknuepft werden");
    if (typeof data.redirectUrl !== "string") throw new Error("Weiterleitungsadresse fehlt");
    return data.redirectUrl;
  },

  /** URL des Weiterleitungsstarts eines Anmeldewegs (GET /auth/:provider/start). */
  getProviderStartUrl(providerKey: string, returnTo?: string, handoffChallenge?: string, schoolId?: string): string {
    const url = `${API_BASE}/auth/${encodeURIComponent(providerKey)}/start`;
    if (!returnTo) return url;
    const params = new URLSearchParams({ returnTo });
    if (handoffChallenge) params.set("handoffChallenge", handoffChallenge);
    if (schoolId) params.set("schoolId", schoolId);
    return `${url}?${params}`;
  },

  /**
   * Aktive Schulen im Cloud-Betrieb (GET /auth/schools). Der Schul-Waehler
   * zeigt sie vor der Anmeldung. Im Selbsthosting leer.
   */
  async getSchools(): Promise<SchoolsResult> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    try {
      const resp = await fetch(`${API_BASE}/auth/schools`, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!resp.ok) throw new Error("Schulen konnten nicht geladen werden");
      const data = await resp.json();
      return {
        multiTenant: data.multiTenant === true,
        schools: Array.isArray(data.schools) ? data.schools : [],
      };
    } finally {
      clearTimeout(timeout);
    }
  },

  /** Setzt einmalig den bestaetigten Namen fuer das eigene Konto (PATCH /auth/profile). */
  async confirmProfile(firstName: string, lastName: string): Promise<User> {
    const resp = await apiFetch(`${API_BASE}/auth/profile`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ firstName, lastName }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error ?? "Bestaetigung fehlgeschlagen");
    return { ...data.user, permissions: data.permissions ?? [] };
  },

  async logout(): Promise<void> {
    // Geraete abmelden, solange das Bearer-Token noch gilt. Dynamische
    // Imports, weil beide Dienste ihrerseits diesen ApiService importieren.
    try {
      const { unregisterPushNotifications } = await import("./PushNotificationService");
      await unregisterPushNotifications();
    } catch {
      // absichtlich ignoriert
    }
    // Erst nach dem Entfernen der an dieses Konto gebundenen Push Tokens
    // widerrufen wir die Serversitzung. Die Requests davor brauchen das
    // bisherige Bearer Token.
    try {
      await fetchWithTimeout(`${API_BASE}/auth/logout`, {
        method: "POST",
        headers: headers(),
        credentials: "include",
      });
    } catch {
      // absichtlich ignoriert
    }
    try {
      const { disableWebPush } = await import("./WebPushService");
      await disableWebPush();
    } catch {
      // absichtlich ignoriert
    }
    const { useAppStore } = await import("@/store/useAppStore");
    const userId = useAppStore.getState().user?.id;
    if (userId) {
      try {
        await clearIncidentDraftsForUser(userId);
      } catch {
        // A storage failure must not leave the account signed in.
      }
      try {
        await secureStore.clearBiometricUnlockKey(userId);
      } catch {
        // A biometric key cleanup failure must not prevent logout.
      }
      try {
        await secureStore.clearDeviceUnlockKey(userId);
      } catch {
        // A device key cleanup failure must not prevent logout.
      }
    }
    setAuthToken(null);
    // Verschluesseltes Schluesselmaterial gehoert nicht ueber Abmeldungen
    // hinweg auf dem Geraet -- die Sitzung ohne KEK kann es nicht nutzen.
    if (userId) await secureStore.clearKeyMaterial(userId);
    // KEK und entschluesselter privater Schluessel hoeren auf, sobald die
    // Sitzung endet: kein Material im Speicher ueber den Logout hinaus.
    keyManager.clearCryptoSession();
    clearDekCache();
    clearChatKeyCache();
  },

  /** Loescht das eigene Konto (POST /auth/account/delete) und raeumt lokal auf. */
  async deleteAccount(password: string): Promise<void> {
    // Das Passwort verlaesst das Geraet nie: nur der daraus abgeleitete Proof
    // geht an den Server. Der Server verlangt ihn fuer lokale Konten, damit
    // eine gestohlene Sitzung allein das Konto nicht loeschen kann.
    // OIDC-/Apple-Konten haben kein Passwort und senden keinen Proof.
    const body: Record<string, unknown> = {};
    if (password) {
      const loginSalt = await fetchAuthParamsForCurrentUser();
      if (!loginSalt) throw new Error("Passwort kann nicht geprueft werden.");
      const proof = await keyManager.deriveKey(password, loginSalt);
      body["proof"] = toBase64(proof);
    }
    const resp = await apiFetch(`${API_BASE}/auth/account/delete`, {
      method: "POST",
      headers: headers(),
      credentials: "include",
      body: JSON.stringify(body),
    });
    if (!resp.ok && resp.status !== 204) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Konto konnte nicht geloescht werden");
    }
    await this.logout();
  },

  async getPrivacyRequests(): Promise<PrivacyRequest[]> {
    const resp = await apiFetch(`${API_BASE}/privacy/requests`, { headers: headers() });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Datenschutzanfragen konnten nicht geladen werden");
    return Array.isArray(data) ? data : [];
  },

  async createPrivacyRequest(input: {
    requestType: PrivacyRequestType;
    subjectName: string;
    subjectRelation?: string;
  }): Promise<PrivacyRequest> {
    const resp = await apiFetch(`${API_BASE}/privacy/requests`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(input),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Datenschutzanfrage konnte nicht gespeichert werden");
    return data as PrivacyRequest;
  },

  async updatePrivacyRequest(id: string, status: PrivacyRequestStatus): Promise<PrivacyRequest> {
    const resp = await apiFetch(`${API_BASE}/privacy/requests/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ status }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Datenschutzanfrage konnte nicht aktualisiert werden");
    return data as PrivacyRequest;
  },

  async getNews(): Promise<NewsItem[]> {
    const resp = await apiFetch(`${API_BASE}/news`, { headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Nachrichten konnten nicht geladen werden");
    }
    return resp.json();
  },

  async createNews(item: Omit<NewsItem, "id" | "publishedAt" | "status" | "isRead">): Promise<NewsItem> {
    const resp = await apiFetch(`${API_BASE}/news`, { method: "POST", headers: headers(), body: JSON.stringify(item) });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Nachricht konnte nicht erstellt werden");
    }
    return resp.json();
  },

  async approveNews(id: string): Promise<NewsItem> {
    const resp = await apiFetch(`${API_BASE}/news/${id}/approve`, { method: "POST", headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Nachricht konnte nicht genehmigt werden");
    }
    return resp.json();
  },

  async signupNews(id: string): Promise<NewsItem> {
    const resp = await apiFetch(`${API_BASE}/news/${id}/signup`, { method: "POST", headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Anmeldung fehlgeschlagen");
    }
    return resp.json();
  },

  async unsignNews(id: string): Promise<NewsItem> {
    const resp = await apiFetch(`${API_BASE}/news/${id}/unsign`, { method: "POST", headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Abmeldung fehlgeschlagen");
    }
    return resp.json();
  },

  async setMeetingNotify(id: string, enabled: boolean): Promise<NewsItem> {
    const resp = await apiFetch(`${API_BASE}/news/${id}/meeting-notify`, {
      method: "POST", headers: headers(), body: JSON.stringify({ enabled }),
    });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Einstellung konnte nicht gespeichert werden");
    }
    return resp.json();
  },

  async rejectNews(id: string, reason: string): Promise<NewsItem> {
    const resp = await apiFetch(`${API_BASE}/news/${id}/reject`, { method: "POST", headers: headers(), body: JSON.stringify({ reason }) });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Nachricht konnte nicht abgelehnt werden");
    }
    return resp.json();
  },

  async editNews(id: string, data: { title: string; summary: string; content: string }): Promise<NewsItem> {
    const resp = await apiFetch(`${API_BASE}/news/${id}`, { method: "PATCH", headers: headers(), body: JSON.stringify(data) });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Nachricht konnte nicht bearbeitet werden");
    }
    return resp.json();
  },

  async deleteNews(id: string): Promise<void> {
    const resp = await apiFetch(`${API_BASE}/news/${id}`, { method: "DELETE", headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Nachricht konnte nicht gelöscht werden");
    }
  },

  async markNewsRead(id: string): Promise<void> {
    const resp = await apiFetch(`${API_BASE}/news/${id}/read`, { method: "POST", headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Nachricht konnte nicht als gelesen markiert werden");
    }
  },

  async markAllNewsRead(): Promise<void> {
    const resp = await apiFetch(`${API_BASE}/news/read-all`, { method: "POST", headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Nachrichten konnten nicht als gelesen markiert werden");
    }
  },

  async getMissions(): Promise<Mission[]> {
    const resp = await apiFetch(`${API_BASE}/missions`, { headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Einsätze konnten nicht geladen werden");
    }
    return resp.json();
  },

  async createMission(m: {
    title: string;
    location: string;
    description?: string;
    priority?: MissionPriority;
  }): Promise<Mission> {
    const resp = await apiFetch(`${API_BASE}/missions`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(m),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error ?? "Einsatz konnte nicht erstellt werden");
    return data as Mission;
  },

  async acceptMission(id: string): Promise<Mission> {
    const resp = await apiFetch(`${API_BASE}/missions/${id}/accept`, { method: "POST", headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Einsatz konnte nicht angenommen werden");
    }
    return resp.json();
  },

  async arriveMission(id: string): Promise<Mission> {
    const resp = await apiFetch(`${API_BASE}/missions/${id}/arrive`, { method: "POST", headers: headers() });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Ankunft konnte nicht gespeichert werden");
    return data as Mission;
  },

  async completeMission(id: string, decision: MissionCompletion): Promise<Mission> {
    const resp = await apiFetch(`${API_BASE}/missions/${id}/complete`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(decision),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Einsatz konnte nicht abgeschlossen werden");
    return data as Mission;
  },

  async rejectMission(id: string): Promise<Mission> {
    const resp = await apiFetch(`${API_BASE}/missions/${id}/reject`, { method: "POST", headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Einsatz konnte nicht abgelehnt werden");
    }
    return resp.json();
  },

    async dismissMission(id: string): Promise<void> {
    const resp = await apiFetch(`${API_BASE}/missions/${id}/dismiss`, { method: "POST", headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Konnte Einsatz nicht ausblenden");
    }
  },

  async getLOARequests(userId?: string): Promise<LOARequest[]> {
    const resp = await apiFetch(`${API_BASE}/loa`, { headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Abwesenheitsanträge konnten nicht geladen werden");
    }
    return resp.json();
  },

  async createLOA(req: Omit<LOARequest, "id" | "createdAt" | "status">): Promise<LOARequest> {
    const resp = await apiFetch(`${API_BASE}/loa`, { method: "POST", headers: headers(), body: JSON.stringify(req) });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Abwesenheitsantrag konnte nicht erstellt werden");
    }
    return resp.json();
  },

  async approveLOA(id: string, note?: string): Promise<LOARequest> {
    const resp = await apiFetch(`${API_BASE}/loa/${id}/approve`, { method: "POST", headers: headers(), body: JSON.stringify({ note }) });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Abwesenheitsantrag konnte nicht genehmigt werden");
    }
    return resp.json();
  },

  async rejectLOA(id: string, reason: string): Promise<LOARequest> {
    const resp = await apiFetch(`${API_BASE}/loa/${id}/reject`, { method: "POST", headers: headers(), body: JSON.stringify({ reason }) });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Abwesenheitsantrag konnte nicht abgelehnt werden");
    }
    return resp.json();
  },

  async getShifts(from?: string, to?: string): Promise<Shift[]> {
    const qs = from && to ? `?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}` : "";
    const resp = await apiFetch(`${API_BASE}/roster${qs}`, { headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Dienstplan konnte nicht geladen werden");
    }
    return resp.json();
  },

  async createShift(input: {
    title: string;
    location?: string;
    startsAt: string;
    endsAt: string;
    memberIds: string[];
  }): Promise<Shift> {
    const resp = await apiFetch(`${API_BASE}/roster`, { method: "POST", headers: headers(), body: JSON.stringify(input) });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Schicht konnte nicht angelegt werden");
    }
    return resp.json();
  },

  async updateShift(
    id: string,
    input: Partial<{ title: string; location: string | null; startsAt: string; endsAt: string }>,
  ): Promise<Shift> {
    const resp = await apiFetch(`${API_BASE}/roster/${id}`, { method: "PATCH", headers: headers(), body: JSON.stringify(input) });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Schicht konnte nicht geändert werden");
    }
    return resp.json();
  },

  async deleteShift(id: string): Promise<void> {
    const resp = await apiFetch(`${API_BASE}/roster/${id}`, { method: "DELETE", headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Schicht konnte nicht gelöscht werden");
    }
  },

  async addShiftMember(id: string, userId: string): Promise<Shift> {
    const resp = await apiFetch(`${API_BASE}/roster/${id}/members`, { method: "POST", headers: headers(), body: JSON.stringify({ userId }) });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Mitglied konnte nicht hinzugefügt werden");
    }
    return resp.json();
  },

  async removeShiftMember(id: string, userId: string): Promise<Shift> {
    const resp = await apiFetch(`${API_BASE}/roster/${id}/members/${encodeURIComponent(userId)}`, { method: "DELETE", headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Mitglied konnte nicht entfernt werden");
    }
    return resp.json();
  },

  /** Schicht selbst uebernehmen (POST /roster/:id/join). */
  async joinShift(id: string): Promise<Shift> {
    const resp = await apiFetch(`${API_BASE}/roster/${id}/join`, { method: "POST", headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Schicht konnte nicht übernommen werden");
    }
    return resp.json();
  },

  /** Schicht selbst verlassen (POST /roster/:id/leave). */
  async leaveShift(id: string): Promise<Shift> {
    const resp = await apiFetch(`${API_BASE}/roster/${id}/leave`, { method: "POST", headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Schicht konnte nicht verlassen werden");
    }
    return resp.json();
  },

  async getNotifications(): Promise<NotificationItem[]> {
    const resp = await apiFetch(`${API_BASE}/notifications`, { headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Benachrichtigungen konnten nicht geladen werden");
    }
    return resp.json();
  },

  async dismissNotification(id: string): Promise<void> {
    const resp = await apiFetch(`${API_BASE}/notifications/${encodeURIComponent(id)}`, { method: "DELETE", headers: headers() });
    if (!resp.ok) throw new Error("Notification dismissal failed");
  },

  async markAllNotificationsRead(): Promise<void> {
    const resp = await apiFetch(`${API_BASE}/notifications/read-all`, { method: "POST", headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Benachrichtigungen konnten nicht als gelesen markiert werden");
    }
  },

  async getDutyStatus(): Promise<DutyStatus> {
    const resp = await apiFetch(`${API_BASE}/status`, { headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Dienststatus konnte nicht geladen werden");
    }
    return resp.json();
  },

  async updateDutyStatus(status: DutyStatus["status"]): Promise<DutyStatus> {
    const resp = await apiFetch(`${API_BASE}/status`, { method: "POST", headers: headers(), body: JSON.stringify({ status }) });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Dienststatus konnte nicht aktualisiert werden");
    }
    return resp.json();
  },

  async getRosterCandidates(): Promise<RosterCandidate[]> {
    const resp = await apiFetch(`${API_BASE}/roster/candidates`, { headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Mitglieder konnten nicht geladen werden");
    }
    return resp.json();
  },

  async getAllUsers(): Promise<User[]> {
    const resp = await apiFetch(`${API_BASE}/users`, { headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Benutzer konnten nicht geladen werden");
    }
    return resp.json();
  },

  async linkPersonAccount(targetUserId: string): Promise<void> {
    const resp = await apiFetch(`${API_BASE}/auth/accounts/group/link`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ targetUserId }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Konten konnten nicht verknüpft werden.");
  },

  async getAccountGroupCandidates(): Promise<AccountGroupCandidate[]> {
    const resp = await apiFetch(`${API_BASE}/auth/accounts/group/candidates`, { headers: headers() });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !Array.isArray(data.accounts)) throw new Error(data.error ?? "Konten konnten nicht geladen werden.");
    return data.accounts as AccountGroupCandidate[];
  },

  async getChatCandidates(): Promise<ChatMemberCandidate[]> {
    const resp = await apiFetch(`${API_BASE}/chat/candidates`, { headers: headers() });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Chat-Mitglieder konnten nicht geladen werden.");
    if (!Array.isArray(data)) throw new Error("Chat-Mitglieder konnten nicht geladen werden.");
    return data as ChatMemberCandidate[];
  },

  async getChatGroups(): Promise<ChatGroupItem[]> {
    const resp = await apiFetch(`${API_BASE}/chat/groups`, { headers: headers() });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !Array.isArray(data)) throw new Error(describeChatRequestFailure(data, "Chatgruppen konnten nicht geladen werden."));
    const { useAppStore } = await import("@/store/useAppStore");
    const userId = useAppStore.getState().user?.id;
    return Promise.all((data as Array<Record<string, unknown>>).map(async (row) => {
      let preview: string | null = null;
      if (typeof row.lastMessageEncrypted === "string" && typeof row.lastMessageKeyVersion === "number") {
        try {
          const key = await getChatKey(String(row.id), row.lastMessageKeyVersion);
          const payload = await keyManager.decryptJson<{ text?: unknown }>(row.lastMessageEncrypted, key);
          if (typeof payload.text === "string") preview = payload.text.replace(/[\r\n]+/g, " ").trim();
        } catch {
          // A locked or unavailable key must not prevent the group list loading.
        }
      }
      const group = { ...row };
      delete group.lastMessageEncrypted;
      delete group.lastMessageKeyVersion;
      delete group.lastMessageAuthorId;
      return {
        ...group,
        lastMessagePreview: preview,
        lastMessageAuthorName: typeof row.lastMessageAuthorName === "string" ? row.lastMessageAuthorName : null,
        lastMessageIsMine: typeof row.lastMessageAuthorId === "string" && row.lastMessageAuthorId === userId,
        lastMessageAt: typeof row.lastMessageAt === "string" ? row.lastMessageAt : null,
      } as unknown as ChatGroupItem;
    }));
  },

  async getChatContacts(): Promise<ChatContact[]> {
    const resp = await apiFetch(`${API_BASE}/chat/contacts`, { headers: headers() });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !Array.isArray(data)) throw new Error(data.error ?? "Chat contacts could not be loaded.");
    return data.filter((row): row is ChatContact => row && typeof row.id === "string" && typeof row.name === "string" && typeof row.hasEncryptionKey === "boolean");
  },

  async createDirectChat(recipientId: string): Promise<ChatGroupItem> {
    const { useAppStore } = await import("@/store/useAppStore");
    const userId = useAppStore.getState().user?.id;
    if (!userId) throw new Error("Anmeldung erforderlich.");
    const key = await newChatKey();
    const wrappedKeys = await wrapChatKeyForMembers(key, [userId, recipientId]);
    const resp = await apiFetch(`${API_BASE}/chat/direct`, {
      method: "POST", headers: headers(), body: JSON.stringify({ recipientId, wrappedKeys }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.conversation || typeof data.created !== "boolean") throw new Error(data.error ?? "Private chat could not be created.");
    const conversation = data.conversation as ChatGroupItem;
    if (data.created) chatKeyCache.set(`${conversation.id}:${conversation.keyVersion}`, { keyVersion: conversation.keyVersion, key });
    else if (conversation.keyVersion > 0) await getChatKey(conversation.id, conversation.keyVersion);
    return conversation;
  },

  async markChatRead(groupId: string, messageIds: string[]): Promise<void> {
    const unique = [...new Set(messageIds)].slice(0, 50);
    if (!unique.length) return;
    const resp = await apiFetch(`${API_BASE}/chat/groups/${encodeURIComponent(groupId)}/read`, {
      method: "POST", headers: headers(), body: JSON.stringify({ messageIds: unique }),
    });
    if (!resp.ok) throw new Error("Read receipts could not be saved.");
  },

  async getChatReadReceipts(groupId: string, messageIds: string[]): Promise<ChatReadReceipt[]> {
    const unique = [...new Set(messageIds)].slice(0, 50);
    if (!unique.length) return [];
    const query = `messageIds=${encodeURIComponent(unique.join(","))}`;
    const resp = await apiFetch(`${API_BASE}/chat/groups/${encodeURIComponent(groupId)}/read-receipts?${query}`, { headers: headers() });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !Array.isArray(data)) throw new Error(data.error ?? "Read receipts could not be loaded.");
    return data as ChatReadReceipt[];
  },

  async createChatGroup(title: string, memberIds: string[]): Promise<ChatGroupItem> {
    const { useAppStore } = await import("@/store/useAppStore");
    const userId = useAppStore.getState().user?.id;
    if (!userId) throw new Error("Anmeldung erforderlich.");
    const members = [...new Set([...memberIds, userId])];
    const key = await newChatKey();
    const wrappedKeys = await wrapChatKeyForMembers(key, members);
    const resp = await apiFetch(`${API_BASE}/chat/groups`, {
      method: "POST", headers: headers(),
      body: JSON.stringify({ title: title.trim(), memberIds: members, wrappedKeys }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Chatgruppe konnte nicht erstellt werden.");
    const group = data as ChatGroupItem;
    chatKeyCache.set(`${group.id}:${group.keyVersion}`, { keyVersion: group.keyVersion, key });
    return group;
  },

  async initializeChatGroupKey(groupId: string): Promise<void> {
    const groups = await this.getChatGroups();
    const group = groups.find((item) => item.id === groupId);
    if (!group) throw new Error("Chatgruppe nicht gefunden.");
    if (group.keyVersion > 0) return;
    const userId = (await import("@/store/useAppStore")).useAppStore.getState().user?.id;
    if (!userId) throw new Error("Anmeldung erforderlich.");
    const key = await newChatKey();
    const memberIds = group.members.map((member) => member.userId);
    const wrappedKeys = await wrapChatKeyForMembers(key, memberIds);
    const resp = await apiFetch(`${API_BASE}/chat/groups/${encodeURIComponent(groupId)}/key`, {
      method: "POST", headers: headers(), body: JSON.stringify({ keyVersion: 1, wrappedKeys }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Chatverschluesselung konnte nicht eingerichtet werden.");
    chatKeyCache.set(`${groupId}:1`, { keyVersion: 1, key });
  },

  async rotateChatGroupMembers(groupId: string, requestedMemberIds: string[]): Promise<ChatGroupItem> {
    const groups = await this.getChatGroups();
    let group = groups.find((item) => item.id === groupId);
    if (!group) throw new Error("Chatgruppe nicht gefunden.");
    if (group.keyVersion === 0) {
      await this.initializeChatGroupKey(groupId);
      group = (await this.getChatGroups()).find((item) => item.id === groupId);
      if (!group) throw new Error("Chatgruppe nicht gefunden.");
    }
    const userId = (await import("@/store/useAppStore")).useAppStore.getState().user?.id;
    if (!userId) throw new Error("Anmeldung erforderlich.");
    const memberIds = [...new Set([...requestedMemberIds, userId])];
    const key = await newChatKey();
    const wrappedKeys = await wrapChatKeyForMembers(key, memberIds);
    const keyVersion = group.keyVersion + 1;
    const resp = await apiFetch(`${API_BASE}/chat/groups/${encodeURIComponent(groupId)}/members`, {
      method: "PUT", headers: headers(), body: JSON.stringify({ memberIds, keyVersion, wrappedKeys }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Gruppenmitglieder konnten nicht sicher aktualisiert werden.");
    chatKeyCache.set(`${groupId}:${keyVersion}`, { keyVersion, key });
    return data as ChatGroupItem;
  },

  async getChatMessages(groupId: string, cursor: string | null = null): Promise<ChatHistoryPage> {
    const { useAppStore } = await import("@/store/useAppStore");
    const userId = useAppStore.getState().user?.id;
    if (!userId) throw new Error("Anmeldung erforderlich.");
    const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
    const response = await apiFetch(`${API_BASE}/chat/groups/${encodeURIComponent(groupId)}/messages${query}`, { headers: headers() });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !Array.isArray(data.messages)) {
      const validationMessage = describeChatRequestFailure(data, null);
      throw new ChatHistoryApiError(typeof data.code === "string" ? data.code : undefined, validationMessage ?? undefined);
    }
    const messages: ChatMessageItem[] = [];
    let unreadableCount = 0;
    const unavailableKeyVersions = new Set<number>();
    for (const row of data.messages as Array<Record<string, unknown>>) {
      if (typeof row.contentEncrypted !== "string" || typeof row.keyVersion !== "number") continue;
      if (unavailableKeyVersions.has(row.keyVersion)) {
        unreadableCount += 1;
        continue;
      }
      let key: Uint8Array;
      try {
        key = await getChatKey(groupId, row.keyVersion);
      } catch (cause) {
        if (isUnreadableChatMessageError(cause)) {
          unavailableKeyVersions.add(row.keyVersion);
          unreadableCount += 1;
          continue;
        }
        throw cause;
      }
      let plaintext: { text?: unknown };
      try {
        plaintext = await keyManager.decryptJson<{ text?: unknown }>(row.contentEncrypted, key);
      } catch (cause) {
        if (isUnreadableChatMessageError(cause)) {
          unreadableCount += 1;
          continue;
        }
        throw cause;
      }
      if (typeof plaintext.text !== "string") {
        unreadableCount += 1;
        continue;
      }
      messages.push({
        id: String(row.id), groupId: String(row.groupId), authorId: String(row.authorId),
        authorName: typeof row.authorName === "string" ? row.authorName : null,
        content: plaintext.text, status: row.status === "removed" ? "removed" : "visible",
        createdAt: String(row.createdAt), isMine: row.authorId === userId,
      });
    }
    messages.sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id));
    return {
      messages,
      legacyPendingCount: Number(data.legacyPendingCount ?? 0),
      nextCursor: typeof data.nextCursor === "string" ? data.nextCursor : null,
      unreadableCount,
    };
  },

  async sendChatMessage(groupId: string, content: string, clientMessageId: string): Promise<ChatMessageItem> {
    const groups = await this.getChatGroups();
    const group = groups.find((item) => item.id === groupId);
    if (!group || group.keyVersion < 1) throw new Error("Chatverschluesselung ist noch nicht eingerichtet.");
    const key = await getChatKey(groupId, group.keyVersion);
    const contentEncrypted = await keyManager.encryptJson({ text: content }, key);
    const resp = await apiFetch(`${API_BASE}/chat/groups/${encodeURIComponent(groupId)}/messages`, {
      method: "POST", headers: headers(), body: JSON.stringify(buildChatSendPayload({ clientMessageId, contentEncrypted, keyVersion: group.keyVersion })),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(describeChatSendFailure(data));
    }
    const { useAppStore } = await import("@/store/useAppStore");
    const userId = useAppStore.getState().user?.id;
    return {
      id: String(data.id), groupId: String(data.groupId), authorId: String(data.authorId),
      authorName: typeof data.authorName === "string" ? data.authorName : null,
      content, status: "visible", createdAt: String(data.createdAt), isMine: data.authorId === userId,
    };
  },

  async setChatGroupMuted(groupId: string, muted: boolean): Promise<void> {
    const resp = await apiFetch(`${API_BASE}/chat/groups/${encodeURIComponent(groupId)}/mute`, {
      method: "POST", headers: headers(), body: JSON.stringify({ muted }),
    });
    if (!resp.ok) throw new Error("Chatgruppe konnte nicht aktualisiert werden.");
  },

  async deleteChatMessage(messageId: string): Promise<void> {
    const resp = await apiFetch(`${API_BASE}/chat/messages/${encodeURIComponent(messageId)}`, {
      method: "DELETE", headers: headers(),
    });
    if (!resp.ok) throw new Error("Chatnachricht konnte nicht geloescht werden.");
  },

  async migrateLegacyChatHistory(groupId: string): Promise<number> {
    await this.initializeChatGroupKey(groupId);
    const groups = await this.getChatGroups();
    const group = groups.find((item) => item.id === groupId);
    if (!group || group.keyVersion < 1) throw new Error("Chatverschluesselung ist nicht bereit.");
    const key = await getChatKey(groupId, group.keyVersion);
    let cursor: string | null = null;
    let migrated = 0;
    do {
      const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
      const resp = await apiFetch(`${API_BASE}/chat/groups/${encodeURIComponent(groupId)}/legacy${query}`, { headers: headers() });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !Array.isArray(data.messages)) throw new Error(data.error ?? "Aeltere Nachrichten konnten nicht geladen werden.");
      for (const row of data.messages as LegacyChatMessage[]) {
        const contentEncrypted = await keyManager.encryptJson({ text: row.content }, key);
        const put = await apiFetch(`${API_BASE}/chat/groups/${encodeURIComponent(groupId)}/messages/${encodeURIComponent(row.id)}/encrypt-legacy`, {
          method: "PUT", headers: headers(), body: JSON.stringify({ contentEncrypted, keyVersion: group.keyVersion }),
        });
        if (!put.ok) throw new Error("Eine aeltere Nachricht konnte nicht sicher uebernommen werden.");
        migrated += 1;
      }
      cursor = typeof data.nextCursor === "string" ? data.nextCursor : null;
    } while (cursor);
    return migrated;
  },

  async getRoles(): Promise<RoleInfo[]> {
    const resp = await apiFetch(`${API_BASE}/roles`, { headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Rollen konnten nicht geladen werden");
    }
    return resp.json();
  },

  async getPermissionCatalog(): Promise<PermissionDef[]> {
    const resp = await apiFetch(`${API_BASE}/roles/permissions`, { headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Berechtigungen konnten nicht geladen werden");
    }
    return resp.json();
  },

  async getRolePermissions(roleId: string): Promise<string[]> {
    const resp = await apiFetch(`${API_BASE}/roles/${roleId}/permissions`, { headers: headers() });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Berechtigungen der Rolle konnten nicht geladen werden");
    return data.permissions ?? [];
  },

  async setRolePermissions(roleId: string, permissions: string[]): Promise<string[]> {
    const resp = await apiFetch(`${API_BASE}/roles/${roleId}/permissions`, {
      method: "PUT",
      headers: headers(),
      body: JSON.stringify({ permissions }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Berechtigungen konnten nicht gespeichert werden");
    return data.permissions ?? [];
  },

  /** Neue Rolle aus einer Vorlage oder als Kopie; den Schluessel vergibt der Server. */
  async createRole(input: { displayName: string; templateKey?: string; fromRoleId?: string; color?: string }): Promise<{ id: string; key: string }> {
    const resp = await apiFetch(`${API_BASE}/roles`, { method: "POST", headers: headers(), body: JSON.stringify(input) });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Rolle konnte nicht angelegt werden");
    return data as { id: string; key: string };
  },

  async setRoleActive(id: string, active: boolean): Promise<void> {
    const resp = await apiFetch(`${API_BASE}/roles/${id}/${active ? "enable" : "disable"}`, { method: "POST", headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Rolle konnte nicht geaendert werden");
    }
  },

  async updateRole(id: string, input: { displayName?: string; displayNameEn?: string | null; color?: string | null }): Promise<{ id: string }> {
    const resp = await apiFetch(`${API_BASE}/roles/${id}`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify(input),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Rolle konnte nicht geaendert werden");
    return data;
  },

  /** Loescht eine Rolle; Mitglieder werden dabei in einem Schritt auf `reassignTo` (Rollenschluessel) umgehaengt. */
  async deleteRole(id: string, reassignTo?: string): Promise<void> {
    const resp = await apiFetch(`${API_BASE}/roles/${id}`, {
      method: "DELETE",
      headers: headers(),
      body: JSON.stringify(reassignTo ? { reassignTo } : {}),
    });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Rolle konnte nicht geloescht werden");
    }
  },

  async getOnDutyUsers(): Promise<User[]> {
    const resp = await apiFetch(`${API_BASE}/status/on-duty`, { headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Benutzer im Dienst konnten nicht geladen werden");
    }
    return resp.json();
  },

  async getUserActivity(userId: string): Promise<MissionActivityLog[]> {
    const resp = await apiFetch(`${API_BASE}/activity/user/${userId}`, { headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Benutzeraktivitäten konnten nicht geladen werden");
    }
    return resp.json();
  },

  async getActivityUsers(): Promise<ActivitySummary[]> {
    const resp = await apiFetch(`${API_BASE}/activity/users`, { headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Benutzerübersicht konnte nicht geladen werden");
    }
    return resp.json();
  },

  async getPendingUsers(): Promise<User[]> {
    const resp = await apiFetch(`${API_BASE}/users/pending`, { headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Ausstehende Benutzer konnten nicht geladen werden");
    }
    return resp.json();
  },

  async setOwner(id: string, isOwner: boolean): Promise<User> {
    const resp = await apiFetch(`${API_BASE}/users/${id}/owner`, { method: "POST", headers: headers(), body: JSON.stringify({ isOwner }) });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Eigentum konnte nicht geaendert werden");
    return data as User;
  },

  async approveUser(id: string, role: string): Promise<User> {
    const resp = await apiFetch(`${API_BASE}/users/${id}/approve`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ role }),
    });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Benutzer konnte nicht freigeschaltet werden");
    }
    return resp.json();
  },

  async updateUserRole(id: string, role: string): Promise<User> {
    const resp = await apiFetch(`${API_BASE}/users/${id}/role`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ role }),
    });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Rolle konnte nicht geändert werden");
    }
    return resp.json();
  },

  /** Korrigiert den Namen eines fremden Kontos (PATCH /users/:id/profile, users.correct_profile). */
  async correctUserProfile(id: string, firstName: string, lastName: string): Promise<User> {
    const resp = await apiFetch(`${API_BASE}/users/${id}/profile`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ firstName, lastName }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Profil konnte nicht korrigiert werden");
    return data;
  },

  async deleteUser(id: string): Promise<void> {
    const resp = await apiFetch(`${API_BASE}/users/${id}`, { method: "DELETE", headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Benutzer konnte nicht gelöscht werden");
    }
  },

  async registerDeviceToken(token: string, platform: "ios" | "android" | "web", deviceId?: string): Promise<void> {
    const resp = await apiFetch(`${API_BASE}/notifications/register-device`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ token, platform, deviceId }),
    });
    if (!resp.ok) {
      console.error("Failed to register device token");
      console.warn("Fehler", "Push-Benachrichtigungen konnten nicht aktiviert werden.");
    }
  },

  async unregisterDeviceToken(token: string): Promise<void> {
    const resp = await apiFetch(`${API_BASE}/notifications/unregister-device`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ token }),
    });
    if (!resp.ok) {
      console.error("Failed to unregister device token");
      console.warn("Fehler", "Push-Benachrichtigungen konnten nicht deaktiviert werden.");
    }
  },

  async getIncidentReports(params?: { missionId?: string; mine?: boolean; archived?: boolean }): Promise<IncidentReport[]> {
    const query = new URLSearchParams();
    if (params?.missionId) query.set("missionId", params.missionId);
    if (params?.mine) query.set("mine", "true");
    if (params?.archived) query.set("archived", "true");
    const qs = query.toString() ? `?${query}` : "";
    const resp = await apiFetch(`${API_BASE}/incident-reports${qs}`, { headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Berichte konnten nicht geladen werden");
    }
    const rows = await resp.json();
    return Promise.all(rows.map((r: EncryptedReportRow) => decryptReport(r))) as Promise<IncidentReport[]>;
  },

  async getIncidentReport(id: string): Promise<IncidentReport> {
    const resp = await apiFetch(`${API_BASE}/incident-reports/${id}`, { headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Bericht konnte nicht geladen werden");
    }
    return decryptReport(await resp.json()) as Promise<IncidentReport>;
  },

  /**
   * Speichert einen Bericht im V2-Format: der ganze Inhalt als ein Chiffrat,
   * daneben nur die Metadaten, die der Server fuer Zugriff, Export und
   * Aufbewahrung braucht. Ohne `id` wird angelegt.
   */
  async saveIncidentReportV2(id: string | null, input: {
    content: ReportContentV2;
    missionId?: string | null;
    clientDraftId?: string;
    updatedAt?: string;
    documentationRequired?: boolean;
  }): Promise<IncidentReport> {
    const { dek, dekVersion } = await getDek();
    const contentEncrypted = await keyManager.encryptJson(input.content, dek);
    const responders = [...new Set(input.content.responders.map((r) => r.userId).filter((u): u is string => !!u))];
    const body = {
      contentEncrypted,
      contentKeyVersion: dekVersion,
      ...(input.content.incident.occurredAt ? { incidentAt: input.content.incident.occurredAt } : {}),
      // Beim Aendern immer mitsenden: eine leere Liste entzieht entfernten Helfern den Lesezugriff.
      ...(id || responders.length > 0 ? { responders } : {}),
      ...(input.documentationRequired ? { documentationRequired: true } : {}),
      ...(id ? { updatedAt: input.updatedAt } : { missionId: input.missionId ?? undefined, clientDraftId: input.clientDraftId }),
    };
    const resp = await apiFetch(id ? `${API_BASE}/incident-reports/${id}` : `${API_BASE}/incident-reports`, {
      method: id ? "PUT" : "POST",
      headers: headers(),
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.error ?? "Bericht konnte nicht gespeichert werden");
    }
    return decryptReport(await resp.json()) as Promise<IncidentReport>;
  },

  async archiveIncidentReport(id: string, archive: boolean): Promise<IncidentReport> {
    const resp = await apiFetch(`${API_BASE}/incident-reports/${id}/${archive ? "archive" : "unarchive"}`, { method: "POST", headers: headers() });
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.error ?? "Archivstatus konnte nicht geaendert werden");
    }
    return decryptReport(await resp.json()) as Promise<IncidentReport>;
  },

  async discardIncidentReport(id: string, reason?: string): Promise<void> {
    const resp = await apiFetch(`${API_BASE}/incident-reports/${id}/discard`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(reason ? { reason } : {}),
    });
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.error ?? "Entwurf konnte nicht verworfen werden");
    }
  },

  /** Mitglieder, die als Helfer im Bericht eingetragen werden koennen (nur Kennung und Name). */
  async getResponderCandidates(): Promise<{ userId: string; name: string }[]> {
    const resp = await apiFetch(`${API_BASE}/incident-reports/responder-candidates`, { headers: headers() });
    if (!resp.ok) throw new Error("Team konnte nicht geladen werden");
    return ((await resp.json()) as { id: string; name: string }[]).map((m) => ({ userId: m.id, name: m.name }));
  },

  async getReportVitals(): Promise<string[]> {
    const resp = await apiFetch(`${API_BASE}/school-settings/report-vitals`, { headers: headers() });
    if (!resp.ok) throw new Error("Vitalwerte konnten nicht geladen werden");
    return ((await resp.json()) as { vitals: string[] }).vitals;
  },

  async setReportVitals(vitals: string[]): Promise<string[]> {
    const resp = await apiFetch(`${API_BASE}/school-settings/report-vitals`, {
      method: "PUT",
      headers: headers(),
      body: JSON.stringify({ vitals }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Vitalwerte konnten nicht gespeichert werden");
    return (data as { vitals: string[] }).vitals;
  },

  async submitIncidentReport(id: string): Promise<IncidentReport> {
    const resp = await apiFetch(`${API_BASE}/incident-reports/${id}/submit`, {
      method: "POST",
      headers: headers(),
    });
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.error ?? "Bericht konnte nicht abgeschlossen werden");
    }
    return decryptReport(await resp.json()) as Promise<IncidentReport>;
  },

  async addReportAddendum(
    id: string,
    text: string,
    options: { kind?: AddendumKind; section?: SectionKey } = {},
  ): Promise<IncidentReport> {
    // Ein Nachtrag ist ein eigener Datensatz: nur er wird verschluesselt und
    // geschickt. Das Chiffrat des Protokolls bleibt unangetastet.
    const { useAppStore } = await import("@/store/useAppStore");
    const user = useAppStore.getState().user;
    const authorName = `${user?.firstName ?? ""} ${user?.lastName ?? ""}`.trim() || "?";
    const { contentEncrypted, contentKeyVersion } = await encryptAddendumPayload({
      kind: options.kind ?? "addendum",
      ...(options.section ? { section: options.section } : {}),
      authorName,
      text,
    });
    const resp = await apiFetch(`${API_BASE}/incident-reports/${id}/addendum`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ contentEncrypted, contentKeyVersion }),
    });
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.error ?? "Nachtrag konnte nicht hinzugefügt werden");
    }
    return decryptReport(await resp.json()) as Promise<IncidentReport>;
  },

  /** Kopfzeilen fuer Abrufe ausserhalb von `headers()`, das faelschlich JSON deklariert. */
  getAuthHeaders(): Record<string, string> {
    return {
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    };
  },
  // --- Owner-only database console ---

  // ── Datenexport der Schule ──

  async getExportOverview(): Promise<{
    interval: "semiannual" | "annual" | "five_years";
    lastExportAt: string | null;
    exports: {
      id: string;
      fromAt: string | null;
      toAt: string;
      reportCount: number;
      status: "ready" | "downloaded";
      downloadedAt: string | null;
      createdAt: string;
    }[];
  }> {
    const resp = await apiFetch(`${API_BASE}/exports`, { headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Export-Einstellungen konnten nicht geladen werden");
    }
    return resp.json();
  },

  async setExportInterval(interval: "semiannual" | "annual" | "five_years"): Promise<void> {
    const resp = await apiFetch(`${API_BASE}/exports`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ interval }),
    });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Intervall konnte nicht gespeichert werden");
    }
  },

  async createExport(): Promise<{ id: string; reportCount: number; status: string }> {
    const resp = await apiFetch(`${API_BASE}/exports`, {
      method: "POST",
      headers: headers(),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Export konnte nicht erstellt werden");
    return data;
  },

  /**
   * Verschluesseltes Export-Buendel (kein Seiteneffekt). Das PDF baut der
   * Client nach der lokalen Entschluesselung; erst die Bestaetigung loescht
   * die exportierten Protokolle vom Server.
   */
  async getExportBundle(id: string): Promise<{ id: string; fromAt: string | null; toAt: string; reports: IncidentReport[] }> {
    const resp = await apiFetch(`${API_BASE}/exports/${id}/bundle`, { headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Export konnte nicht geladen werden");
    }
    const bundle = await resp.json();
    // Strikt: Nicht entschluesselbare Protokolle duerfen den Export nicht
    // bestaetigbar machen (der Server wuerde sie sonst loeschen).
    const reports = await Promise.all((bundle.reports ?? []).map((r: EncryptedReportRow) => decryptReport(r, true)));
    return { id: bundle.id, fromAt: bundle.fromAt ?? null, toAt: bundle.toAt, reports };
  },

  async confirmExport(id: string): Promise<void> {
    const resp = await apiFetch(`${API_BASE}/exports/${id}/confirm`, { method: "POST", headers: headers() });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error ?? "Export konnte nicht bestätigt werden");
    }
  },

  // --- Ende-zu-Ende-Verschluesselung: Schluesselverwaltung ---

  async getMyCryptoKey(): Promise<{
    hasKeypair: boolean;
    publicKey?: string;
    encryptedPrivateKey?: string;
    saltEnc?: string;
    keyVersion?: number;
    cryptoSecretConfigured?: boolean;
  }> {
    const resp = await apiFetch(`${API_BASE}/crypto/key`, { headers: headers() });
    return parseCryptoKeyStatusResponse(resp);
  },

  async listSchoolPublicKeys(): Promise<{ userId: string; publicKey: string }[]> {
    const resp = await apiFetch(`${API_BASE}/crypto/keys`, { headers: headers() });
    if (!resp.ok) throw new Error("Could not load school encryption keys.");
    const data = await resp.json().catch(() => null);
    if (!data || typeof data !== "object" || !Array.isArray(data.keys)
      || !data.keys.every((key: unknown) => key && typeof key === "object"
        && typeof (key as Record<string, unknown>).userId === "string"
        && typeof (key as Record<string, unknown>).publicKey === "string")) {
      throw new Error("The school encryption key response was incomplete.");
    }
    return data.keys;
  },

  async getMyDekWraps(): Promise<{ latestVersion: number | null; wraps: DekWrap[] }> {
    const resp = await apiFetch(`${API_BASE}/crypto/dek`, { headers: headers() });
    return parseDekWrapResponse(resp);
  },

  /** Schulweiten Datenschluessel erzeugen (erster Verwalter) oder rotieren. */
  async initDek(): Promise<number> {
    const kp = keyManager.getKeypair();
    if (!kp) throw new UnlockRequiredError();
    const sodium = (await import("./crypto/sodium")).loadSodium;
    const s = await sodium();
    const dek = s.randombytes_buf(32);
    const { latestVersion } = await this.getMyDekWraps();
    const next = latestVersion === null ? 1 : latestVersion + 1;
    const wrappedDek = await keyManager.wrapFor(dek, toBase64(kp.publicKey));
    const resp = await apiFetch(`${API_BASE}/crypto/dek`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ wrappedDek, dekVersion: next }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Datenschluessel konnte nicht angelegt werden");
    dekCache.set(next, dek);
    return next;
  },

  /** DEK-Zugriff fuer eine andere Person freigeben (Grant) oder neu verpacken (Recovery). */
  async grantDek(targetUserId: string, recover = false): Promise<void> {
    const kp = keyManager.getKeypair();
    if (!kp) throw new UnlockRequiredError();
    const { wraps } = await this.getMyDekWraps();
    const wrap = wraps[0];
    if (!wrap) throw new Error("Du hast selbst keinen Datenschluessel.");
    const dek = dekCache.get(wrap.dekVersion) ?? (await keyManager.unwrapDek(wrap.wrappedDek, kp));
    dekCache.set(wrap.dekVersion, dek);

    const keys = await this.listSchoolPublicKeys();
    const target = keys.find((k) => k.userId === targetUserId);
    if (!target) throw new Error("Die Person hat noch kein Schluesselpaar.");
    if (recover) {
      // Recovery nach Geraeteverlust: bewusster Ersatz des gepinnten Fingerprints.
      await keyManager.forgetPublicKeyPin(targetUserId);
    }
    await keyManager.assertPublicKeyPinned(targetUserId, target.publicKey);
    const wrappedDek = await keyManager.wrapFor(dek, target.publicKey);
    const resp = await apiFetch(`${API_BASE}/crypto/dek/grant`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ targetUserId, wrappedDek, dekVersion: wrap.dekVersion, recover }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error ?? "Zugriff konnte nicht freigegeben werden");
  },

};

export default ApiService;
