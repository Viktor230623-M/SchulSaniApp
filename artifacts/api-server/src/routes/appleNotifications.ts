import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { Router, type Request } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";

const router = Router();
const appleKeys = createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys"));
const logDir = join(process.cwd(), "logs");
const notificationLog = join(logDir, "apple-sign-in-notifications.log");
const MAX_SIGNED_PAYLOAD_LENGTH = 100_000;
const PRIMARY_APP_ID = "com.schulsaniapp.app";

interface AppleNotificationBody {
  /** Sign in with Apple uses `payload`; App Store Server Notifications use `signedPayload`. */
  payload?: unknown;
  signedPayload?: unknown;
}

type RawRequest = Request & { rawBody?: Buffer };

/** Ein JWS besteht aus drei durch Punkte getrennten base64url-Teilen. */
function looksLikeCompactJws(value: string): boolean {
  return /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value.trim());
}

/**
 * Holt die JWS aus dem Request so tolerant wie moeglich heraus.
 *
 * Apple schickt JSON mit dem Token im `payload`-Feld. In der Praxis kommt es
 * vor, dass der Body nicht als JSON geparst wurde (falscher Content-Type),
 * das Token URL-kodiert ist oder bereits als reiner String ankommt. Alle
 * diese Faelle faengt die Funktion ab und liefert den Token im Klartext.
 */
export function extractAppleNotificationPayload(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const candidate = body as AppleNotificationBody;
  if (typeof candidate.payload === "string") return candidate.payload;
  if (typeof candidate.signedPayload === "string") return candidate.signedPayload;
  return null;
}

function normaliseToken(raw: string | undefined | null): string | null {
  if (!raw) return null;
  let value = raw.trim();
  // URL-kodiertes Token (z. B. %3D statt =): vor dem Verifizieren dekodieren.
  if (value.includes("%") && !looksLikeCompactJws(value)) {
    try {
      const decoded = decodeURIComponent(value);
      if (decoded !== value) value = decoded.trim();
    } catch {
      // Kein gueltiges Prozent-Encoding — Original behalten.
    }
  }
  return value;
}

export interface AppleNotificationClaims {
  iss?: unknown;
  aud?: unknown;
  iat?: unknown;
  jti?: unknown;
  events?: unknown;
  // Legacy payload fields are accepted for compatibility with older Apple
  // notification versions; current notifications use `events` above.
  notificationType?: unknown;
  subtype?: unknown;
  data?: {
    appId?: unknown;
    bundleId?: unknown;
    userInfo?: {
      sub?: unknown;
      email?: unknown;
    };
  };
}

export interface AppleNotificationEvent {
  type?: string;
  subtype?: string;
  sub?: string;
  email?: string;
}

function subjectFingerprint(subject: string | undefined): string | null {
  if (!subject) return null;
  return createHash("sha256").update(subject).digest("hex");
}

