# SchulSaniApp Agent Handoff

## Current Objective

Audit stabilization phase (security + reliability) driven by the audit report
`~/dev/personal/SchulSaniApp/docs/PROJECT_HEALTH_CHECK.md` (untracked file in the main checkout only):
1 mission patient-info leak · 2 role escalation · 3 green `pnpm run verify` (deps, compliance
scripts, static-build secret scan) · 4 mission-accept race · 5 response-content tests.

## Current State

- Milestone 0 (workspace) DONE.
- Milestone 1 (patient-info response leak) DONE — at-rest encryption deferred.
- Milestone 2 (role escalation) DONE.
- Milestone 3A (dependency advisories) DONE.
- Milestone 3B (compliance scripts) DONE.
- Next: Milestone 3C (static-build secret scan), then full `pnpm run verify`.

## Repository

Worktree: `~/dev/personal/SchulSaniApp-audit-fixes` (main checkout `~/dev/personal/SchulSaniApp` is untouched).

## Branch

`fix/audit-security-stabilization`, based on `origin/main@9dec65c`. No upstream configured (intentional).

## Git State

- Clean after each milestone commit (check `git status`).
- Commits this phase: `0591b23` docs(handoff), `419f521` fix(security) patient info, handoff M1,
  `591db18` fix(auth) role assignment, plus handoff commits (see `git log --oneline 9dec65c..`).
- Nothing pushed.
- Main checkout (do not touch): uncommitted `artifacts/paramedic-app/components/GlassSurface.tsx`,
  untracked `docs/PROJECT_HEALTH_CHECK.md`; unpushed branches `feat/u1-ui-primitives`, `feat/u3-web-perf`
  (their worktrees are prunable); 18 stale pre-rewrite remote branches. All out of scope.

## Last Completed Milestone

Milestone 3B — compliance scripts (see `docs/handoffs/AUDIT_STABILIZATION_LOG.md` for details).

## Changes Made

- `artifacts/api-server/src/lib/missionSerialization.ts` (new): the only way a mission row leaves
  the API. Allow-list projection; `patientInfo` + `notes` only with `reports.see_patient_info`; `schoolId` no longer emitted.
- `artifacts/api-server/src/routes/missions.ts`: GET list, POST create (now `.returning()`), accept,
  reject, complete all respond via `serializeMission`. `patientInfo` validated `z.string().trim().max(500).nullable().optional()`.
- `artifacts/api-server/src/routes/missions.http.test.ts` (new): 11 real-DB supertest tests asserting
  response content per role. Seeds school-scoped roles so results don't depend on global role rows.

- `artifacts/api-server/src/lib/roleAssignment.ts` (new): single policy for role assignment and for
  which accounts an actor may modify. Used by `/users/:id/role`, `/approve`, `/profile`, `DELETE /users/:id`.
- `artifacts/api-server/src/routes/users.ts`: hard-coded `allowedTargetRoles`/`canModifyTarget` removed.
- `artifacts/api-server/src/routes/users.roleEscalation.http.test.ts` (new, real DB, two schools with different catalogs).
- `artifacts/api-server/src/routes/users.approve.test.ts`: mock now serves `permissionsForRole`; fixtures use full admin perms.

- Deps (3A): `artifacts/api-server/package.json` (compression ^1.8.2, nodemailer ^10.0.15, no @types/nodemailer),
  `pnpm-workspace.yaml` overrides (proxy-addr, compression, undici, brace-expansion, shell-quote, source-map-js),
  `scripts/check_audit.mjs` (4 dated exceptions + `reviewBy` enforcement), `.github/workflows/ci.yml` (audit job runs check_audit),
  `src/services/mailer.ts` (nodemailer 10 `Mail` type).

- Compliance (3B): `landing-site/konto-loeschen.html` (new, **draft wording — operator review before deploy**) + `.gitignore`
  exception; `scripts/check_dsfa_measures.mjs` (path + no crash); `scripts/check_identity_consistency.mjs` (local-only AVV,
  broader drift scan); `scripts/compliance-checks.test.mjs` (self-test, wired into `scripts/verify.sh`).

## Security Decisions

- `notes` (completion notes) is treated as patient data: same permission as `patientInfo`. The client
  does not render `mission.notes`, so no UI impact.
- Creators without `reports.see_patient_info` still may *write* `patientInfo` but don't get it echoed back.
- At-rest encryption of `missions.patient_info`/`notes` NOT implemented: the server never holds the
  school DEK (E2E design), so encryption must happen client-side with the DEK, but mission creators
  (e.g. teachers) need not hold a DEK wrap, and existing plaintext rows can't be re-encrypted server-side.
  That is a new crypto/product design → dedicated follow-up (options: drop the field and put patient data
  only into the encrypted incident report, or client-side DEK encryption with a migration run by a DEK holder).

