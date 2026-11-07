# SchulSaniApp V2 Release Readiness

Branch `feat/v2-simplification` (worktree `~/dev/personal/SchulSaniApp-v2`), assessed 2026-10-07 at the end of the
owner-decision session. Nothing pushed, merged or deployed. No production data or access was used; every statement
about production below is a requirement, not an observation.

## Owner update, 2026-10-20

The owner confirms there are no active schools and authorizes continued release work for internal testing. Legal texts remain drafts requiring approval before onboarding the first school. Communication to existing schools is currently inapplicable; this does not establish that database rows are disposable. Retention periods for frozen chat and news data are undecided, so preserve those rows. See [the durable release decisions](../ops/RELEASE_DECISIONS_2026_10_20.md). Historical assessments below remain evidence of the earlier review; their deployment recommendation must be read with this update. Migration rehearsal, backup and restore gates remain required.

## Owner update, 2026-11-06

The owner set indefinite Chat retention as a product direction and requested external data protection lawyer review. This remains a proposal, not legal approval. Preserve existing Chat data. Chat is being restored as an active feature with a user facing notice that the proposed policy is under review. See [the durable release decisions](../ops/RELEASE_DECISIONS_2026_10_20.md).

## Executive Summary

The V2 roadmap (S0–S9) and the owner decisions D1, D5 and the Sanitäter member visibility are implemented and tested.
All local gates are green (typecheck, 35 domain, 8 migration, 496 API tests, `pnpm run verify` twice, web and
backend builds, browser smoke). Two security-relevant defects were found and fixed in this pass (last owner could
delete their account and leave the school open to bootstrap takeover; removed responders kept read access).

What is left is not code: one **BLOCKER** (legal/owner sign-off of the changed retention and deletion texts before they
are published and the server is deployed) and several deployment prerequisites that need production information
(minimum app version, D2 data check, backup before the forward-only migrations).

## Build / Test Status

| Gate | Result |
|---|---|
| `pnpm run typecheck` (libs, api-server, paramedic-app, scripts) | PASS |
| Compliance self-tests, legal links, DSFA measures, identity, migration consistency, drizzle schema check, secret scan | PASS |
| Dependency audit (`check_audit`) | PASS — 4 documented build-tool advisories (decode-uri-component, node-forge, braces, sprintf-js), allowlisted until 2026-12-31 / 2027-01-31; none in production dependencies |
| Domain tests `lib/domain` | 35/35 |
| Migration tests `lib/db` (fresh 0000→0031 and upgrade from seeded V1 data, per migration 0028–0031) | 8/8 |
| API suite (real Postgres, `INTEGRATION_DATABASE_URL`) | 496/496 |
| `pnpm run verify` | PASS twice in a row (second run on the final code) |
| Backend build (`esbuild` bundle) | PASS |
| Web build (`expo export --platform web`) | PASS |
| Browser smoke (local stack, throwaway accounts) | Sanitäter: report editor shows "Aus dem Team hinzufügen" with Leitung/Sanitäter names only (no Lehrkraft, not self); selecting moves the person into Helfer; logout warns about the unsaved local report |

Fresh vs. upgrade database: no migration was added in this session. `0028`–`0031` are covered by the migration tests
on a fresh database and as an upgrade from V1 data; local DBs `schulsani_v2` and `schulsani_v2_e2e` are at `0031`.

Known flakes: `login.http.test.ts` (once, S7) and `auth.params.http.test.ts` (once, S9) did not recur in this session's
runs. The auth.params test now reports status and raw body on failure. No application change without a reproduction.

## Security Status

- Fixed: **self-deletion of the last owner** (`POST /auth/account/delete`) left the school without an approved owner.
  `reconcileAccount` then bootstraps the next new verified OIDC/Apple login as owner + Leitung. Now 409 `LAST_OWNER`
  inside the transaction, same rule as `DELETE /users/:id`. Test + mutation check.
- Fixed: new report responder ids were not checked against the tenant (integrity, no read leak since every read is
  school-filtered). New ids must now belong to the school.
- Fixed: removing all user-linked responders in the editor did not send the empty list, so the removed person kept
  read access to the report.
