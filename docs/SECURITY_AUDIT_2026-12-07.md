# SchulSaniApp security and exploit audit

Audit date: 2026-12-07. Branch under review: `codex/chat-workspace-redesign` (working tree, uncommitted changes included), based on `6e639c1`.
No production system, database, or patient record was accessed, modified or queried during this audit. All checks ran against the local checkout and local dependency tree.

Finding IDs here use an `A` prefix deliberately: the earlier `docs/SECURITY_UI_RELEASE_AUDIT_2026-10-22.md` uses `S1`–`S4` for different issues, and the two sets must not be confused.

## Executive summary

The reviewed code is a hardened target. The API enforces tenant scope on every route inspected, derives role and ownership from the database on each request instead of trusting the token, binds sessions to server-side rows that can be revoked, runs OIDC with server-side state/nonce/PKCE, signs and verifies its webhooks, and defends the one client-controlled outbound URL (Web Push) against SSRF including DNS rebinding. I did not find a remotely exploitable authentication bypass, tenant-isolation break, injection, or deserialization flaw in the reviewed surface.

Nine items are recorded below. Two are medium, three are low, four are informational. The three that need attention soonest:

- the setup assistant, which runs privileged and serves its one-time token over plain HTTP on all interfaces (A1);
- a forged `X-Forwarded-For` bypassing every per-IP limit, conditional on the API being reachable without its reverse proxy (A2);
- a release gate that is currently red for 13 unexcepted dependency advisories (A3).

One further observation that is not a vulnerability but matters for the report: the working tree already contains, uncommitted, three hardening changes that directly reduce A2 and related exposure — `artifacts/api-server/src/index.ts` now binds `127.0.0.1`, `helmet` is configured explicitly, and the relay validates its proxy peer before trusting `X-Forwarded-For`. They are not part of any commit yet, so a fresh checkout or a `git clean` loses them. That work should land before the next deployment.

## Method

- Static review of the Express API: middleware order, session and token handling, all route registrations, tenant scoping in `missions`, `incidentReports`, `exports`, `chat`, `crypto`, `users`, `roles`, `activity`, `notifications`, `schoolSettings`, `status`, `webhooks` and `appleNotifications`.
- Static review of the Expo client's secret storage, key handling, error surface and web shell.
- Static review of the installer (`ops/install`), the nginx templates, the relay, and the CI workflows.
- Dependency audit with `pnpm audit` and with the repository's own gate, `node scripts/check_audit.mjs`.
- One runtime measurement: the behaviour of `trust proxy` for the installed `express@5.2.1` plus `proxy-addr@2.0.8`, to confirm what `req.ip` returns for a forged header.
- Spot check for credential material in tracked files and for a working secret scanner.

Not performed, and therefore not claimed: live exploitation, authenticated penetration testing against a running instance, dynamic scanning, fuzzing, mobile-device testing, App Store configuration review, or any production verification.

## Findings

| ID | Severity | Title | Status |
| --- | --- | --- | --- |
| A1 | Medium | Setup assistant serves a privileged one-time token over plain HTTP on all interfaces | Open |
| A2 | Medium (deployment-conditional) | `trust proxy` default of one hop allows rate-limit bypass via forged `X-Forwarded-For` | Mitigated in working tree, uncommitted |
| A3 | Low (release blocker) | Dependency gate fails: 13 unexcepted advisories | Open |
| A4 | Low | Missing CSP on the app shell; no security headers at all on a self-hosted shell | Open |
| A5 | Low | Web client persists error text in `localStorage` and renders stack traces on screen | Open |
| A6 | Info | Export addenda lookup is not tenant-scoped in the query itself | Accepted, defence-in-depth |
| A7 | Info | Meeting sign-up names are returned to every member of the school | Accepted, worth a decision |
| A8 | Info | Account-existence residual signal on `GET /api/auth/params` | Accepted, documented |
| A9 | Info | Rate limiters, OIDC pending state and handoff maps are per process | Accepted, documented |

A3 is a low-risk finding listed early because it blocks the release pipeline today; the reasoning is in the finding itself.

---

