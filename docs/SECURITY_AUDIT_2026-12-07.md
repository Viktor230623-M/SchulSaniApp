# SchulSaniApp security and exploit audit

Audit date: 2026-12-07. Branch under review: `codex/chat-workspace-redesign` (working tree, uncommitted changes included), based on `6e639c1`.
No production system, database, or patient record was accessed, modified or queried during this audit. All checks ran against the local checkout and local dependency tree.

Finding IDs here use an `A` prefix deliberately: the earlier `docs/SECURITY_UI_RELEASE_AUDIT_2026-10-22.md` uses `S1`–`S4` for different issues, and the two sets must not be confused.

## Executive summary

The reviewed code is a hardened target. The API enforces tenant scope on every route inspected, derives role and ownership from the database on each request instead of trusting the token, binds sessions to server-side rows that can be revoked, runs OIDC with server-side state/nonce/PKCE, signs and verifies its webhooks, and defends the one client-controlled outbound URL (Web Push) against SSRF including DNS rebinding. I did not find a remotely exploitable authentication bypass, tenant-isolation break, injection, or deserialization flaw in the reviewed surface.

Eighteen items are recorded below. Five are medium, nine are low, four are informational. The six that need attention soonest:

- the setup assistant, which runs privileged and serves its one-time token over plain HTTP on all interfaces (A1);
- a forged `X-Forwarded-For` bypassing every per-IP limit, conditional on the API being reachable without its reverse proxy (A2);
- an unverified Android deep link that carries a one-time credential redeemable for a freshly created account (A10);
- a report submission that closes any linked mission and bypasses the assignment check `/missions/:id/complete` enforces (A14);
- password-reset and verification link tokens written to the default nginx access log, giving anyone who can read that log a live account credential (A16);
- a release gate that is currently red for 13 unexcepted dependency advisories (A3).

A separate pass over cross-tenant object access — every route that loads an object from a client-supplied identifier, read as an approved account in school A holding an identifier from school B — found no reachable break. The per-path guards are under *Cross-tenant object access* below. It produced no finding of its own. A further pass over input handling and the data layer — SQL construction, uploads and downloads, filesystem paths, shell, outbound requests, rendering and redirects — also produced no finding; its per-sink evidence is under *Input handling and data-layer safety* below. A further pass over authentication, session lifecycle and the browser trust boundary recorded one finding (A15); everything else it read is under *Authentication and session lifecycle* below. A further pass over server-side logging, telemetry, error responses and privileged-action audit coverage recorded three findings (A16–A18); everything else it read is under *Logging, telemetry and audit coverage* below.

One further observation that is not a vulnerability but matters for the report: the working tree already contains, uncommitted, three hardening changes that directly reduce A2 and related exposure — `artifacts/api-server/src/index.ts` now binds `127.0.0.1`, `helmet` is configured explicitly, and the relay validates its proxy peer before trusting `X-Forwarded-For`. They are not part of any commit yet, so a fresh checkout or a `git clean` loses them. That work should land before the next deployment.

## Method

- Static review of the Express API: middleware order, session and token handling, all route registrations, tenant scoping in `missions`, `incidentReports`, `exports`, `chat`, `crypto`, `users`, `roles`, `activity`, `notifications`, `schoolSettings`, `status`, `webhooks` and `appleNotifications`.
- Cross-tenant object access: every route above that takes an identifier from the path, body or query, traced from the handler to the SQL that loads the object, read as an approved account in school A holding an identifier from school B; plus every read of `schoolId`, `userId` or `role` from request data rather than the session.
- Function-level authorization: every mutating route and every data-reading route on an administrative object, read as the default `sanitaeter` role, as a teacher, and as a custom role holding one permission at a time, to check whether each handler enforces the role or ownership its UI implies and whether one allowed call can reach a higher privilege.
- Input handling and the data layer: every SQL construction, body parser and limit, filesystem path, shell invocation, outbound request, redirect and renderer, traced from the request value to the sink; the setup assistant and the OIDC relay were read as separate servers.
- Authentication and the browser boundary: password proof and storage, registration/verification/reset tokens, session creation, cookie attributes, expiry and revocation, JWT signing and verification, OIDC and Apple state/nonce/PKCE, logout, CORS and CSRF on every state-changing method, rate limiting, and every place identity is read from request data.
- Logging, telemetry and audit coverage: every direct logger and `console` call site, the request and error middleware, health/readiness exposure, the API and client dependency lists for third-party telemetry, the error responses, every privileged action's audit write, and the database retention rules plus the shipped file-log configuration.
- Static review of the Expo client's secret storage, key handling, error surface and web shell.
- Static review of the native client: `app.json`/`app.config.ts` and the generated entitlements, URL-scheme and deep-link handling, the Expo Router guard, `services/crypto/*` and every SecureStore/Keychain read and write, the unlock and biometric paths, token and draft storage, notification payload handling, PDF export, and the on-device crash log.
- Static review of the installer (`ops/install`), the nginx templates, the relay, and the CI workflows.
- Dependency audit with `pnpm audit` and with the repository's own gate, `node scripts/check_audit.mjs`.
- One runtime measurement: the behaviour of `trust proxy` for the installed `express@5.2.1` plus `proxy-addr@2.0.8`, to confirm what `req.ip` returns for a forged header.
- Spot check for credential material in tracked files and for a working secret scanner.

Not performed, and therefore not claimed: live exploitation, authenticated penetration testing against a running instance, dynamic scanning, fuzzing, on-device instrumentation (the app was not installed on a phone or an emulator), App Store review behaviour, or any production verification.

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
| A10 | Medium | OIDC join-code handoff travels over an unverified Android URL scheme and redeems for a session | Open |
| A11 | Low | Decrypted report and export PDFs are left in the cache and never deleted | Open |
| A12 | Low | The E2E unlock accepts unlimited attempts and enforces only an eight-character floor | Open |
| A13 | Low | No app-switcher or screen-capture protection around decrypted content | Open |
| A14 | Medium | Report submission completes any linked mission, bypassing the assignment check on `/missions/:id/complete` | Open |
| A15 | Low | Web OIDC callback and handoff redeem a state/code without binding it to the initiating browser | Open |
| A16 | Medium | Password-reset and verification link tokens are written to the default nginx access log | Open |
| A17 | Low | Bulk export bundle returns every report without an attributable read record | Open |
| A18 | Low | Raw Drizzle errors bypass the redacting logger on request and job paths | Open |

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

### A10 — MEDIUM — OIDC join-code handoff travels over an unverified Android URL scheme and redeems for a session

**Status:** Open.

**Evidence**

- `artifacts/paramedic-app/app.json:7` — `"scheme": "paramedic-app"`. Neither `app.json`, `app.config.ts` nor `eas.json` declares `ios.associatedDomains`, an Android `intentFilters` entry or `autoVerify`, so the custom scheme is the only link mechanism and neither platform verifies which app owns it.
- `artifacts/paramedic-app/app/login.tsx:274` — the native return URL is `Linking.createURL("login")`, i.e. `paramedic-app://login`. The same handler creates a 32-byte verifier (`login.tsx:30-33`) and its SHA-256 challenge (`login.tsx:35-40`), and sends only the challenge to the server (`services/ApiService.ts:926-930`).
- `artifacts/api-server/src/routes/auth.ts:1711-1716` — `isAllowedNativeReturnUrl` accepts exactly that scheme and host, plus the Expo dev-client `exp://` origins. It is the allowlist for the OIDC `returnTo`.
- `artifacts/api-server/src/routes/auth.ts:2019-2027` — when the school gates entry with a join code and the reconciled account is not yet approved, the server mints a 32-byte handoff (`JOIN_CODE_TTL_MS` is 15 minutes, `auth.ts:214`) and redirects the browser to `paramedic-app://login?joinCode=1&handoff=<token>`.
- `artifacts/api-server/src/routes/auth.ts:2269-2311` — `POST /api/auth/join-code` accepts `{ handoff, joinCode }`, checks the handoff map and the school's join code, marks the account approved, calls `createSession(entry.userId)` and returns the bearer token plus a session cookie. The route never receives a verifier.
- The contrast sits in the same file. `/auth/native-session` stores `handoff.verifierHash` and compares `sha256(verifier)` with `timingSafeEqual` (`auth.ts:1077-1082`); the client sends the verifier from memory (`services/ApiService.ts:815-819`). The challenge is in scope on the join-code branch too — the following branch passes `authResult.handoffChallenge!` into `createNativeSelectionHandoff` (`auth.ts:2052`) — it is simply not recorded on the handoff.
- The Apple native path is not reachable this way: its handoff arrives in the JSON body over TLS (`auth.ts:2199-2200`) and the client raises it as an `AuthError` (`services/ApiService.ts:742-745`, inside `completeAppleNative`, handled at `app/login.tsx:224`). `JOIN_CODE_REQUIRED` is emitted at exactly one place, that route (`auth.ts:2200`); no local-login path produces a handoff.

**Impact**

On Android, `openAuthSessionAsync` has no native auth-session implementation and falls back to the browser polyfill (`node_modules/expo-web-browser/build/WebBrowser.js:163-189`, `310-322`), so the callback comes back as an OS intent to `paramedic-app://login`. A second app that registers that scheme can receive the URL instead: when two apps match, Android shows a chooser; when one is set as the handler, it is used without asking. The URL carries the join-code handoff in clear text, and the attacker redeems it with the school's join code — a shared secret every pupil of that school holds — and receives a session for the victim's account. The redemption is also what approves the account (`auth.ts:2299-2303`), so no administrator is involved.

On iOS the callback cannot be taken this way: `openAuthSessionAsync` is `ASWebAuthenticationSession` with `callbackURLScheme` (`node_modules/expo-web-browser/ios/WebAuthSession.swift:33-41, 59-63`), which delivers the URL to the app that started the session, not to whichever app claims the scheme. The Apple-native sign-in is likewise out of reach because its handoff never travels in a URL. The exposure is the Android browser hop.

**Why Medium and not High:** it is Android-only, and it needs a second app installed that claims the scheme, the school's join code, and an account that is still unapproved. When both apps match, the system's chooser stands between the attacker and the token, and the account at stake was just created and holds no data yet. It is not Low because the payload is a bearer credential for a real account, the theft is silent once the choice is made, and the fix is the pattern the neighbouring route already implements.

**Verification**

Source inspection of both ends. I did not register a competing app, install the build, or run a device.

**Remediation**

1. Record the challenge on the handoff and require it back where one exists. At `auth.ts:2021`, store `verifierHash: authResult.handoffChallenge` alongside `userId` and `expiresAt`. In `/join-code`, accept an optional `verifier` and verify it only when the entry carries a `verifierHash`, copying the comparison from `auth.ts:1077-1082`; reject with `401` on mismatch, or when the hash is present and the verifier is missing. Do **not** require it unconditionally: the Apple-native handoff (`auth.ts:2199`) has no challenge, the client has no verifier for it (`services/ApiService.ts:742-745`), and an unconditional check would reject every Apple sign-in on a join-code school. If that path should be bound as well, `/apple/native/start` needs a challenge parameter and `completeAppleNative` has to send the verifier — a client change, not just a server one.
2. Keep the verifier out of the URL. `login.tsx:275` holds it in a local variable; store it in a module-level variable (or the store) before `router.replace` to `/schul-code` at `login.tsx:314`, and send it from `ApiService.completeJoinCode` (`services/ApiService.ts:769-777`). Passing it as a route parameter would put it on exactly the path being protected.
3. Longer term, replace the scheme with a Universal Link / App Link (`https://<domain>/login`, `associatedDomains` plus an `autoVerify` intent filter) so the OS proves ownership. That is a larger change and is not needed to close this finding.

Shortening `JOIN_CODE_TTL_MS` does not help: the attacker redeems within seconds.

---

### A11 — LOW — Decrypted report and export PDFs are left in the cache and never deleted

**Status:** Open.

**Evidence**

- `artifacts/paramedic-app/app/report/[id].tsx:339-341` — `new File(Paths.cache, filename)`, `dest.write(toBase64(bytes), { encoding: "base64" })`, `Sharing.shareAsync(dest.uri, { mimeType: "application/pdf" })`. The name is derived from the report id only (`report/[id].tsx:324`).
- `artifacts/paramedic-app/app/admin/exports.tsx:123-126` — the same sequence for a school export bundle (`filename` at `exports.tsx:107`).
- Neither file calls `delete()`; a search for it in both returns nothing. The comment at `report/[id].tsx:338` is correct that the cache is app-private and that the PDF leaves the device only through the share sheet — but the file stays behind afterwards.
- `node_modules/expo-file-system/build/Paths.d.ts:6` documents the cache as files "that can be deleted by the system when the device runs low on storage" — retention is opportunistic, not bounded.

