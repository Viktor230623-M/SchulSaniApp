# SchulSaniApp V2 Pre-PR Review

Review of `feat/v2-simplification` at `d9eb3c8` (worktree `~/dev/personal/SchulSaniApp-v2`), 2026-10-07. Review only:
nothing was pushed, merged, deployed or released; no production system was accessed.

## Recommended PR Base

Ancestry (verified with `git merge-base --is-ancestor`):

```
main (9dec65c, = origin/main)
 └─ fix/audit-security-stabilization (f2bf4c5) +25 commits, 35 files, +2.3k/−4.9k — NOT on the remote
     └─ feat/v2-simplification (d9eb3c8)        +66 commits, 201 files, +25.0k/−18.5k — NOT on the remote
```

`main` has not moved since the stabilization branch was cut, so both branches apply cleanly without a rebase.

**Recommendation: option A, stacked PRs.**

1. PR 1: `fix/audit-security-stabilization` → `main`. Security fixes, reviewable on their own (35 files).
2. PR 2: `feat/v2-simplification` → `fix/audit-security-stabilization`, so its diff shows only V2. After PR 1 is merged,
   change PR 2's base to `main`.

Merge PR 1 with a merge commit or rebase-merge, **not squash**: a squash would put the 25 stabilization commits back
into PR 2's diff and force a history rewrite of the V2 branch. One combined PR against `main` (option B) would mix
two separate reviews into a 230-file diff.

## Scope Summary

V2 simplifies roles, navigation, the live mission flow and administration. It keeps detailed end-to-end encrypted
incident reports, tenant isolation and auditability. Specification: `docs/product/SCHULSANIAPP_V2_SIMPLIFICATION.md`,
roadmap `V2_IMPLEMENTATION_ROADMAP.md` (stages S0–S9), owner decisions D1–D5 and readiness
`V2_RELEASE_READINESS.md`. About half of the deleted lines are removed generated packages
(`lib/api-client-react`, `lib/api-spec`), `ops/agents/` and audit documents moved to `docs/archive/`.

## Major Product Changes

- Shared package `lib/domain` (permission catalog, capability areas/levels, role templates, Report V2 schema with V1
  conversion and completion check).
- Roles per school: templates Leitung / Sanitäter / Lehrkraft, custom roles by capability level, ownership as an
  account flag (`users.is_owner`), duplicate/disable/delete with member transfer, legacy roles merged by Leitung (D4).
- Navigation by permission (Einsätze, Berichte, Dienst, Neuigkeiten, Verwaltung).
- Mission V2: accept → on scene → completion as a decision ("Erste Hilfe geleistet" / no help needed / false alarm),
  "Bericht fehlt" state, auto-archive. No clinical text on missions any more.
- Report V2: sectioned editor, vitals series, timeline, handover, responders (with picker), read-only view,
  addendum/correction, archive, audited discard, PDF on V2 content.
- Verwaltung: members, roles, report settings, open documentation; settings reduced to personal items.
- Removed: machine translation, own activity log screen, extra colour themes, avatar, LOA appeal UI.

## Security Changes

- Every role query is tenant-only; global role rows removed (`0031`). Owner-aware lockout guard (fixed: it counted
  holders in other schools).
- Grant rules: nobody grants permissions they do not hold; owner-only actions.
- New permissions enforced server-side: `missions.respond`, `reports.write`, `privacy.manage`, `settings.manage`;
  `missions.view_all` enforced; `notifications.view_all` removed.
- Last owner cannot delete their own account (before: the next verified external login became owner).
- Report mission titles were looked up without a tenant filter (fixed in S4).
- Responder candidates `GET /incident-reports/responder-candidates`: `reports.write`, id + name only, own school. New
  responder ids must belong to the school; removed responders lose read access.
- Report `location` moved into the ciphertext for V2 clients.
- Account deletion pseudonymises all V2 references (completer, archiver, discard actor, approver, LOA reviewer, DEK
  granter, export downloader).

Spot-checked in this review: atomic accept (single conditional `UPDATE … WHERE status='pending'`), `serializeMission`
as the only mission exit, report reads filtered by `school_id` + author/responder/`reports.read_all`, responder-candidate
filters, last-owner guard, `/auth/params` anti-enumeration test. All covered by tests; the new guards were checked by
mutation (removing the guard fails a test).

## Database Migrations

| Migration | Content | Destructive / irreversible parts |
|---|---|---|
| `0028_rollen_v2` | `users.role` enum → text, `is_owner`, `roles.is_active`/`template_key`; per-school copies of global roles; implicit rights made explicit (`missions.respond`, `reports.write`, `privacy.manage`, `settings.manage`); templates per school; owners → `leitung` + `is_owner` | `DROP TYPE user_role` (after conversion); `notifications.view_all` grants deleted (D3); `owner` role rows deleted where unused. Old code cannot read the new role keys. |
| `0029_einsatz_v2` | Mission timestamps, `completed_by`, `documentation_required`, `close_reason` + check; two indexes; backfill from the activity log (tenant-matched) | Additive. `patient_info`/`notes`/`translations_json` untouched (D2). Indexes are not `CONCURRENTLY` (short lock, school-scale tables). |
| `0030_bericht_v2` | `report_discard_log`, record flag, archive columns, `school_settings.report_vitals`, two check constraints | Additive. **Every existing report is marked as documentation** (D1, deliberate: abandoned and real drafts cannot be told apart). |
| `0031_globale_rollen_entfernen` | Deletes global role rows (`school_id IS NULL`), `roles.school_id NOT NULL` | **Deletes rows** (copied per school in 0028; recoverable only from backup). |

