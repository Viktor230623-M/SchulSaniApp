# SchulSaniApp security, UI and release audit

Audit date: 2026-10-22. Reviewed branch: `codex/security-ui-release-audit`, based on `development@911c6a4`.
No production systems or patient record values were accessed during the 2026-10-23 continuation. The preexisting `docs/ops/NETCUP_PRODUCTION_DISCOVERY.md` is a historical production discovery note; its claims were not rechecked during this continuation.

## Baseline

The pasted prompt described build 10 and asked whether design work was merged. The actual local state is newer:

- `main` is `db0872c`, synchronized with `origin/main`.
- `development` is four commits ahead of `main`: build 10 record, iOS design cohesion, native header and PDF follow up, and build 11 distribution record. The design cohesion commit is not in `main`.
- The current working branch is local and unpushed. Two pre-existing untracked files, `docs/PROJECT_HEALTH_CHECK.md` and `docs/ops/NETCUP_PRODUCTION_DISCOVERY.md`, were preserved.
- Build 11 is the latest documented TestFlight build. This audit did not query App Store Connect, so its current processing or tester availability is not independently confirmed here.
- Stack details in `README.md` and `docs/AGENT_HANDOFF.md` show an Expo / React Native client, Express TypeScript API, PostgreSQL with Drizzle, tenant scoped roles, session bound tokens, and client side encryption for incident reports. The Python backend in the supplied prompt is not part of the current documented stack.

## Security findings

### S1 — MEDIUM — Existing DEK wraps can be overwritten by an ordinary grant

**Status:** Fixed and independently reviewed; final continuation checks are recorded below.

`artifacts/api-server/src/routes/crypto.ts` accepted `recover` but used it only to select the audit event label. Both ordinary grants and recoveries called `upsertDekWrap`. `artifacts/api-server/src/lib/userCrypto.ts` used `ON CONFLICT DO UPDATE` for the `(school_id, user_id, dek_version)` key. A caller with the grant permission could replace an existing ciphertext with an invalid wrap, denying that user access to the DEK and encrypted reports. The impact was limited to the affected recipient and could be repaired by an owner recovery. The server cannot validate the wrapped ciphertext itself.

The normal grant correction uses an atomic insert only, returning 409 on conflict and preserving the existing wrap. Recovery is now restricted server side to the authenticated school owner; the client only renders the Recovery control for that owner and keeps ordinary Grant available to authorized staff. Route tests cover conflict, fresh grant, non-owner denial and owner recovery. PostgreSQL integration tests prove that normal conflict preserves the stored ciphertext and grantor, does not create an audit row, and that owner recovery persists the replacement and audit record.

### S2 — HIGH privacy impact, legacy data — Legacy mission fields remain plaintext at rest

**Status:** Partially mitigated; production data state not assessed.

New writes to `missions.patient_info` and `missions.notes` are stopped by the V2 mission routes. `serializeMission` restricts legacy values to `reports.see_patient_info`. Existing values remain plaintext until the documented per tenant read only production count, client side backfill, verification, and later drop migration are completed. The server must not run that query or a migration until the production access and approval gates are met. Evidence and sequence: `docs/product/V2_RELEASE_READINESS.md` and `docs/product/SCHULSANIAPP_V2_SIMPLIFICATION.md`.

### S3 — MEDIUM — DEK revocation and rotation lifecycle remains manual

**Status:** Open hardening item.

The current architecture shares a school DEK across permitted users. Removing a user or changing permissions does not automatically rotate the DEK and rewrap it for remaining authorized users. Existing copies cannot be revoked by changing a server row alone. The owner must decide whether automatic rotation is required and define safe operational recovery. The grant overwrite issue is separately fixed by S1.

### S4 — MEDIUM — Remaining privacy and compatibility follow ups

**Status:** Open, documented.

`docs/AGENT_HANDOFF.md` and `docs/product/V2_RELEASE_READINESS.md` list remaining work including account removal pseudonymisation, compatibility paths carrying legacy plaintext, production installed version inventory, and privacy / deletion process review. These require production evidence or owner decisions, not speculative changes during this local pass.

### Tenant isolation and authorization

**Status:** Partially verified.

The architecture binds tenant scope to authenticated session state and filters tenant owned queries. Integration suites include cross tenant cases. PostgreSQL RLS is documented as an inert rollout plan, not an active control. This audit did not perform a complete route by route adversarial authorization review. The OWASP multi tenant guidance calls for verified tenant context and enforced tenant scope at every access boundary; see the linked reference below.

### Authentication, roles, API, supply chain and secrets

**Status:** Partially verified.