- Unchanged invariants: `serializeMission`/`withoutReportPlaintext` as the only exits, E2E report content, session
  rules, push SSRF guard, anti-enumeration on `/auth/params`, verify gates.

## Tenant Isolation

Every new query filters on the session's `school_id` (`responder-candidates`, responder validation, deletion
pseudonymisation of `approved_by`). Tests: school B Leitung sees only school B in the picker; a school B id is rejected
as responder in school A; mutation of either filter fails a test. Existing cross-tenant IDOR tests from S1–S6 pass.

## Role System

Unchanged since S8 (tenant-only roles, templates, owner flag, lockout guard). The owner invariant now also holds for
self-service deletion. Custom roles: picker candidates are computed from permissions (`missions.respond` or
`reports.write`, or owner), not role names.

## Mission V2

Unchanged; tests green. D2: no code path writes `missions.patient_info`, `notes` or `translations_json` (create
accepts and drops `patientInfo`/`scheduledFor`, complete drops `notes`; covered by `missions.http.test.ts` and
`missions.v2.http.test.ts`). Legacy values are only returned with `reports.see_patient_info`.

## Incident Report V2

Responder picker added (see Member Visibility). Missing labels for the measures "monitoring" and "emergency_call" fixed
(were shown as raw keys in editor and PDF).

## Retention / D1

- Server (unchanged, verified): retention job treats a report as documentation when it is submitted, flagged
  `documentation_required`, or linked to a mission with that flag; only other drafts fall under 30 days. Missions with
  "Erste Hilfe geleistet" follow the 5-year rule.
- New: device-local drafts (removed on sign-out by design, because the key material goes too) now trigger a warning in
  the logout confirmation.
- Documents updated: `docs/datenschutz/Löschkonzept.md` (new §1a, legal-review list in §5), Anlage 1 and 3 (previously
  said "90 Tage"), DSFA, VVT.

## Account Deletion / D5

`landing-site/konto-loeschen.html` and `datenschutz.html` §7 now match the implementation (names inside encrypted
reports stay; unfinished first-aid reports kept 5 years; change-log entry with name for 12 months; last owner must
transfer first; backups 30 days). Not published. Details and open legal points: `D5_ACCOUNT_DELETION_REVIEW.md`.

## Member Visibility

`GET /api/incident-reports/responder-candidates`, `requirePermission("reports.write")`, returns `[{ id, name }]` of
approved members of the caller's school who hold `missions.respond` or `reports.write` (or are owner). No e-mail,
username, role, permissions, owner flag or account metadata. `/users` still requires `users.read_all`.

| Persona | Result (tested) |
|---|---|
| Leitung | 200, reduced list |
| Sanitäter | 200, same reduced list |
| Lehrkraft (no `reports.write`) | 403 |
| Other school | only its own members; foreign ids rejected as responders |

## Minimum Supported Version

**Not decidable from the repository. Compatibility paths are kept.**

Evidence:
- `app.json`/`package.json` say `2.1.0` (iOS build 4, Android versionCode 1) on this branch, the same version string as
  the tag `v2.1.0` (2026-08-01). The V2 client has not been given its own version yet.
- The force-update gate (`GET /app/status` → `minVersion`, `hooks/useAppGate.ts`) was added on 2026-08-22 (`b3868ea`),
  after the `v2.1.0` tag. Builds from the tag ignore `minVersion`; later 2.1.0 builds honour it. The gate compares
  marketing versions only, so `2.1.0` builds with and without the gate cannot be told apart.
- Pre-V2 clients (`f2bf4c5`) call `GET /activity/my`, `POST /loa/:id/appeal`, send report `location` in plaintext and
  read `translations_json`; the V2 client does none of these.
- The web app is served by the same server and is always current after a deploy.

Candidate cutoff: **the first V2 store release** (a version greater than 2.1.0, set with `pnpm release`), enforced with
`APP_MIN_VERSION_IOS`/`APP_MIN_VERSION_ANDROID` once that build is live in both stores.

Information needed before the cutoff can be enforced and the paths removed:
1. App Store Connect / Play Console: which versions and builds are installed and active (especially builds without the
   gate: 2.0.x and 2.1.0 builds before 2026-08-22).