**Impact**

A decrypted incident report — patient name, findings, vitals, addenda — or a whole export bundle sits outside the encryption envelope until the OS decides to reclaim the space. On a jailbroken or rooted device, or through a forensic extraction of the app container, it is readable in clear text. On an ordinary device the exposure is limited to someone holding an unlocked phone with file access, which is exactly the position the E2E design otherwise assumes away.

**Why Low:** the file is in app-private storage, kept out of iCloud/iTunes backups because it lives in `Library/Caches`, and unreadable by other apps on a non-compromised device. The defect is retention, not placement.

**Verification**

Source inspection only; no device was instrumented.

**Remediation**

Wrap the share in `try`/`finally` and delete the file afterwards:

```ts
const dest = new File(Paths.cache, filename);
try {
  dest.write(toBase64(bytes), { encoding: "base64" });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(dest.uri, { mimeType: "application/pdf" });
} finally {
  try { dest.delete(); } catch {}
}
```

`File.delete()` is the SDK 54+ replacement for the deprecated `deleteAsync` (`node_modules/expo-file-system/build/legacyWarnings.d.ts:19`). Delete only after `shareAsync` resolves; the share sheet reads the file while it is open.

---

### A12 — LOW — The E2E unlock accepts unlimited attempts and enforces only an eight-character floor

**Status:** Open.

**Evidence**

- `artifacts/paramedic-app/app/entsperren.tsx:111-148` — `handleUnlock` derives the KEK and attempts the decryption on every press. There is no attempt counter, no delay, and no persisted state that would survive a relaunch; the only retry logic in the file concerns the key-status lookup (`entsperren.tsx:226`).
- `artifacts/paramedic-app/app/entsperren.tsx:114` — the only rule for a new unlock secret is `newSecret.trim().length < 8`. The login password is held to a much stronger policy (`constants/passwordPolicy.ts`: 10–200 characters, lower/upper/digit classes, common-word and personal-data checks), and that policy is not applied here.
- `artifacts/paramedic-app/services/crypto/keyManager.ts:11-12` — Argon2id with opslimit 3 and a 256 MiB memory limit. This is the strong half of the design and the reason the finding is Low rather than higher.
- The material for an offline attack is server-side by design: `GET /api/crypto/key` returns `encryptedPrivateKey` and `saltEnc` (`services/ApiService.ts:428-470`), so anyone who can read the database — or the operator — holds both halves needed to test guesses without touching the app.

**Impact**

On the device, guessing is limited only by typing speed and the cost of Argon2; a shoulder-surfed short code in a shared staff room is reachable. Offline, a short or human-chosen secret falls to an attack bounded only by Argon2id's cost per guess — significant, but not a substitute for entropy. A genuinely random secret is not at risk; the gap is that nothing in the product pushes users toward one.

**Why Low:** no remote path, the KDF is configured correctly, and the server never sees the secret so it cannot rate-limit; the only place a policy can live is the client, and the client enforces almost nothing.

**Verification**

Source inspection only.

**Remediation**

1. Apply `checkPassword` to `newSecret` at creation and change in `entsperren.tsx`. The module is pure and already used by the registration, change and reset screens, so no dependency is involved. Existing shorter secrets keep working; only new ones are held to the policy.
2. Persist a per-user failure counter in AsyncStorage and add exponential backoff after five failures, resetting on success. This stops on-device guessing; it does not stop an attacker who copies the ciphertext, which is the KDF's job and the policy's job.

---

### A13 — LOW — No app-switcher or screen-capture protection around decrypted content

**Status:** Open.

**Evidence**

- `artifacts/paramedic-app/app/_layout.tsx` never subscribes to `AppState`. The only use of it in the app is the chat polling guard at `app/chat/[groupId].tsx:6,140`.
- `expo-screen-capture` is not a dependency (`artifacts/paramedic-app/package.json`, dependencies), so `preventScreenCaptureAsync` is neither available nor called.
- The screens that render patient data once `cryptoLocked` is false — for example `app/(tabs)/missions/index.tsx` and `app/report/[id].tsx` — are guarded only by the route wrapper at `app/_layout.tsx:195`.

**Impact**

iOS writes a snapshot of the app's last frame into its container when the app leaves the foreground and shows that image in the app switcher; returning to the app restores the same screen without a new unlock. Anyone who picks up the unlocked phone sees decrypted patient data in the switcher, and the snapshot remains until the app is resumed. On Android, screenshots and screen recording are unrestricted.

**Why Low:** physical access only, and the device lock is the primary control. It is recorded because the rest of the design (E2E, biometric unlock, `WHEN_UNLOCKED_THIS_DEVICE_ONLY`) is undone for as long as the app sits in the background.

**Verification**

Source inspection only; no device was used.

**Remediation**

Subscribe to `AppState` in `RootLayoutNav` and render an opaque cover — a `View` with `theme.background`, or the already-installed `expo-blur` `BlurView` — whenever the state is not `"active"`. iOS reports `inactive` while the app is still on screen, so a cover rendered on that transition is what the snapshot captures. For the Android half, add `expo-screen-capture` and call `preventScreenCaptureAsync()` on the report and mission-detail screens; that one needs a native rebuild, the AppState cover does not.

---

### A14 — MEDIUM — Report submission completes any linked mission, bypassing the assignment check on `/missions/:id/complete`

**Status:** Open.

**Evidence**

- `artifacts/api-server/src/routes/incidentReports.ts:397-409` — `POST /api/incident-reports/:id/submit` is registered with `requireAuth` only. Its one authorization step is `canWriteDraft` (`:409`), which returns true for a `reports.read_all` holder or for the report's author holding `reports.write` (`:51-58`). Neither condition looks at the linked mission.
- `:438-454` — if the submitted report carries a `missionId`, the handler loads that mission by id and school (`:439-442`) and, when its status is `accepted` (or `archived`), writes `status: "completed"`, `completedBy: userId`, `documentationRequired: true` (`:449`). The `where` clause contains only mission id, school and status (`:450-454`); the caller need not be the assigned paramedic and need not hold `missions.moderate`.
- `:263-266` — `POST /api/incident-reports` accepts any `missionId` that exists in the caller's school, without an assignment check, and `:294` records the caller as `authorId`. So any `reports.write` holder can create a draft linked to another member's mission.
- `artifacts/api-server/src/routes/missions.ts:217-224` — the dedicated completion route admits only `missions.moderate` or `missions.respond`, and for the latter the write requires `assignedParamedicId = userId` (`:237-243`); a non-assigned responder receives `403` at `:250-252`. The submit path reaches the same write without either condition.
- `lib/domain/src/capabilities.ts:34-37` and `:50` — the `sanitaeter` template that new accounts receive (`DEFAULT_MEMBER_ROLE`, `:220`) carries `missions.create`, `missions.respond`, `missions.receive_alerts` and `reports.write`, and does not carry `missions.moderate`.
- Mission ids are available to responders: `routes/missions.ts:69` includes every `pending` mission in the list for anyone with `missions.respond`, and `:116` puts the id in the `relatedId` of the push sent to on-duty users.

**Impact**

A member with `reports.write` — the default role — can close another paramedic's active mission:

1. `POST /api/incident-reports` with `{"missionId": "<id of an accepted mission assigned to another member>", "contentEncrypted": "<any valid ciphertext>", "contentKeyVersion": 1}` → `201`, a draft authored by the caller.
2. `POST /api/incident-reports/<draft-id>/submit` → `200`. The mission row becomes `completed`, `completedBy` becomes the caller, and `documentationRequired` becomes `true`.
3. `POST /api/missions/<mission-id>/complete` with the same session → `403`, "only the assigned responder or leadership can complete this mission".

The mission may still be running while it is recorded as finished; the assignee still receives it in the mission list, now marked completed and attributed to someone else — the list excludes only `rejected` and `archived` (`routes/missions.ts:73`) — and cannot open the report that closed it: the draft's responder list defaults to its author (`routes/incidentReports.ts:63-64`, `:283`) and a report is readable only by its author, a listed responder or a `reports.read_all` holder (`:39-47`), which the default role is not. The `completedBy` column names someone who was not there, the requester is told a report was submitted (`routes/incidentReports.ts:456-463`), and the record says first aid was given even when the responder would have closed it as `no_help_needed`. There is no route back: `routes/missions.ts:240-242` accepts only `pending`/`accepted`, `:200` only `pending`/`accepted`, and `:131` only `pending`. Recovery needs a database change.

**Why Medium and not High:** no data is read or exposed and no standing privilege is gained; the caller needs an account the school already trusts to write reports, plus a mission id it could see or receive while the mission was pending. It is not Low because it is remote, works with the default member role, crosses an assignment boundary the neighbouring route enforces explicitly, falsifies the `completedBy` and first-aid fields of an operational incident, and cannot be undone through the API.

**Verification**

Source inspection of both handlers, `canWriteDraft`, the mission routes and the role templates. No instance was running and no request was executed.

**Remediation**

Gate the mission side effect on the same rule the dedicated route uses, inside `submit` (`routes/incidentReports.ts:438-454`). The values are already in scope: `perms` (`:400`), `userId` (`:398`), `now` (`:416`) and `mission`.

```ts
if (mission && (mission.status === "accepted" || mission.status === "archived")) {
  const isModerator = perms.includes("missions.moderate");
  const mayComplete =
    isModerator || (perms.includes("missions.respond") && mission.assignedParamedicId === userId);
  if (mayComplete) {
    await db
      .update(missionsTable)
      .set({ status: "completed", completedAt: now, completedBy: userId, documentationRequired: true, closeReason: null })
      .where(and(
        eq(missionsTable.id, report.missionId),
        eq(missionsTable.schoolId, schoolId),
        inArray(missionsTable.status, ["accepted", "archived"]),
        isModerator ? undefined : eq(missionsTable.assignedParamedicId, userId),
      ));
  }
}
```

`report` is the row returned by the update at `:418-430`, so the snippet needs no new binding; `inArray`, `and` and `eq` are already imported (`:4`), and the conditional expression inside `and(...)` is the same shape the completion route uses.

Only the `db.update` is filtered; the `notifyUser` block can stay where it is, because its text reports the submitted protocol, not the mission closure. Report submission itself stays open to everyone `canWriteDraft` allows.

- Roles that keep the closure: `missions.moderate` holders (the `leitung` template) and the member in `assignedParamedicId`. The normal flow is unaffected — accepting a mission writes the accepting account into that column (`routes/missions.ts:129-131`), so the paramedic who accepted and then documents it still closes it. A co-responder's report still submits; the assigned paramedic closes the mission with `/missions/:id/complete` as before.
- No migration and no client change: the response shape is unchanged, and a mission that is not closed stays `accepted` exactly as it does today when a report is submitted without a mission link.
- Test: add a case to `routes/incidentReports.v2.http.test.ts` — a non-assigned author's submit leaves the mission `accepted`; the assigned author's submit completes it. That file already creates missions and reports.

---

### A15 — LOW — Web OIDC callback and handoff redeem a state/code without binding it to the initiating browser

**Status:** Open.

**Evidence**

- `artifacts/api-server/src/routes/auth.ts:287-299` — the session cookie is `HttpOnly`, `SameSite=Lax`, `Path=/` and `Secure` in production, but no second cookie ties the browser to the flow: `/start` (`:1655-1694`) and the callback (`:1903-2119`) read and write no binding cookie, and a search for a binding name across the API returns nothing.
- `artifacts/api-server/src/routes/auth.ts:1911-1914` — the callback copies every string parameter out of the request (query on GET, body for the Apple `form_post` POST) into `query`, and `:1918` passes that map to `provider.completeRedirect(query)`, which reads `state`, `code` and `error`; no cookie or browser-bound value is among them.
- `artifacts/api-server/src/auth/providers/oidc.ts:294-303` — the pending entry is keyed by the random `state` and stores nonce, PKCE verifier, return target and school, but nothing that identifies the user agent. `:324-344` — `completeRedirect` looks the entry up from the request's `state` alone, deletes it and continues; it never reads a cookie.
- `artifacts/api-server/src/routes/auth.ts:2074-2091` — on success the handler creates a session for the reconciled account and writes `sani-session` into the response, i.e. into whichever browser made the callback request.
- `artifacts/api-server/src/routes/auth.ts:2086-2089` and `:1136-1171` — relay mode splits the same step in two: the callback stores the session in `webHandoffs` and redirects to `/api/auth/handoff?code=…`, which sets the cookie from the code alone.
- `artifacts/api-server/src/routes/auth.ts:2063-2068` — the same callback sets the five-minute account-selection cookie from the state-owned challenge, so a fixed callback reaches the account chooser too.

