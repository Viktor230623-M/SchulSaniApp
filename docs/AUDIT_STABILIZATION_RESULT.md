# SchulSaniApp Audit Stabilization Result

Phase date: 2026-10-06 · Branch `fix/audit-security-stabilization` (worktree `~/dev/personal/SchulSaniApp-audit-fixes`)
· Base `origin/main@9dec65c` · Source audit: `docs/PROJECT_HEALTH_CHECK.md` (untracked file in the main checkout).
Nothing pushed, merged, or deployed.

## Executive Summary

All three HIGH audit findings are addressed and the quality gate is green again:

- **H1 patient-info leak: fixed.** Every mission response now goes through one allow-list serializer;
  `patientInfo` and completion `notes` only reach holders of `reports.see_patient_info`. At-rest encryption is
  **deferred** on purpose, because it needs a crypto and product decision.
- **H3 role escalation: fixed.** Role assignment and account changes follow one permission-subset rule
  backed by the configurable catalog. `sanitaeter_leitung_admin` can no longer create admins.
- **H2 advisories and the red gate: fixed.** `pnpm run verify` passes all 10 steps on a fresh database. The
  4 advisories that have no published fix are documented with dated exceptions.
- **M5 accept race: fixed** with an atomic conditional UPDATE. **M1 `/auth/params` enumeration**, **LOA self-approval
  (part of M3)** and **L1 `/healthz` in dev** are fixed as well.
- API tests went from 343 to **400**, and all 400 pass. A further 11 tests cover the compliance scripts themselves.

## Security Issues Fixed

| Audit ID | Issue | Fix | Commit |
|---|---|---|---|
| H1 | Mission mutation endpoints returned `patientInfo`/`notes` to users without permission | `lib/missionSerialization.ts`, allow-list projection on all 5 mission responses | `419f521` |
| H3 | Hard-coded role ranks allowed `sanitaeter_leitung_admin` → `admin` | `lib/roleAssignment.ts`, a permission-subset rule used by `/role`, `/approve`, `/profile`, `DELETE` | `591db18` |
| H2 | proxy-addr (critical), compression, nodemailer, plus tooling advisories | Upgrades and overrides, dated exceptions for the unfixable ones | `1918e6e` |
| M5 | Concurrent accepts both succeeded | Conditional UPDATE on `status='pending'`, 409 for the loser | `4ab318c` |
| M1 | `/auth/params` revealed which accounts exist | HMAC-derived replacement salts | `0bdcbba` |
| M3 (part) | `loa.self_approve` was never enforced | Approving your own request requires it | `bde28f2` |
| L1 | `/healthz` returned 503 under ESM (dev/tsx) | Static import | `9d54064`, `b6ac8fc` |

## Patient Data Protection

- **Exposure paths checked:** mission list, create, accept, reject, complete (all fixed); notifications (title and location
  only); exports and incident reports (mission id and title only). There is no websocket or SSE layer. Retention and account
  deletion do not return mission rows.
- `patientInfo` must now be a string of at most 500 characters. It was `z.unknown()` before.
- Responses no longer carry the internal `schoolId` column.
- **At rest:** `missions.patient_info` and `missions.notes` are still plaintext. The server never holds the school DEK,
  and mission creators (for example teachers) do not necessarily hold a DEK wrap. Encrypting the fields would therefore
  require client-side encryption plus a migration run by a DEK holder, which is a new design. Options:
  (a) drop the free-text field and record patient details only in the E2E-encrypted incident report, or
  (b) encrypt client-side with the school DEK and only allow creation by DEK holders. **Decision needed from the owner.**

## Role / Permission Changes

- **Rule:** an actor may assign role R, or modify an account that currently holds R, only if they hold every permission of R
  in the school's catalog. One exemption is documented: `missions.receive_alerts`, which only controls receiving pushes whose
  title and location every user already sees. Only `owner` assigns `owner` or modifies an `owner` account. Self-targeting
  stays blocked.
- **Behaviour deltas with the default catalog (need owner confirmation):**
  - `sanitaeter_leitung_admin` can no longer assign `admin` or demote, delete, or correct `admin` accounts. It can now
    manage peers with the same role.
  - `admin` can now also assign and modify `teacher` and `sanitaeter_leitung_admin`.
  - A role that is granted `users.assign_role` in the roles screen now really can assign roles, within its own permissions.
  - `/approve` requires holding the permissions of the account's current role. With an unknown role it now returns 400.
  - Approving your own leave request requires `loa.self_approve`, which by default only `owner` holds.
