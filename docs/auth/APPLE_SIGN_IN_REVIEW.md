# Apple Sign In Review

Date: 2026-10-08 · Branch `fix/apple-sign-in` · Base `origin/main` `dbb17ed`

Scope: Sign in with Apple only (native iOS, web, Android via the web flow). Nothing deployed, nothing changed on the
production server or in the Apple Developer Portal. Production was only **read** (log lines, provider config without
secret fields) to find the failing step.

## Root Cause

The native iOS flow works. The **web/redirect flow** (browser, Android, iOS fallback) is broken by two independent
defects. Either one alone is enough to stop the login.

1. **Apple rejects the web client ID (configuration / portal).** The production provider uses
   `clientId = com.schulsaniapp.app`, which is the iOS bundle ID (App ID). Apple's web authorization only accepts a
   **Services ID** whose Return URL matches `redirect_uri`. Evidence:
   - The nginx access log over 14 days has `GET /api/auth/apple/start 302` (2026-10-02), but **no**
     `/api/auth/apple/callback` request ever: Apple never sent the browser back.
   - Probe of the public authorize endpoint with exactly the production parameters:
     `errorCode "invalid_request"` / "Invalid client id or web redirect url." A non-existent client ID gives
     `invalid_client` instead, so the App ID exists but is not usable as a web client for that URL.
2. **The callback was rejected by the CSRF middleware (code).** With `response_mode=form_post`, Apple's page posts the
   form from `https://appleid.apple.com` (`Referrer-Policy: origin`, so the browser sends
   `Origin: https://appleid.apple.com`). The global `/api` origin check (`middlewares/csrf.ts`) answered **403
   "CSRF check failed"** before state, PKCE and nonce were even checked, without any log line. Reproduced by
   `middlewares/csrf.test.ts` (failed before the fix). In relay mode it was masked: the relay does not forward
   `Origin`.

Related defects found while tracing (fixed in the same branch):

3. **PII in logs.** `console.error("Apple-Anmeldung abgebrochen:", err)` printed the jose error object, which carries
   the full token payload (`sub`, e-mail) as a property. Failures were also not categorized.
4. **Unverified e-mail overwrote a verified one.** On a returning Apple login whose token has no `email`, the
   reconciliation took the e-mail the client sent (or the web form `user` field) and **kept the verified timestamp of
   the old address**. Reproduced by `routes/auth.apple.http.test.ts` (failed before the fix).

Historic note: the only Apple error in the server logs (2026-08-23, review instance) was
`Apple-Anmeldeweg "google" hat keine appleNativeClientId`, the provider lookup bug that is already fixed on `main`
(lookup by `key === "apple"`).

## Supported Flows

| Flow | Client ID / audience | Callback | Implementation |
|---|---|---|---|
| iOS native (device, `isAvailableAsync()`) | `appleNativeClientId` = bundle ID `com.schulsaniapp.app` | none (token in app) | `app/login.tsx` `handleAppleNative` → `POST /api/auth/apple/native/start` → `AppleAuthentication.signInAsync({ nonce })` → `POST /api/auth/apple/native/complete` → `verifyNativeToken` |
| Web (browser) | `clientId` = **Services ID** (to be created) | `redirectUri` = `https://schulsaniapp.com/api/auth/apple/callback`, `form_post` | `GET /api/auth/apple/start` → Apple → `POST /api/auth/apple/callback` → `completeRedirect` → session cookie → redirect to `ALLOWED_ORIGINS[0]` |
| Android / iOS fallback (simulator, Expo Go) | same Services ID as web | same callback, then `paramedic-app://login?code=…` | `handleRedirect` → `WebBrowser.openAuthSessionAsync` → callback → one-time native handoff → `POST /api/auth/native-session` |
| Relay mode (optional, not used in production) | same Services ID | `AUTH_RELAY_BASE_URL/api/auth/apple/callback` | `ops/relay/server.js` forwards to the instance in the state prefix |

## Native iOS

- Nonce: server-generated (`randomBytes(24)`), stored in `appleNativeNonces` (10 min, single use). The app passes it
  unchanged to `signInAsync`. `expo-apple-authentication` sets `request.nonce = options.nonce` without hashing, so
  Apple returns the same string in the token. The backend compares raw values.
- Verification: Apple JWKS, `iss = https://appleid.apple.com`, `aud = appleNativeClientId`, `exp`, now restricted to
  `RS256`; nonce must be a string and equal; `sub` required.
- E-mail: only the token's e-mail counts as verified. The client-supplied e-mail (Apple returns it outside the token
  on the first login) is unverified, and after this fix it only fills an empty field.
- Name: Apple gives it only on the first login; empty names on later logins never overwrite stored names.
- Cancellation: `ERR_REQUEST_CANCELED` shows nothing and is not an error.
- Capability: `app.config.ts` `usesAppleSignIn: true` adds the entitlement in EAS builds.
- Production evidence: `POST /api/auth/apple/native/start 200` and `/native/complete 200` on 2026-10-02 (nginx log).
  A real device completed a native Apple login against production at least once.