Order and journal are consistent (`0027` → `0031`). Fresh install (`0000`→`0031`) and upgrade from seeded V1 data are
tested per migration in `lib/db/test` (8 tests; throwaway databases). Forward-only: rollback after `0028` means
restoring the backup.

## Test / Verification Results

Final run on `d9eb3c8` (this review):

| Gate | Result |
|---|---|
| `pnpm run verify` (typecheck all workspaces, compliance self-tests, legal links, DSFA, identity, migration consistency, drizzle schema check, secret scan, dependency audit, domain, migrations, API) | **VERIFY OK** |
| Domain tests | 35/35 |
| Migration tests (fresh `0000`→`0031` + upgrade from V1 data) | 8/8 |
| API suite (real Postgres) | 496/496 |
| Backend build (esbuild) / web build (`expo export --platform web`) | PASS / PASS |

Earlier on the same code: verify passed twice (35 / 8 / 496), browser smoke of the responder picker and logout warning.

Diff hygiene: no `.env`, dumps, build output, screenshots, PDFs, scratch scripts or test credentials in the diff
(`.env` and `dist/` are git-ignored; only `.env.example` changed, removing `LIBRETRANSLATE_URL`). The throwaway accounts
`v2-smoke-sani`/`v2-smoke-lehrer` exist only in the local DB and are named only in the handoff/readiness docs. No
`.only`/`.skip`, no TODO/FIXME added; the two new `console.log` lines follow the existing job/CLI logging convention
(counts only). Commits: one configured author, no AI attribution trailers, conventional German messages; two small
follow-up commits (`efdd143` test typing, `48a9976` heading) are harmless. No history cleanup recommended.

## Compatibility Notes

Kept for pre-V2 apps until a minimum version is enforced: plaintext report `location` accepted, `GET /activity/my`,
`POST /loa/:id/appeal`, `translations_json` columns; mission create/complete accept and drop `patientInfo`,
`scheduledFor`, `notes`. Pre-V2 apps keep working against the V2 server (permission-driven UI); one known degradation:
their LOA "create" button is keyed on old role names and is hidden for `leitung`. Force-update exists
(`GET /app/status`, `APP_MIN_VERSION_*`), but builds before 2026-08-22 (tag `v2.1.0`) do not check it.

## Known Production Blockers

- **BLOCKER-1** (owner/legal, unchanged): D1 retention change in the Löschkonzept (AVV annex), Anlage 1/3, DSFA, VVT
  and the rewritten `konto-loeschen.html` / `datenschutz.html` §7 must be approved and communicated to the schools
  before the V2 server goes to production or the pages are published. The documents consistently describe the
  implemented behaviour (disposable drafts 30 days; drafts about a first-aid event, completed reports and missions
  marked "Erste Hilfe geleistet" 5 years after the recording year; names inside encrypted content stay; last owner must
  transfer first).
- Before deploy: backup + restore test (forward-only migrations); release version; installed-version data before
  removing compatibility paths; Leitung reviews the drafts protected by `0030`.

## D2 Production Follow-up

Confirmed: no code path writes `missions.patient_info`, `notes` or `translations_json` (create drops `patientInfo`,
complete drops `notes`; covered by `missions.http.test.ts` and `missions.v2.http.test.ts`). Legacy values are returned
only with `reports.see_patient_info`. Remaining, in this order, none of it in this PR:

1. COUNT per school: `SELECT school_id, count(*) FROM missions WHERE patient_info IS NOT NULL OR notes IS NOT NULL GROUP BY 1;`
2. BACKFILL into encrypted reports on a client that holds the school key (`SCHULSANIAPP_V2_SIMPLIFICATION.md` §4.1).
3. VERIFY every row is represented.
4. DROP in a later migration with owner sign-off.

## Version Recommendation

**3.0.0**, set deliberately with `pnpm release --major` (or `--as 3.0.0`) when the release is cut, not in this PR.

- V2 changes the role model incompatibly (role values become per-school keys, `owner` becomes a flag), its migrations
  are forward-only, and older apps degrade. That is a major change under the project's own policy
  (`scripts/release.mjs`: breaking → major), even though no V2 commit carries a `!` marker.
- Branch and app still say `2.1.0`, the same string as the old tag `v2.1.0`.
- No `v*` tag is reachable from this branch (`v2.0.0`/`v2.1.0` sit on side branches). `pnpm release` without flags would
  scan the whole history and pick "major" because of two old `!` commits: the right result by accident. Use the explicit
  flag, and tag on the `main` line from now on.
- Also avoids "V2 = version 2.x" confusion.

