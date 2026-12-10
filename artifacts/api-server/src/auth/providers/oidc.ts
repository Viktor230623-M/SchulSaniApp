import { randomBytes, createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRemoteJWKSet, errors as joseErrors, importPKCS8, jwtVerify, SignJWT } from "jose";
import type { RedirectAuthProvider, AuthResult } from "../types";

/**
 * OIDC-Adapter (Authorization Code mit PKCE).
 *
 * Discovery, State/Nonce und die ID-Token-Pruefung sind die sicherheits-
 * kritischen Teile eines Anmeldewegs per Weiterleitung. Signatur-, JWKS- und
 * Discovery-Verarbeitung sind deshalb nicht selbst gebaut: die Signaturpruefung
 * laeuft ueber `jose` (`createRemoteJWKSet` + `jwtVerify`), Discovery ist ein
 * einfacher JSON-Abruf ohne kryptografischen Anteil.
 *
 * State und Nonce werden serverseitig erzeugt und in `pendingRequests`
 * (In-Memory, pro Adapterinstanz) kurzlebig abgelegt. Ein Eintrag wird beim
 * Rueckweg genau einmal verbraucht (danach geloescht) und laeuft nach
 * `STATE_TTL_MS` von selbst ab. Fehlt der Eintrag oder passt der Nonce-Claim
 * im ID-Token nicht zum gespeicherten Wert, bricht `completeRedirect` ab --
 * es gibt keinen Rueckfall auf einen anderen Anmeldeweg.
 */

const STATE_TTL_MS = 10 * 60 * 1000;

// Feste Obergrenze fuer ausgehende Provider-Abrufe: ein haengender Anbieter
// darf weder den Login blockieren noch unbegrenzt Verbindungen belegen.
const OIDC_FETCH_TIMEOUT_MS = 10_000;