2. Whether any school uses MDM/managed installs that delay updates.
3. Production request logs for `/activity/my`, `/loa/*/appeal` and report writes with a plaintext `location` (shows
   whether old clients are still active).

After approval: remove plaintext `location` acceptance, `GET /activity/my`, `POST /loa/:id/appeal`; then (separate
migration, production data check first) `translations_json`. `isLegacy` is not client compatibility: it goes once
Leitung has merged the legacy roles (D4).

## Legacy Compatibility

S8 leftovers reviewed; nothing removed in this session because each item is still used by supported pre-V2 clients or
holds production data (see above). Global role rows were already removed in `0031`.

## Production Checks Still Required

1. **D2** (before any drop of `missions.patient_info`/`notes`): per school
   `SELECT school_id, count(*) FROM missions WHERE patient_info IS NOT NULL OR notes IS NOT NULL GROUP BY 1;`
   then the client-side import into encrypted reports (`SCHULSANIAPP_V2_SIMPLIFICATION.md` §4.1), verification that
   every row is represented, and only then a drop migration with owner sign-off.
2. Backup and a tested restore immediately before running `0028`–`0031` (forward-only; rollback = restore).
3. After `0030`: every existing server draft is protected. Leitung reviews them (Verwaltung → Berichte → offene
   Dokumentation) and discards mistakes with a reason.
4. Installed app versions (Minimum Supported Version above).
5. Löschkonzept §5 "Betrieb": end-to-end check of account deletion + retention job + restore on the target server.

## Blockers

| # | Item |
|---|---|
| BLOCKER-1 | Owner/legal sign-off of the D1 retention change (Löschkonzept = AVV annex, Anlage 1/3, DSFA, VVT) and of the rewritten `konto-loeschen.html` / `datenschutz.html` §7, and communication to the schools, **before** the V2 server is deployed to production or the pages are published. The code already implements the new rule, so deploying without it contradicts the current contract text. |

## High-Priority Follow-ups

| # | Item |
|---|---|
| HIGH-1 | ~~Hosting location contradiction~~ **Resolved 2026-10-07:** owner confirmed Vienna (Rechenzentrum Wien). All Frankfurt mentions (privacy page §9, `public/llms.txt`, demo notes) changed; AVV specification §3 filled in. |
| HIGH-2 | Give the V2 client its own version (`pnpm release`) before any store build; it still says 2.1.0. Add `APP_MIN_VERSION_*` to the deploy runbook. |
| HIGH-3 | Production backup + restore test before `0028`–`0031` (forward-only). |
| HIGH-4 | Legal points in `Löschkonzept.md` §5: "konfigurierbar je Schule / vor Löschung Export" wording vs. implementation; whether 5 years suffices under state school law. |

## Medium / Low Follow-ups

| Severity | Item |
|---|---|
| MEDIUM | Admin removal `DELETE /users/:id` deletes the row but does not pseudonymise references or delete the person's DEK wraps the way self-deletion does (ids become dangling). |
| MEDIUM | Compatibility paths (plaintext `location`, `/activity/my`, LOA appeal, `translations_json`) stay until the minimum version is enforced. |
| MEDIUM | E-mail deletion path ("innerhalb von 30 Tagen") has no documented internal procedure that applies owner transfer and D1. |
| MEDIUM | Carried over from stabilization: key lifecycle item M4, CHANGELOG for the release. |
| LOW | Two non-reproducible integration-test flakes (shared test DB suspected); diagnosable now. |
| LOW | Last-owner check is not race-proof if two owners delete themselves at the same moment (same as the existing admin path). |
| LOW | A user can still dismiss the logout warning and lose an unsaved local report; the linked mission stays marked "Bericht fehlt". |
| LOW | Tablet two-column report editor not built; picker has no search (fine at school size). |
| INFO | No migrations added. Throwaway accounts `v2-smoke-sani`/`v2-smoke-lehrer` exist only in the local DB `schulsani_v2_e2e`. |

## Release Recommendation

**READY FOR PR**

The branch is complete, consistent and green on every local gate, and the owner decisions are implemented; it can be
reviewed and merged. It is **not** ready for a production deploy until BLOCKER-1 is signed off and the production
checks above (backup, installed versions, D2 data) have been done; staging can follow the PR.
