# SchulSaniApp Agent Handoff

## Current Objective

Product simplification and V2 implementation: simpler navigation, roles, settings, live mission flow and
administration, while keeping detailed incident reports, strong authorisation, tenant isolation,
auditability and data protection. Specification: `docs/product/*.md` (start with
`SCHULSANIAPP_V2_SIMPLIFICATION.md`, then `V2_IMPLEMENTATION_ROADMAP.md`).

## Current Phase

S0, S1, S2 complete and verified. Next: record owner decisions D1–D5 in the product docs, then S3 (Mission V2).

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

S2 navigation, fully verified (M4 in the log). Permission-based tabs (domain `visibleTabs`), Einsätze as home
(`constants/routes.ts` HOME_ROUTE), reports tab `(tabs)/reports`, absences `(tabs)/duty/absences`, notifications
`(tabs)/news/notifications`, Verwaltung hub `(tabs)/manage`. Fixed during validation: the web tab bar
(`components/GlasTabLeiste.tsx`) ignored `href: null` and showed all five tabs to everyone; hidden tabs now redirect
deep links to home (`hooks/useTabAllowed.ts`, used in the reports/duty/manage `_layout.tsx`).
Persona results (web build, local stack): Lehrkraft 2 tabs, Sanitäter 4, Leitung 5; admin pages show
"Zugriff verweigert" without rights; logout revokes the session cookie (`/auth/session` → 401). Live API probe with
real tokens: Lehrkraft/Sanitäter get 403 on `/users`, `/users/pending`, `/roles/*`, `/activity/users`,
`/roster/candidates`; list endpoints (`/loa`, `/privacy/requests`, `/incident-reports`) scope to own rows.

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

- `lib/domain`: 30/30. `lib/db` migration tests: 3/3 (mutation-checked).
- API suite: 454/454 (was 400 at baseline; new: roles V2, tenant role DB tests, matrix rewritten for V2).
- `INTEGRATION_DATABASE_URL=postgres://viktorgnjatic@localhost:5432/schulsani_v2 pnpm run verify` → **VERIFY OK**.

## Verification Status

| Gate | Status |
|---|---|
| typecheck (all workspaces) | PASS |
| domain tests | PASS 30/30 |
| migration tests (fresh + upgrade) | PASS 3/3 |
| API suite | PASS 454/454 |
| verify | PASS |

## Known Problems

- Stabilization open items still apply (M4 key lifecycle, CHANGELOG).
- Release blockers (not for this branch to resolve alone): Löschkonzept/AVV text change for D1 must be agreed by the
  owner; `konto-loeschen.html` wording check (D5) in S9.

## Owner Decisions (2026-10-07)

D1–D5 are decided; see `docs/product/V2_IMPLEMENTATION_ROADMAP.md` → "Owner decisions". Short form:
D1 drafts about real events are protected records (design `INCIDENT_REPORT_V2.md` §8); D2 mission plaintext: stop
writing → backfill → verify → drop later (`SCHULSANIAPP_V2_SIMPLIFICATION.md` §4.1); D3 role deltas approved;
D4 no automatic legacy-role merge, Leitung merges in S6; D5 deletion-page wording not finalized until checked.

## Things NOT To Change

- `middlewares/auth.ts` session logic, `lib/sessions.ts`, `lib/sessionRules.ts`, the E2E crypto design,
  push SSRF guard, `minimumReleaseAge`.
- `serializeMission` as the only mission exit; `lib/roleAssignment.ts` as the only grant decision.
- Atomic accept (single conditional UPDATE).
- Retention values in `lib/retentionRules.ts` (contractual).
- Do not push, deploy, or touch production or the main checkout.

## Next Exact Action

1. S3 (mission V2): see roadmap; migration `0029_einsatz_v2` after confirming the latest migration on disk.

### Local web stack (for click-throughs)

Not in the repo (throwaway). Recreate per `ops/e2e/README.md` with these differences: DB `schulsani_v2_e2e`,
git-ignored `artifacts/api-server/.env` (already present in the worktree), a plain HTTP static+`/api` proxy on
:8080 instead of the HTTPS proxy, web build with `EXPO_PUBLIC_DOMAIN=localhost:8080`. Test accounts
`v2-leitung` (owner), `v2-sani`, `v2-lehrer` in school `school` are seeded directly in SQL with an Argon2id login
proof (see `artifacts/paramedic-app/review-seed.mjs` for the pattern). Playwright's Chromium is not installed on this
machine; the built-in browser pane works. A full page load lands on `/entsperren` (KEK is memory-only, by design):
unlock once, then navigate client-side (`history.pushState` + `popstate`). `window.confirm` must be stubbed in the
pane for the logout confirmation. `authLimiter` allows 5 logins/min.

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