**Impact**

An approved member can fix their own session into another user's browser:

1. The attacker starts `GET /api/auth/<provider>/start` and signs in at the school's IdP with their own account. The server stores state `S` for that flow.
2. The IdP is about to deliver the attacker's browser to the callback — `GET /api/auth/<provider>/callback?code=C&state=S` for Google or Microsoft, or a cross-site `POST /api/auth/apple/callback` with the same values in the form body for Apple. The attacker captures that request (proxy, devtools, or a blocked navigation) and does not let it complete.
3. The attacker sends the captured GET URL, or reproduces the POST with a self-submitting form, to the victim. The victim's browser makes the request; the server exchanges `C`, resolves the attacker's account, calls `createSession` and answers `Set-Cookie: sani-session=<attacker's session>`.
4. The victim now works in the attacker's account. A report, chat message or export request they submit is stored under the attacker's identity, where the attacker can read it; the victim's own cookie is replaced, and their next request silently acts as the attacker.

The handoff route reproduces this with a two-minute code (`:1136-1171`), and the account-selection branch reaches the chooser with the attacker's accounts (`:2059-2069`). The native handoff is verifier-bound (`:1077-1082`), so this specific swap is web-only.

**Why Low and not Medium:** the attacker needs an approved account, must complete an IdP login and capture their own callback before it is fetched, and must get the victim to open the URL inside the ten-minute state lifetime; the victim sees the attacker's name and role, no existing data is exposed and no privilege is gained. It is not Info because it is a silent, scriptable session fixation on a route every member can drive, and the fix is local to the flow.

**Verification**

Source inspection of the callback, the provider state handling and the handoff route. No IdP flow was executed and no browser was driven.

**Remediation**

Bind the state to the browser and check the binding on the first-party handoff that every session-issuing web sign-in flow will pass through. The callback itself must not read or set a cookie: Apple's `form_post` arrives cross-site, and a `SameSite=Lax` cookie is not sent on that POST.

1. Add `bindingHash?: string` to `PendingRequest` (`auth/providers/oidc.ts:39-47`) and to the `webHandoffs` value type (`routes/auth.ts:180`). `beginRedirect` generates a binding when asked, stores only its hash with the pending entry and returns the raw value once; `completeRedirect` returns the hash in `AuthResult`. No check happens in the provider, so old one-argument callers keep compiling.

```ts
// auth/types.ts
beginRedirect(options?: { returnTo?: string; handoffChallenge?: string; linkUserId?: string; schoolId?: string; bindBrowser?: boolean }): Promise<{ redirectUrl: string; browserBinding?: string }>;
export interface AuthResult { /* … */ browserBindingHash?: string; }
```

```ts
// auth/providers/oidc.ts
interface PendingRequest { /* nonce, codeVerifier, returnTo, handoffChallenge, linkUserId, schoolId, createdAt */ bindingHash?: string; }
// in beginRedirect:
const browserBinding = options.bindBrowser ? generateOpaqueToken() : undefined;
pendingRequests.set(opaque, {
  /* nonce, codeVerifier, returnTo, handoffChallenge, linkUserId, schoolId */
  bindingHash: browserBinding ? createHash("sha256").update(browserBinding).digest("hex") : undefined,
  createdAt: Date.now(),
});
return { redirectUrl: url.toString(), browserBinding };

// in completeRedirect's return:
return { /* … */ browserBindingHash: pending.bindingHash };
```

2. `GET /api/auth/:provider/start` (`routes/auth.ts:1655-1694`) sets the cookie for web starts only; native starts (`returnTo`) take the verifier-bound handoff and set nothing.

```ts
const { redirectUrl, browserBinding } = await provider.beginRedirect({
  returnTo, handoffChallenge, schoolId, bindBrowser: !returnTo,
});
if (browserBinding) {
  res.cookie("sani-oidc", browserBinding, {
    httpOnly: true,
    secure: process.env["NODE_ENV"] === "production" || process.env["COOKIE_SECURE"] === "true",
    sameSite: "lax",
    path: "/api/auth",
    maxAge: 10 * 60 * 1000,
  });
}
res.redirect(redirectUrl);
```

3. `completeOidcCallback` stops setting `sani-session` or the selection cookie for web flows. Both direct and relay mode create a `webHandoff` carrying `authResult.browserBindingHash` and redirect first-party to `/api/auth/handoff?code=…`; relay mode already does this (`routes/auth.ts:2086-2089`), so the change is to use the same branch in direct mode and pass the hash.

```ts
if (selection) {
  if (authResult.returnTo) {
    const handoffCode = createNativeSelectionHandoff(selection, authResult.handoffChallenge!);
    const landingUrl = new URL(authResult.returnTo);
    landingUrl.searchParams.set("code", handoffCode);
    res.redirect(landingUrl.toString());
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
const handoffCode = createWebHandoff(sessionToken, authResult.browserBindingHash);
res.redirect(`${config.allowedOrigins[0]}/api/auth/handoff?code=${handoffCode}`);
```

4. `createWebHandoff(sessionToken: string, bindingHash?: string): string` and `createWebSelectionHandoff(selectionToken: string, bindingHash?: string): string` take the optional hash and store it on the `webHandoffs` entry; `GET /handoff` checks it immediately after `webHandoffs.delete(code)` (`routes/auth.ts:1148`) and before the selection branch (`:1149-1159`), then clears the cookie:

```ts
const bindingCookie = typeof req.cookies?.["sani-oidc"] === "string" ? req.cookies["sani-oidc"] : "";
if (handoff.bindingHash) {
  const presented = createHash("sha256").update(bindingCookie).digest();
  const expected = Buffer.from(handoff.bindingHash, "hex");
  if (!bindingCookie || presented.length !== expected.length || !timingSafeEqual(presented, expected)) {
    if (handoff.sessionToken) await revokeSession(handoff.sessionToken);
    webHandoffs.delete(code);
    res.status(401).json({ error: "Uebergabecode ist abgelaufen." });
    return;
  }
}
res.clearCookie("sani-oidc", { path: "/api/auth" });
```

No migration and no client change: the web client already follows the callback redirect to `/handoff` in relay mode; direct mode gains the same first-party hop. Native OIDC (`returnTo`) and Apple native are untouched. `createHash` and `timingSafeEqual` are already imported in `routes/auth.ts:1`, and the cookie parser is mounted before the router (`app.ts:79`). If the web client ever calls `/start` across origins, that request must use `credentials: "include"`; today app and API share the origin served by the shipped nginx template.

---

### A16 — MEDIUM — Password-reset and verification link tokens are written to the default nginx access log

**Status:** Open.

**Evidence**

- `artifacts/api-server/src/services/mailer.ts:54-56` — every mailed link is built as `${APP_BASE_URL}/${path}?token=<token>`. The reset path is `/passwort-zuruecksetzen`, the verification path is `/email-bestaetigen`; both are ordinary SPA routes.
- `artifacts/api-server/src/routes/auth.ts:997-998` — a password-reset token is created with a one-hour lifetime and placed in that link. Verification links use the same construction at `:816` and `:956`, with a 24-hour lifetime. The tokens are 32 random bytes (`lib/authTokens.ts:8-21`), so the only thing that makes them safe is secrecy.
- The reset token is not consumed by opening the link: `POST /api/auth/local/password/reset` is the only consumer, and it reads the token from the body (`routes/auth.ts:1006-1018`). The `GET` that follows the email therefore leaves a live reset token in every server/proxy log that records the request line for the full hour.
- `ops/install/nginx.conf.template:22-28` — the shipped server block only includes `locations.conf`; it sets no `access_log`. `ops/install/nginx-locations.conf:57-59` serves `/passwort-zuruecksetzen` and `/email-bestaetigen` through the `try_files ... /index.html` fallback, and `:61-72` proxies `/api/`. I read both files in full (28 and 77 lines); neither contains `access_log off` or a custom log format.
- `ops/install/install.sh:444` installs the Debian/Ubuntu nginx package, whose default `http` block enables the combined access log. The combined format records `$request`, which includes the query string. Nothing in the shipped configuration overrides that default.
- The application's own request logger is not the leak: it logs only the route template and omits the query (`app.ts:42-58`). That is why the earlier logging check, which looked at the application logger, did not see this path.

**Impact**

An unauthenticated caller can submit `POST /api/auth/local/password/forgot` with a local account's address; the resulting mail points the recipient at `GET /passwort-zuruecksetzen?token=<token>`, and that request writes the token into `/var/log/nginx/access.log` (and into any log shipper, backup or support bundle that copies that file). Anyone who can read that log can submit the token to `POST /api/auth/local/password/reset` with a password proof of their choosing, set the account's password and revoke its sessions (`routes/auth.ts:1006-1026`). The window is the remaining lifetime of the reset token, at most one hour; the token is single-use, but it is not bound to the browser or IP that opened the link.

The same construction puts the 24-hour email-verification token in the log at `routes/auth.ts:816` and `:956`; that token verifies an address but does not by itself approve the account. The same nginx configuration also records the OIDC callback's `code` and `state` in `/api/auth/:provider/callback` (`routes/auth.ts:1910-1918`). That variant is weaker because the authorization code is bound to a server-side PKCE verifier and a one-time state, but it is still a credential-bearing URL in a log and should be covered by the same fix.

**Why Medium and not High:** the attacker needs read access to the reverse proxy's log, which is already a privileged position, and the token is single-use and time-limited to one hour. It is not Low because the outcome is a complete takeover of a local account — password change and session revocation — without the password, and because the default installation writes the token without any operator action. It does not expose patient data directly. The rating assumes the packaged Debian/Ubuntu nginx default; a hardened image with `access_log off` removes this exposure and would make the issue deployment-specific.

**Verification**

Confirmed by source and configuration inspection only. I did not start nginx, request a reset link or read a real access log; the deployed log destination, any external log shipping and the effective `access_log` setting of the installed package were not available to this review. The finding assumes the packaged Debian/Ubuntu default; an existing `access_log off` in the host's `http` block would suppress it.

**Remediation**

1. Put the token in the URL fragment (`/passwort-zuruecksetzen#token=...`, `/email-bestaetigen#token=...`) and read it with the client's linking API. Fragments are not sent to the server, so neither nginx nor the API can log them. If the client cannot read a fragment on every target, use a short-lived one-time code that the page exchanges in a `POST` body.
2. Independently, stop logging query strings on auth pages and auth callbacks: add `access_log off;` to exact `location` blocks for the two token pages and for `/api/auth/`, or define a `log_format` that records `$uri` instead of `$request` and use it for the server. The first option is smaller but loses auth access logs; the second keeps method/status/path without the secret.
3. Purge existing nginx access logs and their rotated/backed-up copies, and invalidate outstanding reset and verification tokens. Rotating the logs without invalidating the tokens leaves the one-hour window open.
4. Send `Referrer-Policy: no-referrer` on both token pages so the URL cannot travel in a `Referer` header to an asset or an API call. The current `location /` sets no referrer policy (`ops/install/nginx-locations.conf:57-59`).

No migration and no change to the token format are required.

---

### A17 — LOW — Bulk export bundle returns every report without an attributable read record

**Status:** Open.

**Evidence**

