# SchulSaniApp Agent Handoff

## Current Objective

The audit stabilization phase is **complete** and waiting for owner review. The next session should start with the owner's
decisions (see Next Exact Action), not with new code on this branch.

Background: this phase was driven by the audit report `~/dev/personal/SchulSaniApp/docs/PROJECT_HEALTH_CHECK.md`, an
**untracked** file that exists only in the main checkout. Read it there. The full result is in
`docs/AUDIT_STABILIZATION_RESULT.md`, and the milestone history is in `docs/handoffs/AUDIT_STABILIZATION_LOG.md`.

## Current State

| Milestone | Status |
|---|---|
| 0 Workspace setup | DONE |
| 1 H1 mission patient-info response leak | DONE (at-rest encryption deferred → owner decision) |
| 2 H3 role escalation (permission-subset rule) | DONE (behaviour deltas → owner confirmation) |
| 3A H2 dependency advisories | DONE (4 dated exceptions) |
| 3B compliance scripts | DONE (`konto-loeschen.html` drafted → owner review) |
| 3C static-build secret scan | DONE |
| 3 FINAL `pnpm run verify` | GREEN |
| 4 M5 mission-accept race | DONE |
| 5 response-content tests | DONE |
| 6 M1 `/auth/params` enumeration | DONE |
| 7 M3 (part) LOA self-approval | DONE |
| 8 L1 `/healthz` in ESM dev | DONE |
| Final validation + report | DONE |

## Repository

Worktree: `~/dev/personal/SchulSaniApp-audit-fixes`. The main checkout `~/dev/personal/SchulSaniApp` was not touched.

## Branch

`fix/audit-security-stabilization`, based on `origin/main@9dec65c`. No upstream is configured, on purpose, so a bare
`git push` cannot reach `main`.

## Git State

- Working tree: clean once the final handoff commit is in. Nothing is staged and there are no untracked files.
- 25 commits on top of `9dec65c` (`git log --oneline 9dec65c..HEAD`):
  - Code/test (12): `419f521` patient info · `591db18` role assignment · `1918e6e` deps · `5c1e5cc` deletion page ·
    `7e3af5e` compliance scripts · `57ffef4` untrack static-build · `4ab318c` atomic accept · `d5376c9` response tests ·
    `0bdcbba` /auth/params · `bde28f2` LOA self-approve · `9d54064` healthz · `b6ac8fc` healthz test.
  - Docs/handoff (13): `0591b23` `496b12a` `1135257` `0b851df` `150a600` `cc3492f` `10cc87a` `51cf102` `643fe47` `0edd344`
    `21fa194` `1476969`, plus the final handoff/report commit.
- **Nothing pushed.** `git ls-remote --heads origin fix/audit-security-stabilization` → empty.
- Main checkout (out of scope, untouched): uncommitted `artifacts/paramedic-app/components/GlassSurface.tsx`, untracked
  `docs/PROJECT_HEALTH_CHECK.md`, unpushed `feat/u1-ui-primitives` (`d7487f7`) and `feat/u3-web-perf` (`94b97d2`). Their
  worktrees are prunable and were not pruned. There are also 18 stale pre-rewrite remote branches. Do not merge or delete any of these without the owner.

## Last Completed Milestone

Final validation: a brand-new DB `schulsani_audit_final` had all 28 migrations applied and `pnpm run verify` was GREEN on it.
The web export built, and the backend build plus dev/prod `/healthz` smoke tests passed.

## Changes Made

- `artifacts/api-server/src/lib/missionSerialization.ts` (new): the only way a mission row leaves the API. It is an allow-list projection, and
  `patientInfo`/`notes` are included only with `reports.see_patient_info`.
- `artifacts/api-server/src/routes/missions.ts`: all responses go through the serializer. `patientInfo` must be a string of at most 500 characters.
  Accept is a single conditional UPDATE and returns 409 when the mission is not pending.
