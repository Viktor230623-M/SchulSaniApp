# SchulSaniApp Agent Handoff

## Current Objective

Product simplification and V2 implementation: simpler navigation, roles, settings, live mission flow and
administration, while keeping detailed incident reports, strong authorisation, tenant isolation,
auditability and data protection. Specification: `docs/product/*.md` (start with
`SCHULSANIAPP_V2_SIMPLIFICATION.md`, then `V2_IMPLEMENTATION_ROADMAP.md`).

## Current Phase

S0, S1 complete. S2 navigation implemented and committed; Lehrkraft/Sanitäter persona click-through still pending. Session stopped at usage limit.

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

S2 navigation: permission-based tabs (domain `visibleTabs`, 30 domain tests), Einsätze as home (`constants/routes.ts` HOME_ROUTE), reports tab `(tabs)/reports`, absences at `(tabs)/duty/absences`, notifications at `(tabs)/news/notifications`, Verwaltung hub `(tabs)/manage`. `APP_ORIGIN` uses http only for localhost domains. Verified in browser as Leitung (5 tabs, hub, absences sub-page).

## Changes Made

- Phase 0 docs: `docs/product/*.md` (6 documents), this handoff, `docs/handoffs/V2_IMPLEMENTATION_LOG.md`.
- S0: `lib/domain` (`@workspace/domain`): `permissions.ts` (catalog), `capabilities.ts` (areas/levels/templates),
  `incidentReport.ts` (Report V2 schema, `fromV1`, `validateForCompletion`), unit tests; wired into server, client,
  root `tsconfig.json`, `scripts/verify.sh`.
- S1 database: `lib/db/src/schema/index.ts` (`users.role` text, `users.is_owner`, `roles.is_active`,
  `roles.template_key`, enum `user_role` dropped); `lib/db/drizzle/0028_rollen_v2.sql` (structural + data
  migration); `lib/db/test/*` upgrade harness + tests (fresh, seeded V1, unseeded V1); `lib/db` vitest in verify.
- S1 server: `lib/permissions.ts` re-exports the domain catalog; `lib/rolePermissions.ts` (tenant-only rows,
  lazy `ensureTenantRoles`, `permissionsForUser`, owner-aware lockout guard, `assertOwnerRemains`,
  `findTenantRole`; fixed: lockout guard counted holders of other tenants); `lib/roleAssignment.ts`
  (`withinAuthority`, `checkAssignRole`, `canManageAccount`); `middlewares/auth.ts` (`isOwner` live from DB);
  `routes/roles.ts` rewritten (catalog, create from template/copy, disable/enable, delete with reassignment);
  `routes/users.ts` (tenant role validation, `POST /users/:id/owner`); `routes/auth.ts` (bootstrap = `leitung` +
  owner, group mapping only to active tenant roles); `routes/roster.ts` (`GET /roster/candidates`);
  enforcement of `missions.respond`, `reports.write`, `privacy.manage`; `notifications.view_all` removed.
- S1 tests: `routes/roles.v2.http.test.ts` (19), `lib/rolePermissions.db.test.ts` (5), V2 permission fixture
  `lib/permissionMatrix.fixture.ts` (+ `seedV2Roles`), existing suites moved to post-migration roles.
- S1 client: `UserRole = string`, `isOwner`, `RoleInfo` V2 fields, LOA create by permission, roster candidates,
  demo data on V2 templates. Installer/e2e: first account = `leitung` + owner.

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

Latest migration: `0028_rollen_v2` (structural + data). Tested fresh and as upgrade from 0027 with V1 data
(`lib/db/test/0028_rollen_v2.test.ts`; creates throwaway DBs `<db>_<label>_<pid>_<ts>` and drops them).
Local DB `schulsani_v2` migrated to 0028. Global role rows (`school_id IS NULL`) remain but are no longer read
(removal planned in S8). Forward-only: code before 0028 cannot read V2 role keys.

## Tests Run

- `lib/domain`: 25/25. `lib/db` migration tests: 3/3 (mutation-checked).
- API suite: 454/454 (was 400 at baseline; new: roles V2, tenant role DB tests, matrix rewritten for V2).
- `INTEGRATION_DATABASE_URL=postgres://viktorgnjatic@localhost:5432/schulsani_v2 pnpm run verify` → **VERIFY OK**.

## Verification Status

| Gate | Status |
|---|---|
| typecheck (all workspaces) | PASS |
| domain tests | PASS 25/25 |
| migration tests (fresh + upgrade) | PASS 3/3 |
| API suite | PASS 454/454 |
| verify | PASS |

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

1. Verify S2 as Lehrkraft (expect tabs Einsätze + News) and Sanitäter (4 tabs) on the local stack:
   restart with `<scratchpad>/e2e/stack.sh nobuild` (not in repo; recreate per `ops/e2e/README.md`: DB `schulsani_v2_e2e`,
   git-ignored `artifacts/api-server/.env`, HTTP proxy on :8080, web build with `EXPO_PUBLIC_DOMAIN=localhost:8080`).
2. Run `INTEGRATION_DATABASE_URL=postgres://viktorgnjatic@localhost:5432/schulsani_v2 pnpm run verify`, append M3 to the log.
3. Start S3 (mission V2): migration `0029_einsatz_v2` adding `accepted_at`, `arrived_at`, `completed_at`,
   `documentation_required`, `close_reason` to `missions`; `/arrive` and decision-based `/complete` in
   `artifacts/api-server/src/routes/missions.ts`; stop writing `patient_info`/`notes`/`translations_json`; enforce
   `missions.view_all` in `GET /missions`; move auto-archive into `jobs/scheduler.ts`.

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
