# V2 Migration Reconciliation for Production

Status as of 2026-10-24: production has 39 migration rows, newest `created_at` `1792875536521` (0035). Migrations 0034 and 0035 are applied. Migration 0035 was first applied to an isolated restore of the fresh production backup, then to production in a transaction. Counts after both applications show one chat group, two chat messages with both legacy plaintext values preserved, and two of three missions with nonempty legacy patient information. The 2026-10-23 statement below that 0034 was pending is historical. The review database remains unverified and was not changed.

The production migration procedure below describes the earlier V2 reconciliation window. Do not repeat it against the current production database. The current chat backfill and release state is recorded in [`CHAT_LEGACY_BACKFILL.md`](CHAT_LEGACY_BACKFILL.md).

The same 2026-10-23 check found zero duplicate device token groups and zero groups registered to multiple users. The separate review service uses database role `sani_review_app`, which could not read `drizzle.__drizzle_migrations`; its current migration state is unknown. See the current 0034 deployment steps below before changing either database.

All SQL and scripts live in [`ops/migrations/v2-reconcile/`](../../ops/migrations/v2-reconcile/). The files are the source of truth; this document explains order, intent and checks.

## Summary

Production's `drizzle.__drizzle_migrations` equals main through `0026_gauntlet_crash_reports`, then carries three migrations from the never merged branch `ui/apple-grade`. Main carries five different migrations with the same numbers. The plan:

1. Keep production's chat/news tables and rows exactly as they are.
2. Apply main's `0027` to `0031` unchanged, byte for byte, in one transaction with guards before and postconditions after.
3. Add one new main migration, `0032_chat_news_carry`, that recreates the end state of the three production branch migrations idempotently. On production it changes nothing; on fresh installs and on review it creates the same tables. After that, production, review and a fresh main install have an identical schema (proven by schema dump diff in the rehearsal).
4. Record main's six rows in the history the way `drizzle-kit migrate` writes them (sha256 of the file, journal `when`). The three production branch rows stay as a record of what happened. Drizzle only looks at the newest `created_at`, so the stale rows are harmless.

## Where production's chat/news came from

