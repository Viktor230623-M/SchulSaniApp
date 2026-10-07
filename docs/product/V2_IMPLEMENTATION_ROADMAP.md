# V2 Implementation Roadmap

Branch `feat/v2-simplification` in worktree `~/dev/personal/SchulSaniApp-v2`, based on
`fix/audit-security-stabilization@f2bf4c5` (which contains `main@9dec65c` plus 25 security commits).
Incremental, expand/contract, application runnable after every stage. Nothing is pushed or deployed.

## Stages

| Stage | Content | Migration | Gate |
|---|---|---|---|
| **S0** Foundation | `lib/domain` package (`@workspace/domain`): permission catalog, capability areas/levels, role templates, Report V2 schema + `fromV1` + completion check, all with unit tests. Wire its tests into `verify`. | — | typecheck, domain tests, API suite |
| **S1** Role system | Schema: `users.role` → text, `users.is_owner`, `roles.is_active`, `roles.template_key`. Migration `0028`. Server: tenant-only role scope, templates, duplicate/disable/delete-with-reassign, owner flag + transfer, owner-only `roles.manage`, new permissions enforced (`missions.respond`, `reports.write`, `privacy.manage`, `settings.manage`), `notifications.view_all` removed, dead `hasPermission()`/`signToken()` removed. Tests: grant matrix, tenant isolation, migration upgrade test. | `0028_rollen_v2.sql` | full API suite, fresh + upgrade DB |
| **S2** Navigation | Tabs Einsätze / Berichte / Dienst / Neuigkeiten / Verwaltung by permission; personal Einstellungen via avatar; LOA into Dienst; notifications behind a bell; Verwaltung hub linking members/roles/school/stats. | — | client typecheck, web export |
| **S3** Mission V2 | Columns `accepted_at`, `arrived_at`, `completed_at`, `completed_by`, `documentation_required`, `close_reason` (+ backfill of timestamps from `mission_activity_log`). Endpoints `/arrive`, `/complete` with decision; stop writing `patient_info`/`notes`/`translations_json`/`scheduled_for` (D2 phase 1); enforce `view_all`; `reportState`; auto-archive into scheduler; missions with `documentation_required` excluded from the 12-month mission cleanup (D1). Client: live mission card. | `0029_einsatz_v2.sql` | mission tests incl. accept race, fresh + upgrade DB |
| **S4** Report backend | Record protection (D1): `incident_reports.documentation_required` (+ `_at`), monotonic; protected drafts leave the 30-day draft rule and follow the 5-year rule; audited discard of mistaken protected drafts; backfill: every existing server draft is protected. `archived_at`/`archived_by`; archive/unarchive; `reports.write` gate; list filter; V2 client moves `location` into the ciphertext (server keeps accepting it from older app versions until S8); `school_settings.report_vitals` + endpoints. Löschkonzept text updated in the same change. | `0030_bericht_v2.sql` | report + retention tests (lifecycle, tenant, access, protection) |
| **S5** Report UI | Sectioned editor, vitals series, timeline, handover, responders, progress, completion check, read-only view, addendum/correction, V1 conversion, PDF for V2. | — | client typecheck, web export, manual flow |
| **S6** Administration | Verwaltung → Mitglieder (approve/role/correct/remove/owner), Rollen (levels, advanced, duplicate/disable/delete+reassign, deliberate "Mitglieder übertragen" for legacy roles — D3/D4), Schule (export, keys, report vitals, privacy requests, overdue protected drafts), Statistik. Settings screen reduced to personal items. | — | client typecheck |
| **S7** Consolidation | Remove machine translation, activity-log screen + `/activity/me`, themes → 3, avatar, Mitteilungen tab remnants, LOA appeal UI; demo data on V2 roles. | — | full verify |
| **S8** Legacy cleanup | Stop reading global role rows and delete them; stop accepting plaintext report `location` once pre-V2 app versions are unsupported; legacy role constant; generated API client/spec; old script versions; AI-tooling leftovers; archive old audit docs. D2 phase 2 tooling (client-side legacy import + verified clearing, see `SCHULSANIAPP_V2_SIMPLIFICATION.md` §4.1). **Not** dropping data columns without a production check and owner sign-off. | `0031` only if safe | full verify, fresh + upgrade |
| **S9** Polish | Empty/loading/error states, a11y labels, terminology pass (de/en), tablet layout checks. D5: compare `landing-site/konto-loeschen.html` line by line with `POST /auth/account/delete` and the retained documentation (protected drafts, completed reports, missions with documentation); the page stays unpublished/unchanged until then. | — | full verify, web export |

## Migration safety

- Every migration is tested on (1) a fresh database (`0000`→latest) and (2) an upgrade database seeded
  at `0027` with representative V1 data (six roles, owner, global role rows, missions with patient info,
  V1 reports), then migrated. Script: `artifacts/api-server/src/__tests__/v2Upgrade.db.test.ts` style
  test plus `scripts/v2-upgrade-check.sh` for a manual run.
- Forward-only (no down migrations). Code of an older release cannot read role keys outside the old
  enum; rollback after `0028` means restoring the backup (documented in the handoff).
- Production migrations 0021/0022 were hand-applied (stabilization note) — the deploy runbook must be
  followed; this branch never touches production.

## Owner decisions (2026-10-07)

| ID | Decision | Consequence in this branch |
|---|---|---|
| D1 | The generic 30-day draft cleanup must never delete the only record of a real first-aid event. Distinguish disposable UI drafts from documentation records; once an event needs documentation, its record follows the protected retention lifecycle even while the UI still calls it a draft. "Draft" is never a way around required retention. | Design in `INCIDENT_REPORT_V2.md` §8. Mission side in S3, report side in S4. The Löschkonzept (and the AVV annex it backs) must be updated with the owner before any deploy. |
| D2 | Do not drop `missions.patient_info` / `notes` yet. Order: stop writing → migrate/backfill → verify → drop later. | S3 stops all writes and keeps legacy values read-only (`reports.see_patient_info`). Backfill design in `SCHULSANIAPP_V2_SIMPLIFICATION.md` §4.1; drop only after a production check. |
| D3 | Role migration approved: Sanitäter may raise alarms; `notifications.view_all` stays removed; legacy roles are not merged automatically. | Implemented in S1 (`0028`). |
| D4 | Leitung merges legacy roles deliberately later. | S6 roles screen ("Mitglieder übertragen und löschen"). No automatic merge anywhere. |
| D5 | Do not publish or finalize account-deletion wording that promises deletion of data that may have to be retained. | `landing-site/konto-loeschen.html` untouched. Line-by-line review with proposed wording: `D5_ACCOUNT_DELETION_REVIEW.md` (the page promises "gelöschter Nutzer" where encrypted reports keep the first aider's name). Release blocker until the owner approves new wording. |

## Test strategy

- Domain package: pure unit tests (catalog consistency, levels, templates, V1→V2 conversion, completion
  check).
- API: real-Postgres integration tests (`INTEGRATION_DATABASE_URL`), school-scoped seeding, role/
  permission matrix, cross-tenant IDOR tests for every new endpoint.
- Migration: upgrade test from a V1 fixture.
- Client: typecheck + web export build; manual smoke of the main flows in the web build.