## Hosting-Location Conflict

Not provable from the repository (no infrastructure configuration names a region; the server was not accessed).

| Says Frankfurt | Says Vienna (Wien) |
|---|---|
| `landing-site/datenschutz.html` §9 ("Server stehen in der EU (Frankfurt)") | `docs/datenschutz/DSFA.md` §1.5 ("Netcup GmbH (Wien)") |
| `artifacts/paramedic-app/public/llms.txt` ("Hosting in der EU (Frankfurt am Main)") | `docs/datenschutz/anlage-2-unterauftragsverarbeiter.md` ("Rechenzentrum Wien, Österreich") |
| `docs/demo/ablauf-20min.md`, `docs/demo/faq.md` (talking points) | `scripts/build_legal_pdfs.py` (several places, "RZ Wien"); `scripts/build_censored_pdfs.py` ("derzeit Oesterreich") |

Unfilled: `docs/datenschutz/auftragsverarbeitungsspezifikation.md` §3 (`[Deutschland / Standort … bitte eintragen]`).
Related inconsistency: Netcup's seat is "Kaiserslautern" in Anlage 2 and "Karlsruhe" in `build_legal_pdfs.py`.
Owner/infrastructure decision; nothing changed here.

## Reviewer Focus Areas

1. `lib/db/drizzle/0028_rollen_v2.sql`: rights preservation per school, owner conversion; `lib/db/test/0028*.test.ts`.
2. `artifacts/api-server/src/lib/rolePermissions.ts`, `lib/roleAssignment.ts`, `routes/roles.ts`, `routes/users.ts`:
   grant rules, lockout/owner guards, tenant filters.
3. `routes/incidentReports.ts` + `jobs/retention.ts`: record protection (D1), discard audit, responder validation,
   `responder-candidates`.
4. `routes/missions.ts` + `lib/missionSerialization.ts`: no plaintext writes, `view_all`, completion decision.
5. `routes/auth.ts` `/account/delete`: pseudonymisation list and last-owner guard.
6. Client: `services/ApiService.ts` (V2 save path, encrypted `location`), `app/report/[id].tsx`, `components/report/*`.
7. Legal texts: `docs/datenschutz/Löschkonzept.md`, `landing-site/konto-loeschen.html` (owner/legal, BLOCKER-1).

## PR Recommendation

**READY TO PUSH FOR PR** (as the second PR of the stack above). No code changes were needed in this review.

### PR title

`V2: Rollen je Schule, Einsatz- und Bericht-V2, vereinfachte Verwaltung`

### PR body

```markdown
## Summary
SchulSaniApp V2 (roadmap S0–S9 + owner decisions D1–D5): simpler roles, navigation, mission flow and administration;
detailed E2E-encrypted incident reports kept. Base: `fix/audit-security-stabilization` (merge that PR first, then
retarget to `main`). Details: `docs/product/V2_PR_REVIEW.md`.

## Major changes
- `lib/domain`: permission catalog, capability levels, role templates, Report V2 schema
- Roles per school (Leitung/Sanitäter/Lehrkraft + custom), owner as account flag, member transfer on delete
- Navigation by permission; Verwaltung (members, roles, report settings)
- Mission V2: on scene, completion decision, "Bericht fehlt", auto-archive; no clinical text on missions
- Report V2: sectioned editor, vitals, timeline, handover, responder picker, addenda, archive, audited discard, PDF
- Removed: machine translation, activity-log screen, extra themes, avatar, LOA appeal UI

## Migrations (forward-only)
- 0028 roles V2 (enum → text, per-school roles, owner flag; drops `user_role` type and `notifications.view_all`)
- 0029 mission V2 (additive, backfill from activity log)
- 0030 report V2 (additive; all existing reports become protected documentation)
- 0031 deletes global role rows, `roles.school_id NOT NULL`
Fresh and upgrade paths tested (`lib/db/test`).

## Security / privacy
- Tenant-only role queries, grant rules, owner/lockout guards, new permissions enforced server-side
- Last owner cannot self-delete; deletion pseudonymises all V2 references
- Responder candidates: id + name only, `reports.write`, own school; foreign responder ids rejected
- Drafts about a real first-aid event are retained like completed reports (D1); report `location` encrypted

## Testing
`pnpm run verify` green: 35 domain, 8 migration (fresh + upgrade), 496 API tests (real Postgres), typecheck, secret
scan, dependency audit. Backend and web builds green. Browser smoke of the main flows.

## Known limitations
- Compatibility paths for pre-V2 apps kept until a minimum app version is enforced
- `missions.patient_info`/`notes` kept until the D2 production check
- Admin removal does not pseudonymise references like self-deletion does (follow-up)

## Production prerequisites (not part of this PR)
- Owner/legal approval of the Löschkonzept/AVV and deletion/privacy page changes (BLOCKER)
- Hosting location (Frankfurt vs. Wien) confirmed in all documents
- Backup + restore test before 0028–0031; release version 3.0.0; installed-version data for `APP_MIN_VERSION_*`
- D2: count → backfill → verify → drop later
```