- `artifacts/api-server/src/routes/exports.ts:79` — the export routes require both `reports.read_all` and `reports.see_patient_info`.
- `artifacts/api-server/src/routes/exports.ts:192-237` — `GET /api/exports/:id/bundle` loads every submitted report in the export and returns the encrypted rows, including their addenda. The handler has no `logReportAccess` call and writes no other audit row.
- `artifacts/api-server/src/lib/reportAccessLog.ts:4` — the access-log union is `"list" | "detail" | "pdf"`; there is no `export` action. A grep over `artifacts/api-server/src` finds production `logReportAccess` calls only in `routes/incidentReports.ts:161-167` (list) and `:205-211` (detail).
- `artifacts/api-server/src/routes/exports.ts:279-281` — the later `POST /:id/confirm` records `downloadedAt` and `downloadedBy` on the export row. That is the only actor field, and it is written after the bundle has already been returned; a reader who fetches the bundle and never confirms leaves no actor at all.
- `artifacts/api-server/src/routes/incidentReports.ts:161-167` and `:205-211` show the contrast: an ordinary list read writes school, user, action `list` and a result count but no report id; a single-report read writes school, user and the report id.

**Impact**

A user holding `reports.read_all` and `reports.see_patient_info` can call `GET /api/exports/<id>/bundle` as many times as the export remains `ready`, decrypt the bundle locally if it holds the school key, and save the PDF without ever calling `/confirm`. The database then contains no record that this account read the bulk export: not in `report_access_log`, and not in `school_exports` until confirmation. An insider can therefore exfiltrate the entire submitted report set while the audit trail continues to show only ordinary list/detail reads — or none, if the export is fetched directly by id.

This is not an authorization bypass: the role is already allowed to read every report individually, and those individual reads are logged. It is a non-repudiation gap on the bulk operation that returns all of them at once, and it is exactly the operation an investigation would want attributed.

**Why Low and not Info:** the actor is already trusted with the data and the bundle is encrypted in transit, but the missing record defeats the purpose of the access log for a bulk read of every report in the product. It is not Medium because no privilege is gained and no tenant boundary is crossed.

**Verification**

Confirmed by source inspection only. I did not create an export, fetch a bundle or inspect a production audit table.

**Remediation**

1. Extend `ReportAccessAction` with `"export"` and call `logReportAccess({ schoolId, userId, reportId: null, action: "export", patientVisible: false, count: reports.length })` in the bundle handler before `res.json`, matching the existing list/detail convention that the server-returned payload is still encrypted. For an audit record that cannot be dropped, `await` the insert and return `500` if it fails, rather than using the fire-and-forget helper.
2. Alternatively, add `firstReadAt` and `firstReadBy` to `school_exports` and write them in the same transaction that validates the export, before the rows are serialized. Keep the existing `downloadedBy` on confirmation as the handover record.
3. Add an HTTP test that fetches the bundle as an authorized user and asserts the access-log row, and one that confirms the export still records the confirming user.

No migration is needed for the first option; the second needs one nullable pair of columns.

---

### A18 — LOW — Raw Drizzle errors bypass the redacting logger on request and job paths

**Status:** Open.

**Evidence**

- `artifacts/api-server/src/lib/logger.ts:16-26` — the shared `logError` helper deliberately reduces an error to its class name. `artifacts/api-server/src/middlewares/auth.ts:146-150` states why: `DrizzleQueryError` attaches the SQL query and its bound parameters to the error.
- `artifacts/api-server/src/routes/activity.ts:39-51` — the `/activity/users` list handler wraps its Drizzle query in `try/catch` and calls `console.error("Failed to get activity users:", err)`. The same raw-object call appears at `:69` (`/activity/my`) and `:94` (`/activity/user/:userId`).
- The last of those queries binds `userId` from the path and `schoolId` from the session (`routes/activity.ts:75-93`). On a database error, the logged `DrizzleQueryError` therefore carries those identifiers and the SQL text, not just an error class.
- `artifacts/api-server/src/lib/reportAccessLog.ts:21-33` — the access-log insert includes `userId`, `userName` and `reportId`; its `.catch((err) => console.error("[access-log] Eintrag fehlgeschlagen:", err))` has the same problem after a report read.
- `artifacts/api-server/src/routes/missions.ts:13-35` — `logMissionAction` inserts `missionTitle`, `userName`, `userId`, `schoolId` and the action into `mission_activity_log`. The accept, dismiss and complete handlers call it fire-and-forget with `.catch(console.error)` at `:149`, `:161` and `:279`; a Drizzle failure therefore prints the insert values and SQL after the mission mutation has already succeeded.
- `artifacts/api-server/src/routes/missions.ts:117` and `artifacts/api-server/src/routes/news.ts:140` pass notification-service promises to `.catch(console.error)`. `notifyOnDutyUsers` and `notifySanitaeters` select recipients and insert notification rows (`services/notifications.ts:102-151`), so a Drizzle failure there also prints the bound notification title, body and recipient ids. By contrast, the `notifyUser` call sites at `routes/loa.ts:94,120`, `routes/news.ts:201,228`, `routes/missions.ts:147,276` and `routes/incidentReports.ts:463` catch inside the service and call `logError` (`services/notifications.ts:162-170`), so they are not raw sinks.
- `artifacts/api-server/src/jobs/scheduler.ts:22,38,51` — the retention, archive and export jobs also log the raw error object. Those paths have no request body, but they confirm the rule is applied inconsistently rather than deliberately scoped to safe fields.

**Impact**

For the request-path cases the actor is the authenticated caller; for the three scheduler jobs in the evidence above there is no request actor, only the job invocation.

An authenticated `GET /api/activity/user/<userId>` from an account holding `activity.view` (`routes/activity.ts:75`) normally returns that member's activity. If the query fails — a transient database error, a schema mismatch during a deploy, or a lock timeout — the catch writes the Drizzle error object to the PM2 error file. That object includes the SQL and its bound `userId` and `schoolId`, so a log reader learns the identifier of the member whose activity was requested and the tenant, in addition to the SQL structure. The same applies to the access-log insert after any report read (`lib/reportAccessLog.ts:33`) and to the retention/export jobs.

The fire-and-forget mission-activity writer widens this beyond identifiers. `POST /api/missions/:id/accept` (also `/dismiss` and `/complete`) calls `logMissionAction` after the mission write; if its insert fails, the raw Drizzle object contains `missionTitle`, `userName`, `userId` and `schoolId` (`routes/missions.ts:32-34`). The actor is the responding member, and a mission title can itself carry operational or patient context. The notification-service sinks at `routes/missions.ts:117` and `routes/news.ts:140` can similarly expose a notification title, body and recipient ids before their promise rejection is printed.

No request body, password proof, session token, join code, reset token or report ciphertext is passed to these calls. The exposure is identifiers, SQL text, mission titles, notification text and user names — not credentials, and not the encrypted report payload — but the mission and notification text mean it is not safe to describe the exposure as non-clinical. The log files have no application-level rotation (see below), so the values remain until an operator removes them.

**Why Low and not Info:** the affected request routes are authenticated and the scheduler sinks run in-process without a request; the exposure is operational identifiers and free text rather than report ciphertext or credentials. But the failure is exactly when an operator is most likely to collect logs for support, and the code already has a helper written to avoid this leak. It is not Medium because it requires a database failure and log access, and it does not let the reader authenticate or decrypt anything.

**Verification**

Confirmed by source inspection only. I did not induce a database failure or inspect a production PM2 log.

**Remediation**

1. Replace each raw `console.error(..., err)` on a request path with `logError("activity lookup failed", err, { requestId: res.locals.requestId })` (or an equivalent class-only call). `logError` is in `lib/logger.ts` and records only the error class.
2. Convert the fire-and-forget calls as well: `logMissionAction(...).catch((err) => logError("mission activity log failed", err))` at `routes/missions.ts:149`, `:161` and `:279`; the `reportAccessLog` catch at `lib/reportAccessLog.ts:33`; and the notification promises at `routes/missions.ts:117` and `routes/news.ts:140` (or route them through a service that logs only the class). Do not pass the insert values or the raw error.
3. Keep `console` for startup/configuration messages that contain no error object, and add a lint rule or grep gate that flags raw DB-error sinks: `console.error(..., err)` and `.catch(console.error)` on Drizzle promises such as `logMissionAction`, `notifyOnDutyUsers` and `notifySanitaeters`. Allow `.catch(console.error)` on promises that already sanitize internally, such as `notifyUser`; a blanket ban would produce false positives at `routes/loa.ts`, `routes/news.ts:201,228` and `routes/incidentReports.ts:463`.

No migration or client change is required.

---

## Controls verified as sound

Recorded so the findings above are read against a realistic baseline, and so a later reviewer does not re-litigate them.

**Session and token model.** Bearer tokens are JWTs carrying `userId`, `role`, `passwordVersion`, `authTime` and `sid`; only the `sid` is used to locate the session row, and `requireAuth` loads that row, rejects revoked/expired/mismatched sessions, re-reads role, ownership, approval state, `passwordVersion` and school from the database on every request with a 60-second cache, and refuses unconfirmed profiles on the routes that matter. Changing or resetting a password bumps `passwordVersion` and revokes every session. Logout revokes both the cookie session and the `sid` in the bearer token. Tokens are never persisted on the client — `authToken` is a module variable, and the Zustand persist config deliberately excludes it (`store/useAppStore.ts`, `partialize`). That statement covers the bearer token; whether the native networking stack also persists the `httpOnly` session cookie is listed as unverified under Scope and limitations.

**Session storage.** Only SHA-256 hashes of session tokens and auth tokens are stored (`lib/sessions.ts`, `lib/authTokens.ts`). 256 bits of entropy per token. Sliding expiry plus an absolute cap, both enforced for bearer tokens as well as cookies.

**CSRF.** Origin/Referer allowlist for every state-changing method under `/api`, with the single form-post OIDC callback exempted and separately protected by state, PKCE and a nonce inside a signed ID token (`middlewares/csrf.ts`). Cookie is `HttpOnly`, `SameSite=Lax`, `Secure` under `NODE_ENV=production` (which the PM2 template sets). A15 records the one place this boundary is incomplete: the OIDC state is not bound to the browser that started the flow.

**OIDC.** Discovery is cached, `jwtVerify` pins the audience and pins the issuer for every provider except Microsoft wildcard authorities, whose issuer is re-validated against a tenant UUID; Apple's `client_secret` is a short-lived ES256 JWT, state is one-time once presented, nonce is compared against the ID token, and an email counts only when the token's `email_verified` or Microsoft `xms_edov` claim is true, or the provider is configured as authoritative via `emailsAreVerified`. The native Apple path uses a server-issued, single-use nonce (`/apple/native/start` → `/complete`) and pins `algorithms: ["RS256"]`.

**Authorization against escalation.** `checkAssignRole` and `canManageAccount` implement "nobody grants what they do not hold", roles are scoped per tenant, owner-only permissions are separated, self-role-change and self-approval are blocked, and `assertAdminReachable` / `assertOwnerRemains` run inside the same transaction under an advisory lock so concurrent requests cannot remove the last administrator. The custom-role routes apply the same subset rule when adding and removing permissions. The per-family evidence — what each administrative route checks, and what a default member cannot reach — is under *Function-level authorization* below; A14 is the exception that pass found.

**Tenant isolation.** Every route inspected derives `schoolId` from the authenticated session (`schoolIdOf`) and not from the request, and filters on it. In cloud mode the request-supplied school ID is validated against an active row in `schools`. Direct object references — reports, missions, chats, exports, notifications, roles, sessions, device tokens — are all resolved with the school in the `where` clause.

The route-by-route evidence for that paragraph — which query each identifier-taking route actually issues, and why a foreign id cannot reach a row — is under *Cross-tenant object access* below.

**SSRF.** The only server-side fetch driven by client input is the Web Push endpoint. It is validated three times: an exact host allowlist, a scheme/credentials/port check, and a DNS resolution whose every answer must be globally routable; the check is repeated in the `https.Agent` lookup so DNS rebinding cannot win between validation and connect (`lib/webPush.ts`). `ipaddr.js` unpacks IPv4-mapped IPv6. This is a genuinely careful implementation.

**Webhook verification.** Sender is authenticated with an HMAC over `id.timestamp.body`, a five-minute timestamp window, a length check and `timingSafeEqual`, with the raw body captured in the JSON parser (`routes/webhooks.ts`). Apple notifications are verified with `jwtVerify` against Apple's JWKS with issuer and audience pinned, and a length cap (`routes/appleNotifications.ts`).

**End-to-end encryption boundaries.** The server never receives report plaintext on new writes; `withoutReportPlaintext` strips the legacy plaintext columns before any response, and export refuses to run while legacy plaintext exists. Public keys are pinned client-side (TOFU) inside `wrapChatKeyForMembers`, which every chat wrap path routes through, and on the DEK grant path with an unpin only for owner recovery. The private key is stored only as ciphertext in the Keychain/Keystore with `WHEN_UNLOCKED_THIS_DEVICE_ONLY` (`services/crypto/secureStore.ts:75-84`).

