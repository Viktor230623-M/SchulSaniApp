# SchulSaniApp Agent Handoff

## Merge status (2026-10-08)

- History cleanup before the first push: AI co-author trailers removed from the 25 stabilization commits; all 95
  commits rebuilt with identical trees/authors/dates (`docs/handoffs/COMMIT_MAP_2026-10-07.md`; SHAs in older docs are
  pre-cleanup). Local backup refs `refs/backup/pre-trailer-strip/{stab,v2}` (not pushed).
- PR 1 https://github.com/Viktor230623-M/SchulSaniApp/pull/92 (`fix/audit-security-stabilization` → `main`): CI green
  (verify, audit, tenant-isolation), merged with a merge commit `f19374f`.
- PR 2 https://github.com/Viktor230623-M/SchulSaniApp/pull/93 (`feat/v2-simplification`): retargeted to `main` after
  PR 1 (diff = V2 only: 70 commits, 207 files); this handoff commit is its last commit. Merge SHA and the resulting
  `main` HEAD: see the PR on GitHub (they cannot be recorded inside the merged commit itself).
- Not done (by design): no deploy, no production migration, no `pnpm release`, no `v3.0.0` tag, no store build.
- **Next action:** fix and verify Apple Sign In against the merged V2 `main` (section below) while the separate
  agent-readiness PR is completed.

### Production release checklist (V3 = 3.0.0)

- [ ] Apple Sign In fixed and tested on a device
- [ ] agent-readiness branch reviewed and merged
- [ ] D1 / AVV / account-deletion legal-owner sign-off
- [x] hosting documentation consistently says Vienna
- [x] netcup address consistently Karlsruhe (Emmy-Noether-Straße 10, 76131)
- [ ] production DB backup created and restore actually tested
- [ ] migrations 0028–0031 approved for production
- [ ] D2 production patient-data query performed
- [ ] minimum supported client version reviewed (store/installed-version data)
- [ ] version explicitly set to 3.0.0 (`pnpm release --major` / `--as 3.0.0`)
- [ ] final `main` CI green

## Apple Sign In Release Blocker

Must be fixed and tested on a real device before the V3 production release. No symptom is documented in the
repository; get the exact symptom from the owner first. Do not guess Team ID, Key ID, Service ID or key material.

**Two flows**
- **iOS native** (`Platform.OS === "ios"` with provider key `apple`): `app/login.tsx` `handleAppleNative` →
  `ApiService.startAppleNative()` → `POST /api/auth/apple/native/start` (nonce) → `expo-apple-authentication`
  `signInAsync({ nonce })` → `ApiService.completeAppleNative()` → `POST /api/auth/apple/native/complete`
  (`routes/auth.ts`). Falls back to the redirect flow when `isAvailableAsync()` is false (simulator, Expo Go).
- **Web / Android / fallback** (OIDC redirect): `GET /api/auth/:provider/start` … `POST /api/auth/:provider/callback`
  (`responseMode: "form_post"`), via the central callback domain `AUTH_RELAY_BASE_URL` (`config.ts`, `ops/relay/`).
  Native redirect logins return through a one-time `nativeHandoffs` code; app scheme `paramedic-app` (`app.json`).

**Backend files**: `artifacts/api-server/src/routes/auth.ts` (native start/complete ~L1858–1990, `reconcileAccount`,
bootstrap/owner logic, join-code handoff), `src/auth/providers/oidc.ts` (`verifyNativeToken` ~L398: JWKS
`https://appleid.apple.com/auth/keys`, `issuer` Apple, `audience = appleNativeClientId`, nonce claim must equal the
nonce sent; client secret JWT ES256 from the `.p8`), `src/auth/registry.ts` (config validation), `src/config.ts`.
**Frontend files**: `app/login.tsx`, `services/ApiService.ts` (`startAppleNative`, `completeAppleNative`),
`app.config.ts` (`usesAppleSignIn: true`, `bundleIdentifier: "com.schulsaniapp.app"`), `app.json`
(`expo-apple-authentication` plugin), `app/schul-code.tsx` (join-code handoff), `app/name-bestaetigen.tsx`.

