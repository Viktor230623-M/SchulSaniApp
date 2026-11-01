# SchulSaniApp Project Health Check

Audit date: 2026-10-06 · Basis: `main@9dec65c` (= `origin/main`) · Audit only: no code was changed.

---

## Executive Summary

**Overall rating: B**

SchulSaniApp is in better shape than a typical codebase that has passed through several hands. The
backend security work is unusually careful: session-bound and revocable JWTs, a CSRF origin check,
fail-fast config validation, a DB-backed permission catalog with lockout protection inside
transactions, tenant-isolation integration tests, client-side end-to-end encryption of incident
reports, audited report access, and an automated retention job. Typecheck is clean and all **343
API tests pass** against a real Postgres. The backend boots locally and the web export builds and
renders.

It does not get an A for four reasons:

1. **One real health-data leak.** `missions.patientInfo` is stored in plaintext outside the E2E
   scheme, and mutation endpoints return it to callers who lack `reports.see_patient_info`.
2. **The quality gates are red right now.** `pnpm run verify` fails on 5 of its 9 steps (new
   dependency advisories, stale compliance-check scripts, a secret-scan hit in a committed build
   output). On its next push, CI's `audit` job will fail too.
3. **Role logic is split between hard-coded role names and the configurable permission catalog.**
   The two have drifted apart, which creates one privilege-escalation path and several dead permissions.
4. **Repository hygiene has slipped.** There are 18 stale remote branches from a pre-rewrite
   history, unpushed local work, committed build output, AI-tooling leftovers, and an unused
   OpenAPI/codegen layer.

None of this calls for a rewrite. Almost every item is a small or medium fix.

---

## Current Stack

| Layer | Technology (actual, from code) |
|---|---|
| Monorepo | pnpm 11.5 workspaces, `minimumReleaseAge` supply-chain guard, TS 5.9 project refs |
| Client | Expo SDK 54 / React Native 0.81.5 / React 19.1, expo-router 6, zustand, react-query (barely used), libsodium (web: `libsodium-wrappers-sumo`, native: `react-native-libsodium`) |
| Web | `expo export --platform web` → static PWA served by nginx |
| Backend | Express 5, TypeScript, run via tsx (dev) / esbuild CJS bundle (prod), PM2 fork mode, single instance |
| DB | PostgreSQL 17, Drizzle ORM 0.45, drizzle-kit migrations (28, `0000_grundlinie` → `0027_incident_addenda`) |
| Auth | OIDC providers (Google/Microsoft/Apple/IServ via config file), local accounts with client-side Argon2id login proof, httpOnly session cookie + short-lived bearer JWT bound to a `sessions` row |
| Crypto | Per-user X25519 keypair (private key wrapped by password-derived KEK), school DEK (secretbox) wrapped per user via `box_seal` |
| Push | Web Push (VAPID) with endpoint allowlist + SSRF guard, APNs and FCM direct |
| Mail | nodemailer → Resend SMTP |
| Ops | nginx template, PM2 ecosystem, interactive installer, GPG-encrypted pg_dump backups + restore test, multi-tenant provisioning script |
| CI | GitHub Actions: typecheck + unit tests, `pnpm audit --prod`, tenant-isolation tests against Postgres; manual iOS TestFlight (fastlane) workflow |

---

## Current Git/GitHub State

| Item | State |
|---|---|
| Branch | `main`, in sync with `origin/main` (0 ahead / 0 behind) |
| Uncommitted | `artifacts/paramedic-app/components/GlassSurface.tsx`: adds an `isGlassEffectAPIAvailable()` guard. Looks intentional and in progress. **Left untouched.** |
| Unpushed local work | `feat/u3-web-perf`: 3 commits on top of `main` (blur reduction, list capping, Safari 14 lint gate). `feat/u1-ui-primitives`: 1 genuinely new commit (`d7487f7` UI primitives); its other 7 commits are pre-rebase duplicates of what is already on `main`. Neither branch exists on GitHub. |
| Worktrees | Both worktrees point to deleted `/private/tmp/...` paths and are marked *prunable*. |
| Stale remote branches | 18. 17 of them (`dev1–5-work`, `feat/r1…r5`, `review/pr68…`, `olivenda-dev`, `certificates`, …) share only the **initial commit** with `main`, because `main`'s history was rewritten at some point. They are 100–370 commits "ahead" on a dead history and should not be merged. `ui/apple-grade` (2026-09-02) is 129 ahead / 82 behind and contains e.g. a JSON-404 fix that never reached `main`. |
| Tags/releases | `v2.0.0`, `v2.1.0` (release 2026-08-01). `CHANGELOG.md` has no entries since then, even though September brought substantial security work. |
| CI | Last two `main` runs are green (2026-09-22). Earlier runs failed (pnpm version clash, fixed in `b81ed01`). **The audit job will fail on the next push** because of advisories published since then. |
| Open PRs | none |
| Open issues | #78 (iOS signing/EAS/TestFlight), #79 (Android app doesn't exist yet), both from 2026-08-18 |
| Dependabot | Disabled; Dependabot alerts can't be queried |
| Branch protection | Not available (private repo on a free plan), so `main` is unprotected |
| Committed generated output | `artifacts/paramedic-app/static-build/` (an 8.6 MB Expo build with a timestamped folder). It is what trips `check_secrets`. |

---

## What Is Working Well

