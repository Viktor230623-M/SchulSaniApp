# SchulSaniApp Agent Handoff

## Current Objective

Product simplification and V2 implementation: simpler navigation, roles, settings, live mission flow and
administration, while keeping detailed incident reports, strong authorisation, tenant isolation,
auditability and data protection. Specification: `docs/product/*.md` (start with
`SCHULSANIAPP_V2_SIMPLIFICATION.md`, then `V2_IMPLEMENTATION_ROADMAP.md`).

## Current Phase

Phase 0 (analysis + V2 spec) **complete**. Next: S0 foundation (`lib/domain` package).

## Repository / Worktree

- V2 worktree: `~/dev/personal/SchulSaniApp-v2`
- Stabilization worktree (previous phase, untouched): `~/dev/personal/SchulSaniApp-audit-fixes`
- Main checkout (untouched; has the owner's uncommitted `GlassSurface.tsx` and untracked
  `docs/PROJECT_HEALTH_CHECK.md`): `~/dev/personal/SchulSaniApp`

## Branch

`feat/v2-simplification`, created from `fix/audit-security-stabilization@f2bf4c5`.
Ancestry verified: `main@9dec65c` is an ancestor of `f2bf4c5`. `feat/u1-ui-primitives` and
`feat/u3-web-perf` are **not** included (unrelated UI/perf work, still unpushed on their own branches).
No upstream configured; nothing pushed.

## Git State

See `git log --oneline f2bf4c5..HEAD`. Working tree clean after each milestone commit.

## Last Completed Milestone

V2 product specification: research, feature matrix, role system, incident report, simplification
architecture, roadmap.

## Changes Made

- `docs/product/INCIDENT_REPORT_RESEARCH.md`
- `docs/product/FEATURE_SIMPLIFICATION_MATRIX.md`
- `docs/product/ROLE_SYSTEM_V2.md`
- `docs/product/INCIDENT_REPORT_V2.md`
- `docs/product/SCHULSANIAPP_V2_SIMPLIFICATION.md`
- `docs/product/V2_IMPLEMENTATION_ROADMAP.md`
- `docs/handoffs/V2_IMPLEMENTATION_LOG.md`

## Architecture Decisions

- Shared pure-TS package `lib/domain` (`@workspace/domain`) for the capability catalog and the Report V2
  schema; used by server and client, unit-tested.
- Roles: tenant rows only; templates in code; `users.role` becomes text; ownership is `users.is_owner`.
- Capability areas with cumulative levels on top of unchanged precise permission keys.
- Mission and report separated; mission keeps no clinical plaintext from S3 on.
- Report content stays E2E-encrypted; V2 is a versioned payload; V1 converted on read, never re-encrypted.
- Report server status value `submitted` kept (= "completed") for deployed clients; archive is a column.

## Security Invariants

See `SCHULSANIAPP_V2_SIMPLIFICATION.md` §6. In short: `serializeMission` and `withoutReportPlaintext`
are the only exits; subset grant rule + owner-only actions + lockout guard; every tenant query filters
on the session's `school_id`; atomic accept; `/auth/params` anti-enumeration; LOA self-approval rule;
verify gates.

## Database / Migration State

No migrations added yet. Latest: `0027_incident_addenda`. Local throwaway DB: `schulsani_v2`
(Homebrew Postgres 17, user `viktorgnjatic`, no password), migrated fresh to 0027.

## Tests Run

Baseline on this branch before any change: `vitest run` (api-server) → **400/400 PASS** on
`schulsani_v2`.

## Verification Status

Baseline only (`pnpm run verify` was green at `f2bf4c5` per the stabilization handoff; not re-run for a
docs-only change).

## Known Problems

- Stabilization open items still apply (role deltas, `konto-loeschen.html` wording, mission patient
  data at rest, M4 key lifecycle, CHANGELOG).
- Draft retention vs. documentation duty: Open Decision D1.

## Open Decisions

D1–D5 in `docs/product/V2_IMPLEMENTATION_ROADMAP.md` → "Open decisions".

## Things NOT To Change

- `middlewares/auth.ts` session logic, `lib/sessions.ts`, `lib/sessionRules.ts`, the E2E crypto design,
  push SSRF guard, `minimumReleaseAge`.
- `serializeMission` as the only mission exit; `lib/roleAssignment.ts` as the only grant decision.
- Atomic accept (single conditional UPDATE).
- Retention values in `lib/retentionRules.ts` (contractual).
- Do not push, deploy, or touch production or the main checkout.

## Next Exact Action

Create `lib/domain` (`package.json` name `@workspace/domain`, `exports: ./src/index.ts`, tsconfig like
`lib/api-zod`, vitest dev dependency) with `src/permissions.ts` (catalog moved from
`artifacts/api-server/src/lib/permissions.ts`), `src/capabilities.ts` (areas, levels, templates,
`levelFor()`), `src/incidentReport.ts` (types, `fromV1`, `validateForCompletion`) and tests; add the
package to root `tsconfig.json` references and to `scripts/verify.sh`; make the server import the
catalog from it; run `pnpm run typecheck` and the API suite.

## Resume Commands

```bash
cd ~/dev/personal/SchulSaniApp-v2
git log --oneline f2bf4c5..HEAD
pnpm install --frozen-lockfile
export INTEGRATION_DATABASE_URL=postgres://viktorgnjatic@localhost:5432/schulsani_v2
pnpm run typecheck
(cd artifacts/api-server && pnpm exec vitest run)
pnpm run verify
```

## Notes For Next Agent

- DB suites silently skip without `INTEGRATION_DATABASE_URL`. Always set it.
- Seed school-scoped roles in tests (pattern from the stabilization tests).
- `db.execute(sql\`…multi-statement…\`)` must not contain `${params}`.
- `authLimiter` allows 5 req/min; mock `express-rate-limit` in suites hitting `/auth/*` repeatedly.
- Don't put `password:"…"`-like strings with digits in tracked docs (secret scan).
- Commit messages follow the repo style: German, lowercase, transliterated, `type(scope): …`, no AI
  attribution trailers.