- `artifacts/api-server/src/lib/roleAssignment.ts` (new): the permission-subset rule plus the owner special case. `routes/users.ts` uses it for
  `/role`, `/approve`, `/profile` and `DELETE`. The hard-coded `allowedTargetRoles`/`canModifyTarget` are gone.
- `artifacts/api-server/src/routes/auth.ts`: `/params` uses HMAC-derived replacement salts (keyed from `JWT_SECRET`), and unknown
  identifiers answer `hasKeypair: true`.
- `artifacts/api-server/src/routes/loa.ts`: approving your own request requires `loa.self_approve`.
- `artifacts/api-server/src/routes/health.ts`: static import instead of `require()`.
- `artifacts/api-server/src/services/mailer.ts`: uses the `Mail` type from nodemailer 10.
- `artifacts/api-server/package.json`, `pnpm-workspace.yaml` (overrides), `pnpm-lock.yaml`: security upgrades.
- `scripts/check_audit.mjs`: dated exceptions (`reviewBy`) that are enforced. `.github/workflows/ci.yml`: the audit job runs this script.
- `scripts/check_dsfa_measures.mjs`, `scripts/check_identity_consistency.mjs`: updated to the current repo layout and policy, and stricter where possible.
  `scripts/compliance-checks.test.mjs` (new) is wired into `scripts/verify.sh`.
- `landing-site/konto-loeschen.html` (new, **draft wording**) and `.gitignore` (exception for the deletion page; ignore `static-build/`).
- Tests (new): `missions.http`, `users.roleEscalation.http`, `roleAssignment`, `responseContent.http`, `auth.params.http`,
  `loa.selfApprove.http`, `health.http`. Adjusted: `users.approve.test.ts` (catalog mock), `app.http.test.ts` (healthz error branch).

## Security Decisions

- Completion `notes` count as patient data and need the same permission as `patientInfo`.
- Mission patient info stays **plaintext at rest** for now. The server has no DEK, so encrypting it is a new crypto/product design.
  It was not improvised.
- Role policy: the permissions of target role R must be a subset of the actor's own. Exemption: `missions.receive_alerts`
  (receive-only). Only `owner` assigns or modifies `owner`. Self-targeting is blocked. Deltas: `sanitaeter_leitung_admin` loses
  power over `admin`, and `admin` gains power over `teacher` and `sanitaeter_leitung_admin`. Details are in the result doc.
- Audit exceptions are kept only in `check_audit` with expiry dates, not in `pnpm-workspace.yaml` `ignoreGhsas`, so they stay visible.
- `static-build/` was untracked rather than allowlisted. The secret scanner itself was not changed.
- `/auth/params` residual: an existing account without a keypair still answers `hasKeypair: false` (kept for client compatibility).
- LOA: approving your own request requires `loa.self_approve` (default: owner only).

## Database / Migration State

- No migrations were added. Throwaway local DBs on Homebrew Postgres 17 (user `viktorgnjatic`, no password):
  `schulsani_audit_fix` (used during the work) and `schulsani_audit_final` (fresh validation). Both are disposable:
  `dropdb schulsani_audit_fix; dropdb schulsani_audit_final`.
- Never run `drizzle-kit migrate` against production. Migrations 0021/0022 were hand-applied there.

## Tests Run

- `cd artifacts/api-server && INTEGRATION_DATABASE_URL=postgres://viktorgnjatic@localhost:5432/schulsani_audit_final pnpm exec vitest run` → **400/400 PASS**
- `node --test scripts/compliance-checks.test.mjs` → 11/11 PASS
- `INTEGRATION_DATABASE_URL=postgres://viktorgnjatic@localhost:5432/schulsani_audit_final pnpm run verify` → **VERIFY OK**
- Every new security test was confirmed to fail on the pre-fix code by temporarily restoring the file with `git show HEAD:…`.
- Limitation: in 1 of about 30 full runs, one unidentified test failed once and did not reproduce. Real SMTP delivery with nodemailer 10 was not exercised.

## Verification Status