function configuredAudiences(): string[] {
  const configured = (process.env["APPLE_S2S_AUDIENCES"] ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  return Array.from(new Set([PRIMARY_APP_ID, ...configured]));
}

/** Apple has emitted object, array, and JSON-string `events` claims. */
export function normaliseAppleEvents(claims: AppleNotificationClaims): AppleNotificationEvent {
  let candidate: unknown = claims.events;
  if (typeof candidate === "string") {
    try {
      candidate = JSON.parse(candidate);
    } catch {
      candidate = undefined;
    }
  }
  if (Array.isArray(candidate)) candidate = candidate[0];

  const event = candidate && typeof candidate === "object" ? candidate as Record<string, unknown> : {};
  return {
    type: typeof event.type === "string"
      ? event.type
      : typeof claims.notificationType === "string"
        ? claims.notificationType
        : undefined,
    subtype: typeof event.subtype === "string"
      ? event.subtype
      : typeof claims.subtype === "string"
        ? claims.subtype
        : undefined,
    sub: typeof event.sub === "string" ? event.sub : undefined,
    email: typeof event.email === "string" ? event.email : undefined,
  };
}

function logNotification(claims: AppleNotificationClaims): void {
  try {
    mkdirSync(logDir, { recursive: true });
    const event = normaliseAppleEvents(claims);
    const legacyUserInfo = claims.data?.userInfo;
    const legacySubject = typeof legacyUserInfo?.sub === "string" ? legacyUserInfo.sub : undefined;
    appendFileSync(
      notificationLog,
      JSON.stringify({
        at: new Date().toISOString(),
        notificationType: event.type ?? null,
        subtype: event.subtype ?? null,
        jti: typeof claims.jti === "string" ? claims.jti : null,
        subjectHash: subjectFingerprint(event.sub ?? legacySubject),
        audience: typeof claims.aud === "string" ? claims.aud : null,
        bundleId: typeof claims.data?.bundleId === "string" ? claims.data.bundleId : null,
      }) + "\n",
    );
  } catch (error) {
    console.error("Apple-Sign-in-Webhook-Log fehlgeschlagen:", error);
  }
}

export async function verifyAppleServerNotification(signedPayload: string): Promise<AppleNotificationClaims> {
  if (!signedPayload || signedPayload.length > MAX_SIGNED_PAYLOAD_LENGTH) {
    throw new Error("Apple signedPayload ist ungueltig.");
  }

  const { payload } = await jwtVerify(signedPayload, appleKeys, {
    issuer: "https://appleid.apple.com",
    audience: configuredAudiences(),
  });
  return payload as AppleNotificationClaims;
}

/**
 * Die JWS aus dem Request: zuerst aus dem geparsten Body, dann aus dem
 * Roh-Body. Apple kann je nach Content-Type JSON oder urlencoded senden;
 * der Roh-Body faengt beides ab, auch wenn express nichts geparst hat.
 */
function extractTokenFromRequest(req: RawRequest): string | null {
  const parsed = extractAppleNotificationPayload(req.body);
  if (parsed) return normaliseToken(parsed);

  const raw = req.rawBody?.toString("utf8") ?? "";
  if (!raw.trim()) return null;

  // JSON: { "payload": "<token>" } — auch bei doppeltem Encoding.
  const asJson = raw.trim().startsWith("{") ? safeJsonParse(raw) : null;
  const fromJson = asJson ? extractAppleNotificationPayload(asJson) : null;
  if (fromJson) return normaliseToken(fromJson);

  // urlencoded: payload=<token>&... — express.urlencoded hat den Wert schon
  // dekodiert; hier nur der Rueckfall fuer ungeparste Requests.
  try {
    const params = new URLSearchParams(raw);
    const fromParams = params.get("payload") ?? params.get("signedPayload");
    if (fromParams) return normaliseToken(fromParams);
  } catch {
    // Kein urlencoded-Format.
  }

  // Manche Sender posten das Token als rohen Request-Body.
  if (looksLikeCompactJws(raw)) return normaliseToken(raw);

  // Doppelt kodiertes JSON: der Wert ist selbst ein JSON-String mit dem
  // eingebetteten Token (kommt in der Praxis nach Proxies vor).
  if (asJson && typeof asJson === "string") {
    const nested = extractAppleNotificationPayload(safeJsonParse(asJson));
    if (nested) return normaliseToken(nested);
  }
  return null;
}

function safeJsonParse(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

router.post("/webhooks/apple", async (req: Request, res) => {
  const signedPayload = extractTokenFromRequest(req as RawRequest);
  if (!signedPayload) {
    console.error(
      "Apple-Sign-in-Webhook: kein Token im Request — Content-Type: %s, Body-Laenge: %d",
      req.headers["content-type"] ?? "-",
      (req as RawRequest).rawBody?.length ?? 0,
    );
    res.status(400).json({ error: "Apple payload fehlt." });
    return;
  }

  try {
    const claims = await verifyAppleServerNotification(signedPayload);
    logNotification(claims);
    res.status(200).json({ ok: true });
  } catch (error) {
    console.error(
      "Apple-Sign-in-Webhook abgelehnt: %s — Token-Laenge %d, gueltige JWS-Form: %s, Content-Type: %s",
      error instanceof Error ? error.message : "unbekannter Fehler",
      signedPayload.length,
      looksLikeCompactJws(signedPayload) ? "ja" : "nein",
      req.headers["content-type"] ?? "-",
    );
    res.status(401).json({ error: "Apple-Benachrichtigung ist ungueltig." });
  }
});

export default router;