| Fact | Evidence |
|---|---|
| Production's `0027_glamorous_lilandra` was added in commit `06aa031` "feat(news): beitraege melden und nutzer blockieren" (2026-08-30). | `git log --all -- 'lib/db/drizzle/*glamorous_lilandra*'` |
| `0028_nifty_vindicator` and `0029_nostalgic_mandroid` were both added in commit `551a805` "feat(chat): anworten auf news und dienstgruppen-chats" (2026-08-30). | same, plus `git show --stat 551a805` |
| Both commits exist only on `origin/ui/apple-grade` (tip `d8707b1`, 2026-09-02). No local branch, worktree or stash carries them. | `git branch -a --contains 06aa031`, `git worktree list` |
| `ui/apple-grade` forked from main at `5aa0eb6`. Of its 129 commits, 54 reached main as cherry picks; 75 did not, including all chat/news commits. There was never a PR for the branch. | `git cherry origin/main origin/ui/apple-grade`, `gh pr list --head ui/apple-grade` |
| The branch's `0000` to `0026` files are identical to main's. Production therefore equals main@0026 plus exactly the three branch migrations. | sha256 comparison per file |
| The branch tip date (2026-09-02, "JSON-404, Dependencies") matches the production backend bundle mtime (2026-09-02 15:42 UTC). The deployed backend was most likely built from `ui/apple-grade` around `d8707b1`. | discovery doc, `git log` |
| Main has no chat or news reply code at all (`routes/chat.ts` absent) and no document in `docs/` mentions chat, blocking or reporting news. V2 did not decide against chat; it was simply never merged. | `git grep` on `origin/main` |
| The three production branch migrations create no foreign keys and touch only their own tables plus two enum values (`news_report_action`, `notification_type.chat`). Main's `0027` to `0031` never touch these objects. The two lines do not collide at the schema level. | SQL read side by side, confirmed by rehearsal |

## Decision: does chat/news belong in main?

**Schema: yes, now. Feature code: not in this release.**

The schema belongs in main because production holds user content in these tables and a single, ordered history is the only way to deploy safely from now on. Without `0032`, every future release would again face a production database that main does not describe, and review or a fresh install would differ from production. Carrying the schema costs one idempotent migration and loses nothing.

The feature code (about 700 lines of `routes/chat.ts`, about 1300 changed lines in `routes/news.ts`, a 1100 line chat screen) should not ride along with V3:

* It was written against the pre V2 permission model; V2 replaced roles, owner handling and permission checks, so a port is real work, not a merge.
* It was never reviewed through a PR, and the V2 simplification matrix narrows the app to the first aid core.
* Group chat among minors needs a moderation and data protection decision: the [Löschkonzept](../datenschutz/Löschkonzept.md) does not list chat messages, news replies, blocks or reports.

Consequence for V3: the chat tables become frozen data. Clients that still have the chat UI (TestFlight build 30 era) get the API's JSON 404 on chat routes. Whether to port chat to V2 or to purge the data after a retention period is an owner decision; see Follow ups.

## Target end state

| | Production today | Production after | Review today | Review after | Fresh main install |
|---|---|---|---|---|---|
| History rows | 30 | 37 (30 + main 0027 to 0032 + 0033) | 32 | 34 | 34 |
| V2 schema (`incident_addenda`, `users.is_owner`, ...) | no | yes | yes | yes | yes |
| Chat/news tables | yes, with data | yes, same rows | yes, empty | yes, empty | yes, empty |
| Newest `created_at` | 1788106936380 (0029_nostalgic_mandroid) | 1792647142691 (0033) | 1791384617957 (0031) | 1792647142691 (0033) | 1792647142691 (0033) |

The schema of the three release target states is identical (`pg_dump -s` diff empty).

## Files

| File | Purpose | Touches data |
|---|---|---|
| `00_preflight.sql` | Read only report: history with tags, V2 objects absent, chat/news shape, survivor counts, V2 role inputs, open sessions. | no (`BEGIN READ ONLY` ... `ROLLBACK`) |
| `10_reconcile.sql` | The single transaction. Only run through `apply.sh`. | yes |
| `apply.sh` | Computes sha256 of each included file (main's `lib/db/drizzle/0027` to `0032`) and passes paths and hashes to `10_reconcile.sql`. | yes |
| `20_verify.sql` | Read only report after commit. | no |
| `prod-branch/0027..0029_*.sql` | Exact copies of production's branch migrations from `551a805`, kept so the history stays explainable after the branch is deleted. | reference |
| `rehearse.sh`, `lib.sh`, `seed_prod_sim.sql` | Local rehearsal on a scratch Postgres 17. | scratch only |

## The ordered SQL

`10_reconcile.sql` runs as one transaction with `lock_timeout = 5s` and `statement_timeout = 5min`, connected as `saniapp`:

| Step | What | Fails when |
|---|---|---|
| 1 Guards | `current_user` owns `public.users`; history has exactly 30 rows; the three branch rows are present (sha256 or tag name); the `0026` row is present; `incident_addenda` and `users.is_owner` are absent; `chat_group_members.muted` and `news_reports.target_type` exist. | Wrong role, already reconciled, or drifted schema. |
| 2 Snapshot | Temp table with row count and md5 digest over every row of `news_reports`, `user_blocks`, `chat_groups`, `chat_group_members`, `chat_messages`, `news_replies`, `news`, `notifications`; counts for users, owners, missions; digest of the legacy `missions.patient_info`/`notes` (D2) and of report ciphertext. | n/a |
| 3 V2 | `\i` of main's files in order: `0027_incident_addenda`, `0028_rollen_v2`, `0029_einsatz_v2`, `0030_bericht_v2`, `0031_globale_rollen_entfernen`. | Any SQL error. |
| 4 Carry | `\i 0032_chat_news_carry.sql` (all `IF NOT EXISTS`, NOTICEs only on production). | Any SQL error. |
| 5 History | Insert six rows: hash = sha256 of the applied file, `created_at` = main's journal `when` (0032: `1792070890000`). | n/a |
| 6 Postconditions | Every snapshot row and digest unchanged (owners compared as `role = 'owner'` before vs `is_owner` after); no account with role `owner`; no global role rows; every school has the three V2 templates; every account's role key exists in its school; every incident report has `documentation_required`; 36 history rows with 0032 newest. | Any data loss or a V2 invariant broken. Everything rolls back. |

Expected file hashes at b18f4a5 (apply.sh recomputes them; a mismatch with this table means the files changed after review):

```
a0b2e72a5128345c06cdf8fba473e2aef739b53b09d99e1d10ea5e4a488275d2  0027_incident_addenda.sql
686b846826a1a9dd48d6c821a12dbec8b10c954fc1505ba5aade7c53a8104957  0028_rollen_v2.sql
39be17e71cc2a3449c0cc82615dcc9dd848cd525f6927736078cbcf3dbab5cf0  0029_einsatz_v2.sql
dd1ddcc527464b06be47e0910ccb67ce423e66e4a0027ead679a3300c13c677c  0030_bericht_v2.sql
63fc83c4052f5e7c9b4a8484783ab33000a532aba7ddc077dd3ae1c1206acb9b  0031_globale_rollen_entfernen.sql
087416da9f7b84e6d8391dce239bba9ffec862937f5551c4f7ccf02152c0719e  0032_chat_news_carry.sql
```

Production branch hashes the guard accepts:

```
86539ac9e13467a0daa1b62d67211592d466244c59e921e279029b2fe4985d73  0027_glamorous_lilandra.sql
3779f3d4fd1eeb99b804ae1773e36512fdc95dacf5ca72c6d3ff1ed088472c90  0028_nifty_vindicator.sql
2093b45c6f1bd1200353b30474f8b93c6c37931fb133433bb38d546f9fbffe8f  0029_nostalgic_mandroid.sql
```

## Owner update, 2026-10-20

The owner reports no active schools and authorizes internal release work. The legal approval and frozen data retention decisions remain requirements before school onboarding. No retention period or purge is approved. Preserve all existing chat and news data while the policy is undecided. This update does not waive the host rehearsal, restore drill or data preservation checks. See [release decisions](RELEASE_DECISIONS_2026_10_20.md).

## Owner direction, 2026-10-24

The owner directed the team to port chat with end to end encryption and prepare an internal TestFlight build. This does not authorize a public App Store release or decide chat retention periods. Preserve existing messages until the group manager completes device side encryption. Legal retention approval remains pending.

## Gates before the window

| Gate | Why |
|---|---|
| G1 `0032_chat_news_carry` landed in `lib/db/drizzle` on main (SQL file, journal entry with `when: 1792070890000`, snapshot, and the six tables plus `chat` in `notificationTypeEnum` in `lib/db/src/schema/index.ts`); `apply.sh` reads it from there. Met once the branch carrying it is merged. | Otherwise main again does not describe production. |
| G2 Host rehearsal and restore drill passed (next section) and recorded. | The local rehearsal used synthetic data; only a restored copy proves the SQL against real rows. |
| G3 Owner decision on chat data: frozen until port or purge, plus retention periods for the six tables in the Löschkonzept. Account deletion already covers them (`POST /api/auth/account/delete`: own messages, replies, memberships and blocks deleted; reports, group creator and moderator references anonymized). | Without retention periods chat data has no deletion deadline; the Löschkonzept is a contractual annex and needs sign off. |
| G4 The release gates from the discovery doc (Apple, minimum versions, legal sign off) are cleared. | Reconciliation is forward only; the backend that needs V2 schema must ship right after. |

## Restore drill and host rehearsal (G2)

Run on `netcup` the day before, against a throwaway database next to production. Production data never leaves the host, and the live tree under `/opt/schulsani` is not touched: the reviewed files go to a staging folder first.

```sh
# On the Mac, from the reviewed checkout: stage only what the rehearsal needs.
ssh netcup 'mkdir -p /root/v2-staging/ops/migrations /root/v2-staging/lib/db /root/v2-staging/ops/backup'
scp -r ops/migrations/v2-reconcile netcup:/root/v2-staging/ops/migrations/
scp -r lib/db/drizzle netcup:/root/v2-staging/lib/db/
scp ops/backup/schulsani-restore-test.sh netcup:/root/v2-staging/ops/backup/
```

```sh
ssh netcup
cd /root/v2-staging/ops/migrations/v2-reconcile
DB="$(grep '^DATABASE_URL' /opt/schulsani/artifacts/api-server/.env | cut -d= -f2-)"
TS="$(date +%Y%m%d-%H%M%S)"
R_NAME="schulsani_v2_rehearsal_$TS"
R="${DB%/*}/${R_NAME}"                              # unique throwaway database

# 1. The nightly encrypted backup decrypts and restores (proves the backup path).
#    The script uses sudo; if sudo is missing, run its steps with runuser instead.
bash /root/v2-staging/ops/backup/schulsani-restore-test.sh

# 2. Production's branch migration files equal the reviewed copies (hashes above).
sha256sum /opt/schulsani/lib/db/drizzle/0027_glamorous_lilandra.sql \
          /opt/schulsani/lib/db/drizzle/0028_nifty_vindicator.sql \
          /opt/schulsani/lib/db/drizzle/0029_nostalgic_mandroid.sql

# 3. Fresh dump of production, restored into the rehearsal database.
pg_dump -Fc --no-owner --no-privileges "$DB" -f "/var/backups/schulsani/pre-v2-rehearsal-$TS.dump"
chmod 600 "/var/backups/schulsani/pre-v2-rehearsal-$TS.dump"
runuser -u postgres -- createdb -O saniapp "$R_NAME"
pg_restore --no-owner --no-privileges -d "$R" "/var/backups/schulsani/pre-v2-rehearsal-$TS.dump"

# 4. Rehearse on the copy, keep the output.
psql -X "$R" -f 00_preflight.sql | tee "/root/v2-rehearsal-$TS-preflight.txt"
./apply.sh "$R"                   | tee "/root/v2-rehearsal-$TS-apply.txt"
psql -X "$R" -f 20_verify.sql    | tee "/root/v2-rehearsal-$TS-verify.txt"
chmod 600 /root/v2-rehearsal-$TS-*.txt

# 5. Clean up the copy (keep the dump until V3 is accepted).
runuser -u postgres -- dropdb "$R_NAME"
```

Record in the release log: the restore test result, the duration of `apply.sh`, and that the survivor counts in the verify output equal the preflight output. If `${DB%/*}` does not yield a usable URL (query parameters after the database name), build `R` by hand. If any step fails, the window does not happen.

## Production procedure (in the window)

Production runs `sani-backend` under PM2 with the `schulSani` database. The review API runs as `schulsani-review.service` on port 3003 with its own review database. Verify the unit, symlinked release path, and database before updating it.

1. **Stop writes.** `pm2 stop sani-backend`. Confirm no app sessions: the last block of `00_preflight.sql` must list none.
2. **Fresh backup**, kept outside the 30 day rotation until V3 is accepted:
   ```sh
   pg_dump -Fc --no-owner --no-privileges "$DB" -f "/var/backups/schulsani/pre-v2-$TS.dump" && chmod 600 "/var/backups/schulsani/pre-v2-$TS.dump"
   pg_restore -l "/var/backups/schulsani/pre-v2-$TS.dump" | grep -c 'TABLE DATA'   # nonzero, readable
   ```
3. **Preflight:** `psql -X "$DB" -f 00_preflight.sql | tee /root/v2-prod-$TS-preflight.txt`. Stop if history is not 30 rows, any V2 object is present, the chat/news columns differ, or `orphan_role_accounts` is not 0.
4. **Apply:** `./apply.sh "$DB" | tee /root/v2-prod-$TS-apply.txt`. It ends with `COMMIT`, or with an error and nothing changed.
5. **Verify:** `psql -X "$DB" -f 20_verify.sql | tee /root/v2-prod-$TS-verify.txt` and compare survivors with step 3.
6. **Clean the copied migration folder** so it equals main: move `lib/db/drizzle/0027_glamorous_lilandra.sql`, `0028_nifty_vindicator.sql`, `0029_nostalgic_mandroid.sql` and their `meta/*_snapshot.json` out of `/opt/schulsani/lib/db/drizzle` (they are preserved in `prod-branch/`). Never run `drizzle-kit migrate` here.
7. **Apply later migrations:** after reconciliation commits at 0032, apply `0033_third_saracen.sql` in its own transaction and record its sha256 and journal `when` as a normal Drizzle migration. Verify 37 rows and newest `created_at` `1792647142691` before proceeding.
8. **Preflight 0034:** on the target database, count duplicate `(school_id, token)` groups and groups owned by more than one user. Both counts must be zero, or stop and review the affected registrations with the school owner before applying the migration. The migration intentionally deletes ambiguous registrations and same owner duplicates before creating the unique fingerprint index.
9. **Apply 0034:** only after the preflight and a fresh backup, apply `0034_ambitious_sabra.sql` in its own transaction and record its SHA-256 plus journal `when` `1792797337348`. Verify 38 rows and newest `created_at` `1792797337348`, and confirm the `device_tokens_school_token_key` index exists before deploying code that depends on device token ownership.
10. **Deploy backend and web** per the `schulsaniapp-deploy` skill and run its verification block. Confirm the live process manager and database first; production runs `sani-backend` in PM2, while the isolated review API currently runs as `schulsani-review.service` from `/opt/schulsani-review/current/backend` with `/etc/schulsani-review/runtime.env`.
11. **Review database:** the 2026-10-22 inspection and rehearsal are historical evidence only. The 2026-10-23 review service database role could not read `drizzle.__drizzle_migrations`, so its current migration state is unverified. Do not apply migrations or restart that service until an authorized read confirms its migration history and duplicate token counts. Once confirmed, apply missing migrations in order through 0034 and verify 38 rows with newest `created_at` `1792797337348` before deploying the matching bundle.

## Verification queries

`20_verify.sql` prints all of these; the core ones for a quick check:

```sql
-- After the complete release including 0034: expect 38 rows and newest 1792797337348
SELECT count(*), max(created_at) FROM drizzle.__drizzle_migrations;

-- chat/news survivors: must equal the preflight numbers
SELECT (SELECT count(*) FROM chat_messages) AS chat_messages,
       (SELECT count(*) FROM chat_group_members) AS members,
       (SELECT count(*) FROM news_replies) AS replies,
       (SELECT count(*) FROM news_reports) AS reports,
       (SELECT count(*) FROM user_blocks) AS blocks;

-- D2 legacy patient fields untouched (production had 2 of 3 missions)
SELECT count(*) FROM missions WHERE coalesce(patient_info, '') <> '' OR coalesce(notes, '') <> '';

-- V2 roles: no owner role, owners became flags, no global rows
SELECT count(*) FILTER (WHERE role = 'owner') AS owner_role, count(*) FILTER (WHERE is_owner) AS owners FROM users;
SELECT count(*) FROM roles WHERE school_id IS NULL;
SELECT school_id, count(*) FILTER (WHERE template_key IS NOT NULL) AS templates FROM roles GROUP BY 1;  -- 3 each

-- V2 reports: all protected
SELECT count(*) FROM incident_reports WHERE NOT documentation_required;  -- 0
```

## Rollback

Forward only. `10_reconcile.sql` either commits completely or leaves the database untouched, so a failed run needs no rollback: restart the old `sani-backend` (`pm2 start sani-backend`) and investigate.

After a successful commit there is no down migration. If V3 must be abandoned, the only path is restoring `pre-v2-$TS.dump` (which the restore drill proved works) and redeploying the old bundle from its `dist.bak-*` copy. Restoring discards every write since the dump, so it is an incident decision. Keep the old bundle backup until V3 is accepted.

## Local rehearsal evidence

`ops/migrations/v2-reconcile/rehearse.sh` on Postgres 17.11 (same major and minor as production), 2026-10-15. Result: **REHEARSAL PASSED**. It checks:

1. Builds a prod shaped database (main 0000 to 0026 plus the three branch files, history rows recorded as drizzle does) and seeds synthetic data: two schools, owner accounts, global role rows, a school without role rows, three missions with two legacy patient fields, one draft and one submitted report, and rows in all six chat/news tables including a muted member, removed message, removed reply, a report on a reply and a `chat` notification.
2. Restore drill before the change: `pg_dump -Fc`, restore into a scratch database, schema dump and per table digests identical.
3. Preflight output as expected (30 rows, branch tags resolved, no V2 objects, `orphan_role_accounts = 0`).
4. Fault injection, drift: with `chat_group_members.muted` dropped, the guard aborts and the database is unchanged.
5. Fault injection, postcondition: an account with an unknown role key makes the V2 SQL run, then step 6 aborts and the whole transaction rolls back (still 30 rows, no `incident_addenda`).
6. Reconcile commits; 36 history rows.
7. A second run refuses (`expected 30 migration rows`) and changes nothing.
8. Verify: survivors equal, owners became `is_owner` with role `leitung`, three templates per school, all reports protected, mission timestamps backfilled from the activity log.
9. Schema dump after 0033 equals a fresh install of main 0000 to 0033.
10. Review path (main 0026 plus 0027 to 0033) gives the same schema.
11. Restore drill after the change: the pre change dump restores to the exact old state.

On 2026-10-22, the rehearsal was rerun on a local PostgreSQL 17.11 cluster after adding export snapshots in migration 0033. It passed through schema parity for production reconciliation, fresh main, and the review path through 0033. The local run used synthetic fixture data only. This does not replace the required restore and rehearsal against a uniquely named production copy on `netcup`.

Run it yourself:

```bash
PGHOST=localhost PGPORT=55432 PGUSER=postgres ./ops/migrations/v2-reconcile/rehearse.sh
```

## Follow ups

* Merge the branch that lands `0032_chat_news_carry` in `lib/db` (gate G1).
* Agree retention periods for the six chat/news tables, add them to the Löschkonzept and `retentionRules.ts`, or purge them after an agreed date (gate G3). Account deletion is done.
* Decide port or purge for chat; if port, rebuild on V2 permissions through a reviewed PR from `ui/apple-grade` commits `06aa031`, `551a805`, `4569f17`, `750b5cf`, `b9e1c20`.
* `ui/apple-grade` should not be deleted until the port decision is made; it is the only source of the chat code.