| Gate | Status |
|---|---|
| fresh DB migrations | PASS (28/28 on `schulsani_audit_final`) |
| typecheck | PASS |
| unit/integration tests | PASS 400/400 |
| verify | PASS |
| dependency audit | PASS (`check_audit`, 4 dated exceptions) |
| secret scan | PASS |
| compliance checks | PASS |
| build | PASS (backend esbuild bundle; web `expo export --platform web` to a temp dir) |

## Known Problems

- Mission `patient_info`/`notes` are plaintext at rest (owner decision needed).
- `landing-site/konto-loeschen.html` wording must be reviewed before deploying the landing site.
- Role-policy deltas need owner confirmation.
- Open audit items: M2 (privacy requests gated by `users.read_all`), M3 rest (`missions.view_all` not enforced, `hasPermission()`),
  M4 (key lifecycle), L2, L3 (`safeUser` fields), L4 (validation and state transitions), L5, L6, L7.
- Production Node version must be ≥ 20 for nodemailer 10. The installer uses 24, but the server itself was not checked.
- The CHANGELOG has not been updated.

## Important Things NOT To Change

- `middlewares/auth.ts`, `lib/sessions.ts`, `lib/sessionRules.ts`, `assertAdminReachable`, the E2E crypto design, the push SSRF guard,
  and `minimumReleaseAge` in `pnpm-workspace.yaml`.
- Every mission response must go through `serializeMission`. Never `res.json(row)`.
- Every role assignment or account modification must go through `lib/roleAssignment.ts`. Never reintroduce role-name lists.
- Mission accept must stay a single conditional UPDATE.
- Do not move the audit exceptions into `ignoreGhsas`. Do not remove the `reviewBy` dates.
- Keep `9d54064` and `b6ac8fc` together when cherry-picking.

## Next Exact Action

Ask the owner for three decisions, and record the answers in this file:
(1) confirm the role-policy deltas in `docs/AUDIT_STABILIZATION_RESULT.md` → "Role / Permission Changes";
(2) approve or edit the wording of `landing-site/konto-loeschen.html`;
(3) choose where mission patient data is stored: option (a), move it into the encrypted incident report and drop the
plaintext column, or option (b), client-side DEK encryption.
After that, the owner pushes the branch and opens a PR so CI runs. The next development session then implements the
chosen patient-data option as an expand/contract migration, followed by AUDIT-008 (enforce `missions.view_all` in
`GET /missions` in `artifacts/api-server/src/routes/missions.ts`, add a `privacy.manage` permission with a migration seed,
delete `hasPermission()` from `lib/permissions.ts`).

## Resume Commands

```bash
cd ~/dev/personal/SchulSaniApp-audit-fixes
git log --oneline 9dec65c..HEAD
pnpm install --frozen-lockfile
export INTEGRATION_DATABASE_URL=postgres://viktorgnjatic@localhost:5432/schulsani_audit_final
pnpm run typecheck
(cd artifacts/api-server && pnpm exec vitest run)
pnpm run verify
# fresh DB from zero:
createdb schulsani_audit_new && (cd lib/db && DATABASE_URL=postgres://viktorgnjatic@localhost:5432/schulsani_audit_new pnpm run migrate)
```

## Notes For Next Agent

- The DB suites silently skip when `INTEGRATION_DATABASE_URL` is not set. Always set it.
- Real-DB tests seed **school-scoped** roles so results don't depend on global role rows. Copy that pattern.
- `db.execute(sql\`…multiple statements…\`)` must not contain `${params}`, because pg rejects multi-statement prepared queries.
- `authLimiter` allows 5 requests per minute. Tests that call `/auth/*` repeatedly mock `express-rate-limit`, as several existing suites do.
- The local auth provider needs `SMTP_HOST`, `MAIL_FROM` and `APP_BASE_URL` set (dummy values work in tests).
- `expo export` needs the `EXPO_PUBLIC_*` values (see `artifacts/paramedic-app/.env.example`). Inline them; do not commit a `.env`.
- Don't quote code like `password:"…"` on a line with digits in tracked docs. `check_secrets` will flag it.
- Do not push, deploy, or touch the main checkout or production.