Prior repository work documents and tests revocable sessions, CSRF origin checks, role permission subset enforcement, anti enumeration, input validation, security headers, SSRF controls, and dependency audit exceptions. The current verification run passed typecheck and all pre API verification gates. The first API integration run used a stale local database schema and failed; no green claim is made for that run. A clean rerun uses a newly created local audit database.

## UI and accessibility

### Implemented on development, not merged to main

The design cohesion change on `development` moves native tab titles into the native header row, aligns actions to the right, applies a shared themed header surface, and introduces `FilterButton` for consistent filter controls. News and Reports use the shared filter pattern. The Missions header cleanup removes redundant visual clutter. These are in the four commit difference from `main`.

The repository's `docs/product/UI_OVERHAUL.md` records native screenshots for header alignment in light and dark themes, and a simulator build on one iPhone 18 Pro Max / iOS 27.0. I visually inspected those saved light and dark screenshots. Header title and action alignment is coherent in both. The light Missions screenshot also shows a green circular `5` detached below the header. I found no matching mission count or tab badge implementation in the current source. This remains an unexplained visual finding until reproduced or tied to its source; the screenshots are from October 20, not fresh captures from this turn. Build 11 is documented as internal distribution, but this audit did not independently inspect TestFlight or the running signed build.

### Accessibility baseline findings

At the initial audit baseline, full Dynamic Type coverage, VoiceOver navigation, a native accessibility scan, moderator segment semantics, iPad, and Android were unverified. The UI overhaul report also recorded emergency confirmation text contrast of 3.76:1 and missing explicit selected semantics on absence segments. The contrast and selected state findings have since been fixed and covered by source and token regression checks, as recorded in the continuation below. Full Dynamic Type, VoiceOver, native rendering, Reduce Transparency, iPad, and Android verification remain open. Apple's accessibility guidance covers Dynamic Type and Reduce Motion; the source is linked below.

## Verification performed

- `pnpm run typecheck`: passed for shared libraries, API, app, and scripts.
- `git diff --check`: passed after the final source changes.
- `INTEGRATION_DATABASE_URL=.../schulsani_v2 pnpm run verify`: failed in API integration tests because that older local database lacks current `school_exports.report_ids` and chat tables and contains leftover synthetic fixture rows. The database was left untouched.
- A fresh local database `schulsani_audit_20261022` was created and migrated. `INTEGRATION_DATABASE_URL=.../schulsani_audit_20261022 pnpm run verify`: passed, including 35 domain tests, 8 migration tests, and 548 API tests.
- Dedicated DEK checks: 10 unit and mocked route tests plus 3 real PostgreSQL endpoint tests passed. The API integration suite includes the persisted conflict and recovery assertions.
- The two isolated local audit databases were removed after verification. The older `schulsani_v2` database used in the initial failed attempt was not modified.
- No production operations were run. No commit, push, merge, deployment, or release was performed.

## Release assessment

| Area | Status | Evidence / limitation |
|---|---|---|
| Security | Partially Verified | DEK overwrite is prevented for ordinary grants; recovery is owner only and tested. Legacy mission fields need production backfill and deletion; broad route by route adversarial review was not completed in this pass. |
| Privacy engineering | Partially Verified | Client side report encryption and retention controls are documented; legacy data count and legal review remain open. |
| UI consistency | Partially Verified | Development changes exist and prior simulator screenshots are documented; no fresh visual pass in this audit. |
| Accessibility | Blocked | Dynamic Type, VoiceOver, automated scan, and listed contrast / selected state issues remain. |
| Reliability | Verified locally | Full verification passed on a freshly migrated local audit database. Production runtime and delivery integrations were not assessed. |
| Testing confidence | Verified locally | 35 domain, 8 migration, and 548 API tests passed, including three real PostgreSQL DEK grant cases. |
| Production readiness | Blocked | Do not onboard schools or deploy pending legal approval, production data checks, backup and restore rehearsal, version inventory, and verified release gates. |

**Recommendation: NO-GO for production deployment or school onboarding.** Internal development may continue. The documented open items are deployment blockers, not evidence that the current local test branch is unsafe to review.

The unexplained detached `5` in the saved Missions screenshot also needs a fresh native reproduction before UI acceptance.

## References