**Native client.** The design claims in the client hold up. The bearer token and the KEK exist only as module variables (`services/ApiService.ts` `authToken`; `services/crypto/keyManager.ts:38-40`), and the persisted store keeps only `themePreference`, `language` and `selectedSchool` (`store/useAppStore.ts:206-212`). Biometric unlock stores the KEK under `requireAuthentication: true`, which `expo-secure-store` implements as `.biometryCurrentSet` on iOS (`node_modules/expo-secure-store/ios/SecureStoreModule.swift:227-238`) and as a Keystore key with `setUserAuthenticationRequired(true)` on Android (`node_modules/expo-secure-store/android/src/main/java/expo/modules/securestore/encryptors/AESEncryptor.kt:57-64`), so on iOS adding a fingerprint invalidates the item. Logout clears the Keychain material, the biometric key, local drafts, the DEK and chat-key caches, and calls `clearCryptoSession()` (`services/ApiService.ts:1014-1017`). The on-device crash log redacts bearer tokens, JWTs, query parameters, e-mail addresses and `key=value` secrets before storing or uploading (`lib/domain/src/crashRedaction.ts:8-19`). Push payloads are content-free: APNs carries the literal title `Neue Meldung` plus a type/id map (`artifacts/api-server/src/services/notifications.ts:218`), and the client maps `type` to one of five fixed routes without interpolating it (`app/_layout.tsx:45-55`). There is no WebView, and no `Linking.openURL` is reached with a value derived from a request or a notification. ATS is at its default (`NSAllowsArbitraryLoads` false, `NSAllowsLocalNetworking` true), the base URL is `https` except for literal loopback (`constants/routes.ts:4-10`), the Android build produces an `app-bundle`, `usesNonExemptEncryption` is `false`, and neither `expo-updates` nor `expo-dev-client` is a dependency — so there is no OTA channel to subvert.

**Input handling and output hygiene.** Request-body limits (detailed under *Input handling and data-layer safety* below), Zod schemas with `.strict()` on the chat surface, explicit type guards on every raw `req.body` field I traced, parameterised SQL throughout (no string-built queries; the only `sql` interpolation is through Drizzle placeholders), no `eval`, `new Function` or `child_process` in the API, no file-path handling from user input in the API, and no dynamic HTML rendering beyond the static inline script. The per-sink evidence — which layer neutralises which input, and where the trace stops — is under *Input handling and data-layer safety* below.

**Logging.** The application logger's class-only error contract is sound (`lib/logger.ts:7-26`), but the full source-derived inventory — request logging, validation, health, third-party telemetry, error responses, privileged audit coverage and retention — is under *Logging, telemetry, error responses and audit coverage*; A16–A18 are the exceptions recorded there.

**Secrets.** No `.env` file is tracked; only `.env.example` templates are. A spot check for common credential shapes (`AWS`, `Stripe`, `Google API`, PEM private keys) across tracked source found nothing, and the repository ships `scripts/check_secrets.mjs`.

**Dependency posture.** The API runtime tree resolves clean of the reported advisories (notably `zod@4.6.7`, above the fix line). The workspace ships both an audit gate and a secret scanner in CI.

## Cross-tenant object access (checked, no finding)

This pass read every route that loads an object from a client-supplied identifier — path, body or query — as an approved account in school A holding an identifier from school B, and followed each handler to the SQL that fetches the row. Nothing reached the bar for a finding of its own. The results are recorded here so the next pass need not repeat them, and so the caller-carried cases stay visible: A6 is the first, and the addenda selects at `routes/exports.ts:160` and `:273` share its shape.

- **Incident reports.** The row is loaded with `and(eq(id), eq(schoolId))` before any ownership test (`routes/incidentReports.ts:197-203`); `canAccessReport` (`:39-47`) answers "may this member see it", never "is it theirs", so a `reports.read_all` holder in school B cannot widen the query. `GET /api/incident-reports/<id-in-B>` from school A is a `404` at `:202` — the row is never selected. Draft edits share the shape (`:51-58`), and a submitted `missionId` must resolve in the caller's school (`:264`).
- **Report addenda.** `addendaOf` selects by `reportId` alone (`routes/incidentReports.ts:104-117`); both call sites receive only the id of a report the handler already school-filtered (`:214`, and `:604` after the load at `:547-550`). Caller-carried, like A6, and unreachable with a foreign id.
- **Exports.** Both `GET /:id/bundle` and `POST /:id/confirm` load the export with `and(eq(id), eq(schoolId))` (`routes/exports.ts:195-198`, `:246-249`) and re-filter the reports inside it by `schoolId` (`:210-214`, `:263-267`). A school B export id is a `404`; the client cannot choose the report list either, because `POST /exports` builds it from a school-filtered query (`:145-154`).
- **Mission titles in an export.** `withMissionTitles` joins missions by id with no school predicate (`routes/exports.ts:16-26`), unlike its same-named counterpart in `incidentReports.ts:93-96`. The `missionId` values come from school-filtered report rows and cannot be set to a foreign id (`routes/incidentReports.ts:263-264`), so no foreign title is reachable; the missing join is the same hardening A6 describes, applied to a second helper.
- **Notifications.** `GET /` matches `userId` and `schoolId` together (`routes/notifications.ts:54`), `POST /read-all` likewise (`:73`), and `DELETE /:id` includes both in the delete predicate and answers `204` either way, so it is neither a read nor an existence oracle (`:61-68`). The write side refuses a recipient outside the school: `notifyUser` re-checks the user row against `schoolId` and approval (`services/notifications.ts:38-43`).
- **Chat groups and messages.** Every `:groupId` route establishes the group with `eq(schoolId)` and the caller's membership before touching data. The GET paths use the shared school-parameterised helpers (`routes/chat.ts:141-156`): receipts `:433`, key `:507-512`, messages `:649`, legacy backfill `:792-793`. The write paths re-check both predicates in the statement that writes: read markers `:383-389`, key upload `:540-547`, membership change `:582-589`, message post `:715-726`, legacy backfill `:835-841`, mute `:900-907`. A group id from school B fails the first query and returns `404`. `DELETE /messages/:messageId` additionally loads the message with `eq(schoolId)` before the membership check (`:878-884`) and applies authorship/moderation as a second gate (`:885-888`).
- **Direct chats.** `POST /direct` resolves both participants through `userAndKeyRows(schoolId, ...)` (`routes/chat.ts:295`), so a `recipientId` from another school is rejected `422` before any group or key row is written.
- **Roles.** Each `/:id` route resolves the role with `tenantRole(schoolIdOf(req), id)` (`routes/roles.ts:38-41`), whose predicate is `and(eq(id), eq(schoolId))` (`:34-36`); the name, active-state and delete writes repeat it (`:235`, `:306`, `:380`), while the permission write relies on the `tenantRole` check at `:262`. A school B role id is a `404` before the permission check, and every `role_permissions` statement that uses a role id from the request follows that check; the other writers create the role in the same transaction (`:187-189`) or seed system roles at startup (`lib/rolePermissions.ts:53`).
- **Duty status and school settings.** `GET /status` matches the session's `userId` and `schoolId` (`routes/status.ts:11`); `/on-duty` filters the school and re-checks each listed user against it before returning a name (`:33`, `:42`). School settings take no id: the row is `schoolIdOf(req)` (`routes/schoolSettings.ts:17`).
- **Privacy requests.** `GET /` narrows to `requesterId` unless the caller holds `privacy.manage` (`routes/privacyRequests.ts:56-57`); `PATCH /:id` matches `id` and `schoolId` (`:104`).
- **Account selection.** `POST /account-selection/complete` accepts a client-supplied `accountId`, but the row must share `accountGroupId` **and** `schoolId` with the challenge's anchor and pass `canChooseAccount` (`routes/auth.ts:455-461`). A foreign id returns `401` (`:467-470`) and leaves the challenge unconsumed — the update at `:462-465` is only reached after the match.
- **Linked identities and linking.** `DELETE /identities/:id` matches `id` and `userId` (`routes/auth.ts:1562-1569`). Linking takes its target from the initiating session (`:1628`) and carries it server-side in the OIDC `pendingRequests` entry keyed by an opaque `state` (`auth/providers/oidc.ts:294-300`), so the lookup at `routes/auth.ts:1944` is never fed a request value — it also lacks a school predicate, which is the A6 pattern a fourth time and the same one-line hardening.
- **Roster and body-supplied user ids.** `POST /roster/:id/members` is the only route that reads a bare `userId` from the body (`routes/roster.ts:221`); the shift is loaded with the caller's school (`:216`) and the target must exist in it (`:233`). A school B user id is rejected `400`. The other identifiers taken from the body — `recipientId` in `POST /chat/direct` (`routes/chat.ts:290`), the member lists in group create and rotate (`:475`, `:575`), `targetUserId` in `/crypto/dek/grant` (`routes/crypto.ts:212`) — are each resolved through a school-scoped user query before use (`routes/chat.ts:295`, `:480`, `:605`; `routes/crypto.ts:228`). The account-link target is matched against the caller's school (`routes/auth.ts:719`), and `GET /activity/user/:userId` resolves the target with the school (`routes/activity.ts:80`).
- **`schoolId`, `userId`, `role` from the request.** Only the unauthenticated auth routes read a school from the body or query (`routes/auth.ts:252-257`), and that value is resolved against an active `schools` row (`lib/schools.ts:47-65`). Authenticated routes use `schoolIdOf`, which returns `req.user.schoolId` and throws when it is missing (`middlewares/auth.ts:200-204`); no authenticated route takes a role or a user id from request data for authorization.
- **The remaining id-parameterised families.** Missions (`routes/missions.ts:131`, `:157`, `:168`, `:181`, `:200`, `:238-239`), news (`routes/news.ts:131`, `:163`, `:244`, `:304`, `:355-360`), leave of absence (`routes/loa.ts:74`, `:85`, `:111`, `:128`, `:139`) and users (`routes/users.ts:52`, `:79`, `:147`, `:219`, `:270`, `:318`) put `schoolId` in the same `where` as the id; the crypto key and DEK reads are school-scoped lists with no id parameter (`routes/crypto.ts:109`, `:129`). Sessions take no id from the client: revocation uses the `sid` inside the verified token (`lib/sessions.ts:96-101`). Device tokens are matched by token, user and school together, and a token already registered to another user is refused (`services/notifications.ts:270-279`, `:317-324`).
- **Files and object storage.** The class has no implementation here: `artifacts/api-server/src` contains no static file server, `sendFile`, `createReadStream`, multipart parser or object-store client (grep returns nothing for all of them), and no route accepts a path. The PDF is produced on the client from the encrypted bundle, and A11 covers the resulting file. There is no client-supplied key to traverse or to aim at another tenant's object.

---

## Function-level authorization (checked, no further finding)

This pass read every route that mutates or reads data on an administrative object, plus the self-scoped writes the same roles can make (chat, roster, addenda, duty, privacy requests), as a signed-in member with the default `sanitaeter` template, as a teacher, and as a custom role holding one permission at a time, on routes the app never links to. One finding came out of it (A14). Everything else enforces the permission or the ownership the UI implies; the per-family results are below so a later pass need not repeat them.

The baseline matters: `requirePermission` requires every listed key (`middlewares/auth.ts:255-263`), permissions are re-read from the role tables on each request, and the two ordinary roles are narrow. `lehrkraft` gets only the `alarm` capability, and with it `missions.create` (`lib/domain/src/capabilities.ts:32`, template at `:195-199`); `sanitaeter` gets `missions.create`, `missions.respond`, `missions.receive_alerts` (`:36`), `reports.write` (`:50`) and `loa.create` (`:63`), with `team`, `statistics` and `school` at `none` (`:192`).