- Role policy: actor may assign role R / modify an account holding R only if every permission of R
  (school catalog) is held by the actor. Exemption: `missions.receive_alerts` (only controls *receiving*
  pushes with title/location that everyone already sees via `GET /missions`; without it `admin` couldn't
  assign `sanitaeter`). Only `owner` assigns `owner` or modifies an `owner` account. Self-target stays blocked.
- **Behaviour deltas vs. old hierarchy (default catalog) — owner should confirm:**
  - `sanitaeter_leitung_admin`: can no longer assign `admin` or modify/demote/delete `admin` accounts (the fix);
    can now assign/modify peers (`sanitaeter_leitung_admin`).
  - `admin`: can now also assign/modify `teacher` and `sanitaeter_leitung_admin` (their perms ⊆ admin's).
  - Any role given `users.assign_role` in the roles screen now really can assign roles within its own perms.
  - Approving (`/approve`, even without a role change) requires holding the perms of the account's current role
    — an account with only `users.approve` can no longer activate anyone. With the default catalog only owner/admin hold `users.approve`, so no practical change.
- Client (`app/settings.tsx`) still lists all roles; disallowed choices get a 403 from the server. UX follow-up only.

- Audit exceptions (no fix exists): node-forge, braces, sprintf-js (build/test tooling only) until 2027-01-31;
  decode-uri-component (in app bundle via react-navigation → query-string@7; fix is ESM-only and would break
  `require()`) until 2026-12-31. Not added to `pnpm-workspace.yaml` `auditConfig.ignoreGhsas`, so they stay visible in
  `pnpm audit`; the gate is `check_audit`.

## Database / Migration State

No migrations added. Throwaway DB `schulsani_audit_fix` (local Homebrew Postgres 17, user `viktorgnjatic`, no password) has all 28 existing migrations applied.

## Tests Run

- `cd artifacts/api-server && INTEGRATION_DATABASE_URL=postgres://viktorgnjatic@localhost:5432/schulsani_audit_fix pnpm exec vitest run src/routes/missions.http.test.ts` → 11/11 PASS (7/11 FAIL against pre-fix code, confirming the leak).
- `... vitest run src/routes/users.roleEscalation.http.test.ts src/lib/roleAssignment.test.ts` → 23/23 PASS (6/16 HTTP tests FAIL against pre-fix code).
- Full: same command without a path → **377/377 PASS**.
- `pnpm run typecheck` (root) → PASS.

## Verification Status

| Gate | Status |
|---|---|
| typecheck | PASS |
| API tests | PASS 377/377 |
| verify | NOT RUN (audit: FAIL 5/9) |
| dependency audit | PASS (`node scripts/check_audit.mjs`; 4 dated exceptions) |
| secret scan | NOT RUN (audit: FAIL) |
| compliance checks | PASS (3 scripts + 11 self-tests) |
| build | backend PASS (`pnpm --filter @workspace/api-server run build`); web export NOT RUN |

## Known Problems

- Mission patient info/notes plaintext at rest (deferred, see Security Decisions).
- One unidentified intermittent API-test failure seen once in 12 full runs (didn't reproduce); watch for it.
- Red verify (3B/3C), M1–M5, L1–L7 still open.

## Important Things NOT To Change

- `middlewares/auth.ts`, `lib/sessions.ts`, `lib/sessionRules.ts`, `assertAdminReachable`, E2E crypto design, push SSRF guard, `minimumReleaseAge` in `pnpm-workspace.yaml`.
- Never run `drizzle-kit migrate` against production (0021/0022 were hand-applied there).
- Every mission response must go through `serializeMission` — never `res.json(row)`.
- Every role assignment / account modification must go through `lib/roleAssignment.ts` — do not reintroduce role-name lists.

## Next Exact Action

Run `node scripts/check_secrets.mjs`, then inspect `artifacts/paramedic-app/static-build/` (who generates it, whether deploy uses it, what the flagged string is) and decide untrack vs. targeted fix.

## Resume Commands

```bash
cd ~/dev/personal/SchulSaniApp-audit-fixes
export INTEGRATION_DATABASE_URL=postgres://viktorgnjatic@localhost:5432/schulsani_audit_fix
pnpm run typecheck
(cd artifacts/api-server && pnpm exec vitest run)
pnpm run verify
```

## Notes For Next Agent

- DB suites silently skip without `INTEGRATION_DATABASE_URL` — always set it.
- `db.execute(sql\`...multiple statements...\`)` must not contain `${params}` (pg rejects multi-statement prepared queries) — inline literal test prefixes instead.
- Do not push, deploy, or touch the main checkout.