- **Auth middleware** (`artifacts/api-server/src/middlewares/auth.ts`): every bearer token is
  checked against a revocable `sessions` row, plus live user state (approval, password version,
  school context, forced password change). Lookups don't log SQL parameters, and failure responses are uniform.
- **Lockout protection** (`assertAdminReachable`): runs inside the same transaction with `FOR UPDATE`,
  so two concurrent demotions can't remove the last administrator.
- **Tenant isolation**: every query filters on `schoolId`, there are dedicated integration
  suites (`tenantIsolation`, `multiTenant`), and an RLS rollout plan (`lib/db/rls/README.md`) that is deliberately inert.
- **E2E-encrypted incident reports**: the server only handles metadata and ciphertext. Submitted reports
  are immutable, addenda are separate immutable rows with a server-set author and time, and there is optimistic concurrency on drafts.
- **Config fail-fast** on both sides (`config.ts`, `app.config.ts`) with readable German messages.
- **Push hardening**: endpoint allowlist, private-range/IPv4-mapped-IPv6 SSRF guard, and tests.
- **Privacy engineering**: retention rules with tests, report access log, deletion anonymises addenda,
  translation restricted to a localhost LibreTranslate, structured logger that follows a "no PII" contract.
- **Ops artefacts**: encrypted backups with a restore-test script and optional offsite rsync, an installer,
  and a deploy runbook (personal skill) that records the hand-applied-migration quirk.
- **Commit discipline** on `main` is good: Conventional Commits, small focused changes.
- **Tests**: 343 tests, many of them real HTTP-level (supertest) and DB-backed rather than mocks.

---

## Critical Problems

No CRITICAL findings. The most serious issues are rated HIGH and listed below.

---

## High-Priority Improvements

1. **Mission `patientInfo` leak and plaintext storage** (Security H1).
2. **Backend dependency advisories, plus the red `verify`/CI gate** (Security H2, Ops).
3. **Hard-coded role hierarchy allows privilege escalation** (Security H3).
4. **Push or deliberately discard the unpushed U1/U3 work, then prune worktrees** (Git).
5. **Permission catalog vs. enforcement drift** (`missions.view_all`, `loa.self_approve`, privacy requests).
6. **No tests for missions, news, LOA, or roles routes**. Missions is where H1 and the accept race live.

## Medium-Priority Improvements