- **Membership administration.** Approve requires `users.approve` and blocks self (`routes/users.ts:62`, `:70`), runs `canManageAccount` (`:85`) and needs `users.assign_role` before a role may be carried along (`:89-103`). Role change requires `users.assign_role`, blocks self (`:135`, `:142`), and applies `checkAssignRole` plus `canManageAccount` (`:156`). Profile correction requires `users.correct_profile` and blocks self (`:189`, `:196`). Delete requires `users.delete`, blocks self and checks the target (`:266-276`). Ownership transfer checks `isOwner` in the handler (`:305-310`).
- **Roles and permissions.** Every write requires `roles.manage` (`routes/roles.ts:131`, `:204`, `:251`, `:325`, `:317-318`), which is owner-only in the catalog (`lib/domain/src/permissions.ts:39`) and cannot be granted by a non-owner (`routes/roles.ts:67-70`). A non-owner can add only permissions it holds, cannot add owner-only ones, and cannot remove a permission it does not hold (`:269-272`); creation applies the same rule (`:158`). Deleting a role refuses system roles (`:333`) and reassigns holders only after `checkAssignRole` (`:349`) and `canManageAccount` (`:354`). The role list itself is readable by any member but returns only names, colours, flags and holder counts, never permissions (`:82-104`).
- **Reports.** Draft update, submit and discard go through `canWriteDraft` (`routes/incidentReports.ts:51-58`, used at `:326`, `:409`, `:516`); single-report reads and addenda go through `canAccessReport` (`:39-47`, used at `:203`, `:553`); archiving needs `reports.read_all` (`:496-497`), and discarding a protected draft needs it plus a reason (`:525-526`).
- **Exports.** All five routes use `EXPORT_PERMS`, which requires `reports.read_all` and `reports.see_patient_info` together (`routes/exports.ts:79`) — the catalog's description of the second key includes exporting (`lib/domain/src/permissions.ts:26`).
- **Missions.** Create needs `missions.create` (`routes/missions.ts:95`); accept, dismiss, undismiss and arrive need `missions.respond` (`:122`, `:154`, `:165`, `:174`); reject needs `missions.moderate` (`:196`); complete requires moderator status or the assigned paramedic (`:217-243`). A14 is the one path around that last rule.
- **News.** Create sets `approved` only for `news.publish_direct` holders and `pending` otherwise (`routes/news.ts:113`); approve and reject need `news.moderate` (`:129`, `:145`); editing is author-only and limited to rejected items, which return to `pending` (`:248-255`, `:302`); the meeting toggle is author-only (`:241`); deletion is author or `news.moderate` (`:354-357`).
- **Leave of absence.** `loa.create` for the request (`routes/loa.ts:28`); approve and reject need `loa.moderate` (`:63`, `:99`); approving one's own request needs `loa.self_approve` (`:76-78`); appeal is requester-only (`:130`). Rejecting one's own request has no such gate, but it grants nothing.
- **Roster and chat.** Shift create, delete and membership need `roster.manage` (`routes/roster.ts:109`, `:201`, `:214`); group creation needs `roster.manage` and inserts the creator as a member (`routes/chat.ts:470-475`, `:492-495`); key upload, membership rotation and legacy access need `roster.manage` plus membership (`:532`, `:540-547`, `:569`, `:586-589`, `:788-793`, `:827-841`); message deletion requires membership and is author-or-`news.moderate` (`:873-888`); read receipts are limited to the caller's own messages (`routes/chat.ts:437-443`).
- **School settings.** The vitals list is readable by any member and returns only the school's configured vitals (`routes/schoolSettings.ts:14-19`); changing it needs `settings.manage` (`:23`).
- **Duty and privacy.** Duty is read and written for the session's own `userId` (`routes/status.ts:8-12`, `:15-28`); privacy requests are the caller's own unless `privacy.manage` (`routes/privacyRequests.ts:51`, `:92`).
- **Crypto.** The three key routes operate on the caller's own row (`routes/crypto.ts:20-30`, `:45-60`, `:72-88`); DEK creation and grants require both `reports.read_all` and `reports.see_patient_info` (`:136`, `:210`), and replacing an envelope (`recover`) is owner-only (`:216`).
- **OIDC and identities.** The link-candidate list and the link itself are owner-only (`routes/auth.ts:690`, `:717`); identities are listed and deleted only for the session's own `userId` (`:1523`, `:1562-1569`), and both removing an identity and starting a link require a session younger than 15 minutes (`:1550-1553`, `:1615-1619`).
- **Statistics and member lists.** `activity.view` gates per-member activity (`routes/activity.ts:9`, `:75`); `users.read_all` gates the full list (`routes/users.ts:23-25`), while a single profile is self-or-`users.read_all` (`:43-52`).

Of the pairs a non-owner can actually make — approve-with-role and role-change-after-approval — each stops at the same subset rule: `checkAssignRole` against the actor's own permissions (`lib/roleAssignment.ts:39-44`) and `forbiddenChanges` for owner-only keys (`routes/roles.ts:67-70`). Role creation and permission rewrites are owner-only (`routes/roles.ts:131`, `:251`), so they are not chains the roles modelled here can start.

**Permission scope note.** The catalog's 24 entries contain no chat key (`lib/domain/src/permissions.ts:19-42`), so message deletion's only non-author gate is `news.moderate` (`:32`). A custom role granted news moderation for news review therefore also gains deletion of other members' chat messages in groups it belongs to. The guard exists and removes content rather than reading it, so it is not recorded as a finding; it is a scope mismatch to weigh when granting that key.

---

## Input handling and data-layer safety (checked, no finding)

This pass followed every value a request can carry — body, query, path, and the one header value that matters (`X-Forwarded-For`, already A2) — into a query, a file path, a shell, an outbound request, a redirect or a renderer, and did the same for the setup assistant and the relay. Nothing met the bar: every sink is parameterised, allowlisted, or never fed a request value. The per-sink evidence is below.

- **SQL construction.** Every `sql` in the API is a Drizzle tagged template: values bind as parameters and column references are code-chosen (the `usersTable.externalSubject` rendered as `lower(external_subject) = $1` at `auth/providers/local.ts:103-104`), the jsonb subtraction of a user id (`routes/auth.ts:1265-1269`), the retention cutoffs (`jobs/retention.ts:41-74`) and the advisory locks (`lib/rolePermissions.ts:157`). No `sql.raw` appears, and every `.execute` call is one of those templates (`jobs/exports.ts:36`, `routes/exports.ts:138`, `services/notifications.ts:267`). Order-by is always a column object, never an identifier from the request (`routes/chat.ts:688`, `routes/roles.ts:85`); no LIKE/ILIKE operator or regex predicate appears in any query; the remaining matches are TypeScript identifiers (`ReportLike` at `routes/incidentReports.ts:85`, `looksLikeCompactJws` at `routes/appleNotifications.ts:23`).
- **User-supplied cursors and ids.** `decodeCursor` parses base64url JSON, requires a string id of at most 200 characters and a finite date, and returns null otherwise (`routes/chat.ts:120-131`); `cursorFilter` binds both values as comparisons (`:133-138`). Path ids reach SQL only as `eq(column, id)` beside `schoolId`, as listed under Cross-tenant. The responder list is a string array checked against the school before it is stored (`routes/incidentReports.ts:283-288`, `:298`).
- **Stored structured fields.** Role permissions are accepted only if they are among the 24 catalog keys (`routes/roles.ts:256-259`), so a stored string always names a real permission; vitals are an enum (`routes/schoolSettings.ts:21-27`); privacy status is an enum (`routes/privacyRequests.ts:21-22`); chat mute is a strict boolean (`routes/chat.ts:895-896`); news fields are type- and length-checked with parsed dates (`routes/news.ts:256-303`). Meeting sign-ups are written only by the server from the session profile (`routes/news.ts:188-192`), and the jsonb edits bind the user id (`routes/auth.ts:1277-1289`, value at `:1282`).
- **Uploads and downloads.** The API has no multipart parser, no static-file middleware, no `sendFile`/`res.download` and no object-store client: `artifacts/api-server/src/app.ts:80-92` registers the only body parsers and `:98` mounts the router; `routes/index.ts:26-46` is the whole mount list. Exports leave as JSON (`routes/exports.ts:228-236`); the PDF is produced on the client from that bundle (A11 covers the file left behind). The one arbitrary JSON object a client may submit, the crash report, is whitelisted field by field and length-capped (`routes/crashReports.ts:18-100`).
- **Request size.** JSON and urlencoded bodies are capped at 50 kB (`artifacts/api-server/src/app.ts:80-92`), the relay at 100 kB (`ops/relay/server.js:31`), the setup assistant at 64 kB (`ops/install/assistant/server.js:919`). Key material is additionally restricted to base64 characters and a maximum length (`lib/userCrypto.ts:11-17`).
- **Filesystem.** In the API no request value reaches a path. The files it reads are the package's `.env`, one level above the entrypoint (`artifacts/api-server/src/index.ts:16`), the provider registry (`auth/registry.ts:140`), the Apple key (`auth/providers/oidc.ts:261`), the APNs key (`lib/push/apns.ts:35-38`) and the FCM service account (`lib/push/fcm.ts:20-27`), all from environment configuration or the provider registry it points at. Both webhook logs are fixed `join(process.cwd(), "logs")` paths with JSON entries (`routes/webhooks.ts:7-8`, `:30-37`; `routes/appleNotifications.ts:9-10`, `:127-144`), and the Apple one stores a subject hash rather than the subject (`:140`). The relay reads only its env-named allowlist file and writes nothing (`ops/relay/server.js:47-61`).

- **Setup assistant paths.** The assistant is the one server that accepts a path from a request: `applePrivateKeyPath` arrives in its authenticated setup POST (`ops/install/assistant/server.js:341`), is required to sit under `/etc/schulsani/` when a client id is set (`:345`), and is re-checked at write time for every `apple-jwt` provider with `realpathSync`, a regular-file test and mode `0600` (`:808-818`); a setup session can still choose among private files under that directory, which is A1's impact, not a path escape. The API later reads exactly that configured path (`auth/providers/oidc.ts:261`). The assistant defines the same fixed `.env` paths at `ops/install/assistant/server.js:40-43` and writes them at `:1042-1043` through `envLine`, which rejects control characters and escapes quotes and backslashes (`:152-158`), with the fields validated first (SMTP and admin `:446-502`, `:531-551`; provider entries `:330-350`).
- **Shell.** `artifacts/api-server/src` contains no `child_process`, `exec`, `spawn`, `eval` or `new Function` (the grep returns zero). The assistant calls `psql` through `execFileSync` with an argv array, never a shell (`ops/install/assistant/server.js:673-678`, `:745`, `:750`), and quotes every interpolated value by doubling single quotes (`:669-671`). The installer's one `bash -c` pipes a constant Node major version (`ops/install/install.sh:329`, constant at `:10`), not a form value.
- **Outbound requests.** In the API, the push endpoint is the only outbound URL a request supplies, and it is checked before connecting and again in the agent's DNS lookup (`lib/webPush.ts:194-245`, `:266-273`). OIDC discovery and JWKS URLs come from the configured issuer, never from a request (`auth/providers/oidc.ts:232-233`, `:250-254`), and the callback's only request value used for lookup or redirect is the opaque state (`:295-303`). FCM uses two fixed hosts with `encodeURIComponent` on the project id (`lib/push/fcm.ts:62`, `:118`). The relay builds its upstream only from an origin on `RELAY_ALLOWED_ORIGINS` (`ops/relay/server.js:230-243`). There is no avatar or image fetch in the API.
- **Rendering and eval.** The API returns JSON. Its only HTML is the auth mail, where every interpolation goes through `escapeHtml` (`services/mailer.ts:63-64`, `:82-86`), and the health alert, which escapes the database error (`jobs/healthMonitor.ts:44-48`, helper at `:59`). No template engine, DOM parser, XML parser or eval-like sink is installed or called.
- **Redirects.** Only the auth routes redirect to a value that began as input, and it is allowlisted: `paramedic-app://login`, or an Expo dev host with no credentials, query, search or hash (`routes/auth.ts:1711-1726`). It is checked when the flow starts (`:1665-1668`), then carried server-side in `pendingRequests` (`auth/providers/oidc.ts:295-303`), so the callback redirects from the stored copy (`routes/auth.ts:1994-1997`). The other redirects use `config.allowedOrigins` or the provider's authorization endpoint (`routes/auth.ts:1157`, `:1172`, `:1676`).
- **Parsing quirks.** `express.urlencoded({ extended: true })` (`artifacts/api-server/src/app.ts:92`) can produce nested values; the OIDC callback copies only string entries out of it (`routes/auth.ts:1910-1914`); where `validate()` is used it replaces the parsed body and query with the Zod result (`middlewares/validate.ts:59-65`), so those handlers never see unknown keys, while the raw-body routes apply their own field checks (`routes/crashReports.ts:18-100`, `routes/news.ts:256-303`).

