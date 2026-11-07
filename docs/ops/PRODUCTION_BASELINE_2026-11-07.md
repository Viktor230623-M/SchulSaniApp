# Production baseline and 0036 release runbook

Status: 0036 scratch rehearsal, production migration, and main backend/web release completed on 2026-11-07. This document supersedes the execution steps in [V2_MIGRATION_RECONCILIATION.md](V2_MIGRATION_RECONCILIATION.md) for the current production database. It does not authorize deleting or changing chat/news data.

## Observed production baseline

The production database was reconciled through `0035_secure_chat_e2ee` before this release:

| Evidence | Observed state |
|---|---|
| Migration history | 39 rows: main `0000` to `0026`, the three historical branch migrations, main `0027` to `0035` |
| V2 schema | Present, including `incident_addenda` and `users.is_owner` |
| Migration `0035` | The recorded hash matches the current `0035_secure_chat_e2ee.sql` file |
| Migration `0036` | Absent from history and schema; it is the next migration in the current checkout |
| 0035 history timestamp | Row 39 has `created_at = 1792875536521`; the current journal says `1793563200000` |
| Session count at preflight | 0 |

The 0035 migration SQL is not idempotent. It contains a plain `CREATE TABLE`, `ALTER TABLE ... ADD COLUMN`, and plain `CREATE INDEX` statements. Since the recorded 0035 timestamp is earlier than its current journal `when`, do not run `drizzle-kit migrate`; it may select 0035 as pending even though the database already has its hash and schema. Do not rewrite the old history row during this release without a separately reviewed repair plan.

The exact production history mapping, production schema state, row counts, and hash values were read on the host only. No production data or logs were copied to the workstation.

## 0036 production release result

The documented encrypted backup and restore test passed immediately before release. A fresh custom format dump was retained on the host with mode `600`. The read only production preflight passed: migration history was at the recorded 39 row baseline, exact 0035 hash and known timestamp anomaly matched, V2 and 0035 objects were present, 0036 objects were absent, orphan role accounts were 0, application sessions were 0, and aggregate survivor counts matched the scratch baseline.

Only `0036_account_groups_crypto_secret.sql` was applied to the main database in one transaction, with its reviewed SHA256 hash and journal timestamp `1794025278821` recorded in the same transaction. Post apply verification passed: history reached 40 rows with the expected newest hash and timestamp, expected 0036 schema objects were present, `account_group_audit` had 0 rows, and aggregate survivor counts were unchanged. The 0035 history row was not rewritten. The review database and review service were not changed.

The reviewed main backend and web artifacts were deployed after backing up the previous artifacts. The API health, `/api/auth/providers`, and `/api/auth/schools` endpoints returned HTTP 200; the web root returned HTTP 200 and its served index hash matched the local export. Main PM2 process `sani-backend` remained online with restart count 3 and 0 unstable restarts across a 30 second stability interval. The separate review service remained active. The single school discovery fallback entry is instance configuration behavior when multi tenant mode is off; it does not represent a database school row (the database aggregate remains 0 total and 0 active schools).

The separate review API is managed by `schulsani-review.service`, not PM2. Its launcher loads `/opt/schulsani-review/current/backend/index.cjs`; production PM2 loads `/opt/schulsani/artifacts/api-server/dist/index.cjs`. The review database `schulsani_review_v3` has 34 history rows through 0033, 0035 and 0036 schema objects absent, 0 sessions, 8 users, 0 incident reports, 2 missions, 0 news rows, and 2 loa rows. The main release below does not replace its bundle or modify its database. Updating review requires a separate current bundle and schema rehearsal.

## 0036 host rehearsal evidence

The source `0036_account_groups_crypto_secret.sql` hash is `05eb6b2542749950401f8864e4c306e6fe76f52b31abfcbf394df6d5cc47c67e`; the journal `when` is `1794025278821`.