- Delete the 17 dead-history remote branches. Salvage what is still wanted from `ui/apple-grade` first.
- Remove committed `static-build/` and add it to `.gitignore`.
- Fix the stale compliance scripts (`check_dsfa_measures` looks for the deleted `app/(tabs)/missions.tsx`,
  `check_identity_consistency` and `check_legal_links` expect files that don't exist) or drop them from `verify.sh`.
- Make the OpenAPI spec honest: either generate from real routes or remove the unused `api-client-react` codegen.
- Split `routes/auth.ts` (2,055 lines) along its natural seams.
- Mission accept race (no `status = 'pending'` precondition in the UPDATE).
- Account enumeration through `/auth/params`.
- Web bundle size (4.0 MB entry chunk, two libsodium builds shipped).
- Bring `CHANGELOG.md`, `ROADMAP-2026-09.md` checkboxes, and README up to date.

## Low-Priority / Nice-to-Have

- JSON 404 for unknown `/api/*` routes (fix exists on `ui/apple-grade`).
- `/healthz` uses `require()` inside an ESM module.
- Remove unused deps: server `libsodium-wrappers*`, client `libsodium-wrappers` (non-sumo), `jsonwebtoken` vs `jose` duplication, unused `signToken()`.
- Normalise logging (mix of `console.error(err)` and structured `log()`).
- Remove AI-tooling leftovers (`ops/agents/`, `scripts/gauntlet-loop.mjs`, `.superpowers/`, `scripts/build_legal_pdfs_v3…v9.py`).
- Rename the leftover `isTealUnlocked` flag (12 references) or remove it.

---

## Security Findings

Severity is judged for this deployment model: a single school, trusted leadership, health data in scope.

### CRITICAL
None.

### HIGH

**H1. Mission patient info: plaintext health data that ignores `reports.see_patient_info`**
`artifacts/api-server/src/routes/missions.ts`, `lib/db/src/schema/index.ts` (`missions.patient_info`)
- `GET /missions` strips `patientInfo` for users without `reports.see_patient_info`, but `POST /missions`,
  `POST /:id/accept`, `POST /:id/reject` and `POST /:id/complete` return the full row from `.returning()`.
  Any `sanitaeter` who accepts a mission gets the patient info in the response.
- The field is stored in **plaintext**. That contradicts the E2E design and the README/DSFA statement
  that health content is never readable by the server. The comment in `incidentReports.ts` ("Einsatznotizen liegen
  verschluesselt vor") is false for `missions.notes`, which is plaintext too.
- `patientInfo: z.unknown()`: no type or length validation.
- Fix: serialise mission responses through one projection that applies the permission, validate the field as a short string, and
  decide whether `patientInfo`/`notes` move into the encrypted report or get dropped.

**H2. Backend dependency advisories, and the CI audit gate that will go red**
`pnpm audit --prod`: 2 critical, 15 high in total. Backend-relevant:
`proxy-addr` (critical: IPv4-mapped IPv6 trust bypass; probably not exploitable with the numeric `trust proxy` hop count used here, but the patch comes with an `express` update),
`compression` (high: DoS through memory leak, fixed in 1.8.2),
`nodemailer` (high: addressparser DoS, needs a **major** bump 9→10).
The app-side advisories (`shell-quote`, `undici`, `node-forge`, `brace-expansion`, …) come through
Expo CLI/build tooling and are not shipped to browsers. They still fail the gate.

**H3. Privilege escalation through the hard-coded role hierarchy**
`artifacts/api-server/src/routes/users.ts` (`allowedTargetRoles`, `canModifyTarget`)
`sanitaeter_leitung_admin` may assign `admin`, a role with **more** permissions than its own
(`users.approve`, `users.delete`, `news.*`, …). Combined with join-code self-registration, which auto-approves a
second account, a `sanitaeter_leitung_admin` can promote a sock-puppet account to `admin`. The hierarchy
also ignores the configurable catalog: if the owner grants `users.assign_role` to `teacher` in the roles screen,
the backend still refuses, because `allowedTargetRoles("teacher")` is `[]`. `permissionMatrix.test.ts`
encodes the current behaviour, so it is untested as a *policy*.
Fix: a requester may only assign roles whose permission set is a subset of their own, and only modify users
whose role is "below" them by the same rule.

### MEDIUM

**M1. Account enumeration through `GET /auth/params`.** For an unknown user, every call returns fresh random salts.
For an existing user the salt is stable. Two calls reveal whether an account exists (confirmed locally).
Fix: derive the fake salt deterministically, e.g. `HMAC(server_secret, schoolId|identifier)`.

**M2. Privacy (DSGVO) requests are gated by `users.read_all`.** `routes/privacyRequests.ts` lets every
holder of `users.read_all` (by default `teacher`, `admin`, `sanitaeter_leitung_admin`) read and process all
requests of the school. These requests often concern the most sensitive situations. Use a dedicated permission.

**M3. Catalog vs. enforcement drift.**
- `missions.view_all` ("see all missions, not just assigned ones") is never checked on `GET /missions`. Everyone sees everything.
- `loa.self_approve` exists but is unused, and `POST /loa/:id/approve` has no self-check. A `loa.moderate` holder can approve their own leave request.
- `hasPermission()` in `lib/permissions.ts` reads the *constant*, not the DB catalog. It is currently unused but a trap.

**M4. E2E key lifecycle.** The school DEK is not rotated when a user is deleted or loses permissions. Rotation is
a manual button in `app/admin/crypto.tsx`. Every wrap holder can decrypt every ciphertext the server
hands them, so `reports.see_patient_info` is enforced by the server, not cryptographically. This is
acceptable for the threat model (protect against server compromise), but it is undocumented. In addition, any holder of
`reports.read_all + see_patient_info` can overwrite another user's wrap (`/crypto/dek/grant`), which can lock that colleague out.
Document the threat model, prompt for rotation on user removal, and refuse to overwrite an existing valid wrap unless `recover: true` is set.

**M5. Mission accept race.** `POST /missions/:id/accept` checks `status === 'pending'` and then updates without that
precondition, so two concurrent accepts both succeed and the last one wins `assignedParamedicId`. For an emergency-dispatch
feature this matters. Add `eq(status, 'pending')` to the WHERE clause and return 409 when no row was updated.

### LOW

- **L1** `routes/health.ts` uses `require("@workspace/db")` in an ESM package. Under `tsx` (dev) it always returns
  **503** (confirmed). It only works because the prod bundle is CJS.
- **L2** Unknown `/api/*` routes return Express's HTML 404 page instead of JSON.
- **L3** `safeUser()` only strips `passwordHash`. `loginSalt`, `externalSubject`, `iservUsername` and `phone` go
  to every `users.read_all` holder. Use an explicit allow-list projection.
- **L4** Weak validation: `responders` on incident reports is unvalidated (arbitrary IDs, no school check,
  unbounded length). Mission `priority` is not validated against the enum, so an invalid value becomes a 500 instead of a 400.
  `reject` and LOA `appeal` have no state check (an approved leave can be "appealed").
- **L5** `GET /missions` writes (auto-archives old missions) on every call, using the server's local timezone.
- **L6** OIDC handoffs, join-code handoffs, Apple nonces, and the rate-limit store are in-process memory.
  That is fine for the documented single instance, and a blocker for scaling out.
- **L7** JWT lifetimes are inconsistent: the unused `signToken()` uses 24 h, the issuance paths use 2 h.

### INFO

- `check_secrets` FAIL comes from committed `static-build/` bundles (an i18n string). It is a false positive, but it blocks `verify`.
- Security headers (helmet CSP/HSTS/XFO) are present on API responses. Web app headers depend on the nginx config (not inspected live).
- Prod server state (firewall, PM2, backup timer actually enabled) was **not** inspected. That was intentional for this audit.

---

## Architecture Findings

**Strengths to keep:** a thin Express route-per-resource layout, a shared auth middleware, a permission
catalog in one file, `rolePermissions.ts` with a cache and invalidation, crypto boundaries kept clean (server never
sees plaintext reports), config validation, and job scheduling isolated in `jobs/`.

**Issues:**

| Area | Finding |
|---|---|
| `routes/auth.ts` (2,055 lines) | Holds local accounts, OIDC, Apple native, handoffs, join code, identities/linking, account deletion, and profile. JWT issuance is copy-pasted in about 6 places (`jwt.sign({userId, role, passwordVersion, authTime, sid}, …, "2h")` plus the `buildUserResponse` spread). Natural split: `auth/local.ts`, `auth/oidc.ts`, `auth/handoff.ts`, `auth/account.ts`, and one `issueLogin(res, user, session)` helper. |
| API contract layer | `lib/api-spec/openapi.yaml` covers 13 of about 100 endpoints and references a nonexistent `/crypto/legacy-reports`. `lib/api-client-react` (orval/react-query codegen) is **not imported anywhere**. `lib/api-zod` is used only as a `z` re-export plus one schema. The README presents this as the API contract, which is misleading. |
| Client data layer | `services/ApiService.ts` (1,644 lines) is a hand-written client, and `@tanstack/react-query` is installed but barely used. This is not urgent. If touched, migrate screen by screen instead of rewriting. |
| Role model | There are two sources of truth: the configurable DB catalog (`roles`, `role_permissions`) and a Postgres enum `user_role` plus hard-coded hierarchy functions. Custom roles can be created in the UI but cannot be assigned to users, because the enum restricts them. Pick one model. Recommended: keep the enum, make hierarchy checks permission-subset based (see H3). |
| Request validation | Mixed: some routes use `validate({body: zod})`, most hand-roll `typeof` checks. |
| Large screens | `settings.tsx` 1,374 lines, `report/[id].tsx` 1,143, `news/index.tsx` 1,076, `duty/index.tsx` 893. The U1 "UI primitives" branch starts addressing this. |
| Multi-tenancy | `school_id` is a text column with no FK to `schools`, nullable on `users`/`roles`/audit logs. RLS is prepared but inert (by design, see `lib/db/rls/README.md`). |

---

## UI/UX Findings

(Static review plus a render check of the web export. No device test.)

**A. Functional**
- The patient info entered when creating a mission is visible to everyone who accepts it (H1). Users have no indication of who can see it.
- Concurrent mission acceptance shows both responders a success state (M5).
- Custom roles created in `admin/roles.tsx` cannot be assigned (enum restriction), so that path is a dead end for admins.
- The privacy request flow exists, but a requester cannot tell who handles it (M2).
- `konto-loeschen.html` (the account-deletion URL required by Google Play) is missing from `landing-site/`, even though nginx routes it.
- The web export works, but the entry bundle is 4.0 MB with two libsodium builds, which is heavy for the "old iPads" the U3 branch targets.

**B. Cosmetic / polish**
- The iPad-first UI redesign (U0 merged; U1/U2/U3 pending) is mid-flight. Finish or park it deliberately before starting new UI work.
- The uncommitted `GlassSurface.tsx` guard suggests Liquid Glass availability detection is still in progress on iOS.
- The login screen (`login.tsx`, 656 lines) is slated for decomposition in U1.

---

## Test Coverage / Reliability

| Suite | Result |
|---|---|
| `pnpm run typecheck` (all workspaces) | ✅ clean |
| API tests without DB | 285 passed, 58 skipped (the DB suites skip silently) |
| API tests with Postgres 17 (fresh DB, all 28 migrations applied) | ✅ **343 / 343 passed**, 33 files |
| `drizzle-kit check` | ✅ |
| `check_migrations` | ✅ |
| `check_legal_links` | ❌ missing `landing-site/konto-loeschen.html` |
| `check_dsfa_measures` | ❌ crashes: expects `app/(tabs)/missions.tsx` (stale path) |
| `check_identity_consistency` | ❌ expects `AVV_SchulSaniApp_Gymnasium_Blankenese.md` |
| `check_secrets` | ❌ false positive in committed `static-build/` |
| `check_audit` | ❌ 25 undocumented advisories |
| Client tests | none exist |
| E2E (`ops/e2e`, Playwright scripts) | exists, not wired into CI, not run |

**Coverage is strong where it matters most:** auth (login, OIDC, bearer revocation, session guard,
password reset), the permission matrix, tenant isolation, incident addenda, exports, roster, privacy requests, and push SSRF.

**Gaps:** `missions` (zero tests, and the home of H1/M5), `news`, `loa`, `roles` CRUD, `crypto` grant/overwrite,
`users` delete/role edge cases beyond approve, and anything client-side. `permissionMatrix.test.ts`
checks *who reaches* a route, not *what the response contains*, which is why H1 went unnoticed.

**Reliability note:** the DB suites skip silently without `INTEGRATION_DATABASE_URL`, so a local
`pnpm test` looks green while skipping 58 of the most important tests. CI does run them.

---

## Dependency Health

**SAFE / LOW-RISK (do soon)**
- `compression` 1.8.1 → 1.8.2 (fixes HIGH)
- `express` patch, to pull `proxy-addr` ≥ 2.0.8 (fixes CRITICAL advisory)
- `drizzle-orm` 0.45.2 → 0.45.3, `drizzle-kit` 0.31.9 → 0.31.11, `jose` 6.2.7 → 6.2.12, `tsx`, `zustand`, `@tanstack/react-query` minor
- Remove unused: server `libsodium-wrappers`, `libsodium-wrappers-sumo`, `@types/libsodium-wrappers`; client `libsodium-wrappers` (non-sumo). Optionally drop `jsonwebtoken` in favour of the already-used `jose`.

**MODERATE (plan, test, one per PR)**
- `nodemailer` 9 → 10 (major, fixes HIGH DoS). The mail path has tests, and an SMTP sink exists in `ops/e2e`.
- `express-rate-limit` 7 → 8, `vitest` 3 → 5, `vite` 6 → 8 (test tooling only)
- Expo-patch-level bumps within SDK 54 to clear the tooling advisories where possible

**MAJOR / MIGRATION REQUIRED (do NOT do casually)**
- **Expo SDK 54 → 58 / React Native 0.81 → 0.87.** That is four SDK majors, so do it as its own project with device testing
  (`react-native-upgrades` workflow). Most app-side advisories live in this tree. Native crypto
  (`react-native-libsodium`), `expo-glass-effect`, and notifications are the risky parts.
- `zod` 3 → 4: touches every validator and generated schema.
- TypeScript 5.9 → 7: wait for the ecosystem to catch up.

**Leave alone:** `react`/`react-dom` 19.1.0 (pinned by Expo), the `minimumReleaseAge` guard, and pnpm 11.5 (now consistent between `packageManager` and CI).

---

## Deployment / Operations

- **Model:** a single VPS (per the deploy runbook: OCI, `schulsaniapp.com`). The server does `git pull`, then
  builds with `tsx build.ts`, then PM2 runs as root. Web is `expo export` into nginx `dist/`.
- **Risks:**
  - Builds happen **on the production host** from `git pull`. A broken `main` means a broken deploy, and there is no artifact to roll back to except the `dist.bak-*` copies.
  - **Migrations are applied by hand** because `0021`/`0022` were hand-applied with non-standard hashes.
    `drizzle-kit migrate` must never run against prod. This is fragile and only documented in a personal skill, not in the repo.
  - PM2 runs as root, with a historical double-daemon issue (see runbook).
  - `/healthz` works in the prod (CJS) build but not in dev (L1). The external health monitor only emails if `ALERT_EMAIL` is set.
  - The backup scripts are solid, but whether the timer and offsite target are actually active on prod was not verified.
  - `main` has no branch protection, and CI only runs after the push.
  - The iOS workflow uses Node 22.14 while CI uses Node 24 (minor drift).
- **Good:** env validation, an installer, an nginx template with `client_max_body_size`, `trust proxy` documented, and a restore-test script.

---

## Technical Debt

| # | Item | Impact | Effort | Change risk |
|---|---|---|---|---|
| 1 | Mission `patientInfo`/`notes` plaintext + response leak | HIGH | SMALL | LOW |
| 2 | Red `verify` gate (advisories + stale check scripts + static-build) | HIGH | SMALL–MEDIUM | LOW |
| 3 | Hard-coded role hierarchy vs. catalog | HIGH | MEDIUM | MEDIUM |
| 4 | Unpushed U1/U3 branches, prunable worktrees, 18 dead remote branches | MEDIUM | SMALL | LOW (if salvaged first) |
| 5 | Missing route tests (missions/news/loa/roles) | MEDIUM | MEDIUM | LOW |
| 6 | Hand-applied prod migrations, journal mismatch | MEDIUM | MEDIUM | HIGH |
| 7 | `routes/auth.ts` monolith + duplicated token issuance | MEDIUM | MEDIUM | MEDIUM |
| 8 | Unused OpenAPI/codegen layer vs. README claim | MEDIUM | SMALL (delete) / LARGE (adopt) | LOW |
| 9 | Expo SDK 54 → 58 | MEDIUM (rising) | LARGE | HIGH |
| 10 | Dead/undeclared permissions (`missions.view_all`, `loa.self_approve`) | MEDIUM | SMALL | LOW |
| 11 | Web bundle size / duplicate libsodium | MEDIUM | SMALL–MEDIUM | LOW |
| 12 | Mixed validation style (zod vs. hand-rolled) | LOW | MEDIUM | LOW |
| 13 | Large screen components | LOW | MEDIUM | MEDIUM |
| 14 | No FK/index on `school_id`/`user_id` for news, missions, notifications, loa, incident_reports | LOW (one school) | SMALL | LOW (additive) |
| 15 | Mixed logging (`console.error(err)` vs `log()`) | LOW | SMALL | LOW |
| 16 | Legacy plaintext columns on `incident_reports` + `addenda_json` | LOW | SMALL | MEDIUM (verify they're empty in prod first) |

---

## Dead / Suspicious / Legacy Code

| Item | Evidence | Suggestion |
|---|---|---|
| `artifacts/paramedic-app/static-build/` | committed Expo build output (4 tracked files, 8.6 MB) | `git rm --cached`, ignore |
| `lib/api-client-react` | generated, imported nowhere | delete or adopt deliberately |
| `lib/api-spec/openapi.yaml` | 13 paths, includes nonexistent `/crypto/legacy-reports` | regenerate or shrink to what is real |
| `scripts/build_legal_pdfs.py`, `_v3` … `_v9` | 8 versions of one script | keep the latest, delete the rest |
| `ops/agents/` | spawner docs for a different AI tool ("Buffy/Freebuff") | remove from repo |
| `scripts/gauntlet-loop.mjs`, `.superpowers/`, "Gauntlet C1" in `verify.sh`, migration name `0026_gauntlet_crash_reports` | AI-workflow traces, which conflict with the roadmap's own "keine KI-Erwaehnung" constraint | remove or rename (except the migration file name, which must stay) |
| `lib/db/archiv/drizzle-vor-grundlinie/` | pre-baseline migrations | fine to keep as an archive, or delete after a confirmed prod baseline |
| `signToken()` in `middlewares/auth.ts` | unused, 24 h lifetime | delete |
| `hasPermission()` in `lib/permissions.ts` | reads the constant, not the DB | delete |
| `loa.self_approve` permission | never checked | implement or remove |
| `isTealUnlocked` | 12 references to an old theme-unlock flag | remove |
| Server `libsodium-wrappers*` deps | only mentioned in a comment | remove |
| Legacy plaintext columns on `incident_reports` | kept "for old data" | verify empty in prod, then drop (expand/contract) |
| Root `ANDROID_READINESS_AUDIT.md`, `APP_STORE_READINESS_AUDIT.md`, `docs/RESEARCH_BEST_PRACTICES*.md` | about 100 KB of point-in-time AI audits | move to `docs/archive/` or delete |
| `ui/apple-grade` remote branch | JSON-404 fix + dependency bumps never merged | cherry-pick what is wanted, then delete |

---

## Things That Should NOT Be Rewritten

- **`middlewares/auth.ts` + `lib/sessions.ts` + `lib/sessionRules.ts`.** Correct, tested, and subtle. Change it only for specific findings.
- **The E2E crypto design** (keypair/KEK/DEK/box_seal, libsodium only, no home-made primitives). Improve the key *lifecycle* (M4); don't redesign it.
- **`assertAdminReachable` lockout protection.** Transactional and well reasoned.
- **Incident report + addenda routes.** Immutability, optimistic concurrency, and the key-version check are all right.
- **Push SSRF guard (`lib/webPush.ts`)** and its tests.
- **Retention rules + job**, and the report access log.
- **Config validation** (`config.ts`, `app.config.ts`).
- **The `minimumReleaseAge` supply-chain setting.** Keep it.
- **The overall monorepo layout and the Express/Drizzle/Expo stack.** No framework migration is warranted.
- **`ApiService.ts`.** Large but working. Don't replace it wholesale with the generated client.
- **The RLS plan.** Its reasoning for staying inert is correct. Don't "just enable" it.

---

## Recommended Roadmap

### Phase 0 — Safety / blockers
- Decide on the uncommitted `GlassSurface.tsx` change. Push `feat/u3-web-perf` and the one real U1 commit (`d7487f7`) to GitHub, or consciously drop them. Then `git worktree prune`.
- Fix H1 (mission patient info).
- Clear the backend advisories (compression, express/proxy-addr, nodemailer 10) so CI's audit job stays green. Document app-tooling advisories in the `check_audit` allowlist with reasons.
- Make `pnpm run verify` green: untrack `static-build/`, fix or retire the three stale compliance scripts, add `konto-loeschen.html`.

### Phase 1 — High-value fixes
- H3 role hierarchy (permission-subset rule) with policy tests.
- M5 accept race, M3 permission drift, M2 dedicated privacy permission, M1 deterministic fake salts.
- Route tests for missions (response-content assertions), news, loa, roles.
- Fix `/healthz` and add JSON 404.

### Phase 2 — Architecture / maintainability
- Split `routes/auth.ts` and extract a single login-issuance helper.
- Decide the fate of OpenAPI/codegen: delete it, or make it real.
- Move the prod migration procedure into the repo (`docs/OPERATIONS.md`) and plan journal reconciliation for 0021/0022.
- Delete dead remote branches and the legacy files listed above. Unify logging.
- Expand migration: FKs/indexes on `school_id`/`user_id` where cheap.

### Phase 3 — Product / UX
- Finish the iPad UI track (U1 primitives → U2 web shell → U3 perf). Reduce bundle size by lazy-loading `pdf-lib` and loading a single libsodium build.
- DEK rotation prompt on user removal. Document the threat model in the admin crypto screen.
- Make custom roles assignable, or hide "create role".
- Android (#79) and iOS release pipeline (#78) once the above is stable.

### Phase 4 — Polish
- Expo SDK 58 upgrade as a dedicated project.
- zod 4, vitest 5.
- Consolidate request validation on zod.
- Archive old audit/research docs. Update CHANGELOG for the September security work and cut 2.2.0.

---

## Prioritized Task Backlog

**AUDIT-001 — Secure unpushed work and clean worktrees**
- Priority: P0 · Impact: MEDIUM · Effort: SMALL
- Affected: branches `feat/u3-web-perf`, `feat/u1-ui-primitives`, `git worktree`, uncommitted `GlassSurface.tsx`
- Why: 4 commits of real work exist only on this laptop. The worktree paths are already deleted.
- Approach: review → push U3 as a branch. Cherry-pick `d7487f7` onto a fresh branch from `main` (the other 7 U1 commits are duplicates). Then `git worktree prune`. Ask the owner about `GlassSurface.tsx`.
- Risk: LOW

**AUDIT-002 — Stop mission patient-info leak**
- Priority: P0 · Impact: HIGH · Effort: SMALL
- Affected: `artifacts/api-server/src/routes/missions.ts`, `lib/db` schema (`missions.patient_info`, `notes`), `app/(tabs)/missions/index.tsx`
- Why: health data reaches roles without `reports.see_patient_info`, and the plaintext storage contradicts the E2E/DSFA claim.
- Approach: one `serializeMission(m, perms)` used by every route. Validate `patientInfo` as `z.string().max(500)`. Short term: keep it but filter it. Then decide: drop the field (the patient goes into the encrypted report) or encrypt it with the school DEK client-side. Add HTTP tests that assert response *content* per role.
- Risk: LOW

**AUDIT-003 — Clear backend advisories**
- Priority: P0 · Impact: HIGH · Effort: SMALL–MEDIUM
- Affected: `artifacts/api-server/package.json`, `pnpm-lock.yaml`, `scripts/check_audit.mjs`
- Why: one critical and two high advisories in the server. CI's audit job fails on the next push.
- Approach: bump `compression` and `express` (patch) in one PR, `nodemailer` 10 in another (run the mail tests plus the SMTP sink). Document the build-tooling-only app advisories in the allowlist with reasons and an expiry.
- Risk: LOW (nodemailer: MEDIUM)

**AUDIT-004 — Make `pnpm run verify` green**
- Priority: P0 · Impact: HIGH · Effort: SMALL
- Affected: `artifacts/paramedic-app/static-build/`, `.gitignore`, `scripts/check_dsfa_measures.mjs`, `scripts/check_identity_consistency.mjs`, `scripts/check_legal_links.mjs`, `landing-site/konto-loeschen.html`
- Why: a gate that is always red trains everyone to ignore it.
- Approach: `git rm -r --cached static-build`. Point the DSFA check at `app/(tabs)/missions/index.tsx`. Make the identity check read the AVV name from config, or remove that rule. Add the deletion page.
- Risk: LOW

**AUDIT-005 — Permission-subset rule for role assignment**
- Priority: P1 · Impact: HIGH · Effort: MEDIUM
- Affected: `routes/users.ts`, `lib/rolePermissions.ts`, `lib/permissionMatrix.test.ts`, `users.approve.test.ts`
- Why: `sanitaeter_leitung_admin` can create an `admin`. The hard-coded hierarchy diverges from the configurable catalog.
- Approach: `canAssign(requesterPerms, targetRolePerms) = targetRolePerms ⊆ requesterPerms`. The same rule applies to modifying a target. Keep the owner special case. Write policy tests first.
- Risk: MEDIUM (it changes who can do what, so confirm intended hierarchy with the owner first)

**AUDIT-006 — Route tests for missions, news, LOA, roles**
- Priority: P1 · Impact: MEDIUM · Effort: MEDIUM
- Affected: `artifacts/api-server/src/routes/*.http.test.ts` (new)
- Why: these routes carry H1, M3 and M5 and have no tests at all.
- Approach: follow the existing supertest + DB pattern (e.g. `roster.http.test.ts`). Assert response bodies per role, not just status codes.
- Risk: LOW

**AUDIT-007 — Fix mission accept race and state transitions**
- Priority: P1 · Impact: MEDIUM · Effort: SMALL
- Affected: `routes/missions.ts`, `routes/loa.ts`
- Why: double assignment in emergency dispatch. Approved leave can be re-opened.
- Approach: conditional UPDATE with `status` in the WHERE clause, and 409 on zero rows. Explicit allowed-transition checks for reject/complete/appeal. Validate `priority` with an enum.
- Risk: LOW

**AUDIT-008 — Close permission drift**
- Priority: P1 · Impact: MEDIUM · Effort: SMALL
- Affected: `routes/missions.ts` (GET), `routes/loa.ts` (approve), `routes/privacyRequests.ts`, `lib/permissions.ts`
- Why: the admin UI promises restrictions the backend doesn't enforce.
- Approach: enforce `missions.view_all`, or remove it from the catalog after deciding the product intent. Block self-approval unless `loa.self_approve`. Add `privacy.manage` (with a migration seed for owner/admin). Delete `hasPermission()`.
- Risk: LOW–MEDIUM (behaviour change for teachers, so communicate it)

**AUDIT-009 — Remove account enumeration in `/auth/params`**
- Priority: P1 · Impact: MEDIUM · Effort: SMALL
- Affected: `routes/auth.ts` (`/params`)
- Why: anyone can test whether an e-mail or username has an account at the school.
- Approach: fake salts derived from `HMAC(JWT_SECRET-derived key, schoolId + identifier)`. Keep `hasKeypair` consistent too.
- Risk: LOW

**AUDIT-010 — Health endpoint and JSON 404**
- Priority: P1 · Impact: LOW · Effort: SMALL
- Affected: `routes/health.ts`, `app.ts`
- Why: dev and prod disagree, and API clients get HTML.
- Approach: static import of `usersTable` (or `SELECT 1`). Add a terminal `app.use("/api", (_req,res)=>res.status(404).json({error:"Not found"}))`, or cherry-pick from `ui/apple-grade`.
- Risk: LOW

**AUDIT-011 — Repository cleanup**
- Priority: P2 · Impact: MEDIUM · Effort: SMALL
- Affected: 17 dead remote branches, `ui/apple-grade`, `ops/agents/`, `scripts/build_legal_pdfs_v*.py`, `scripts/gauntlet-loop.mjs`, `.superpowers/`, root audit docs
- Why: noise and confusion, and it contradicts the stated "no AI traces" constraint.
- Approach: first confirm no branch holds unique wanted work (`git log origin/main..branch` per branch, salvage what's needed), then delete. Move docs to `docs/archive/`.
- Risk: LOW (deleting remote branches is irreversible without local copies, so tag or bundle them first)

**AUDIT-012 — Document and normalise the prod migration procedure**
- Priority: P2 · Impact: MEDIUM · Effort: MEDIUM
- Affected: new `docs/OPERATIONS.md`, `drizzle.__drizzle_migrations` on prod
- Why: the safe path lives only in a personal skill, and running `drizzle-kit migrate` on prod breaks things.
- Approach: document it in the repo. Later, reconcile the journal hashes for 0021/0022 (a backup first, then a single UPDATE) so standard tooling works again.
- Risk: HIGH for the reconciliation step, LOW for the docs

**AUDIT-013 — Split `routes/auth.ts` and dedupe token issuance**
- Priority: P2 · Impact: MEDIUM · Effort: MEDIUM
- Affected: `routes/auth.ts` → `routes/auth/{local,oidc,apple,handoff,account,index}.ts`, helper `issueLogin()`
- Why: 2,055 lines, about six copies of JWT plus response assembly, and the riskiest file to edit.
- Approach: a mechanical move first (no behaviour change, the existing auth tests guard it), then extract the helper.
- Risk: MEDIUM

**AUDIT-014 — Decide the API contract layer**
- Priority: P2 · Impact: MEDIUM · Effort: SMALL (delete) / LARGE (adopt)
- Affected: `lib/api-spec`, `lib/api-client-react`, `lib/api-zod`, README
- Why: dead codegen, and a spec that is 13% complete and partly wrong.
- Approach: recommended is to delete `api-client-react`, keep `api-zod` as the shared zod entry point, trim the spec to the encrypted-report and crypto endpoints it actually documents, and fix the README.
- Risk: LOW

**AUDIT-015 — E2E key lifecycle hardening**
- Priority: P2 · Impact: MEDIUM · Effort: MEDIUM
- Affected: `routes/crypto.ts`, `app/admin/crypto.tsx`, user deletion flow, docs
- Why: removed users keep the ability to decrypt anything they had cached, and wraps can be overwritten.
- Approach: refuse to overwrite an existing wrap unless `recover: true` and the target has no keypair change. Show a "rotate DEK" prompt after user deletion or demotion. Write down the threat model.
- Risk: MEDIUM

**AUDIT-016 — Web bundle diet**
- Priority: P3 · Impact: MEDIUM · Effort: SMALL–MEDIUM
- Affected: `artifacts/paramedic-app` (`pdf-lib`, libsodium imports), U3 branch
- Why: 4 MB entry chunk plus two libsodium builds on old iPads.
- Approach: drop the non-sumo `libsodium-wrappers` dependency. Lazy-load `pdf-lib` in `reportPdfClient.ts`. Measure with `expo export` before and after.
- Risk: LOW

**AUDIT-017 — Response projections for users**
- Priority: P3 · Impact: LOW · Effort: SMALL
- Affected: `routes/users.ts` (`safeUser`)
- Why: leaks login salt, external subject, and phone to teachers.
- Approach: explicit allow-list projection.
- Risk: LOW (check which fields the client actually reads)

**AUDIT-018 — Expo SDK 58 upgrade project**
- Priority: P3 · Impact: MEDIUM · Effort: LARGE
- Affected: whole `artifacts/paramedic-app`, iOS workflow
- Why: four SDKs behind, most app advisories, and a store-compliance horizon.
- Approach: step SDK by SDK on a branch, test on device after each step, keep `react-native-libsodium` working first.
- Risk: HIGH

**AUDIT-019 — Docs refresh**
- Priority: P3 · Impact: LOW · Effort: SMALL
- Affected: `README.md`/`README.en.md`, `CHANGELOG.md`, `docs/ROADMAP-2026-09.md`
- Why: the README overstates the OpenAPI contract and is vague about LibreTranslate (it is localhost-only). The CHANGELOG stops at 2.1.0, and the roadmap checkboxes are all unchecked despite merged work.
- Approach: small targeted edits. Add an "Unreleased" changelog entry for the September security work.
- Risk: LOW

---

## Top 5

1. **Fix the mission patient-info leak (AUDIT-002).** This is the only finding where health data
   reaches people who shouldn't see it, and it contradicts the privacy promise the app is built around.
   *Work:* a few hours for the response projection and tests. The storage decision (drop or encrypt) is a further 1–2 days.
   *Risk:* low.

2. **Get the gates green: backend advisories + `verify` (AUDIT-003, AUDIT-004).** CI will fail on the
   next push, and a permanently red gate is worse than none. It also untracks `static-build/` and fixes three stale check scripts.
   *Work:* about half a day, plus a separate nodemailer-10 PR.
   *Risk:* low (nodemailer medium).

3. **Secure the unpushed work (AUDIT-001).** Four commits of UI and perf work exist only on this machine, and their
   worktree folders are already gone. This is cheap now and painful to lose.
   *Work:* under an hour. *Risk:* low.

4. **Replace the hard-coded role hierarchy with a permission-subset rule (AUDIT-005), together with
   permission-drift fixes (AUDIT-008).** It closes the `sanitaeter_leitung_admin → admin` escalation and makes the
   configurable roles screen truthful.
   *Work:* 1–2 days including policy tests. *Risk:* medium, because it changes who can do what. Confirm the intended hierarchy first.

5. **Add response-content tests for missions/news/LOA/roles and fix the accept race (AUDIT-006, AUDIT-007).**
   The existing test suite is good but has a blind spot exactly where H1 and the race live.
   *Work:* 1–2 days. *Risk:* low.