async function fetchWithTimeout(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OIDC_FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

interface PendingRequest {
  nonce: string;
  codeVerifier: string;
  returnTo?: string;
  handoffChallenge?: string;
  linkUserId?: string;
  schoolId?: string;
  createdAt: number;
  bindingHash?: string;
}

interface OidcDiscoveryDocument {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
}

export interface OidcRedirectProviderConfig {
  key: string;
  displayName: string;
  /** Aussteller-URL des Anbieters, ohne Pfad (z. B. https://login.microsoftonline.com/<tenant>/v2.0). */
  issuerUrl: string;
  clientId: string;
  /** Optional: vertrauliche Clients (z. B. Entra ID, Google) senden ein Client-Secret zusaetzlich zu PKCE. */
  clientSecret?: string;
  /** Genau die Weiterleitungs-URL, die beim Anbieter fuer diesen Client registriert ist. */
  redirectUri: string;
  /**
   * Zentrale Callback-Domain im Relay-Modus: Die bei Apple/Google/Microsoft
   * registrierte URL zeigt auf die gemeinsame Domain, nicht auf diese Instanz.
   * Der state-Parameter traegt dann die Instanz-Herkunft als Praefix, damit
   * der Relay den Ruecksprung zurueckschicken kann.
   */
  relay?: { baseUrl: string; instanceOrigin: string };
  /** Ohne Angabe: "openid email profile". "openid" wird immer erzwungen. */
  scopes?: string[];
  /** Anspruch im ID-Token, der die Gruppen traegt. Ohne Angabe: "groups". */
  groupsClaim?: string;
  /** Fuer Google: nur bestaetigte Workspace-Domaenen zulassen. */
  allowedHostedDomains?: string[];
  /** Apple erzeugt das kurzlebige client_secret aus einer .p8-Datei. */
  clientSecretMode?: "static" | "apple-jwt";
  appleTeamId?: string;
  appleKeyId?: string;
  applePrivateKeyPath?: string;
  /** Bundle-ID des nativen iOS-Clients; dessen Identity-Token nennt sie als audience. */
  appleNativeClientId?: string;
  /** Apple kann den Ruecksprung als application/x-www-form-urlencoded senden. */
  responseMode?: "query" | "form_post";
  /**
   * Fuer Aussteller, die keinen email_verified-Anspruch senden, deren Adressen
   * aber aus dem eigenen Verzeichnis stammen (IServ, Keycloak einer Schule).
   * Nur setzen, wenn der Aussteller die Domaene selbst verwaltet.
   */
  emailsAreVerified?: boolean;
}

const APPLE_ISSUER = "https://appleid.apple.com";

/**
 * Pruefschritt, an dem eine Apple-Anmeldung gescheitert ist. Der Client sieht
 * immer dieselbe Meldung; das Log bekommt die Kategorie, damit ein einzelner
 * Fehlversuch zeigt, ob Signatur, Zielgruppe, Nonce oder Code-Tausch hakt.
 */
export type AppleAuthErrorCode =
  | "APPLE_CONFIG_INVALID"
  | "APPLE_TOKEN_MALFORMED"
  | "APPLE_SIGNATURE_INVALID"
  | "APPLE_KEYS_UNAVAILABLE"
  | "APPLE_ISSUER_INVALID"
  | "APPLE_AUDIENCE_INVALID"
  | "APPLE_TOKEN_EXPIRED"
  | "APPLE_CLAIMS_INVALID"
  | "APPLE_NONCE_INVALID"
  | "APPLE_SUBJECT_MISSING"
  | "APPLE_CODE_EXCHANGE_FAILED";

export class AppleAuthError extends Error {
  readonly code: AppleAuthErrorCode;
  constructor(code: AppleAuthErrorCode, message: string) {
    super(message);
    this.name = "AppleAuthError";
    this.code = code;
  }
}

function appleErrorFromJose(err: unknown): AppleAuthError {
  if (err instanceof AppleAuthError) return err;
  if (err instanceof joseErrors.JWTExpired) {
    return new AppleAuthError("APPLE_TOKEN_EXPIRED", "Apple-Token ist abgelaufen.");
  }
  if (err instanceof joseErrors.JWTClaimValidationFailed) {
    if (err.claim === "iss") return new AppleAuthError("APPLE_ISSUER_INVALID", "Apple-Token hat einen fremden Aussteller.");
    if (err.claim === "aud") {
      return new AppleAuthError("APPLE_AUDIENCE_INVALID", "Apple-Token ist fuer eine andere Client-ID ausgestellt.");
    }
    return new AppleAuthError("APPLE_CLAIMS_INVALID", `Apple-Token-Anspruch "${err.claim}" ist ungueltig (${err.reason}).`);
  }
  if (
    err instanceof joseErrors.JWSSignatureVerificationFailed ||
    err instanceof joseErrors.JWKSNoMatchingKey ||
    err instanceof joseErrors.JWKSMultipleMatchingKeys ||
    err instanceof joseErrors.JOSEAlgNotAllowed
  ) {
    return new AppleAuthError("APPLE_SIGNATURE_INVALID", "Apple-Token-Signatur ist nicht gueltig.");
  }
  if (err instanceof joseErrors.JWSInvalid || err instanceof joseErrors.JWTInvalid) {
    return new AppleAuthError("APPLE_TOKEN_MALFORMED", "Apple-Token ist kein gueltiges JWT.");
  }
  // Uebrig bleiben Abruf- und Formatfehler der Apple-Schluessel (Timeout, Netz,
  // unlesbares JWKS) -- dann liegt es nicht am Token.
  const detail = err instanceof Error ? err.name : "unbekannt";
  return new AppleAuthError("APPLE_KEYS_UNAVAILABLE", `Apple-Schluessel nicht abrufbar (${detail}).`);
}

/**
 * Einzeilige Logbeschreibung eines Anmeldefehlers. Bewusst nicht das
 * Fehlerobjekt selbst: jose-Fehler tragen den kompletten Token-Payload (sub,
 * E-Mail) als Eigenschaft, und console.error wuerde ihn mitschreiben.
 */
export function authFailureSummary(err: unknown): string {
  if (err instanceof AppleAuthError) return err.code;
  if (err instanceof joseErrors.JOSEError) return err.code;
  if (err instanceof Error) return err.name.replace(/[^A-Za-z0-9_$]/g, "").slice(0, 80) || "Error";
  return "unbekannter Fehler";
}

function generateCodeVerifier(): string {
  // RFC 7636: 43-128 Zeichen aus [A-Z a-z 0-9 - . _ ~]. base64url liefert
  // genau dieses Alphabet (ohne Padding) und 43 Zeichen aus 32 Byte Entropie.
  return randomBytes(32).toString("base64url");
}

function codeChallengeFromVerifier(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

function generateOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * OIDC-Anmeldeweg als Adapter.
 *
 * `beginRedirect` erzeugt State, Nonce und PKCE-Verifier, legt sie kurzlebig
 * ab und liefert die Authorization-URL des Anbieters. `completeRedirect`
 * prueft State gegen den abgelegten Eintrag, tauscht den Code gegen Tokens,
 * prueft das ID-Token gegen JWKS (Signatur, Aussteller, Zielgruppe, Ablauf)
 * und gegen den gespeicherten Nonce, und bildet die Claims auf dieselbe
 * Nutzerprojektion ab, die auch der IServ-Formularweg liefert.
 */
export function createOidcRedirectProvider(cfg: OidcRedirectProviderConfig): RedirectAuthProvider {
  const { key, displayName, issuerUrl, clientId, clientSecret, redirectUri, relay } = cfg;
  const scopes = Array.from(new Set(["openid", ...(cfg.scopes ?? ["email", "profile"])]));
  // Im Relay-Modus laeuft der komplette Weiterlauf ueber die zentrale Domain:
  // die beim Anbieter registrierte redirect_uri zeigt dorthin, der state
  // traegt die Herkunft dieser Instanz als Praefix vor dem eigentlichen Token.
  const relayCallbackUri = relay ? `${relay.baseUrl.replace(/\/$/, "")}/api/auth/${key}/callback` : undefined;
  const callbackUri = relayCallbackUri ?? redirectUri;
  const normalizedIssuer = issuerUrl.replace(/\/$/, "");
  const isGoogle = normalizedIssuer === "https://accounts.google.com";
  const isApple = normalizedIssuer === APPLE_ISSUER;
  // Microsoft v2.0 kennt neben festen Tenants auch die uebergreifenden
  // Authorities common/organizations/consumers. Deren Discovery-Dokument
  // nennt den Issuer als Platzhalter "{tenantid}" -- das echte ID-Token
  // traegt den konkreten Mandanten. Fuer diese Authorities wird der Issuer
  // deshalb gegen das Mandanten-Muster statt gegen doc.issuer geprueft.
  const isMicrosoftWildcard =
    /^https:\/\/login\.microsoftonline\.com\/(common|organizations|consumers)\/v2\.0$/.test(normalizedIssuer);
  const usesAppleJwt = cfg.clientSecretMode === "apple-jwt";
  if (isApple && cfg.clientSecretMode !== "apple-jwt") {
    throw new Error(`Apple-Anmeldeweg "${key}" braucht clientSecretMode "apple-jwt".`);
  }
  if (usesAppleJwt && (!cfg.appleTeamId || !cfg.appleKeyId || !cfg.applePrivateKeyPath)) {
    throw new Error(`Apple-JWT-Konfiguration fuer "${key}" ist unvollstaendig.`);
  }

  const pendingRequests = new Map<string, PendingRequest>();
  let appleSecret: { value: string; expiresAt: number } | undefined;

  function pruneExpired(now: number): void {
    for (const [state, entry] of pendingRequests) {
      if (now - entry.createdAt > STATE_TTL_MS) pendingRequests.delete(state);
    }
  }

  let discoveryPromise: Promise<OidcDiscoveryDocument> | undefined;
  let jwksSet: ReturnType<typeof createRemoteJWKSet> | undefined;
  let appleNativeJwks: ReturnType<typeof createRemoteJWKSet> | undefined;

  async function discover(): Promise<OidcDiscoveryDocument> {
    if (!discoveryPromise) {
      discoveryPromise = (async () => {
        const discoveryUrl = `${issuerUrl.replace(/\/$/, "")}/.well-known/openid-configuration`;
        const resp = await fetchWithTimeout(discoveryUrl, { headers: { Accept: "application/json" } });
        if (!resp.ok) throw new Error(`Discovery fuer Anmeldeweg "${key}" fehlgeschlagen (${resp.status}).`);
        const doc = (await resp.json()) as Partial<OidcDiscoveryDocument>;
        if (!doc.issuer || !doc.authorization_endpoint || !doc.token_endpoint || !doc.jwks_uri) {
          throw new Error(`Discovery-Dokument fuer Anmeldeweg "${key}" ist unvollstaendig.`);
        }
        return doc as OidcDiscoveryDocument;
      })().catch((err) => {
        // Beim naechsten Versuch erneut probieren statt einen fehlgeschlagenen
        // Abruf dauerhaft im Speicher zu behalten.
        discoveryPromise = undefined;
        throw err;
      });
    }
    return discoveryPromise;
  }

  function jwks(doc: OidcDiscoveryDocument): ReturnType<typeof createRemoteJWKSet> {
    if (!jwksSet) {
      jwksSet = createRemoteJWKSet(new URL(doc.jwks_uri));
    }
    return jwksSet;
  }

  async function resolveClientSecret(): Promise<string | undefined> {
    if (!usesAppleJwt) return clientSecret;
    if (appleSecret && appleSecret.expiresAt > Date.now() + 60_000) return appleSecret.value;

    const privateKey = await readFile(cfg.applePrivateKeyPath!, "utf8");
    const signingKey = await importPKCS8(privateKey, "ES256");
    const now = Math.floor(Date.now() / 1000);
    const value = await new SignJWT({})
      .setProtectedHeader({ alg: "ES256", kid: cfg.appleKeyId! })
      .setIssuedAt(now)
      .setIssuer(cfg.appleTeamId!)
      .setAudience("https://appleid.apple.com")
      .setSubject(clientId)
      .setExpirationTime(now + 60 * 60)
      .sign(signingKey);
    appleSecret = { value, expiresAt: (now + 60 * 60) * 1000 };
    return value;
  }

  return {
    key,
    displayName,
    type: "oidc-redirect",

    async beginRedirect(options = {}) {
      const doc = await discover();

      const opaque = generateOpaqueToken();
      const nonce = generateOpaqueToken();
      const codeVerifier = generateCodeVerifier();
      const codeChallenge = codeChallengeFromVerifier(codeVerifier);
      const browserBinding = options.bindBrowser ? generateOpaqueToken() : undefined;

      pruneExpired(Date.now());
      // Der Praefix steht vor dem eigentlichen Token, damit der Relay den
      // Ruecksprung ohne eigene Zustaende weiterleiten kann. Beim Zurueckkommen
      // wird er wieder abgetrennt, bevor der Token im pendingRequests nach-
      // geschlagen wird.
      const state = relay ? `${relay.instanceOrigin}|${opaque}` : opaque;
      pendingRequests.set(opaque, {
        nonce,
        codeVerifier,
        returnTo: options.returnTo,
        handoffChallenge: options.handoffChallenge,
        linkUserId: options.linkUserId,
        schoolId: options.schoolId,
        createdAt: Date.now(),
        bindingHash: browserBinding ? createHash("sha256").update(browserBinding).digest("hex") : undefined,
      });

      const url = new URL(doc.authorization_endpoint);
      url.searchParams.set("response_type", "code");
      url.searchParams.set("client_id", clientId);
      url.searchParams.set("redirect_uri", callbackUri);
      url.searchParams.set("scope", scopes.join(" "));
      url.searchParams.set("state", state);
      url.searchParams.set("nonce", nonce);
      url.searchParams.set("code_challenge", codeChallenge);
      url.searchParams.set("code_challenge_method", "S256");
      if (cfg.responseMode === "form_post") url.searchParams.set("response_mode", "form_post");

      return { redirectUrl: url.toString(), browserBinding };
    },

    async completeRedirect(params: Record<string, string>): Promise<AuthResult> {
      if (params["error"]) {
        throw new Error(`Anbieter meldet Fehler: ${params["error"]}`);
      }

      const state = params["state"];
      const code = params["code"];
      if (!state || !code) {
        throw new Error("State oder Code fehlt in der Rueckantwort.");
      }

      // Im Relay-Modus muss der Praefix die eigene Herkunft tragen. Ein State
      // mit fremdem Praefix ist kein echter Ruecksprung, sondern ein Versuch,
      // die Anmeldung einer anderen Instanz hier zu verarbeiten -- abgebrochen
      // wird mit demselben Fehler wie ein unbekannter State, ohne zu verraten,
      // woran es lag.
      if (relay && !state.startsWith(`${relay.instanceOrigin}|`)) {
        throw new Error("Unbekannter oder abgelaufener State -- Anmeldung abgebrochen.");
      }
      const opaque = relay ? state.slice(state.indexOf("|") + 1) : state;

      pruneExpired(Date.now());
      const pending = pendingRequests.get(opaque);
      // Einmalig verbrauchen -- unabhaengig davon, ob der weitere Ablauf
      // gelingt. Ein zweiter Versuch mit demselben State darf nicht greifen.
      pendingRequests.delete(opaque);
      if (!pending) {
        throw new Error("Unbekannter oder abgelaufener State -- Anmeldung abgebrochen.");
      }

      const doc = await discover();

      const tokenBody = new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: callbackUri,
        client_id: clientId,
        code_verifier: pending.codeVerifier,
      });

      const tokenHeaders: Record<string, string> = {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      };
      const resolvedClientSecret = await resolveClientSecret();
      if (isApple && resolvedClientSecret) {
        tokenBody.set("client_secret", resolvedClientSecret);
      } else if (resolvedClientSecret) {
        tokenHeaders["Authorization"] = `Basic ${Buffer.from(`${clientId}:${resolvedClientSecret}`).toString("base64")}`;
      }

      const tokenResp = await fetchWithTimeout(doc.token_endpoint, {
        method: "POST",
        headers: tokenHeaders,
        body: tokenBody.toString(),
      });
      if (!tokenResp.ok) {
        if (isApple) {
          // Apples OAuth-Fehlercode (invalid_client, invalid_grant, ...) ist kein
          // Geheimnis und unterscheidet Schluessel-/Client-ID-Fehler von einem
          // verbrauchten Code.
          const body = (await tokenResp.json().catch(() => ({}))) as { error?: unknown };
          const oauthError = typeof body.error === "string" ? body.error.slice(0, 64) : "ohne Fehlercode";
          throw new AppleAuthError(
            "APPLE_CODE_EXCHANGE_FAILED",
            `Token-Austausch bei Apple fehlgeschlagen (${tokenResp.status}, ${oauthError}).`,
          );
        }
        throw new Error(`Token-Austausch fuer Anmeldeweg "${key}" fehlgeschlagen (${tokenResp.status}).`);
      }
      const tokenSet = (await tokenResp.json()) as { id_token?: string };
      if (!tokenSet.id_token) {
        throw new Error(`Anbieter "${key}" hat kein ID-Token geliefert.`);
      }

      const keySet = jwks(doc);
      const { payload } = await jwtVerify(tokenSet.id_token, keySet, {
        // Microsoft-Wildcard-Authorities pruefen den Issuer unten gegen das
        // Muster; der doc.issuer ist dort nur ein Platzhalter.
        ...(isMicrosoftWildcard ? {} : { issuer: doc.issuer }),
        audience: clientId,
      }).catch((err: unknown) => {
        throw isApple ? appleErrorFromJose(err) : err;
      });
      if (isMicrosoftWildcard) {
        const issuer = payload.iss;
        if (typeof issuer !== "string" || !/^https:\/\/login\.microsoftonline\.com\/[0-9a-fA-F-]{36}\/v2\.0\/?$/.test(issuer)) {
          throw new Error(`Token-Aussteller fuer Anmeldeweg "${key}" ist kein Microsoft-Mandant.`);
        }
      }

      if (payload["nonce"] !== pending.nonce) {
        const message = "Nonce im ID-Token stimmt nicht mit der Anfrage ueberein -- Anmeldung abgebrochen.";
        throw isApple ? new AppleAuthError("APPLE_NONCE_INVALID", message) : new Error(message);
      }

      const sub = payload.sub;
      if (!sub || typeof sub !== "string") {
        throw new Error("ID-Token enthaelt keinen sub-Claim.");
      }

      // Apple schickt den Anspruch als Zeichenkette, Entra ID gar nicht -- dort
      // sagt xms_edov aus, dass der Mandant die Domaene nachgewiesen hat.
      const verifiedEmail =
        payload["email_verified"] === true ||
        payload["email_verified"] === "true" ||
        payload["xms_edov"] === true ||
        cfg.emailsAreVerified === true;
      const hostedDomain = typeof payload["hd"] === "string" ? payload["hd"].trim().toLowerCase() : "";
      const allowedHostedDomains = (cfg.allowedHostedDomains ?? []).map((domain) => domain.trim().toLowerCase()).filter(Boolean);
      if (isGoogle && allowedHostedDomains.length > 0 && !allowedHostedDomains.includes(hostedDomain)) {
        throw new Error("Google-Konto gehoert nicht zu einer erlaubten Workspace-Domaene.");
      }

      let email = typeof payload["email"] === "string" && (!isGoogle || verifiedEmail) ? payload["email"] : "";
      // Nur die Adresse aus dem signierten Token zaehlt als geprueft. Der
      // Apple-Rumpf unten kommt ueber den Browser und ist manipulierbar.
      let emailVerified = Boolean(email) && verifiedEmail;
      let firstName = typeof payload["given_name"] === "string" ? payload["given_name"] : "";
      let lastName = typeof payload["family_name"] === "string" ? payload["family_name"] : "";

      // Apple liefert den Namen nur beim ersten Login als JSON im Ruecksprung.
      // Der ID-Token bleibt die autoritative Quelle fuer die Identitaet.
      if (isApple && params["user"]) {
        try {
          const appleUser = JSON.parse(params["user"]) as {
            email?: unknown;
            name?: { firstName?: unknown; lastName?: unknown };
          };
          if (!email && typeof appleUser.email === "string") {
            email = appleUser.email;
            emailVerified = false;
          }
          if (!firstName && typeof appleUser.name?.firstName === "string") firstName = appleUser.name.firstName;
          if (!lastName && typeof appleUser.name?.lastName === "string") lastName = appleUser.name.lastName;
        } catch {
          // Ein unlesbarer Namensrumpf darf die bereits verifizierte Anmeldung nicht brechen.
        }
      }

      // Anbieter liefern den Anspruch entweder als Liste oder, seltener, als
      // einzelnen Wert. Alles andere zaehlt als keine Gruppe.
      const rawGroups = payload[cfg.groupsClaim ?? "groups"];
      const groups = Array.isArray(rawGroups)
        ? rawGroups.filter((g): g is string => typeof g === "string")
        : typeof rawGroups === "string"
          ? [rawGroups]
          : [];

      return {
        subject: sub,
        profile: { firstName, lastName, email, emailVerified, phone: "", groups },
        returnTo: pending.returnTo,
        handoffChallenge: pending.handoffChallenge,
        linkUserId: pending.linkUserId,
        schoolId: pending.schoolId,
        browserBindingHash: pending.bindingHash,
      };
    },

    // Der native App-Login kennt keinen Redirect: Die App bekommt das
    // Identity-Token direkt von Apple und schickt es hierher. Verifiziert wird
    // gegen dieselben Apple-JWKS, aber mit der Bundle-ID des Apps als
    // Zielgruppe statt der Services-ID des Web-Clients.
    async verifyNativeToken({ identityToken, nonce, fullName, email: claimedEmail }) {
      if (!cfg.appleNativeClientId) {
        throw new AppleAuthError("APPLE_CONFIG_INVALID", `Apple-Anmeldeweg "${key}" hat keine appleNativeClientId.`);
      }
      if (!appleNativeJwks) {
        appleNativeJwks = createRemoteJWKSet(new URL(`${APPLE_ISSUER}/auth/keys`));
      }
      const { payload } = await jwtVerify(identityToken, appleNativeJwks, {
        issuer: APPLE_ISSUER,
        audience: cfg.appleNativeClientId,
        algorithms: ["RS256"],
      }).catch((err: unknown) => {
        throw appleErrorFromJose(err);
      });
      // Apple uebernimmt den Nonce der App unveraendert ins Token
      // (expo-apple-authentication reicht ihn ungehasht an ASAuthorization weiter).
      if (typeof payload["nonce"] !== "string" || payload["nonce"] !== nonce) {
        throw new AppleAuthError("APPLE_NONCE_INVALID", "Nonce im Apple-Token stimmt nicht ueberein -- Anmeldung abgebrochen.");
      }
      const sub = payload.sub;
      if (!sub || typeof sub !== "string") {
        throw new AppleAuthError("APPLE_SUBJECT_MISSING", "Apple-Token enthaelt keinen sub-Claim.");
      }
      // Die Adresse kommt aus dem verifizierten Token, nicht aus dem Client:
      // der schickt sie nur mit, weil Apple sie beim Erst-Login ausserhalb des
      // Tokens zurueckgibt. Ein manipulierter Client darf sie nicht setzen.
      let email = typeof payload["email"] === "string" ? payload["email"] : "";
      let emailVerified =
        Boolean(email) && (payload["email_verified"] === true || payload["email_verified"] === "true");
      if (!email && typeof claimedEmail === "string") {
        email = claimedEmail;
        emailVerified = false;
      }
      return {
        subject: sub,
        profile: {
          firstName: fullName?.givenName ?? "",
          lastName: fullName?.familyName ?? "",
          email,
          emailVerified,
          phone: "",
        },
      };
    },
  };
}
