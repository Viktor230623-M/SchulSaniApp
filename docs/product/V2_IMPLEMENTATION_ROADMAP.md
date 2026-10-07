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
| **S3** Mission V2 | Columns `accepted_at`, `arrived_at`, `completed_at`, `documentation_required`, `close_reason`. Endpoints `/arrive`, `/complete` with decision; stop writing `patient_info`/`notes`/`translations_json`; enforce `view_all`; `reportState`; auto-archive into scheduler. Client: live mission card. | `0029_einsatz_v2.sql` | mission tests incl. accept race |
| **S4** Report backend | `archived_at`/`archived_by`; archive/unarchive; `reports.write` gate; list filter; stop accepting plaintext `location`; `school_settings.report_vitals` + endpoints. | `0030_bericht_v2.sql` | report tests (lifecycle, tenant, access) |
| **S5** Report UI | Sectioned editor, vitals series, timeline, handover, responders, progress, completion check, read-only view, addendum/correction, V1 conversion, PDF for V2. | — | client typecheck, web export, manual flow |
| **S6** Administration | Verwaltung → Mitglieder (approve/role/correct/remove/owner), Rollen (levels, advanced, duplicate/disable/delete+reassign), Schule (export, keys, report vitals, privacy requests), Statistik. Settings screen reduced to personal items. | — | client typecheck |
| **S7** Consolidation | Remove machine translation, activity-log screen + `/activity/me`, themes → 3, avatar, Mitteilungen tab remnants, LOA appeal UI; demo data on V2 roles. | — | full verify |
| **S8** Legacy cleanup | Stop reading global role rows and delete them; legacy role constant; generated API client/spec; old script versions; AI-tooling leftovers; archive old audit docs. **Not** dropping data columns without owner sign-off. | `0031` only if safe | full verify, fresh + upgrade |
| **S9** Polish | Empty/loading/error states, a11y labels, terminology pass (de/en), tablet layout checks. | — | full verify, web export |

## Migration safety

- Every migration is tested on (1) a fresh database (`0000`→latest) and (2) an upgrade database seeded
  at `0027` with representative V1 data (six roles, owner, global role rows, missions with patient info,
  V1 reports), then migrated. Script: `artifacts/api-server/src/__tests__/v2Upgrade.db.test.ts` style
  test plus `scripts/v2-upgrade-check.sh` for a manual run.
- Forward-only (no down migrations). Code of an older release cannot read role keys outside the old
  enum; rollback after `0028` means restoring the backup (documented in the handoff).
- Production migrations 0021/0022 were hand-applied (stabilization note) — the deploy runbook must be
  followed; this branch never touches production.

## Open decisions (owner)

| ID | Decision | Default taken in this branch |
|---|---|---|
| D1 | Draft reports are deleted 30 days after the last change (Löschkonzept/AVV). A draft about a real first-aid event may be its only record. Keep mission-linked drafts until completed? | **Unchanged** (contractual). V2 shows overdue drafts to Leitung. |
| D2 | Drop `missions.patient_info` / `notes` columns after confirming production values have expired or were moved. | Columns kept; no new writes. |
| D3 | Confirm role deltas in `ROLE_SYSTEM_V2.md` §9 (Sanitäter gains `missions.create`; legacy roles stay until merged). | Implemented as documented. |
| D4 | Merge legacy roles automatically into Leitung/Lehrkraft? | No (would change permissions). Assisted merge in the roles screen. |
| D5 | From stabilization: wording of `landing-site/konto-loeschen.html`. | Unchanged. |

## Test strategy

- Domain package: pure unit tests (catalog consistency, levels, templates, V1→V2 conversion, completion
  check).
- API: real-Postgres integration tests (`INTEGRATION_DATABASE_URL`), school-scoped seeding, role/
  permission matrix, cross-tenant IDOR tests for every new endpoint.
- Migration: upgrade test from a V1 fixture.
- Client: typecheck + web export build; manual smoke of the main flows in the web build.
