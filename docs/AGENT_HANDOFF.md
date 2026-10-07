# SchulSaniApp Agent Handoff

## Current Objective

Product simplification and V2 implementation: simpler navigation, roles, settings, live mission flow and
administration, while keeping detailed incident reports, strong authorisation, tenant isolation,
auditability and data protection. Specification: `docs/product/*.md` (start with
`SCHULSANIAPP_V2_SIMPLIFICATION.md`, then `V2_IMPLEMENTATION_ROADMAP.md`).

## Current Phase

S0–S7 complete and verified; owner decisions D1–D5 recorded. Next: S8 (legacy cleanup).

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

S7 consolidation (M9 in the log). Removed: machine translation (server `services/translator.ts`, `glossary.ts`,
news/LOA calls, `LIBRETRANSLATE_URL` in README/.env.example/installer; legacy `translations_json` stays readable),
the own activity log (screen, Settings section, client call; server `GET /activity/my` kept for pre-V2 apps until S8),
colour themes (now System/Hell/Dunkel via `themePreference` in the store, legacy values mapped, teal unlock removed
client and server), the device-local avatar (incl. `expo-image-picker` and the iOS photo-library permission string —
takes effect with the next native build), the LOA appeal UI (replaced by "Erneut beantragen"; server endpoint and
`appealed` status kept), unused tab labels. Demo data was already on V2 roles. Found and fixed: the new system-scheme
effect returned zustand's `set()` Promise and crashed the web app ("s is not a function").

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
- S2: `lib/domain/src/navigation.ts`, tab layouts, `hooks/useTabAllowed.ts`, `components/GlasTabLeiste.tsx` filter.
- S3: `lib/db/drizzle/0029_einsatz_v2.sql` + `lib/db/test/0029_einsatz_v2.test.ts`; `routes/missions.ts`,
  `lib/missionSerialization.ts`, `jobs/missionArchive.ts`, `jobs/scheduler.ts`, `jobs/retention.ts`,
  `routes/incidentReports.ts` (submit); tests `routes/missions.v2.http.test.ts` (19), `jobs/missionJobs.db.test.ts` (2),
  `routes/missions.http.test.ts` adapted to D2; client `app/(tabs)/missions/index.tsx`, `models`, `ApiService`, demo.
- S4: `lib/db/drizzle/0030_bericht_v2.sql` + test; `routes/incidentReports.ts`, `routes/schoolSettings.ts`,
  `routes/missions.ts` (flag on completion), `jobs/retention.ts`, `lib/retentionRules.ts`; tests
  `routes/incidentReports.v2.http.test.ts` (18), `jobs/reportRetention.db.test.ts` (1); fixtures inserting completed
  reports now set `documentationRequired: true`; client `ENCRYPTED_FIELDS` + `IncidentReport` fields;
  `docs/datenschutz/Löschkonzept.md` rows for drafts and the discard log.
- S5: `components/report/*`, `app/report/[id].tsx` (rewritten), `app/(tabs)/reports/index.tsx`, `services/ApiService.ts`,
  `services/reportPdfClient.ts` (rewritten), `models` (`content`, addendum `kind`/`section`), i18n `report.v2.*`.
- S6: `app/admin/{members,roles,report-settings}.tsx`, `app/(tabs)/manage/index.tsx`, `app/settings.tsx` (reduced),
  `app/_layout.tsx`, `services/ApiService.ts` (role/owner calls), i18n `adminV2.*`; `jobs/missionJobs.db.test.ts`
  dates moved so the archive test cannot collide with the parallel retention tests (was flaky in one verify run).
- S7: see "Last Completed Milestone"; files `app/_layout.tsx`, `app/settings.tsx`, `store/useAppStore.ts`,
  `constants/theme.ts`, `models`, `app/(tabs)/duty/absences.tsx`, `services/ApiService.ts`, `app.json`, `package.json`,
  `pnpm-lock.yaml`, `routes/{news,loa,activity,auth}.ts`.

## Architecture Decisions

- Shared pure-TS package `lib/domain` (`@workspace/domain`) for the capability catalog and the Report V2
  schema; used by server and client, unit-tested.
