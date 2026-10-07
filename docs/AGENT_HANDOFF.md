# SchulSaniApp Agent Handoff

## Current Objective

Audit stabilization phase (security + reliability) driven by `docs/PROJECT_HEALTH_CHECK.md`:
1 mission patient-info leak · 2 role escalation · 3 green `pnpm run verify` (deps, compliance
scripts, static-build secret scan) · 4 mission-accept race · 5 response-content tests.

## Current State

Milestone 0 (workspace setup) done. No code changed yet.

## Repository

Worktree: `~/dev/personal/SchulSaniApp-audit-fixes` (main checkout `~/dev/personal/SchulSaniApp` is untouched).

## Branch

`fix/audit-security-stabilization`, based on `origin/main@9dec65c`. No upstream configured (intentional).

## Git State

- Dirty: only the two handoff docs (new, uncommitted).
- Commits this phase: none yet. Nothing pushed.
- Main checkout (do not touch): uncommitted `artifacts/paramedic-app/components/GlassSurface.tsx`,
  untracked `docs/PROJECT_HEALTH_CHECK.md`; unpushed branches `feat/u1-ui-primitives`, `feat/u3-web-perf`
  (their worktrees are prunable); 18 stale pre-rewrite remote branches. All out of scope.

## Last Completed Milestone

Milestone 0 — workspace setup and baseline test run.

## Changes Made

- `docs/AGENT_HANDOFF.md`, `docs/handoffs/AUDIT_STABILIZATION_LOG.md`: handoff scaffolding.

## Security Decisions

None yet.

## Database / Migration State

No migrations added. Throwaway DB `schulsani_audit_fix` (local Homebrew Postgres 17, user `viktorgnjatic`, no password) has all 28 existing migrations applied.

## Tests Run

- `cd artifacts/api-server && INTEGRATION_DATABASE_URL=postgres://viktorgnjatic@localhost:5432/schulsani_audit_fix DATABASE_URL=$INTEGRATION_DATABASE_URL pnpm exec vitest run` → **343/343 PASS**.

## Verification Status

| Gate | Status |
|---|---|
| typecheck | NOT RUN (audit: PASS) |
| API tests | PASS 343/343 |
| verify | NOT RUN (audit: FAIL 5/9) |
| dependency audit | NOT RUN (audit: FAIL) |
| secret scan | NOT RUN (audit: FAIL) |
| compliance checks | NOT RUN (audit: FAIL) |
| build | NOT RUN |

## Known Problems

All audit findings H1–H3, M1–M5, L1–L7 still open.

## Important Things NOT To Change

- `middlewares/auth.ts`, `lib/sessions.ts`, `lib/sessionRules.ts`, `assertAdminReachable`, E2E crypto design, push SSRF guard, `minimumReleaseAge` in `pnpm-workspace.yaml`.
- Never run `drizzle-kit migrate` against production (0021/0022 were hand-applied there).

## Next Exact Action

Open `artifacts/api-server/src/routes/missions.ts`, map every response that returns a mission row (`.returning()` and selects), and route all of them through one permission-aware serializer.

## Resume Commands

```bash
cd ~/dev/personal/SchulSaniApp-audit-fixes
export INTEGRATION_DATABASE_URL=postgres://viktorgnjatic@localhost:5432/schulsani_audit_fix DATABASE_URL=postgres://viktorgnjatic@localhost:5432/schulsani_audit_fix
(cd artifacts/api-server && pnpm exec vitest run)
pnpm run verify
```

## Notes For Next Agent

- DB suites silently skip without `INTEGRATION_DATABASE_URL` — always set it.
- Do not push, deploy, or touch the main checkout.