**Configuration** (`/etc/schulsani/auth-providers.json`, example `ops/install/auth-providers.example.json`; env
`AUTH_PROVIDERS_PATH`, `AUTH_RELAY_BASE_URL`): provider `key: "apple"`, `type: "oidc-redirect"`,
`issuerUrl: https://appleid.apple.com`, `clientId` (Services ID), `redirectUri`, `clientSecretMode: "apple-jwt"`,
`appleTeamId`, `appleKeyId`, `applePrivateKeyPath` (file mode 600, checked at start), `appleNativeClientId`
(must equal the iOS bundle id `com.schulsaniapp.app`), `responseMode: "form_post"`, `enabled`.

**Tests**: `src/auth/providers/oidc.test.ts`, `src/auth/registry.test.ts`, `src/routes/auth.tokenIssuance.test.ts`
(Apple native paths, mocked JWKS). No device/E2E test exists.

**Evidence in the code (not a diagnosis)**
- The native nonce store `appleNativeNonces` and `nativeHandoffs` are in-process `Map`s. Safe only with one API
  process (`ops/install/ecosystem.config.js`: `instances: 1`, `fork`). A restart between start and complete, or a
  second instance, gives 401 "Anmeldung fehlgeschlagen".
- Every native failure returns the same 401 text; the cause is only in the server log line
  `Apple-Anmeldung abgebrochen: <error>` (audience mismatch, nonce mismatch, JWKS/network) or
  `Apple-Anmeldung: Kontoabgleich fehlgeschlagen:`.
- `/native/complete` needs `schoolId` in the body (school context); missing → 400 "Schulkontext fehlt".
- A school with a join code answers 403 `JOIN_CODE_REQUIRED` with a handoff for new accounts (expected, not a bug).

**First investigation step**: reproduce once on a physical iPhone against a test instance and read the API log line
above. That single line tells whether the token audience (`appleNativeClientId` vs. bundle id), the nonce claim, JWKS
fetching or the account reconciliation fails. Then compare the redirect flow on web.

## Agent-readiness (separate session)

Branch `fix/agent-readiness`, worktree `~/dev/personal/SchulSaniApp-agent-readiness`. It was cut from the V2 commit that
was `d9eb3c8` before the history cleanup (now `48c3dcf`, same content; see `docs/handoffs/COMMIT_MAP_2026-10-07.md`).
At the time of the merge it had no own commits, only untracked `public-site/`. Rebase it onto the new `main`
(`git rebase --onto origin/main d9eb3c8 fix/agent-readiness`) before opening its PR. Not touched here.

## Pre-PR review (2026-10-07, latest)

- Branch `feat/v2-simplification`, reviewed at `d9eb3c8`; HEAD = the commit adding `docs/product/V2_PR_REVIEW.md`.
  Working tree clean after that commit. Nothing pushed; neither branch exists on the remote.
- Classification: **READY TO PUSH FOR PR**. No code changes were needed.
- PR base: stacked. PR 1 `fix/audit-security-stabilization` → `main` (merge or rebase-merge, not squash); PR 2
  `feat/v2-simplification` → `fix/audit-security-stabilization`, retarget to `main` after PR 1. `main` = `origin/main`
  = `9dec65c`, ancestor of both.
- Verification on `d9eb3c8`: `pnpm run verify` OK (35 domain, 8 migration fresh+upgrade, 496 API), backend + web build PASS.
- Diff hygiene, commits (single author, no AI trailers), migrations 0028–0031 and security spot-checks: see the review doc.
- Version: recommend 3.0.0 via `pnpm release --major` at release time (no `v*` tag reachable from this branch).
- Hosting location: owner confirmed **Vienna**; all Frankfurt mentions corrected (privacy page, llms.txt, demo notes),
  AVV specification §3 filled in. netcup seat: Karlsruhe (Emmy-Noether-Straße 10, 76131), confirmed; Anlage 2 corrected.
- Production blockers unchanged: BLOCKER-1 legal/owner sign-off (D1 Löschkonzept/AVV, deletion/privacy pages);
  backup + restore before 0028–0031; installed-version data; D2 count → backfill → verify → drop later.
- Next exact action (owner): push `fix/audit-security-stabilization` and `feat/v2-simplification`, open PR 1, then PR 2
  with the title/body from `docs/product/V2_PR_REVIEW.md` → "PR Recommendation".

## Session 2026-10-07 (evening): owner decisions → cleanup → release readiness