## Web

- `beginRedirect`: `state` (32 random bytes, server-side, single use, 10 min TTL), `nonce`, PKCE S256,
  `response_mode=form_post`, scopes `openid email name`.
- `completeRedirect`: state consumed once; code exchange with `client_id`, `redirect_uri` (identical to authorize),
  `code_verifier` and the ES256 client secret; ID token verified against Apple JWKS (`iss`, `aud = clientId`, `exp`);
  nonce compared to the stored one.
- Session: httpOnly cookie, `SameSite=Lax`, set on the top-level response to Apple's POST (allowed for top-level
  navigations), then redirect to the instance origin.
- Fixed: the CSRF middleware now lets `POST /api/auth/<provider>/callback` through. That route authenticates by state +
  PKCE + nonce and reads no cookies. All other write routes keep the origin check (tested).

## Android

No native Apple SDK. The provider list shows Apple as a normal redirect button; Android uses the web flow through the
system browser (`openAuthSessionAsync`) and returns via `paramedic-app://login` plus a one-time handoff code
(`handoffChallenge` = SHA-256 of a device-held verifier). It needs the same Services ID as the web, and it is fixed by
the same two changes.

## Client ID / Audience Model

- `appleNativeClientId` = iOS bundle ID `com.schulsaniapp.app`, the audience of native identity tokens. Correct in
  production.
- `clientId` = Services ID, the audience of web ID tokens and `sub` of the client secret JWT. **Wrong in production**
  (set to the bundle ID).
- Both audiences are supported explicitly and separately. A web-audience token is rejected on the native path and vice
  versa (tests `APPLE_AUDIENCE_INVALID` in both directions). Audience validation is never disabled.
- Apple issues the same `sub` for the App ID and a Services ID that is grouped with it as primary App ID, so a user
  keeps one identity across native and web (`user_identities` key: school + `apple` + `sub`).
- Startup now warns if `clientId === appleNativeClientId` (`auth/registry.ts`).

## Redirect Model

| Source | Value |
|---|---|
| Production provider config `redirectUri` | `https://schulsaniapp.com/api/auth/apple/callback` |
| Production `ALLOWED_ORIGINS` | `https://schulsaniapp.com` (no relay) |
| Callback route | `GET`/`POST /api/auth/:provider/callback` |
| Example config | `https://sani.beispielschule.example/api/auth/apple/callback` (placeholder) |
| Native return | `paramedic-app://login` (`app.json` scheme), validated by `isAllowedNativeReturnUrl` |

https, no `www`, no trailing slash. The Services ID's Return URL must be **exactly**
`https://schulsaniapp.com/api/auth/apple/callback`. The `redirect_uri` sent in authorize and token exchange is the
same constant (`callbackUri`), which the web test asserts.

## Backend Verification

| Check | Native | Web |
|---|---|---|
| Signature against Apple JWKS (`createRemoteJWKSet`) | yes, RS256 only | yes |
| `iss = https://appleid.apple.com` | yes | yes (`doc.issuer`) |
| `aud` | bundle ID | Services ID |
| `exp` | yes (jose) | yes |
| `nonce` | yes, single-use server nonce | yes, per state |
| `sub` present | yes | yes |
| Client secret | n/a | ES256, `kid` = Key ID, `iss` = Team ID, `sub` = clientId, `aud` = Apple, 1 h, cached |

Categorized log lines (no tokens, no codes, no payload):
`APPLE_CONFIG_INVALID`, `APPLE_TOKEN_MALFORMED`, `APPLE_SIGNATURE_INVALID`, `APPLE_KEYS_UNAVAILABLE`,
`APPLE_ISSUER_INVALID`, `APPLE_AUDIENCE_INVALID`, `APPLE_TOKEN_EXPIRED`, `APPLE_CLAIMS_INVALID`,
`APPLE_NONCE_INVALID`, `APPLE_SUBJECT_MISSING`, `APPLE_CODE_EXCHANGE_FAILED` (with Apple's OAuth error code, e.g.
`invalid_client`). Format: `Apple-Anmeldung abgebrochen: APPLE_…: <text>` and
`OIDC-Anmeldung abgebrochen (apple): APPLE_…: <text>`. The client still gets the same generic 401.

## Nonce / State

- Native nonce: unpredictable, single use (deleted before verification), 10 min TTL, replay test → 401.
- Web state: unpredictable, single use, 10 min TTL, replay test → 401; relay prefix checked against the own origin.
- State is **not bound to the browser session** (no cookie). This is the same for Google/Microsoft today. See risks.
- Both stores are in-process `Map`s, so they need one API process (`instances: 1`, fork), which is true in production.

## Account Linking

