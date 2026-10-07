# SchulSaniApp Agent Handoff

## Current Objective

Audit stabilization phase (security + reliability) driven by the audit report
`~/dev/personal/SchulSaniApp/docs/PROJECT_HEALTH_CHECK.md` (untracked file in the main checkout only):
1 mission patient-info leak · 2 role escalation · 3 green `pnpm run verify` (deps, compliance
scripts, static-build secret scan) · 4 mission-accept race · 5 response-content tests.

## Current State

- Milestone 0 (workspace) DONE.
- Milestone 1 (patient-info response leak) DONE — at-rest encryption deferred.
- Next: Milestone 2 (role escalation).

## Repository

Worktree: `~/dev/personal/SchulSaniApp-audit-fixes` (main checkout `~/dev/personal/SchulSaniApp` is untouched).

## Branch

`fix/audit-security-stabilization`, based on `origin/main@9dec65c`. No upstream configured (intentional).

## Git State

- Clean after each milestone commit (check `git status`).
- Commits this phase: `0591b23` docs(handoff), `419f521` fix(security) patient info. Plus this handoff commit.
- Nothing pushed.
- Main checkout (do not touch): uncommitted `artifacts/paramedic-app/components/GlassSurface.tsx`,
  untracked `docs/PROJECT_HEALTH_CHECK.md`; unpushed branches `feat/u1-ui-primitives`, `feat/u3-web-perf`
  (their worktrees are prunable); 18 stale pre-rewrite remote branches. All out of scope.

## Last Completed Milestone

Milestone 1 — mission patient-info authorization.

## Changes Made

- `artifacts/api-server/src/lib/missionSerialization.ts` (new): the only way a mission row leaves
  the API. Allow-list projection; `patientInfo` + `notes` only with `reports.see_patient_info`; `schoolId` no longer emitted.
- `artifacts/api-server/src/routes/missions.ts`: GET list, POST create (now `.returning()`), accept,
  reject, complete all respond via `serializeMission`. `patientInfo` validated `z.string().trim().max(500).nullable().optional()`.
- `artifacts/api-server/src/routes/missions.http.test.ts` (new): 11 real-DB supertest tests asserting
  response content per role. Seeds school-scoped roles so results don't depend on global role rows.

## Security Decisions

- `notes` (completion notes) is treated as patient data: same permission as `patientInfo`. The client
  does not render `mission.notes`, so no UI impact.
- Creators without `reports.see_patient_info` still may *write* `patientInfo` but don't get it echoed back.
- At-rest encryption of `missions.patient_info`/`notes` NOT implemented: the server never holds the
  school DEK (E2E design), so encryption must happen client-side with the DEK, but mission creators
  (e.g. teachers) need not hold a DEK wrap, and existing plaintext rows can't be re-encrypted server-side.
  That is a new crypto/product design → dedicated follow-up (options: drop the field and put patient data
  only into the encrypted incident report, or client-side DEK encryption with a migration run by a DEK holder).

## Database / Migration State

No migrations added. Throwaway DB `schulsani_audit_fix` (local Homebrew Postgres 17, user `viktorgnjatic`, no password) has all 28 existing migrations applied.

## Tests Run

- `cd artifacts/api-server && INTEGRATION_DATABASE_URL=postgres://viktorgnjatic@localhost:5432/schulsani_audit_fix pnpm exec vitest run src/routes/missions.http.test.ts` → 11/11 PASS (7/11 FAIL against pre-fix code, confirming the leak).
- Full: same command without the path → **354/354 PASS**.
- `pnpm run typecheck` (root) → PASS.

## Verification Status

| Gate | Status |
|---|---|
| typecheck | PASS |
| API tests | PASS 354/354 |
| verify | NOT RUN (audit: FAIL 5/9) |
| dependency audit | NOT RUN (audit: FAIL) |
| secret scan | NOT RUN (audit: FAIL) |
| compliance checks | NOT RUN (audit: FAIL) |
| build | NOT RUN |

## Known Problems

- Mission patient info/notes plaintext at rest (deferred, see Security Decisions).
- H3 role escalation, H2 advisories, red verify, M1–M5, L1–L7 still open.

## Important Things NOT To Change

- `middlewares/auth.ts`, `lib/sessions.ts`, `lib/sessionRules.ts`, `assertAdminReachable`, E2E crypto design, push SSRF guard, `minimumReleaseAge` in `pnpm-workspace.yaml`.
- Never run `drizzle-kit migrate` against production (0021/0022 were hand-applied there).
- Every mission response must go through `serializeMission` — never `res.json(row)`.

## Next Exact Action

Open `artifacts/api-server/src/routes/users.ts` (`allowedTargetRoles`, `canModifyTarget`) and replace the hard-coded hierarchy with a permission-subset check (`targetRolePerms ⊆ actorPerms`, owner exception), then add real-DB tests for role assignment/self-escalation.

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