Status: **COMPLETE** — release-readiness audit in `docs/product/V2_RELEASE_READINESS.md` (recommendation: READY FOR PR;
production blocked by BLOCKER-1 legal sign-off). Worktree `~/dev/personal/SchulSaniApp-v2`, branch `feat/v2-simplification`, base of this session
`43cde75`. Nothing pushed/deployed; no production access used.

Done in this session (commits after `43cde75`):
- **D1** `bc8b1df` logout warns when unsaved report input exists on the device (local drafts are deleted on sign-out);
  `2c94f53`/`efc5778` Löschkonzept, Anlage 1/3, DSFA, VVT: disposable drafts 30 days vs. drafts about a first-aid event
  = documentation (5 years). Legal-review points listed in `docs/datenschutz/Löschkonzept.md` §5.
- **D5** `b3896b1` self-deletion of the **last owner** now 409 `LAST_OWNER` (before: school left without owner → next
  verified OIDC/Apple login bootstrapped as owner); also pseudonymises `approved_by`, `loa.reviewed_by`, DEK `granted_by`,
  export `downloaded_by`. `ae0b2a3` `landing-site/konto-loeschen.html` + `datenschutz.html` §7 rewritten to match the
  implementation (not published). Review: `docs/product/D5_ACCOUNT_DELETION_REVIEW.md` §2–3.
- **Member visibility** `77ec849` `GET /incident-reports/responder-candidates` (`reports.write`) → `[{id,name}]`
  only, tenant-scoped; new responder ids must belong to the school (stored ids stay allowed). Tests + mutation checks.
- **Responder picker** `9e5382f` chips "Aus dem Team hinzufügen"; `80efb8e` empty responder list is now sent on update
  (removed responders lost no read access before).
- **Min app version**: not decidable from the repo (see `docs/product/V2_RELEASE_READINESS.md`); compat paths kept.
- **D2**: verified no write path to `missions.patient_info`/`notes`; columns kept.
- `fix(app): fehlende beschriftungen …` measure labels "monitoring"/"emergency_call" (raw keys in editor/PDF).
- No new migrations (latest still `0031`).
- Gates: `pnpm run verify` PASS twice (35 domain, 8 migration, 496 API); backend + web build PASS; browser smoke as a
  throwaway Sanitäter (`v2-smoke-sani`, local DB `schulsani_v2_e2e` only; password in this session's scratchpad, not
  kept): picker lists Leitung/Sanitäter only, adding works, logout warning shown.
- Flakes (`login.http`, `auth.params`) did not recur.
- Local stack restarted from this worktree (proxy :8080, backend :3002, SMTP sink :2525) with the new build.


## Current Objective

Product simplification and V2 implementation: simpler navigation, roles, settings, live mission flow and
administration, while keeping detailed incident reports, strong authorisation, tenant isolation,
auditability and data protection. Specification: `docs/product/*.md` (start with
`SCHULSANIAPP_V2_SIMPLIFICATION.md`, then `V2_IMPLEMENTATION_ROADMAP.md`).

## Current Phase

S0–S9 complete; owner decisions D1/D5/member visibility implemented (M12); release-readiness audit done. Remaining work
needs production information or legal/owner sign-off (see Next Exact Action).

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

S9 polish (M11, 2026-10-07), commits `fec9cae`..`b544652`:
- Verwaltung load errors no longer render as empty lists (`components/LoadErrorNotice.tsx`; members, roles,
  report-settings). Real bug fixed: a failed vitals load showed all vitals off and the next tap overwrote the school's
  selection; a failed open-documentation load said "nothing open" (hid overdue protected drafts, D1).
- Screen-reader labels on icon-only buttons (Einsätze header, Dienst week nav/edit, news modal close, admin back buttons).
- Read-only report hides empty sections (`sectionHasContent` in `lib/domain`, 5 unit tests).
- New report from a mission shows the mission title immediately (looked up in the store, not put into the URL).
- English role name editable in Verwaltung → Rollen.
- Mission counter no longer stretched across the header on web; "freigeschaltet" typo.
- PDF export: line breaks were turned into "?" and symbols like "≥" into "?" — now kept/substituted, emoji dropped.
  Visually checked (4 pages, PDFKit render of a fictional report).