- The client still offers every role in the dropdown. The server answers 403 for choices outside the actor's permissions.

## Dependency Changes

| Package | From → To | Type | How |
|---|---|---|---|
| proxy-addr | 2.0.7 → 2.0.8 | patch | override |
| compression | 1.8.1 → 1.8.2 | patch | direct + override |
| nodemailer | 9.1.1 → 10.0.15 | **major** | direct. Only breaking change: Node ≥ 20 (installer and CI use 24). Ships its own types, so `@types/nodemailer` was removed |
| undici | 6.28.0 → 6.28.1 | patch | override |
| brace-expansion | 1.1.18/2.1.4/5.0.9 → 1.1.21/2.1.7/5.0.12 | patch | override |
| shell-quote | 1.10.0 → 1.11.0 | minor | override |
| source-map-js | 1.2.1 → 1.2.2 | patch | override |

Dated exceptions in `scripts/check_audit.mjs`. The check fails again once the date passes.
- node-forge GHSA-86w9-cpqp-85rv, braces GHSA-vfj7-8cjw-p6xm, sprintf-js GHSA-hp3w-g68c-fv3c: no fixed version exists,
  and each is only used by Expo build or test tooling. Review by 2027-01-31.
- decode-uri-component GHSA-vcc3-ghjq-m6fr: it ships in the app bundle via react-navigation → query-string@7. The fix is
  ESM-only, and an override would break `require()`. The impact is limited to a self-DoS of the victim's own tab. Review by 2026-12-31.

The CI `audit` job now runs `node scripts/check_audit.mjs`, the same gate as verify. It counts every severity.

## Quality Gate Repairs

- `check_legal_links`: the check was correct. The account-deletion page `landing-site/konto-loeschen.html` was missing even
  though the privacy policy, nginx, the store listing, and the deletion concept all link to it. **It has been drafted from the code
  and needs operator review before the landing site is deployed.**
- `check_dsfa_measures`: corrected a stale screen path. A missing file is now reported as a finding instead of crashing the script.
- `check_identity_consistency`: the file it required is gitignored by policy. That file is now checked only when present locally.
  The drift patterns were widened to all 18 tracked legal texts.
- `check_secrets`: unchanged. The hit came from the committed `static-build/` (generated output of `scripts/build.js`, used by
  no deploy path), which is now untracked and gitignored.
- New `scripts/compliance-checks.test.mjs` proves each compliance check still fails on broken input. It is wired into `verify.sh`.
- No check was weakened. `check_audit` (expiry dates) and the identity drift scan are now stricter.

## Race Conditions

The mission accept is now `UPDATE … WHERE id AND school_id AND status='pending' RETURNING`. Under READ COMMITTED, the
second transaction waits for the row lock and then re-checks the predicate, so it updates nothing and gets a 409. The
regression test runs 15 rounds of two simultaneous accepts. It failed on the old code and passed in 5 of 5 runs (75 pairs).
A sequential accept of a mission that is no longer pending now returns 409 instead of 400.

## Tests Added

| File | Tests | Covers |
|---|---|---|
| `src/routes/missions.http.test.ts` | 14 | patient-info content per role on 5 endpoints, input validation, accept race, 409/404 |
| `src/lib/roleAssignment.test.ts` | 7 | subset rule against the default catalog |
| `src/routes/users.roleEscalation.http.test.ts` | 16 | role/approve/profile/delete, self and second accounts, owner, catalog-driven, persisted state |
| `src/routes/responseContent.http.test.ts` | 10 | LOA, news, roles, users body content |
| `src/routes/auth.params.http.test.ts` | 5 | enumeration resistance, real salts preserved |
| `src/routes/loa.selfApprove.http.test.ts` | 4 | own approval, peer approval, self_approve |
| `src/routes/health.http.test.ts` | 1 | healthz OK against a real DB |
| `scripts/compliance-checks.test.mjs` | 11 (node:test) | the compliance scripts fail on broken fixtures |

All new DB tests ran against a real Postgres, use synthetic data, and each one was confirmed to **fail on the pre-fix code**.

## Verification Results