### A1 — MEDIUM — Setup assistant serves a privileged one-time token over plain HTTP on all interfaces

**Status:** Open.

**Evidence**

- `ops/install/assistant/server.js:1182` — `server.listen(PORT, "0.0.0.0", ...)`. The wizard accepts connections from every interface, not loopback.
- `ops/install/install.sh:621` — the URL printed for the operator is `http://<server-ip>:<assistant-port>/setup/<token>`, i.e. plain HTTP over the network. The assistant port is random (`40000`–`49999`) but is not restricted by any firewall rule the installer sets up.
- `ops/install/assistant/server.js:1140` — the session cookie is `HttpOnly; SameSite=Strict`, deliberately without `Secure` because the transport is HTTP.
- The token comparison is correct (`crypto.timingSafeEqual` over SHA-256 digests, `server.js:831`), the token is single-use, the session expires after 60 minutes of inactivity, and the HTML carries a nonce-based CSP. Those controls are good; they do not change what the token unlocks.

**Impact**

The assistant runs as root (started by `install.sh`), writes `artifacts/api-server/.env` and `artifacts/paramedic-app/.env`, generates and persists `JWT_SECRET` and the VAPID key pair, writes `auth-providers.json` with every OIDC client secret and the SMTP password, and inserts or promotes the school owner account directly in PostgreSQL. An attacker who obtains the setup session is therefore not "an unauthenticated user who can change settings" — they can mint the instance's token-signing key, create an owner account of their choosing, and point the instance at identity providers they control.