- Identity = (school, `apple`, `sub`). E-mail is never the permanent key.
- First login creates a member account (`DEFAULT_MEMBER_ROLE`, not approved) when the school has an approved owner.
  Never Owner and never Leitung (tested).
- Existing account, same e-mail: linked only if **both** the token e-mail is verified and the existing account's
  e-mail is verified. Otherwise 409 `EMAIL_IN_USE` and no silent merge (tested with a client-claimed e-mail).
- Already-linked Apple user: same account, `lastUsedAt` updated (tested).
- Explicit linking from settings (`linkUserId` via state) refuses a `sub` that belongs to another account (existing
  code path, unchanged).
- Tenancy: in single-school mode a client-supplied `schoolId` is ignored; the same Apple `sub` at another school is a
  separate, unapproved account (tested).
- Owner bootstrap: only when a school has **no approved owner** (fresh install). D5 (`LAST_OWNER` 409) prevents a
  school from losing its last owner, so the old bootstrap bug cannot reappear through Apple.
- Private relay addresses are stored like any other address (tested).

## Tests

New or extended (synthetic keys and tokens only, generated per run):

- `artifacts/api-server/src/middlewares/csrf.test.ts`: Apple form_post from `appleid.apple.com` passes; foreign
  origins on other write routes are still 403.
- `artifacts/api-server/src/auth/providers/oidc.apple.test.ts` (21, real RS256/ES256 crypto): native valid / first
  login / returning without e-mail and name / private relay / client e-mail unverified; wrong issuer, wrong audience
  (Services ID on native), expired, malformed, foreign signature, unknown `kid`, HS256, wrong or missing nonce,
  missing `sub`, missing config, JWKS unavailable; web authorize parameters, code exchange with verified ES256 client
  secret, bundle-ID audience rejected on web, nonce mismatch, state replay, form e-mail unverified, Apple
  `invalid_client` → `APPLE_CODE_EXCHANGE_FAILED`; log summary contains no payload.
- `artifacts/api-server/src/routes/auth.apple.http.test.ts` (10, real routes + Postgres): first login, returning
  login, verified e-mail not replaced, nonce replay, audience error categorized and token not logged, linking,
  no merge on claimed e-mail, tenancy (2), full web form_post callback with session cookie and state replay.
- `artifacts/api-server/src/auth/registry.test.ts`: warning for bundle ID as web client ID.
- Mutation checks: removing the native audience or nonce check makes the suite fail.

## Device Validation

- **CODE VERIFIED**: all checks above, `pnpm run verify` (see handoff).
- **END-TO-END DEVICE VERIFIED: no.** No device test in this session. A real iPhone completed the native flow against
  production on 2026-10-02 (server log only, pre-fix code; the native path is functionally unchanged apart from
  `RS256` and error categories). The web/Android flow cannot work end-to-end until the Services ID exists.

## Apple Developer Portal Requirements

To be done by the account holder (nothing was changed automatically; no secrets needed here):

1. **Identifiers → App IDs → `com.schulsaniapp.app`**: confirm "Sign In with Apple" is enabled
   ("Enable as a primary App ID").
2. **Identifiers → + → Services IDs**: create one (suggested identifier `com.schulsaniapp.web`; any free reverse-DNS
   name works). Enable "Sign In with Apple" → Configure:
   - Primary App ID: `com.schulsaniapp.app`
   - Domains and Subdomains: `schulsaniapp.com`
   - Return URLs: `https://schulsaniapp.com/api/auth/apple/callback` (exactly; no trailing slash)
3. **Keys**: the existing Sign in with Apple key (the `.p8` already on the server) must have "Sign In with Apple"
   enabled with the same primary App ID. A key created for the App ID group also covers its Services IDs; no new key
   is needed unless that key was disabled.
4. Production config (owner, at deploy time): in `/etc/schulsani/auth-providers.json` set the `apple` entry's
   `clientId` to the new Services ID; keep `appleNativeClientId = com.schulsaniapp.app`. The review instance file
   (`auth-providers-review.json`) has the same issue. Then restart the API. Do not change Team ID / Key ID / key path.

## Remaining Risks

- **Web state not browser-bound (login CSRF).** An attacker could make a victim's browser finish the attacker's own
  Apple login. This affects all OIDC providers, and fixing it needs a state cookie that survives a cross-site POST
  (`SameSite=None`) and the relay. It is a separate change.
- In-memory nonce/state/handoff stores: a restart between start and callback fails that one login; more than one API
  process breaks them.
- iOS fallback in the simulator / Expo Go uses the web flow, so it only works after the portal change.
- The PR changes no client code. The installed app needs no update for these fixes.

## Release Status

**PORTAL CONFIG REQUIRED.** The code fixes are complete and tested. Native iOS has server-side evidence of working.
Web and Android need the Services ID (portal), the production `clientId` change and a deploy of this branch, followed
by a device test (iPhone native + Safari web + Android).