| Check | Command | Result |
|---|---|---|
| Fresh DB migrations | `createdb schulsani_audit_final && (cd lib/db && DATABASE_URL=… pnpm run migrate)` | PASS (28/28) |
| Typecheck | `pnpm run typecheck` | PASS |
| API tests | `cd artifacts/api-server && INTEGRATION_DATABASE_URL=… pnpm exec vitest run` | PASS 400/400 |
| Security regression tests | included above | PASS |
| Backend build | `pnpm --filter @workspace/api-server run build` | PASS |
| Frontend web export | `pnpm exec expo export --platform web --output-dir $TMPDIR/web-export` (with `.env.example` values inline) | PASS |
| Dependency audit | `node scripts/check_audit.mjs` | PASS (4 dated exceptions) |
| Secret scan | `node scripts/check_secrets.mjs` | PASS |
| Compliance checks | the 3 scripts + `node --test scripts/compliance-checks.test.mjs` | PASS |
| `pnpm run verify` | `INTEGRATION_DATABASE_URL=postgres://viktorgnjatic@localhost:5432/schulsani_audit_final pnpm run verify` | **PASS** |
| Runtime smoke | `/api/healthz` on `tsx src/index.ts` and `node dist/index.cjs` | PASS (200 for both) |
| Unrelated user files | main checkout `git status` | untouched |
| Production | — | not touched |
| Push | `git ls-remote` | nothing pushed |

Known limitation: in 1 of about 30 full-suite runs, an unidentified test failed once and could not be reproduced. A real
SMTP delivery with nodemailer 10 was not exercised. Only a `streamTransport` smoke test ran.

## Database / Migration Changes

No migrations were added. Every change is in application code. All 28 existing migrations apply cleanly to an empty database.

## Remaining Findings

- H1 (part): mission `patient_info`/`notes` are still plaintext at rest. Decision needed.
- M2: privacy (DSGVO) requests are gated by `users.read_all`. A dedicated permission is needed.
- M3 (rest): `missions.view_all` is not enforced on `GET /missions`. `hasPermission()` in `lib/permissions.ts` reads the constant (a trap).
- M4: E2E key lifecycle (DEK rotation after user removal, wrap overwrite via `/crypto/dek/grant`).
- `/auth/params` residual signal: an existing account without a keypair still answers `hasKeypair: false`.
- L2 JSON 404 for `/api/*` · L3 `safeUser` leaks `loginSalt`, `externalSubject`, `iservUsername`, `phone` to `users.read_all` ·
  L4 validation gaps (mission `priority` enum, `responders`, reject/complete/appeal state checks) · L5 `GET /missions` writes ·
  L6 in-memory state · L7 inconsistent JWT lifetimes.

## Deferred Work

- Owner review: the role-policy deltas, the `konto-loeschen.html` wording, and the patient-info storage decision.
- Before deploying: confirm the production Node version is ≥ 20 (nodemailer 10). After `git pull` on the server, git removes `static-build/` (it is unused).
- Repo hygiene (left alone on purpose): `feat/u1-ui-primitives` and `feat/u3-web-perf` have unpushed commits and their worktrees are prunable,
  there are 18 stale pre-rewrite remote branches, `GlassSurface.tsx` has uncommitted changes in the main checkout, and the CHANGELOG has not been updated.
- Expo SDK upgrade (this resolves the decode-uri-component exception), and a re-check of image-size 2.x.

## Git State

- Branch `fix/audit-security-stabilization`, 25 commits on top of `9dec65c`. 12 are code/test commits and 13 are handoff/docs commits. No upstream is set and nothing is pushed.
- Code commits: `419f521` `591db18` `1918e6e` `5c1e5cc` `7e3af5e` `57ffef4` `4ab318c` `d5376c9` `0bdcbba` `bde28f2` `9d54064` `b6ac8fc`.
- Keep `9d54064` and `b6ac8fc` together, because `app.http.test.ts` is red between them.
- Main checkout `~/dev/personal/SchulSaniApp`: unchanged (`main == origin/main == 9dec65c`, `GlassSurface.tsx` dirty, audit report untracked).

## Recommended Next Phase

1. The owner reviews this branch (`git log --oneline 9dec65c..fix/audit-security-stabilization`) and confirms or adjusts the
   role deltas and the deletion-page wording, then pushes and opens a PR so CI runs (including the new `check_audit` job).
2. Decide where mission patient data is stored (recommendation: option (a), move patient details into the encrypted incident report and drop
   the plaintext field with an expand/contract migration).
3. Close the rest of the permission drift: enforce `missions.view_all` on `GET /missions`, add a dedicated `privacy.manage`
   permission (migration seed for owner/admin), remove `hasPermission()`, and add explicit state transitions for reject/complete/appeal.
