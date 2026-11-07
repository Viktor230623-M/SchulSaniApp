# Release decisions, 2026-10-20

The owner confirmed on 2026-10-20 that there are currently no active schools and asked to update GitHub and netcup, then produce an internal TestFlight build. This authorizes the release work. It does not establish that existing database rows are synthetic or authorize deletion of legacy data.

## Legal documents and onboarding

The V2 retention and account deletion texts remain drafts pending approval before the first school is onboarded. This includes `docs/datenschutz/Löschkonzept.md`, AVV annexes 1 and 3, DSFA, VVT, `landing-site/datenschutz.html` and `landing-site/konto-loeschen.html`. No communication to existing schools is currently required according to the owner. Do not record legal approval as granted.

The prior deployment blocker based on communication to active schools is superseded for internal testing without active schools. Before onboarding, approve the contractual texts, agree the applicable retention periods and verify deletion, retention and restore on the target server. Reconfirm the absence of active schools before deploying against live data.

## Frozen chat and news data

On 2026-11-06 the owner set a product direction to retain Chat data indefinitely, with no scheduled expiry or automatic deletion. This supersedes the earlier note that no Chat retention period had been chosen. The proposed policy covers messages, groups, memberships, replies, blocks and moderation reports.

An external data protection lawyer has been asked to review the indefinite retention proposal, user notices, deletion rights and backup behavior. This is a planned policy, not legal approval. Preserve existing rows and do not enable cleanup or purge data. Chat is restored as an active feature with a user facing notice that identifies the proposal and pending review. The notice is not a legal approval or a feature gate.

Chat send and group creation requests do not yet have durable idempotency keys. A network timeout can leave the server result uncertain, so a user retry may create a duplicate message or group. Reliable retries across app restarts require stable message and group request identifiers, server side deduplication records, and a durable client record for the exact encrypted payload. The restored flow does not persist that payload or deduplicate requests; do not describe sends as exactly once.

## Deployment sequence

Verify and publish the recovered changes, finish the native header alignment fix, then perform the netcup reconciliation rehearsal and restore drill before any migration. Follow `V2_MIGRATION_RECONCILIATION.md`; do not use the normal Drizzle migrator against divergent production history. Trigger internal TestFlight after server verification, as requested. If server access remains blocked, record the exact failure and preserve the deployment order instead of claiming a release.

This file is the durable project memory for these decisions. Future sessions should read it together with the release readiness and migration runbooks.

## Current access evidence

On 2026-10-20 the production DNS matches the configured SSH alias. HTTPS `/api/healthz` returns `{"status":"ok"}` and the authentication provider and school discovery endpoints respond. SSH receives the server banner but stops after `SSH2_MSG_KEXINIT sent`; bounded attempts with default and narrowed algorithms time out. No authentication or deployment succeeds. No server files, database rows or services have been changed in this continuation. Restore access before running the host rehearsal and deployment.

The internal pipeline is configured to generate the next App Store Connect build number, export an internal TestFlight build and reuse native build caches. Marketing version 3.0.0 separates this client from older 2.1.0 clients. Do not enforce a minimum client version until the replacement is available and the existing installation inventory has been checked. No release tag or store rollout has been made.