- English terminology checked: user-visible strings already say "report"; remaining "Protokoll" hits are code
  comments/identifiers only (left as is).

Previous milestone:

S8 legacy cleanup (M10 in the log). Migration `0031_globale_rollen_entfernen` deletes the unread global role rows
and makes `roles.school_id` NOT NULL (tested as upgrade from 0030; the 0028 upgrade test now stops at 0028). Removed
`lib/api-client-react` and `lib/api-spec` (no imports; orval tree gone from the lockfile; `lib/api-zod` stays),
`ops/agents/`, old `scripts/build_legal_pdfs_v*.py` (latest kept as `scripts/build_legal_pdfs.py`); readiness audits and
research reports moved to `docs/archive/`. READMEs updated.

**Waiting for an owner decision (pre-V2 app compatibility), deliberately not done:** stop accepting plaintext report
`location`; remove `GET /activity/my`, `POST /loa/:id/appeal`, `translations_json` columns, `isLegacy` flag once legacy
roles are merged; D2 backfill tooling and later the `missions.patient_info`/`notes` drop. Needs: the minimum app version
that is still supported (force-update/`app/status`), then a migration + server change per item.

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

Latest migration: `0031_globale_rollen_entfernen`. `0028`–`0031` tested fresh and as upgrade with V1 data
(`lib/db/test/*.test.ts`; throwaway DBs `<db>_<label>_<pid>_<ts>`, dropped afterwards; mutation-checked).
Local DBs `schulsani_v2` (integration) and `schulsani_v2_e2e` (web stack) migrated to 0031. Timestamp columns follow
the existing convention (`timestamp` without time zone) so comparisons with `requested_at` stay consistent. Global role rows (`school_id IS NULL`) remain but are no longer read
(removal planned in S8). Forward-only: code before 0028 cannot read V2 role keys.

## Tests Run

- API suite is 491 since S7 (4 translator unit tests removed with the translator).
- One unexplained flake in a full verify run: `routes/login.http.test.ts` "verweigert die Identitätenliste ohne
  Bearer-Token" got 200 instead of 401; not reproducible in isolation or in 5 further full runs. That file mocks
  `requireAuth`, so the real auth path cannot produce it; a follow-up task to find the test-isolation cause was proposed.
- `lib/domain`: 30/30. `lib/db` migration tests: 8/8 (mutation-checked).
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
| domain tests | PASS 35/35 |
| migration tests (fresh + upgrade) | PASS 8/8 |
| API suite | PASS 496/496 (verify ×2, M12) |
| verify | PASS |

## Known Problems

- S5 enhancements (not defects): no tablet two-column layout (tablet portrait checked at 768 px: single column is
  clean, the "Es fehlt noch" list acts as section index); responders are "me" + free names — a team picker needs a
  product decision because `/roster/candidates` requires `roster.manage` (exposing the member list to Sanitäter).
- Flake #2 (2026-10-07): `routes/auth.params.http.test.ts` "unbekannte Kennung sieht aus wie ein eingerichtetes Konto"
  got an empty body `{}` for the *known* account once in a full verify run (unknown-account response was correct, so
  no anti-enumeration regression). 0/5 isolated, 0/5 full API suite, 0/2 further verify runs. The test now asserts
  status with the raw text as message (`21bcd75`) so a repeat is diagnosable. Together with the `login.http` flake this
  points at cross-file interference in the shared integration DB; no fix without evidence.
- S6: the member list loads all members at once (fine at school scale).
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

1. Owner/legal: sign off BLOCKER-1 (D1 Löschkonzept/AVV annex + `konto-loeschen.html`/`datenschutz.html` §7).
   HIGH-1 (hosting location) resolved: Vienna. See `docs/product/V2_RELEASE_READINESS.md`.
2. Owner: push both branches and open the stacked PRs (see "Pre-PR review" above and `docs/product/V2_PR_REVIEW.md`).
3. Before any production deploy: `pnpm release` to give V2 its own version; backup + restore test; installed-version
   data from App Store Connect / Play Console → then set `APP_MIN_VERSION_*` and remove the compat paths (list in the
   readiness doc).
4. D2 production query (readiness doc "Production Checks"), then backfill tooling, then a drop migration.
5. Follow-up: pseudonymisation in admin removal `DELETE /users/:id` (MEDIUM).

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