---

## Authentication and session lifecycle (checked; A15 is the exception)

This pass read every route that issues, verifies, refreshes or revokes a credential, the middleware that enforces them, and the browser-facing boundary around them. One finding came out of it (A15); the rest is recorded here so a later pass need not repeat it.

- **Password verification.** The server never receives the password. The client derives a login proof with Argon2id at opslimit 3 and 256 MiB (`auth/providers/local.ts:24-25`); the server stores only SHA-256 of that proof (`:35-37`) and compares a presented proof in constant time (`:39-43`). Unknown accounts are compared against a dummy hash and answered with the same generic error (`:30-32`, `:105-124`), so `/login` does not reveal existence without a correct proof. Legacy bcrypt hashes fail by construction and are reset-only (`:73-76`, `:113-116`).
- **Login and activation.** `POST /api/auth/login` requires a proof of 20–500 characters, resolves the school from the body or environment, loads the account by `(school, provider, subject)` and refuses it before creating anything when the account is unapproved (`routes/auth.ts:582-621`) or its email is unverified (`:615`). Registration validates the input and resolves the school first, then checks the school's join code before mail configuration and the insert (`:767-769`), creates the row only after mail configuration is verified, stores the proof hash, and sets `isApproved` from `joinCodeRequiredFor` at `:855` — true only when the school requires a join code and the earlier check accepted the presented one; without a required code the account waits for an administrator. There is no admin-invite token in the codebase: the only `usersTable` inserts are registration (`:840`) and OIDC reconciliation (`:1856`), and a grep over `artifacts/api-server/src` finds no production caller of `createOneTimePassword`.
- **Session creation and cookie.** Every session token is 32 random bytes; only its SHA-256 is stored, and the clear token leaves `createSession` once (`lib/sessions.ts:19-56`). The cookie is `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` when `NODE_ENV=production` or `COOKIE_SECURE=true`, `Max-Age` 30 days, and carries a `Domain` only in relay mode (`routes/auth.ts:287-299`); the installer's PM2 template sets `NODE_ENV=production` (`ops/install/ecosystem.config.js:21`). Logout clears the same path and domain (`routes/auth.ts:301-307`).
- **Expiry and revocation.** Two server-side deadlines apply: a 30-day sliding window and a 180-day absolute cap that the extension cannot exceed (`lib/sessionRules.ts:16-48`). `requireAuth` loads the session row and rejects missing, foreign, revoked or expired entries with one answer (`middlewares/auth.ts:132-160`), then reloads role, owner flag, approval, school and `passwordVersion` from the database (`:162-199`), so the JWT's `role` never authorizes anything.
- **Fixation and rotation.** No session exists before authentication. Login when it does not stop at account selection, account selection, password change and join-code redemption each create a new session id (`routes/auth.ts:471-479`, `:626-632`, `:1051-1055`, `:2310-2311`); password change revokes every session before issuing the new one (`:1050-1054`). A pre-login cookie is therefore never promoted to an authenticated session. A role change does not rotate the session (`routes/users.ts:160-176`), but the write invalidates the target's user cache (`routes/users.ts:182`) and `requireAuth` reloads role, permissions, approval, school and `passwordVersion` from the database (`middlewares/auth.ts:162-197`), so on the installed single process no stale privilege survives; a second process would serve its own 60-second cache until it expires (`middlewares/auth.ts:58`).
- **JWT handling.** The secret is mandatory and at least 32 characters at startup (`middlewares/auth.ts:6-12`). Production tokens are HMAC JWTs (`HS256` by default) signed and verified with that secret; `jwt.verify` with a string secret accepts only HMAC algorithms, not `none` or an RSA public key, and no `aud`/`iss` is pinned because the token is only ever presented back to this API and the session row is re-read on every request (`:33-40`, `:162-197`; production signs 2-hour tokens inline at `routes/auth.ts:473-479`). Production tokens carry only `userId`, `role`, `passwordVersion`, `authTime` and `sid`, expire after two hours, and every authorization claim — role, ownership, approval, school and `passwordVersion` — is re-read from the database per request; `authTime` stays token-bound and only gates the 15-minute step-up freshness checks (`routes/auth.ts:1199-1200`, `:1550-1551`, `:1615-1616`). The 24-hour `signToken` helper is used only by tests.
- **Reset and verification tokens.** Reset links and email link tokens are 32 random bytes (`lib/authTokens.ts:4-22`); the email code is six digits (`routes/auth.ts:334-341`). All are stored only as SHA-256 hashes. Reset links live one hour, are consumed inside a transaction together with the password write, are accepted only for local accounts, and invalidate every other reset token and every session (`routes/auth.ts:1006-1033`). Forgot answers 202 with one message for every well-formed address once the local provider and school context resolve (404 at `:965`, 400 at `:986-990`) after a fixed 400 ms floor and only mails verified addresses (`:964-1004`; malformed addresses get 400 at `:966-970`, an unconfigured or unreachable mailer 503 at `:972-984`; floor `:164-167`), with a per-e-mail-address limiter of three per hour (`:120-126`). Email verification accepts either the 256-bit link token or the 6-digit code, consumes the row and is idempotent for an already-verified link (`:893-925`); resend returns the same 202 for every well-formed address once the provider and school resolve (404 at `:929`, 400 at `:947-951`; malformed 400 at `:930-935`, mailer 503 at `:936-947`) (`:928-962`).
- **OIDC state, nonce and PKCE.** Each flow gets 32-byte state, nonce and PKCE verifier, with an S256 challenge; state is stored server-side for ten minutes and consumed once a matching state is presented; an `error` or missing-state response is rejected before the lookup (`auth/providers/oidc.ts:319-328`), a state with a foreign relay prefix is rejected at `:335-337`, and either case leaves the entry to expire (`:340-344`). The ID token is verified with `jose` against the discovery JWKS with the audience always pinned and the issuer pinned for every provider except a Microsoft wildcard authority, whose issuer is re-checked against a tenant UUID (`:395-408`, `:403-407`); the nonce is compared with the stored value (`:410-413`), and an email counts only when the token's `email_verified` or Microsoft `xms_edov` claim is true, or the provider is configured as authoritative via `emailsAreVerified` (`:422-426`). Apple's client secret is a short-lived ES256 JWT (`:262-278`).
- **Apple native and step-up.** The native nonce is 24 random bytes, expires after ten minutes, is deleted before verification whatever the outcome and is compared with the token claim (`routes/auth.ts:2128-2169`; `auth/providers/oidc.ts:492-499`), with `algorithms: ["RS256"]` pinned (`:489-494`). I read `routes/auth.ts` end to end (2,361 lines) and the mount list at `routes/index.ts:26-46`: there is no MFA route or verification step, and the API dependency list in `artifacts/api-server/package.json` contains no TOTP/WebAuthn library. Sensitive changes use a 15-minute `authTime` freshness instead: identity unlink (`routes/auth.ts:1551`), link start (`:1616`) and account deletion (`:1200`); password change additionally requires the current proof (`:1035-1046`).
- **Logout and account deletion.** `POST /api/auth/logout` revokes the cookie's session, revokes the bearer token's `sid` and clears the cookie (`routes/auth.ts:1175-1191`). Account deletion removes every session row inside its transaction (`:1244`) and clears the cookie, so no bearer token survives it.
- **Rate limiting and lockout.** Login is limited to 5/minute per client IP — `authLimiter` has no key generator, so it keys on `req.ip`, as A2 notes (`routes/auth.ts:78-82`); password-forgot to 30/hour per client IP and 3/hour per e-mail; reset completion, registration, verification and resend to 10/hour; password change to 5/minute (`routes/auth.ts:78-136`, with the route assignments at `:964`, `:1006`, `:744`, `:893`, `:928`, `:1035`); the normal registration, forgot and resend paths call the 400 ms floor helper (`:889`, `:959`, `:1001`; the registration failure path also calls it at `:832`; helper at `:164-167`); reset completion does not (`:1006-1033`), and early 400/503 validations return before the helper. There is no per-account lockout, deliberately: it would let an attacker disable a known account, and the submitted value is an Argon2id proof rather than a password, so each online guess carries the client's KDF cost as well as the per-IP limit. The join-code route keeps its handoff after a wrong code and is covered by the same login limiter (`:2269-2361`; A10 covers the handoff itself).
- **CORS and CSRF.** CORS accepts only exact `https` origins from `ALLOWED_ORIGINS` (localhost excepted), refuses `*`, and allows credentials only for those origins (`config.ts:36-80`, `app.ts:63-66`; preflight is answered by the same middleware from the same exact-origin list). CSRF blocks POST, PATCH, PUT and DELETE under `/api` whenever an Origin or Referer is present and does not belong to an allowed origin (Origin exact, Referer matched on the origin plus `/`); only POSTs to `/api/auth/:provider/callback` — Apple's `form_post` — are exempt (`middlewares/csrf.ts:26-52`, mounted at `app.ts:69`). The session cookie is `SameSite=Lax`, and data routes accept only a Bearer token (`middlewares/auth.ts:114-124`), so the cookie alone cannot drive a state change. A15 records the callback's missing browser binding.
- **Identity from request data.** No route takes a user id or role from a header or query for authorization; the bearer `Authorization` header is the only credential source and is verified per request, while the only request header that influences a limit is `X-Forwarded-For` (A2). Unauthenticated auth routes take the school from body/query and resolve it through `resolveSchoolContext` — the environment value in self-hosting, an active-school lookup in cloud mode (`routes/auth.ts:239-263`, `lib/schools.ts:44-75`); authenticated routes use the session's `schoolId` (`middlewares/auth.ts:200-205`).

---

## Logging, telemetry, error responses and audit coverage (checked; A16–A18 are the exceptions)

This pass read the logger and every direct `log`, `logError` and `console` call site in `artifacts/api-server/src`; the request and final-error middleware; the health route and mount list; both package manifests; the crash-report endpoint; every audit writer and its call sites; the retention job and its rules; and the shipped nginx, PM2, installer and setup-assistant logging configuration. Three findings came out of it: A16 (reset and verification tokens in the nginx access log), A17 (a bulk export read with no actor record) and A18 (raw Drizzle errors on request and job paths). The rest is recorded here so a later pass need not repeat it.