A custom format dump of the observed production database was created on the host with mode `600`, restored into a unique scratch database, and dropped after verification. Migration 0036 was applied only to that scratch copy in one transaction. Verification passed:

* Migration history reached 40 rows with newest `created_at = 1794025278821` and the expected 0036 hash.
* The 0036 table, columns, and enum value were present; the new audit table contained 0 rows.
* Aggregate survivor counts matched the scratch baseline: users 3, incident reports 1, missions 3, news 0, loa 0, chat/news tables 0, chat notifications 0, and legacy mission fields 2.
* The old 0035 timestamp remains incorrect on the copy. The correctly timestamped 0036 row becomes newest and is later than 0035's journal `when`.
* The scratch database was dropped. The mode `600` host dump is retained until the release is accepted. Logs remain mode `600` on the host.

## Production release procedure

The migration and app release steps below record the procedure followed on 2026-11-07. For a future release, refresh the backup, preflight, hashes, and artifact evidence before repeating any operation. If any predicate differs, stop before applying a migration.

1. Reconfirm the owner's no active schools condition for this internal release. Legal approval remains required before school onboarding. Preserve existing chat/news rows; the indefinite retention direction is still pending external legal review.
2. Confirm `dig +short schulsaniapp.com` still matches `ssh -G netcup | awk '/^hostname /{print $2}'`. The observed main API is PM2 `sani-backend`; the review API is the separate systemd unit `schulsani-review.service`. Verify both mappings before changing the main API.
3. Stop writes using the verified main production backend process. Leave the separate review API running. Confirm the main production database has no application sessions.
4. Run the documented encrypted backup script, then run its restore test. Keep the prior backup. Create a fresh custom format dump with `pg_dump -Fc --no-owner --no-privileges`, mode `600`, and verify that `pg_restore -l` shows nonzero table data entries. Keep the dump outside the 30 day rotation until the release is accepted.
5. Run a current state preflight inside a read only transaction. Require 39 rows, the 0035 hash, the known 0035 timestamp anomaly, V2 and 0035 schema present, 0036 schema absent, zero orphan role accounts, zero application sessions, and aggregate survivor counts equal to the recorded baseline. The old preflight that expects 30 rows is not valid for this state.
6. Apply only `0036_account_groups_crypto_secret.sql` in one transaction. Compute its SHA256 from the staged reviewed file and insert that hash with journal `created_at = 1794025278821` in the same transaction. Do not run the old reconciliation `apply.sh`, do not run the generic Drizzle migrator, and do not edit the 0035 history row in this release.
7. Verify 40 history rows, newest `created_at = 1794025278821`, the 0036 hash, the expected 0036 schema, and unchanged aggregate survivor counts. If apply or verification fails, stop and keep the backend stopped until the state is understood. The migration is forward only; restore is an incident decision because it discards writes after the dump.
8. Deploy the reviewed main backend and web artifacts using the `schulsaniapp-deploy` skill. Back up replaced artifacts first. Leave `/opt/schulsani-review` and `schulsani_review_v3` untouched. Do not publish legal pages or change minimum client policy as part of this procedure.
9. Verify API health, provider discovery, school discovery, PM2 or systemd state, and migration history. Recheck process restart counts after a short interval. Keep the old bundle backup and database dump until acceptance.
10. Trigger internal TestFlight only after server verification, as separately authorized. No TestFlight build or submission was part of this release.

## Stop conditions

Stop if the database is not at the observed 0035 baseline, if the 0035 hash differs, if V2 or 0035 objects are missing, if 0036 objects already exist, if orphan accounts or application sessions are present, if survivor counts change, if the encrypted restore test fails, or if the actual service manager or database mapping is ambiguous.

Never run `drizzle-kit migrate` against production while the 0035 timestamp anomaly exists. Do not apply the historical V2 reconciliation transaction to this already reconciled database. The backup script is installed and hash matched, but the documented systemd timer unit was absent during the rehearsal; restoring its schedule is separate operations work.