- Roles: tenant rows only; templates in code; `users.role` becomes text; ownership is `users.is_owner`.
- Capability areas with cumulative levels on top of unchanged precise permission keys.
- Mission and report separated; mission keeps no clinical plaintext from S3 on (legacy columns read-only, D2).
- Mission completion is a decision (`documentation_required` / `close_reason`), not free text.
- "Draft" never bypasses retention: event-linked records follow the report deadline (D1).
- Report content stays E2E-encrypted; V2 is a versioned payload; V1 converted on read, never re-encrypted.
- Report server status value `submitted` kept (= "completed") for deployed clients; archive is a column.

## Security Invariants

See `SCHULSANIAPP_V2_SIMPLIFICATION.md` §6. In short: `serializeMission` and `withoutReportPlaintext`
are the only exits; subset grant rule + owner-only actions + lockout guard; every tenant query filters
on the session's `school_id`; atomic accept; `/auth/params` anti-enumeration; LOA self-approval rule;
verify gates.

## Database / Migration State

Latest migration: `0030_bericht_v2` (additive + backfill + constraints). `0028`–`0030` tested fresh and as upgrade with V1 data
(`lib/db/test/*.test.ts`; throwaway DBs `<db>_<label>_<pid>_<ts>`, dropped afterwards; mutation-checked).
Local DBs `schulsani_v2` (integration) and `schulsani_v2_e2e` (web stack) migrated to 0030. Timestamp columns follow
the existing convention (`timestamp` without time zone) so comparisons with `requested_at` stay consistent. Global role rows (`school_id IS NULL`) remain but are no longer read
(removal planned in S8). Forward-only: code before 0028 cannot read V2 role keys.

## Tests Run

- API suite is 491 since S7 (4 translator unit tests removed with the translator).
- One unexplained flake in a full verify run: `routes/login.http.test.ts` "verweigert die Identitätenliste ohne
  Bearer-Token" got 200 instead of 401; not reproducible in isolation or in 5 further full runs. That file mocks
  `requireAuth`, so the real auth path cannot produce it; a follow-up task to find the test-isolation cause was proposed.
- `lib/domain`: 30/30. `lib/db` migration tests: 7/7 (mutation-checked).
- API suite: 495/495 (400 at baseline; S1 +54, S3 +22, S4 +19). S4 guards mutation-checked (linked-mission
  protection on discard, write gate, mission-title tenant filter, retention record rule incl. tenant check). Key S3 guards mutation-checked (view_all scope, report-state
  tenant filter, assignee check on complete, retention protection).
- S3 browser click-through as Leitung: create → accept → Vor Ort → Abschließen/"Erste Hilfe" → report editor opens with
  mission link → card shows "Bericht fehlt"; DB row has no plaintext.
- `INTEGRATION_DATABASE_URL=postgres://viktorgnjatic@localhost:5432/schulsani_v2 pnpm run verify` → **VERIFY OK**.

## Verification Status

| Gate | Status |
|---|---|
| typecheck (all workspaces) | PASS |
| domain tests | PASS 30/30 |
| migration tests (fresh + upgrade) | PASS 7/7 |
| API suite | PASS 491/491 |
| verify | PASS |

## Known Problems

- S5 gaps (polish, not blockers): no tablet two-column layout with section index yet; empty sections still show
  their header in read-only view; a new mission report shows "Bericht" until saved (mission title not passed as a
  param); responders are "me" + free names (no team picker, `/roster/candidates` needs `roster.manage`); the PDF was
  smoke-tested in Node (4 pages, emoji/≥ replaced) but not visually inspected.
- S6 gaps: role display name in English (`displayNameEn`) is not editable in the new screen; the member list loads all
  members at once (fine at school scale).
- The E2E school now has DEK v1 (created through Verwaltung → Verschlüsselung during the S5 click-through).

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

1. S8 legacy cleanup (`V2_IMPLEMENTATION_ROADMAP.md` S8, `FEATURE_SIMPLIFICATION_MATRIX.md` §5–6): stop reading and
   delete global role rows (`school_id IS NULL`, needs a migration `0031` + upgrade test), remove the legacy role
   constant(s), remove `lib/api-client-react` / `lib/api-spec` after confirming no imports, old
   `scripts/build_legal_pdfs*.py` versions (keep latest), `ops/agents/`, move old audit/research docs to `docs/archive/`.
   Things that must wait for pre-V2 app versions to be unsupported (decide with the owner; do not do silently):
   plaintext report `location`, `GET /activity/my`, LOA appeal endpoint, `translations_json` columns, mission
   `patient_info`/`notes` (D2: verified backfill first). Do **not** drop data columns without owner sign-off.
2. Then S9 polish incl. the D5 deletion-page check.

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