The credentials of that session travel unencrypted: the token in the URL path, the session cookie in the `Set-Cookie` response, and every subsequent API call. Anyone in a position to observe the traffic — the same LAN (the installer's own instruction is to call it "von einem Geraet im selben Netz"), a proxy, or a compromised path — can take the session over before or after the operator finishes. The token also lands in browser history and any intermediate logging, which extends the window beyond the installer run.

**Why Medium and not High:** the exposure is bounded to a single install run, the token is 256-bit and single-use, the session dies after 60 idle minutes, and an attacker must be on-path or on the same network. It is not Low because the outcome is not "someone changed a setting" but "someone minted the signing key and created the owner account", and because the API's own entrypoint (`artifacts/api-server/src/index.ts`, a separate package from the installer) has already been hardened against exactly this class of exposure by binding loopback.

**Verification**

Confirmed by source inspection only. I did not start the assistant or attempt a hijack.

**Remediation**

1. Default to `server.listen(PORT, "127.0.0.1")` and print an SSH forwarding command instead of a LAN URL, e.g. `ssh -L <port>:127.0.0.1:<port> root@<host>`, then open `http://127.0.0.1:<port>/setup/<token>` locally. This matches the decision already taken for the API itself in `artifacts/api-server/src/index.ts`.
2. If LAN access is genuinely required for headless users, keep it opt-in (`SCHULSANI_ASSISTANT_LISTEN=0.0.0.0`), refuse to start without the explicit flag, and print a warning that the URL is a credential.
3. Validate the `Host` header against `localhost` and the configured bind address, and answer `403` otherwise. This also closes DNS-rebinding reachability for the unauthenticated `/setup/<token>` route, which cannot rely on the cookie for protection.
4. Only accept `POST` for `/setup/<token>` redemption, or at minimum send `Referrer-Policy: no-referrer` on the redirect so the token does not leak through a later navigation.

---

### A2 — MEDIUM (deployment-conditional) — `trust proxy` default of one hop allows rate-limit bypass via forged `X-Forwarded-For`

**Status:** Mitigated in the working tree by the loopback bind, not yet committed.

**Evidence**

`artifacts/api-server/src/app.ts:30`:

```ts
app.set("trust proxy", Number(process.env["TRUST_PROXY_HOPS"] || 1));
```

Express resolves a numeric `trust proxy` to "trust N hops from the socket" and returns the leftmost address that is not trusted. With one hop and a direct connection, the socket address is the trusted hop and the address the client wrote into `X-Forwarded-For` becomes `req.ip`. Every per-IP limiter in the application keys on `req.ip`.

Measured against the installed versions (`express@5.2.1`, `proxy-addr@2.0.8`, using Express's own `compileTrust` from `express/lib/utils`):

| `trust proxy` | forged `X-Forwarded-For: 1.2.3.4` | no header |
| --- | --- | --- |
| `1` (current default) | `1.2.3.4` | `9.9.9.9` (socket) |
| `0` | `9.9.9.9` | `9.9.9.9` |
| `2` | `1.2.3.4` | `9.9.9.9` |
| `NaN` | `9.9.9.9` | `9.9.9.9` |

Two parsing details matter. An unset or empty `TRUST_PROXY_HOPS` yields `1`, because `"" || 1` is `1`. A non-numeric value yields `NaN`, which fails closed (no hop trusted) — safe, but silent. The literal string `"0"` correctly yields `0`.

**Impact**

If the API is reachable without the intended single nginx hop — a firewall misconfiguration, a container port published to the host, a self-hoster running `dist/index.cjs` behind only a TLS terminator that does not set `X-Forwarded-For`, or an operator starting the process directly — then any client can present a different forged address on every request and get a fresh limiter bucket each time. That neutralises `authLimiter` (`artifacts/api-server/src/routes/auth.ts:78`, 5 requests/minute), which is the only control between an attacker and unlimited password-proof guessing against `/api/auth/login`, unlimited `POST /api/auth/params` queries, unmetered password-reset mail, and unmetered report and chat writes. `waitForAuthResponse` adds a fixed floor per attempt, but that increases latency rather than bounding the number of attempts.

Behind the shipped nginx template the default is correct, because `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for` appends the real peer on the right and one trusted hop returns exactly that value. The finding is about the default assuming a deployment shape that the process cannot verify.

**Verification**

Measured, as tabulated above. Not exploited against a running instance.

**Remediation**

1. Land the uncommitted `app.listen(port, "127.0.0.1")` change, and make the same guarantee for any other entry point.
2. Replace the implicit default with explicit validation, so an unset or empty value cannot silently mean "trust one hop":

```ts
const rawHops = process.env["TRUST_PROXY_HOPS"];
const hops = rawHops === undefined || rawHops.trim() === "" ? 0 : Number(rawHops);
if (!Number.isInteger(hops) || hops < 0 || hops > 10) {
  throw new Error("TRUST_PROXY_HOPS muss eine ganze Zahl zwischen 0 und 10 sein");
}
app.set("trust proxy", hops);
```

Defaulting to `0` and requiring the operator to opt in when a proxy is added is the safer direction; every shipped installer sets nginx, so the installer can set the variable itself.
3. Optionally make the configuration impossible to get wrong by using a named subnet instead of a hop count (`trust proxy` = loopback CIDR), which cannot be spoofed from a direct connection at all.

---

### A3 — LOW (release blocker) — Dependency gate fails: 13 unexcepted advisories

**Status:** Open.

**Evidence**

`node scripts/check_audit.mjs` exits `1` and prints `13 unbelegte(s) Advisory/Advisories — Release blockiert.` The CI workflow `.github/workflows/ci.yml` runs this script in the `audit` job, so the pipeline is red on this branch for that reason alone. The October audit did not record this gate's result, so when it last passed is unknown; every failing path belongs to the Expo toolchain and the advisories appear to have arrived with recent dependency updates rather than with an unrelated change.

The 13 failing entries, all reached through the Expo build toolchain and not through the API runtime:

| Advisory | Severity | Package | Reached via |
| --- | --- | --- | --- |
| 1250823 | critical | cross-spawn | `@expo/cli > @expo/image-utils > @expo/spawn-async` |
| 1251546 | high | cross-spawn | same |
| 1251581 | high | cross-spawn | same |
| 1251030 | high | ws | `@expo/cli > @expo/ws-tunnel` |
| 1251031 | high | ws | `@expo/log-box > @expo/dom-webview > react-native > ... > @react-native/dev-middleware` |
| 1251016 | high | minimatch | `@expo/fingerprint` |
| 1246032 | moderate | node-forge | `@expo/cli > @expo/code-signing-certificates` |
| 1246034 | moderate | node-forge | same |
| 1250778 | moderate | node-forge | same |
| 1251034 | moderate | minimatch | `@expo/fingerprint` |
| 1251040 | moderate | terser | `@expo/cli > @expo/log-box > ... > metro-transform-worker` |
| 1246031 | low | node-forge | `@expo/code-signing-certificates` |
| 1251036 | low | node-forge | same |

**Why Low:** reachability, not the advisory count. Every path above is developer or build tooling (`@expo/cli`, `metro`, `terser`, `@expo/ws-tunnel`, the React Native dev middleware). None of it is loaded by the Express server or shipped inside the app bundle, so the practical attack surface is a developer machine or a CI runner processing untrusted input. The operational problem is separate and real: a red release gate trains everyone to ignore it, and the next advisory that *does* land in a runtime path will be indistinguishable from this noise. That is why this sits above the other low findings in reading order.

`pnpm audit` additionally reports 72 advisories overall, including critical findings in `tinypool` and `cross-spawn`; those are in test or build tooling as well.

For completeness, the runtime dependency tree of the API was checked separately and is clean of the reported advisories. In particular `zod` resolves to `4.6.7` through `@workspace/api-zod`, which is above the `>=4.6.6` fix line for the constrained-collection memory advisory; `express`, `jsonwebtoken`, `jose`, `helmet`, `nodemailer` and `web-push` carry no open advisory on the installed versions.

**Verification**

`node scripts/check_audit.mjs` was run and produced the failure and list above. `pnpm audit --json` was run separately and returned 3 critical, 39 high, 21 moderate and 9 low entries across the whole workspace, which is the superset the gate filters down. The production closure of `@workspace/api-server` contains none of the flagged packages.

**Remediation**

1. Check whether a newer `@expo/cli` 58.x and `@expo/fingerprint`/`@expo/image-utils` patch release move these transitive versions. `@expo/cli` is a direct devDependency in `artifacts/paramedic-app/package.json` (`58.1.21`), so a bump is a one-line change plus a lockfile refresh.
2. Where no patched release exists yet, record a dated, justified exception in the mechanism `scripts/check_audit.mjs` already supports, naming the reason "build tooling only, not shipped, not reachable at runtime" and an expiry date. That keeps the gate meaningful instead of permanently red.
3. Do not weaken the gate itself (no blanket severity threshold, no `--prod` trick that would also hide genuine runtime findings).

---

### A4 — LOW — Missing CSP on the app shell; no security headers at all on a self-hosted shell

**Status:** Open.

**Evidence**

Where the product sends security headers at all, the CSP is `frame-ancestors 'none'` and nothing else. On a self-hosted instance it is worse than that: the app shell is served with no security headers whatsoever.

- `public-site/nginx/security-headers.conf` — `Content-Security-Policy "frame-ancestors 'none'"`, included by `public-site/nginx/canonical-site.conf` for the main-domain app shell and the public pages.
- `ops/install/nginx-locations.conf:24-55` — the same header, and the rest of the set, repeated for `impressum.html`, `datenschutz.html` and `konto-loeschen.html`.
- `ops/install/nginx-locations.conf:57` — the block that actually serves the app shell on a self-hosted instance is `location / { try_files $uri $uri/ /index.html; }`, with no `add_header` of any kind. `ops/install/nginx.conf.template` sets none at server level and `install.sh` does not add any. So a self-hosted shell goes out with no CSP, no `X-Frame-Options`, no HSTS, no `nosniff` and no `Referrer-Policy`, while the three legal pages next to it have all of them and the API gets helmet's set.
- `artifacts/api-server/src/app.ts:31` — `helmet({ contentSecurityPolicy: { directives: { "frame-ancestors": ["'none'"] } }, ... })`, which is correct for a JSON API but does not protect the HTML surfaces.

The app shell at `artifacts/paramedic-app/app/+html.tsx` serves an Expo web export that carries two inline scripts: the ES5 compatibility and crash-capture script, injected through `dangerouslySetInnerHTML` (6297 characters in the current `dist/index.html`), and a 40-character `globalThis.__EXPO_ROUTER_HYDRATE__=true;` module script that Expo Router injects at export time. The same document has three `<style>` blocks, and React Native Web adds more at runtime. There is no `script-src`, `object-src`, `base-uri` or `form-action` restriction on the app shell or on the public pages.

This is specific to those surfaces. The installer wizard, by contrast, already ships a complete nonce-based policy (`ops/install/assistant/server.js`, `sendHtml`), which is the pattern the rest of the product should follow.

**Impact**

The Expo web build is the one surface where a client-side injection would matter: the session cookie is `HttpOnly`, but the app holds a bearer token in memory and decrypts report contents in the page. A CSP is the control that turns a single sanitisation mistake in a chat message, a display name or a rendered Markdown field into a blocked script instead of a token and key exfiltration. The React components escape by default and I found no `dangerouslySetInnerHTML` outside the static compatibility script, so this is a missing layer rather than an open hole.

On self-hosted instances the missing `X-Frame-Options`/`frame-ancestors` allows the shell to be framed by any site. The practical impact is bounded by `SameSite=Lax` on the session cookie: a cross-site subframe does not receive it, so an embedded app renders signed out rather than showing an authenticated screen. What remains framable is the login and update surface, which is a phishing amplifier rather than a clickjacking path into live data. The missing HSTS and `nosniff` on the HTML are the more concrete part of the gap.

**Verification**

Source and nginx configuration inspection. No browser test was run, and I did not attempt to exploit a rendering path.

**Remediation**

Add the missing header block to `location /` in `ops/install/nginx-locations.conf` if nothing else is taken from this report — it is a copy of the block the legal pages already carry, four lines above it, and it is a pure addition.

Then add a CSP to the app shell response. It has to be a header, not a `<meta>` tag, because `frame-ancestors` and `X-Frame-Options` are ignored in meta. A per-request nonce is not available for a static export, and `script-src 'self'` alone is not enough: the hydration flag is generated at export time and cannot be moved to an asset. Pin both inline scripts by hash.

```
default-src 'self';
script-src 'self' 'sha256-H5Rrmrch/TlIgmZT0c+hB3IBzSsYorvgr/WJiJ6cqug=' 'sha256-67fhrP0+BkBqmgGGXTtgiVO/9EQs3QruYNU/7fnRkI8=';
style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:;
connect-src 'self';
font-src 'self' data:;
object-src 'none';
base-uri 'none';
form-action 'self';
frame-ancestors 'none';
```

Those two values are correct for the export in the working tree and are deliberately shown because they are **not stable**: the first changes on every edit to `+html.tsx` (including the A5 fix), the second changes with the Expo Router version. Emit both from the build so the nginx snippet cannot drift — `crypto.createHash("sha256").update(body, "utf8").digest("base64")` over the exact text between the tags, with the `sha256-` prefix. If that build step is not ready yet, ship `script-src 'self' 'unsafe-inline'` as an explicit stopgap and tighten it later; a hash or nonce makes `'unsafe-inline'` inert, so the two cannot be mixed in one policy.

`style-src 'unsafe-inline'` is required by the export's three `<style>` blocks and by the styles React Native Web injects at runtime. Roll the policy out in report-only mode first and check the app, the login flow and the OIDC callback before enforcing.

---

### A5 — LOW — Web client persists error text in `localStorage` and renders stack traces on screen

**Status:** Open.

**Evidence**

`artifacts/paramedic-app/app/+html.tsx:33` writes every captured error, including the stack, to `window.localStorage` under `schulsani.lastError` (up to 4000 characters), and the recovery overlay renders that text into the page at `errorDetails.textContent`. Nothing removes the entry after a successful start; the key survives until storage is cleared.

**Impact**

Two small problems. Stack traces from the browser bundle can include full URLs — API origins, request paths, query strings — and sometimes identifiers from a failed request. That persists in a storage area readable by any script on the origin and by anyone with access to the device profile, on a device that may be shared. Second, the overlay is reachable by anyone holding the device and shows internal detail that is not useful to a pupil or a teacher.

**Verification**

Source inspection only; I did not load the web build.

**Remediation**

- Remove the key on successful mount (`window.localStorage.removeItem("schulsani.lastError")` once `__schulsaniMounted` is set), and expire it after a short TTL.
- Persist and display only `error.message` plus the app version; keep the stack in memory for a manual "copy diagnostics" action, and strip query strings before storing.

---

### A6 — INFO — Export addenda lookup is not tenant-scoped in the query itself

**Status:** Accepted; defence-in-depth suggestion only.

**Evidence**

`artifacts/api-server/src/routes/exports.ts:51` — `addendaById(addendumIds)` selects from `incident_addenda` by id alone:

```ts
.where(inArray(incidentAddendaTable.id, addendumIds.slice(i, i + EXPORT_IDS_BATCH)))
```

`incident_addenda` has no `school_id` column (`lib/db/src/schema/index.ts:532`); it is scoped transitively through `report_id`. The ids passed in come from `schoolExportsTable.addendumIds`, and that row was built from a report query that already filtered on `schoolId`, so there is no reachable cross-tenant read today. The invariant lives in the caller, not in the query.

**Impact**

None currently. If a future code path ever builds an export row from mixed or unvalidated ids, or an export row is corrupted, this function would happily return another tenant's encrypted addenda. Nothing else in the export path has this property — the report query at `exports.ts:211` filters `schoolId` explicitly.

**Verification**

Source inspection and schema inspection. The tenant isolation integration suites already cover the export endpoints; no new test was added.

**Remediation**

Join to the report or add the school filter to the addenda query so the guarantee is local:

```ts
.innerJoin(incidentReportsTable, eq(incidentReportsTable.id, incidentAddendaTable.reportId))
.where(and(
  eq(incidentReportsTable.schoolId, schoolId),
  inArray(incidentAddendaTable.id, batch),
))
```

and pass `schoolId` into `addendaById`.

---

### A7 — INFO — Meeting sign-up names are returned to every member of the school

**Status:** Accepted; worth an explicit decision.

**Evidence**

`artifacts/api-server/src/routes/news.ts:73` — the news list response includes `meetingSignups: signups` for every item, where each entry carries `userId`, `name` and `signedAt` (written at `news.ts:191`). The route requires only `requireAuth`; there is no permission gate, and the list is otherwise correctly school-scoped.

**Impact**

Every approved account in the school can read who signed up for which meeting, including colleagues who may not share a shift or a role. For an internal first-aid service this is probably intended and harmless — meeting attendance is normally visible to the group — but it is personal data leaving a route with no permission check, and the decision should be recorded rather than implied. It is not an access-control bug: no one outside the school can read it.

**Verification**

Source inspection only.

**Remediation**

Either leave it and record the decision in the privacy documentation, or return only `signedUp` plus an aggregate count to regular members and the full list to the meeting author and `news.moderate` holders. The client renders the list, so a change here has a matching UI change.

---

### A8 — INFO — Account-existence residual signal on `GET /api/auth/params`

**Status:** Accepted and already documented in the source.

**Evidence**

`artifacts/api-server/src/routes/auth.ts:519`. Unknown identifiers receive a stable, HMAC-derived replacement salt (`ersatzSalz`, keyed from `JWT_SECRET`), so the salt itself no longer distinguishes an existing account. However `hasKeypair` starts as `true` (`auth.ts:545`) and is set to `false` when a matching local account exists but has no `userCryptoKeysTable` row (`auth.ts:566`). The source comment acknowledges this as a remaining signal.

**Impact**

An unauthenticated caller can distinguish "local account exists without a key pair" from "no such account". Combined with `authLimiter` (5 requests/minute per address) this is slow and narrow, but it is a real oracle for the small population of accounts that have not yet completed key setup.

**Verification**

Source inspection. No enumeration attempt was made.

**Remediation**

Either return `hasKeypair: true` unconditionally and let the client handle a missing key after authentication (the client already fetches `/crypto/key` post-login), or populate a placeholder key row for accounts that legitimately have none.

---

### A9 — INFO — Rate limiters, OIDC pending state and handoff maps are per process

**Status:** Accepted and documented in the code.

**Evidence**

`express-rate-limit` uses its default in-memory store (`app.ts:72`), the OIDC `pendingRequests` map is per adapter instance (`auth/providers/oidc.ts`), and `nativeHandoffs`, `webHandoffs`, `joinCodeHandoffs` and `appleNativeNonces` are module-level maps in `routes/auth.ts`. The source comments state the multi-instance consequence.

**Impact**

With more than one backend process (PM2 cluster mode, two containers, a load balancer), each process keeps its own counters, so the effective limit multiplies by the process count. A restart clears every counter and invalidates in-flight OIDC state and handoffs. The shipped `ops/install/ecosystem.config.js` uses `instances: 1` and `exec_mode: "fork"`, so the installed default is correct; this matters only when scaling out.

**Verification**

Source inspection and review of the PM2 template.

**Remediation**

Before running more than one instance, move the limiter store to Redis (`rate-limit-redis`) and the OIDC/handoff state to a shared store with the same TTLs. No change is needed for the single-process deployment the installer creates.

---

## Controls verified as sound

Recorded so the findings above are read against a realistic baseline, and so a later reviewer does not re-litigate them.

**Session and token model.** Bearer tokens are JWTs carrying only a `sid`; `requireAuth` loads the session row, rejects revoked/expired/mismatched sessions, re-reads role, ownership, approval state, `passwordVersion` and school from the database on every request with a 60-second cache, and refuses unconfirmed profiles on the routes that matter. Changing or resetting a password bumps `passwordVersion` and revokes every session. Logout revokes both the cookie session and the `sid` in the bearer token. Tokens are never persisted on the client — `authToken` is a module variable, and the Zustand persist config deliberately excludes it (`store/useAppStore.ts`, `partialize`).

**Session storage.** Only SHA-256 hashes of session tokens and auth tokens are stored (`lib/sessions.ts`, `lib/authTokens.ts`). 256 bits of entropy per token. Sliding expiry plus an absolute cap, both enforced for bearer tokens as well as cookies.

**CSRF.** Origin/Referer allowlist for every state-changing method under `/api`, with the single form-post OIDC callback exempted and separately protected by state, PKCE and a nonce inside a signed ID token (`middlewares/csrf.ts`). Cookie is `HttpOnly`, `SameSite=Lax`, `Secure` under `NODE_ENV=production` (which the PM2 template sets).

**OIDC.** Discovery is cached, `jwtVerify` pins issuer and audience, Microsoft wildcard authorities are re-validated against a tenant pattern, Apple's `client_secret` is a short-lived ES256 JWT, state is one-time and consumed regardless of the outcome, nonce is compared against the ID token, and only token-derived email counts as verified. The native Apple path uses a server-issued, single-use nonce (`/apple/native/start` → `/complete`) and pins `algorithms: ["RS256"]`.

**Authorization against escalation.** `checkAssignRole` and `canManageAccount` implement "nobody grants what they do not hold", roles are scoped per tenant, owner-only permissions are separated, self-role-change and self-approval are blocked, and `assertAdminReachable` / `assertOwnerRemains` run inside the same transaction under an advisory lock so concurrent requests cannot remove the last administrator. The custom-role routes apply the same subset rule when adding and removing permissions.

**Tenant isolation.** Every route inspected derives `schoolId` from the authenticated session (`schoolIdOf`) and not from the request, and filters on it. In cloud mode the request-supplied school ID is validated against an active row in `schools`. Direct object references — reports, missions, chats, exports, notifications, roles, sessions, device tokens — are all resolved with the school in the `where` clause.

**SSRF.** The only server-side fetch driven by client input is the Web Push endpoint. It is validated three times: an exact host allowlist, a scheme/credentials/port check, and a DNS resolution whose every answer must be globally routable; the check is repeated in the `https.Agent` lookup so DNS rebinding cannot win between validation and connect (`lib/webPush.ts`). `ipaddr.js` unpacks IPv4-mapped IPv6. This is a genuinely careful implementation.

**Webhook verification.** Sender is authenticated with an HMAC over `id.timestamp.body`, a five-minute timestamp window, a length check and `timingSafeEqual`, with the raw body captured in the JSON parser (`routes/webhooks.ts`). Apple notifications are verified with `jwtVerify` against Apple's JWKS with issuer and audience pinned, and a length cap (`routes/appleNotifications.ts`).

**End-to-end encryption boundaries.** The server never receives report plaintext on new writes; `withoutReportPlaintext` strips the legacy plaintext columns before any response, and export refuses to run while legacy plaintext exists. Public keys are pinned client-side (TOFU) inside `wrapChatKeyForMembers`, which every chat wrap path routes through, and on the DEK grant path with an unpin only for owner recovery. The private key is stored only as ciphertext in the Keychain/Keystore with `WHEN_UNLOCKED_THIS_DEVICE_ONLY`.

**Input handling and output hygiene.** Body limits of 50 kB, Zod schemas with `.strict()` on the chat surface, explicit type guards on every raw `req.body` field I traced, parameterised SQL throughout (no string-built queries; the only `sql` interpolation is through Drizzle placeholders), no `eval`, `new Function` or `child_process` in the API, no file-path handling from user input, and no dynamic HTML rendering beyond the static inline script.

**Logging.** `lib/logger.ts` logs a structured line and deliberately records only the error *class*, not the error text, because Drizzle attaches SQL and parameters to `DrizzleQueryError`. Route templates rather than full URLs are logged. The auth layer strips query strings from request logs.

**Secrets.** No `.env` file is tracked; only `.env.example` templates are. A spot check for common credential shapes (`AWS`, `Stripe`, `Google API`, PEM private keys) across tracked source found nothing, and the repository ships `scripts/check_secrets.mjs`.

**Dependency posture.** The API runtime tree resolves clean of the reported advisories (notably `zod@4.6.7`, above the fix line). The workspace ships both an audit gate and a secret scanner in CI.

## Recommended order of work

1. **Land the uncommitted hardening** (`index.ts` loopback bind, explicit `helmet`, relay proxy validation). It is finished work that removes real exposure and is one `git clean` away from being lost.
2. **A1** — bind the setup assistant to loopback and change the printed instruction to an SSH tunnel. Small, contained, and it removes the only privileged plaintext-HTTP surface in the product.
3. **A2** — validate `TRUST_PROXY_HOPS` explicitly and default it to zero.
4. **A3** — bump `@expo/cli` and dependants, then either clear the remaining advisories or record dated exceptions so the release gate goes green for the right reason.
5. **A4** and **A5** — copy the existing header block into `location /` in `ops/install/nginx-locations.conf`, then the CSP in report-only, and stop persisting stack traces.
6. **A6** and **A7** — add the tenant join when the export path is next touched, and record the decision on meeting sign-ups.

## Scope and limitations

This audit read code; it did not run the application against an attacker. No authentication bypass, injection or tenant break is claimed to be absent — only that none was found by review of the surface listed under Method. The following remain unverified and should not be treated as covered by this report:

- runtime behaviour under a real reverse proxy, including header handling and the `Secure` cookie flag;
- the OIDC flows against real Apple, Google and Microsoft endpoints;
- the mobile build's Keychain/Keystore behaviour on a device, and biometric unlock;
- App Transport Security and any native network configuration;
- the client-side XSS surface of the web build in a browser;
- load, timing and race behaviour under concurrency beyond what the existing tests assert;
- the production state of the legacy plaintext mission fields recorded in the October audit.

## References

- `docs/SECURITY_UI_RELEASE_AUDIT_2026-10-22.md` — the previous audit. Its `S1` (DEK wrap overwrite) was fixed and independently reviewed, and the current code confirms it: ordinary grants use an insert-only path and owner recovery is the only overwrite. Its `S2` (legacy plaintext mission fields) is partially mitigated and remains open pending production evidence. Its `S3` (DEK revocation and rotation) and `S4` (privacy follow-ups) remain open hardening items and are not re-reviewed here.
- `docs/AGENT_HANDOFF.md` — records the `/params` residual signal reproduced as A8 here.
- `artifacts/api-server/.env.example` — full configuration surface, including `TRUST_PROXY_HOPS`.
- `ops/install/README.md` — installer behaviour that A1 refers to.