- [OWASP MASVS](https://mas.owasp.org/MASVS/)
- [OWASP Multi Tenant Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html)
- [Apple Human Interface Guidelines: Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility/)
- [Expo SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/)


## Continuation results, 2026-10-23

This continuation is on the same base revision as `development` (`911c6a4`). The `development` branch is checked out in a separate clean worktree, so this checkout remains on `codex/security-ui-release-audit` while changes are reviewed. After review, the audit commit will be fast forwarded into the clean `development` worktree. No merge to `main`, push, deployment, or distribution is part of this work.

The simulator available during this pass was at the school sign in screen. No authenticated test account or synthetic data session was available there. No live student or patient values were queried or changed during this continuation. Production backup files, database contents, secrets, and App Store Connect were not opened.

### Fixed and verified

- **DEK replacement authorization:** ordinary grant now uses an atomic insert on `(school_id, user_id, dek_version)`. A conflict returns 409 without replacing ciphertext or grantor and without writing an audit row. Owner recovery requires the authenticated, database backed owner flag. The wrap mutation and its metadata audit event share a transaction. Server middleware still validates the live account and session; target lookup remains tenant scoped. Recovery is hidden from non owners in the app.
- **DEK regression coverage:** helper and mocked route cases pass. PostgreSQL tests cover conflict preservation, owner only recovery, audit persistence, two simultaneous grants yielding exactly one success and one conflict, cross tenant target rejection, and rejection after session revocation. The integration cases use namespaced synthetic records and clean them up.
- **Absences header and controls:** the native Absences back button now has an empty previous screen title, preserving the arrow and avoiding the clipped `Duty Status` label. A regression check guards that navigator option. The moderation segments announce tab role and selection and have a 44 point minimum height.
- **News and Reports selected filters:** selected filters now use the theme's accessible action fill and foreground tokens instead of white on the low contrast brand green. Theme token contrast checks cover both themes; the component regression check ensures the tokens remain wired. The emergency call button now uses a dark text foreground with a measured 4.71:1 ratio against its red fill.
- **Repository verification:** `pnpm run verify` passed against a newly created, fully migrated, isolated local PostgreSQL database: 35 domain tests, 8 migration tests, and 548 API tests. After adding three PostgreSQL DEK cases, the focused crypto run passed 16 tests across three files. The native app TypeScript check passed. The final full verification was rerun after the last test assertion edit and passed: 35 domain tests, 8 migration tests, and 551 API tests. The API suite included all six PostgreSQL DEK grant cases.
- **Synthetic restore rehearsal:** a custom format PostgreSQL dump containing only synthetic probe rows was restored into a second isolated database; row count and digest matched. Separately, the migrated synthetic audit database was dumped and restored; the restored schema contained 40 public tables, and the API started against it and returned `{"status":"ok"}` from `/api/healthz`. All scratch databases and temporary dumps were removed. No legacy production data or production backup was involved. This did not validate decryption of a real encrypted report or an offsite recovery path.

### Fixed but not independently verified

- The Absences header correction and filter palette changes have source level regression checks and TypeScript verification, but were not rendered in an authenticated native session. The simulator was logged out. Native title behavior, VoiceOver output, Dynamic Type, Reduce Transparency, touch interaction, and the full News, Reports, spacing, and dark mode flows still need an authenticated device pass.
- Existing app crypto recovery UI behavior was not visually exercised. The server authorization and database assertions were verified.

### Still open

- The green `5` seen under the Missions header was not reproduced. Current Missions source has no corresponding count or badge path, and the only running simulator was logged out. Root cause and regression coverage therefore remain open.
- The historical production discovery note is not new evidence from this continuation. We did not recheck its prior statements. Production backup decryption and restoration, offsite copy, point in time recovery, and application plus configuration recovery remain unverified. The repository restore test script is unsuitable for this authorized synthetic only rehearsal because it compares against the live source database.
- Legacy `missions.patient_info` and `missions.notes` remain schema fields and compatibility response fields. V2 create and completion routes do not persist new values from old clients; serialization still returns existing values only to `reports.see_patient_info`. Migration 0029 explicitly preserves existing values. The documented client side encrypted import, verification from an appropriately sanitized copy, and later column drop have not been run. No production preflight query, backfill, or destructive migration was run. Dropping the columns remains a separate, forward only change requiring verified zero counts and owner approval.
- Full accessibility verification is incomplete. The current simulator could not perform an authenticated VoiceOver flow or inspect populated screens. Dynamic Type and Reduce Transparency behavior were not verified. Automated palette checks are not a substitute for native contrast and screen reader inspection.
- **App Store Connect build 11:** `app.json` still sets iOS build number `11`, but no App Store Connect credentials were configured in the current environment. Build existence, processing state, tester availability, and Git commit association could not be independently confirmed. Installed client inventory and a justified minimum supported version remain unknown. No new release candidate was prepared.
- No route wide production security or availability review, key rotation, or end to end restore of synthetic encrypted report data was completed. The unique constraint protects concurrent normal grants; the current schema does not declare a foreign key from a wrap to its tenant membership, so a concurrent tenant move between lookup and insert remains a preexisting data model limitation.

### Requires external or legal approval

- Owner and legal approval of retention and deletion wording, school communication, and any release of the changed contractual text.
- Approval for a sanitized production backup restore or production counts needed to establish the remaining legacy data inventory. No such access was requested or performed here.
- Owner approval of the DEK rotation and revocation policy, and any production migration or rollout.

## Verified state and recommendation

| Area | Current assessment | Evidence or remaining limit |
|---|---|---|
| DEK grant security | Fixed and verified locally | Authenticated owner recovery, atomic grant conflict behavior, transaction audit, tenant and revoked session regression cases. |
| Absences UI | Code fix verified; device behavior open | Back label, selected semantics, and 44 point targets have source regression checks. No authenticated render. |
| Missions green `5` | Open | Not reproduced in this session; no source path found. |
| Patient data | Protected by current code paths; legacy values remain | Synthetic migration preservation tests pass. Production inventory and encrypted backfill remain gated. |
| Disaster recovery | Partial synthetic rehearsal | Local PostgreSQL restore and API health check pass. Production and offsite restore remain unknown. |
| TestFlight 11 | Unverified | Build number is configured locally; App Store Connect was unavailable. |
| Production release | **NO GO** | Legal approval, legacy data plan, production restore proof, installed client inventory, and native accessibility verification remain outstanding. |

**Recommendation: NO GO for production deployment, school onboarding, or TestFlight distribution.** The reviewed local fixes are suitable to commit on `development` after the final verification rerun and independent diff review. This recommendation does not treat green automated tests as production readiness.

## Continuation on 2026-10-23

Three independent audits covered the API, mobile client and cryptography, plus database and release operations. The confirmed findings and changes in this continuation are:

* Export confirmation now needs a short lived signed receipt returned with the fetched encrypted bundle. A direct confirmation without a receipt is rejected, and the regression test proves the reports remain present.
* The unauthenticated auth parameters response now contains only the login salt. It no longer reveals whether an account has an encryption key. Authenticated key lookup remains unchanged.
* Explicit logout unregisters the current push token before revoking the session. Failed unregister attempts keep the local token for a later retry. An expired session now clears its bearer token, cached DEKs and in memory crypto keys.
* The installer assistant now listens only on loopback and instructs the operator to use an SSH tunnel, so the setup token and submitted provider credentials do not travel over the LAN in cleartext.
* Two historical production backup files were found with mode 0644 and restricted to mode 0600. A fresh on host backup was restored to a temporary database. Its schema and counts for users, missions, reports, exports and device tokens matched production; the temporary database was removed.
* Production is at migration 0033 with 37 history rows. Both device token duplicate preflight counts were zero. Migration 0034 remains pending. The review service database role could not read its migration history, so that service was left unchanged.

Verification on the isolated local PostgreSQL database passed `pnpm run verify`: 37 domain tests, 9 migration tests and 563 API tests, with type checks, secret scan, migration consistency and the documented dependency audit also passing. The installer contract smoke check passed. Production health and school discovery endpoints returned healthy responses. The Xcode signing identity and App Store Connect key were unavailable in this environment, so a TestFlight upload has not been made.

The documented build tool advisories remain: `node-forge` has no published fixed version, and `decode-uri-component` has a fix only in its ESM release, which is incompatible with the current CommonJS consumer. These are build and deep link parsing dependency paths, not API server runtime dependencies. Reassess them when upstream publishes compatible releases.

The earlier release blockers remain: the legacy plaintext patient field inventory and backfill, retention and deletion policy approval, supported client inventory and native accessibility checks require additional evidence or an owner decision. A clean automated run does not clear those items.

## Production deployment on 2026-10-24

Commit `7121962` was pushed to `codex/security-ui-release-audit` and deployed to the production API and web frontend. Production migration 0034 was applied in a transaction after both duplicate push token preflight counts returned zero. The migration history now has 38 rows with newest `created_at` `1792797337348`. A fresh backup is retained at `/var/backups/schulsani/pre-release-7121962.dump` with mode 0600.

Production health, school discovery, provider authentication, and the web home page returned successful responses. The `sani-backend` PM2 process remained online with restart count 1 at the stability check. The review service on port 3003 was left unchanged because its migration history is still unverified.

The full local verification passed with 37 domain tests, 9 migration tests, and 563 API tests. The iOS simulator build also succeeded. A TestFlight upload was not possible: the machine has no valid Apple signing identity, the configured App Store Connect API key file is absent, and EAS is not logged in.

Build 13 contains the export receipt client change, but it was not distributed. Older native clients do not send the receipt, so their export confirmation request will receive 409 and leave the server report intact. The chat API remains unported from the archived `ui/apple-grade` source; clients that still call those routes receive 404. These compatibility gaps need a supported client decision before claiming mobile testing readiness.

The production deploy does not clear the earlier open items for legacy patient data inventory and encrypted backfill, retention policy approval, native accessibility review, disaster recovery evidence, or authenticated device testing.
