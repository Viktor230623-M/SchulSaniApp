# Production Database Restore Evidence

Date: 2026-10-24

## Scope

The newest locally stored encrypted production database backup was decrypted on the production host into a mode 0600 temporary dump and restored into an isolated scratch database. The repository restore script was copied to `/tmp` for the run. Its SHA-256 was `50d53666b355c609a8cd010b4c41487b628cf98fa85b21f9fe2c6faf6a053855`.

Backup timestamp: 2026-10-23 23:30 host time, as named by the backup file.

## Result

The restore completed successfully. Source and restored row counts matched:

| Table | Rows |
|---|---:|
| incident_reports | 1 |
| users | 7 |
| missions | 3 |
| news | 0 |
| loa | 0 |

The temporary dump, scratch database, and copied runner were removed by the cleanup path. A follow up check confirmed that the scratch database and runner were absent.

## Limits

This verifies decryption and restoration of the latest local encrypted database backup into a scratch database. It does not verify an offsite copy, application files, authentication configuration, TLS configuration, point in time recovery, or a full service recovery. No patient content was queried or recorded. This is restore evidence, not owner approval of retention periods.