- **The application logger records a request, not a person.** `lib/logger.ts:1-26` defines a JSON-lines writer with no redaction layer and a separate `logError` that keeps only the error class. The request middleware (`app.ts:42-58`) assigns a random `requestId`, returns it as `X-Request-Id`, and writes a line only when the response status is 5xx. That line contains `requestId`, method, `safeRouteTemplate(req)` (`app.ts:12-15`), status and elapsed milliseconds. It contains no actor id, no school id, no client IP, no query string, no `Authorization` or cookie value, no header map, and no body. A successful request is not logged at all. Attribution therefore lives in the table audit rows below, not in the request log.
- **What can reach the application log.** The `log` call sites are `app.ts:51` (500), `middlewares/validate.ts:35` (chat validation only), and `jobs/healthMonitor.ts:31,34,52`. The validation call logs the request id, method, route template, status, issue count, a set of schema-known field names, issue codes and, for a GET, only unknown query *keys* that pass `isSafeChatQueryKey`; that predicate rejects token-shaped and sensitive names (`validate.ts:12-31`). It never logs the rejected values. `logError` call sites pass the error to `:16-26`, which records the class only; the auth session path follows the same rule explicitly (`middlewares/auth.ts:146-151`), as does the OIDC failure summary (`auth/providers/oidc.ts:159-176`). The one exception in the structured logger is the health monitor's raw `error.message` at `jobs/healthMonitor.ts:34`; that path has no request and the query has no user parameters. The Apple webhook's rejection path is separately bounded: it logs the JWT error message, token length, JWS shape and content type, but not the token or the request body (`routes/appleNotifications.ts:226-231`); that is checked-safe and is not part of A18's Drizzle class. Push delivery is bounded in the same way: `lib/push/apns.ts:123,129`, `lib/push/fcm.ts:132,137` and `lib/webPush.ts:313,333` print provider status, a truncated response body or the error message/reason, and pass no notification payload to those calls. The Resend webhook's file-log helper is also checked-safe: when `appendFileSync` fails it prints the filesystem error object, which can contain the log path and errno but not the webhook body or signature secret, because the helper receives only the redacted event fields (`routes/webhooks.ts:30-36`, route at `:66-79`).
- **The credential and content categories, one by one.** Query strings do not reach the application logger; the request line deliberately omits them, and the validation path logs key names only. `Authorization` and cookie headers are never read for logging: the only header read for logging-adjacent behaviour is `X-Forwarded-For`, which affects the limiter (A2), not a log field. Request bodies are never logged; the validation path records field names and issue codes, not values. Join-code handoffs are read from the body (`routes/auth.ts:2269-2303`) and never passed to a logger; the setup assistant logs that the one-time token was used, not the token (`ops/install/assistant/server.js:1143`), and `install.sh:624` says the token is not logged. Reset and verification tokens do leave the application through the mail link, which is A16's proxy-log leak, not an application log line. Report plaintext never reaches the server on new writes, and no log call receives `contentEncrypted`; report reads are recorded as identifiers in `report_access_log`, not as content.
- **Third-party telemetry is absent.** The API dependency list (`artifacts/api-server/package.json:12-31`) contains no Sentry, OpenTelemetry, Datadog, Bugsnag, New Relic, Rollbar, Honeybadger, LogRocket or PostHog package, and the web client dependency list (`artifacts/paramedic-app/package.json:27-79`) contains none either. A source search for those SDK names and initialisers returns no production call site. The only error-reporting path is first-party: `POST /api/crash` accepts a four-key whitelist, redacts name/message/stack with `redactCrashText`, stores no device identifier or location, and deletes the rows after 90 days (`routes/crashReports.ts:18-100`, `lib/crashLog.ts:14-28`, `retentionRules.ts:84`). The server's health monitor sends mail through the configured SMTP server (`jobs/healthMonitor.ts:1-55`); it does not call a monitoring SaaS.
- **Error responses are generic in every environment.** `app.ts:100-117` is the final handler and has no `NODE_ENV` branch. A missing school context returns `403 {"error":"Schulkontext fehlt"}`; the JSON parser's own `Invalid JSON` sentinel returns `400`; every other error is logged through `logError` and answered with `500 {"error":"Internal server error"}`. No stack, SQL/driver text, file path, route parameter or request id is returned in the body; the only request correlation is the `X-Request-Id` response header set before routing (`app.ts:46`). The health route's failure response is likewise only `{"status":"error"}` with `503` (`routes/health.ts:12-15`). This is the same in development and production because the branch does not exist.
- **Health and readiness disclosure is minimal.** `routes/index.ts:26` mounts the health router before the auth routers, so `GET /api/healthz` is unauthenticated by design. `routes/health.ts:7-16` runs one `select id from users limit 1` and returns `{status:"ok"}` or `503 {status:"error"}`; it discloses no version, commit, dependency list, queue depth, pool state, schema or row count. There is no `/metrics` or `/readyz` route in the mount list (`routes/index.ts:26-46`). The process binds `127.0.0.1` (`index.ts:37-41`), nginx is the only ingress (`nginx-locations.conf:61-72`), and the general limiter covers the endpoint (`app.ts:72-78`).
- **Role, ownership and account deletion are attributable.** `logRoleChangeTx` writes school, actor id, optional actor name, target, action and the before/after role, permission set or ownership value as applicable in a savepoint in the same transaction (`lib/roleChangeLog.ts:25-44`). It is called for approval (`routes/users.ts:121-124`), role assignment (`:169-172`), owner grant/revoke (`:326-329`), admin deletion (`:284-287`) and self-deletion (`routes/auth.ts:1329-1337`). Profile corrections write actor, target, field and before/after (`routes/users.ts:247-251`; writer at `lib/profileChangeLog.ts:18-29`). Identity unlink writes user, provider and action (`routes/auth.ts:1582-1596`; writer at `lib/identityChangeLog.ts:17-26`). Account deletion is therefore recorded even though the user row and sessions are deleted; the role-log row keeps the actor name and target id.
- **The role log is fail-open by explicit implementation choice.** The insert runs in its own savepoint and its catch writes only a fixed message (`lib/roleChangeLog.ts:17-44`); the comment says a failed audit entry must not hide the role change. A database failure can therefore commit a role change without its audit row. The identity and profile writers do the opposite — their inserts are in the caller's transaction and a failure aborts the change (`lib/identityChangeLog.ts:13-25`, `lib/profileChangeLog.ts:13-28`). This asymmetry is an implementation choice, not a recorded risk acceptance and not a new A-number, but it should be a named risk-register item if role history is relied on for accountability.
- **Report submission, archive and access.** `POST /:id/submit` writes `status`, `submittedAt`, `documentationRequired` and its timestamp on the report row (`routes/incidentReports.ts:418-430`); the author is already `authorId`, so the row is the submission record. The administrative post-submission action is archive/unarchive, which writes `archivedBy` (`:475-484`, routes at `:496-497`); the protected-draft discard writes actor, report, mission and reason to `report_discard_log` (`:527-529`). The list read writes school, user, action `list` and a result count (`:161-167`); the detail read writes school, user, action `detail` and the report id (`:205-211`). There is no separate review mutation to audit, and no A-number is raised for the row-level submission/archival record.
- **Export and PDF.** `POST /:id/confirm` records `downloadedAt` and `downloadedBy` in the same transaction that deletes the exported reports (`routes/exports.ts:279-290`). PDF generation happens on the client from whatever data the client already holds; the server has no PDF endpoint. The bulk bundle read before confirmation is A17, because that is the one bulk read with no actor record.
- **Join-code approval and setup completion are the two unattributed actions.** The administrator's approval path logs a role change and sets `approvedBy` (`routes/users.ts:117-124`). The self-service join-code path instead sets `isApproved: true` with no `approvedBy` and no audit row (`routes/auth.ts:2299-2303`); the joining account is the actor and `users.updatedAt` records when, so this is not treated as an A-number, but a school that needs a code-use trail does not have one. Setup completion writes `state.complete`/`completedAt` and one assistant log line (`ops/install/assistant/server.js:1103-1106`); it is a one-time installer action outside tenant data, so no database audit is expected.
- **Session revocation has operational traces, not an audit event.** Logout revokes the cookie session and the bearer token's `sid` and clears the cookie (`routes/auth.ts:1175-1191`); password change revokes every session (`:1049-1055`); reset revokes every session and marks the reset token used (`:1015-1026`). None writes an audit table. The remaining traces are short-lived by design: sessions are deleted 30 days after revocation (`retentionRules.ts:80-81`, `retention.ts:176-182`) and auth tokens seven days after expiry (`retention.ts:120-126`). This is not an A-number because these are self-service actions on the caller's own sessions; A16 covers the reset-token path that would make an attacker's reset relevant. A tenant that needs a login/revocation history should add an auth-event table rather than infer it from these rows.
- **Database retention exists; file retention does not.** `runRetention` deletes `report_access_log`, `role_change_log`, `profile_change_log`, `identity_change_log` and `report_discard_log` at twelve months, auth tokens seven days after expiry, sessions thirty days after revocation, and crash reports after ninety days (`jobs/retention.ts:90-126`, `:176-190`; cutoffs at `lib/retentionRules.ts:75-84`). It never touches the filesystem. PM2 writes the API's stdout/stderr to fixed files (`ops/install/ecosystem.config.js:31-32`); the Resend webhook appends to `logs/resend-webhooks.log` with no size cap (`routes/webhooks.ts:7-8,30-33`); the installer writes `/var/log/schulsani-install.log` and only chmods it (`ops/install/install.sh:7,199-209`); the assistant appends to its configured log file (`ops/install/assistant/server.js:24,47-54`). No application-level rotation or deletion exists for those files. Nginx's own access log is the A16 case. The general file-log gap is recorded here rather than as a fourth finding because, apart from the identifiers and mission titles in A18, no report ciphertext, request body or credential was traced into them. A mission title can carry operational or patient context, so an operator must still treat these files as personal-data-bearing and set a retention period.

## Recommended order of work

1. **Land the uncommitted hardening** (`index.ts` loopback bind, explicit `helmet`, relay proxy validation). It is finished work that removes real exposure and is one `git clean` away from being lost.
2. **A1** — bind the setup assistant to loopback and change the printed instruction to an SSH tunnel. Small, contained, and it removes the only privileged plaintext-HTTP surface in the product.
3. **A2** — validate `TRUST_PROXY_HOPS` explicitly and default it to zero.
4. **A10 and A15** — put the join-code handoff under the same verifier that `/native-session` already uses, and keep the verifier out of the return URL; bind the web OIDC state to the initiating browser with a short-lived cookie and check it on the first-party `/handoff` that the session-issuing web sign-in flows pass through. The verifier pattern and the handoff route already exist in the same file.
5. **A14** — gate the mission side effect in report submission on the same rule `/missions/:id/complete` uses. Server-only, no migration, and the assigned paramedic's own report still closes the mission.
6. **A3** — bump `@expo/cli` and dependants, then either clear the remaining advisories or record dated exceptions so the release gate goes green for the right reason.
7. **A4** and **A5** — copy the existing header block into `location /` in `ops/install/nginx-locations.conf`, then the CSP in report-only, and stop persisting stack traces.
8. **A11**, **A12** and **A13** — delete the PDF after sharing, apply the existing password policy to the unlock secret with a persisted attempt counter, and cover the screen on `AppState` changes.
9. **A6** and **A7** — add the tenant join when the export path is next touched, and record the decision on meeting sign-ups.
10. **A16, A17 and A18** — move reset/verification tokens out of the query string and stop logging query strings on auth paths, write an export-read record before returning the bundle, and route the remaining `console.error` calls through `logError`. All three are contained changes and none touches the encryption format.

## Scope and limitations

This audit read code; it did not run the application against an attacker. No authentication bypass, injection or tenant break is claimed to be absent — only that none was found by review of the surface listed under Method; the one function-level authorization gap that was found is recorded as A14.

The native client was examined as source, not as a running app: the Expo manifest, entitlements and ATS keys; both URL-scheme entry points and the Expo Router guards; `services/crypto/*` and every SecureStore read and write with its accessibility attributes; the unlock, biometric and rewrapping paths; bearer-token and draft storage; the notification payload handler; PDF export; and the crash log. A10–A13 and the "Native client" paragraph above are what that review found. What genuinely remains outside is device-level behaviour, not the code:

- runtime behaviour under a real reverse proxy, including header handling and the `Secure` cookie flag;
- the OIDC flows against real Apple, Google and Microsoft endpoints;
- on-device Keychain/KeyStore behaviour: the accessibility attributes and the biometric ACLs are read from the source and from `expo-secure-store`'s native implementation, but no phone was instrumented to confirm what the OS stores, when a prompt appears, or what survives an app reinstall;
- whether the native networking stack persists the `httpOnly` session cookie across launches. The client restores the session from that cookie on every start (`app/_layout.tsx`, the session-restore effect), which implies it does on at least some platforms; if so, the session credential lives in the platform cookie store rather than the Keychain, and the "tokens are never persisted" statement is true of the bearer token only;
- App Store and TestFlight review behaviour, and the jailbroken/rooted-device threat model;
- live APNs/FCM delivery and what a notification actually presents on a lock screen;
- the client-side XSS surface of the web build in a browser;
- load, timing and race behaviour under concurrency beyond what the existing tests assert;
- the production state of the legacy plaintext mission fields recorded in the October audit;
- the deployed nginx `access_log` destination and rotation policy, the host's log shipping/backup arrangements, and whether an operator reads those logs; A16 is a source/configuration finding and was not reproduced against a running proxy or an actual log file.

## References

- `docs/SECURITY_UI_RELEASE_AUDIT_2026-10-22.md` — the previous audit. Its `S1` (DEK wrap overwrite) was fixed and independently reviewed, and the current code confirms it: ordinary grants use an insert-only path and owner recovery is the only overwrite. Its `S2` (legacy plaintext mission fields) is partially mitigated and remains open pending production evidence. Its `S3` (DEK revocation and rotation) and `S4` (privacy follow-ups) remain open hardening items and are not re-reviewed here.
- `docs/AGENT_HANDOFF.md` — records the `/params` residual signal reproduced as A8 here.
- `artifacts/api-server/.env.example` — full configuration surface, including `TRUST_PROXY_HOPS`.
- `ops/install/README.md` — installer behaviour that A1 refers to.
