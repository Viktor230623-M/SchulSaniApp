# Netcup Production Discovery

Read-only observations on 2026-10-07 (New York; host clock already 2026-10-08 CEST). No production file, service, database, or DNS change was made. This is a discovery record, not a deployment authorization or deployment prompt. Commands used included `ssh -G netcup`, `dig +short`, bounded `ssh netcup` inspection, `systemctl show`, `ss -ltnp`, read-only PostgreSQL transactions, local `git show origin/main`, and public HTTP GET/HEAD requests. Secret values, patient content, and raw access logs were not collected.

## Server Identity

**PRODUCTION:** `netcup` resolves to root at `159.195.110.240:22`; `schulsaniapp.com` A record resolved to the same address, and the host's `eth0` carries it. Hostname `v2202608400839503943`, Debian 13.6 (trixie), uptime about 47 days at inspection. The server also has IPv6. The repository says the data center is Vienna, Austria and netcup GmbH's corporate address is Karlsruhe, Germany; physical placement cannot be proven from SSH/DNS alone.

**REVIEW:** `review.schulsaniapp.com` is a separate vhost and database on this same host, not a separate production server. **DEMO:** `demo.schulsaniapp.com` is a separate nginx vhost. The host also runs the `sani-proxy` service.

## Filesystem Layout

| Purpose | Live path | Evidence |
|---|---|---|
| Repository-like copied tree | `/opt/schulsani` | No `.git` there; no `git` executable found on host. Root directory owned by numeric UID 501, group `staff`. |
| Backend source/build | `/opt/schulsani/artifacts/api-server`, `dist/index.cjs` | Both live PM2 processes run this bundle. |
| Web source/export | `/opt/schulsani/artifacts/paramedic-app`, `dist/` | Production nginx root is the export directory. |
| Public/legal and demo landing | `/opt/schulsani/landing-site` | Production `/impressum.html`, `/datenschutz.html`, `/konto-loeschen.html`; demo vhost root. |
| Review web export | `/opt/schulsani-review/artifacts/paramedic-app/dist` | Review nginx root. |
| Runtime/config | `/etc/schulsani`, `/etc/nginx/sites-enabled`, `/etc/nginx/schulsani`, `/etc/haproxy/haproxy.cfg`, `/root/.pm2` | Inspected paths and unit/PM2 metadata. |
| Logs | `/var/log/schulsani/`, `/root/.pm2/logs/`, `/var/log/nginx/`, system journal | PM2 paths and nginx configuration. |
| DB backups | `/var/backups/schulsani` | Root-owned directory mode 0700; encrypted dumps mode 0600. |
| Historical release copies | `/opt/schulsani/releases`, `dist.bak-*`, `/opt/schulsani/archiv-app-backups`, `/root/schulsani-deploy-backups` | Directory names and metadata only; no verified rollback procedure. |

The production backend `.env` is root-owned mode 0600, web `.env` UID 501 mode 0600, and auth provider JSON files root-owned mode 0600. **Security finding:** `/opt/schulsani/artifacts/api-server/.env.bak` is mode 0644 and contains secret variable names, and `/opt/schulsani/pre-slice-backup.dump` is mode 0644. Contents were not displayed. Their exposure and retention need separate review. Several copied files remain owned by UID 501; the active web `dist` is `www-data` owned.

## Current Deployment Architecture

Traffic reaches HAProxy on public 443. Its TCP content switch sends TLS app traffic to nginx at `127.0.0.1:8443` with PROXY protocol, or proxy traffic to mitmproxy on `127.0.0.1:8080`. Nginx handles public port 80, TLS vhosts, static files, and `/api/` proxying. Production `/api/` goes to `127.0.0.1:3002`; review `/api/` goes to `127.0.0.1:3003`. PostgreSQL 17 runs locally. Production and review share the backend build but use separate databases and auth-provider files. There is no Docker executable or observed application container.

## How Files Reach Production

**Classification: partially documented.** The [deployment skill](/Users/viktorgnjatic/.agents/skills/schulsaniapp-deploy/SKILL.md) explicitly says copy files from the Mac to `/opt/schulsani`, back up what is replaced, build backend with `npx tsx ./build.ts`, build web with the app `.env` sourced, and restart both PM2 processes for backend changes. It gives no exact, current source-to-host `rsync`/`scp` manifest, exclusions, atomic swap procedure, or checksums. `ops/install/install.sh` and `ops/install/ecosystem.config.js` are installation templates, not proof of the present copy procedure. Local CI runs checks; it has no Netcup deployment job. A server `landing-site/deploy/deploy.sh` uses `scp` but targets the **old** `oci-devbox` and `/var/www/SchulSaniApp/landing-site`; it is not the Netcup deployment path. Historical `/opt/schulsani/releases` and backup directories show copies were made, not how the next complete release should be transferred. Do not use the old helper for production.

## Systemd

`sani-backend` and `sani-backend-review` **are not systemd units** (`LoadState=not-found`). They are root-owned PM2 fork-mode applications. The sole observed PM2 daemon has PID 19897; children 240081 and 240094 were listening on 3002 and 3003. Both `pm_exec_path` values are `/opt/schulsani/artifacts/api-server/dist/index.cjs` and both work in `/opt/schulsani/artifacts/api-server`. Their live environments differ: production uses port 3002 and its `.env`; review uses port 3003, separate `DATABASE_URL`, review auth providers, and `APP_BASE_URL=https://review.schulsaniapp.com`. PM2 `autorestart=true`; production saved config has 2-second restart delay and max 10 restarts. Production stdout/stderr paths are under `/var/log/schulsani`; review paths are under `/root/.pm2/logs`.

`pm2-root.service` is installed and enabled with `ExecStart=/usr/lib/node_modules/pm2/bin/pm2 resurrect`, `ExecReload=... reload all`, and `ExecStop=... kill`, but at inspection its state was **inactive/dead** while PM2 was running. Boot persistence should be verified before release. A disabled `schulsaniapp.service` relates to the proxy unlock service, not the backend. Relevant running systemd services include nginx, HAProxy, PostgreSQL, Postfix, Dovecot, OpenDKIM, `sani-proxy`, and `sani-unlock`. Replacing `dist/index.cjs` alone leaves running Node processes on old in-memory code until both PM2 apps are restarted. Any provider config change also needs a backend restart because the registry loads at startup.

## Nginx

Enabled vhosts: `/etc/nginx/sites-enabled/schulsani`, `schulsani-review`, `demo.schulsaniapp.com`, and `default` (which also has `www.schulsaniapp.com`). Production includes `/etc/nginx/schulsani/locations.conf`; review includes `locations-review.conf`. TLS certificates are under `/etc/letsencrypt/live/<domain>/`, with Certbot timer present. Production/review/demo TLS vhosts listen only on loopback 8443 behind HAProxy. The main production vhost redirects HTTP to HTTPS. The `www` TLS vhost currently serves `/var/www/html` with no canonical redirect to the bare domain (GET `/` returned 200).

Production nginx root is `/opt/schulsani/artifacts/paramedic-app/dist`; `location /` uses `try_files $uri $uri/ /index.html`. A missing app path thus returns the SPA HTML with 200. `/api/` proxies to 3002. Legal HTML files are served from `landing-site`; `/freischalten/` proxies to the local unlock service at 8081. Static asset regex covers CSS, JS, fonts, and common images with `expires 30d` and `Cache-Control: public, immutable`. A public JS HEAD response had that caching policy but lacked HSTS, `nosniff`, and referrer headers because the location's `add_header` shadows vhost headers. Main vhost headers include HSTS (one year), `nosniff`, and referrer policy. API responses also had CSP and X-Frame-Options from Express. The live nginx snippets do not include `canonical-site.conf` or `security-headers.conf` from current `public-site/`.

Public GET `/` with `Accept: text/markdown` returned HTML/200; a nonexistent path with the same Accept returned HTML/200. Markdown negotiation and Markdown 404 are therefore not yet in production. Demo serves `/opt/schulsani/landing-site`, with `/app` router fallback and separate `_expo` immutable caching. Review serves its own web export but proxies to the **shared** backend binary on 3003. Config inspection was direct; `nginx -T` was not needed.

## Database

PostgreSQL 17.11 runs as local `postgresql@17-main.service`, listening only on localhost port 5432 (`SHOW listen_addresses = localhost`). Production DB is case-sensitive `schulSani`, owner/app user `saniapp`, about 9.8 MB; backend `.env` supplies its localhost connection URL. Review DB is `schulsanireview`, also using `saniapp`, about 9.6 MB. Queries used `BEGIN READ ONLY` and did not emit connection credentials or row content. PostgreSQL `archive_mode` is off; no point-in-time recovery evidence was found.

## Current Migration State

Production migration table is `drizzle.__drizzle_migrations`, 30 rows (IDs 1–30). Production's copied migration files `0000`–`0026` have byte-for-byte SHA-256 matches with `origin/main`. **After 0026 the histories diverge:** production has `0027_glamorous_lilandra` (news reports/user blocks), `0028_nifty_vindicator` (chat groups/messages/news replies), and `0029_nostalgic_mandroid` (`chat_group_members.muted`). `origin/main` instead has `0027_incident_addenda`, `0028_rollen_v2`, `0029_einsatz_v2`, `0030_bericht_v2`, and `0031_globale_rollen_entfernen`. The production tables `chat_groups` and `news_reports` exist, `incident_addenda` does not, and V2 fields such as `users.is_owner` and `incident_reports.documentation_required` are absent. **The requested V2 migrations 0028–0031 are not present**, despite production rows with numbers 0028–0029; migration number alone is unsafe. Review migration table has 27 rows, through the matching 0026.

The deployment skill's warning that 0021/0022 were hand-applied with tag-name hashes is stale for current production: those rows now have SHA-256 hashes matching the deployed SQL. It does not address the larger 0027–0029 branch divergence. A later release needs a deliberate, reviewed reconciliation that preserves production chat/news data before V2 migrations are applied. Blind `drizzle-kit migrate` or blind reuse of 0028–0031 numbering is unsafe.

## D2 Patient-Data Counts

Both legacy `missions.patient_info` and `missions.notes` exist. Production has **3 missions**. `patient_info` is non-NULL and nonempty in **2**; `notes` in **0**; either field in **2**. All 3 missions are in school ID `gymbla`; that school's affected count is 2. Counts only were collected. No patient values, mission identifiers, or content were retrieved. The old fields must remain until a separately approved import into encrypted reports and complete verification.

## Backup

**BACKUP EXISTS** for the production DB. Root crontab runs `/usr/local/bin/schulsani-backup.sh` daily at 23:30 host time. It creates a custom-format `pg_dump`, GPG AES-256 symmetric encryption using `/root/.schulsani-backup.key` (mode 0600), stores under `/var/backups/schulsani` (mode 0700), and deletes files older than 30 days. Latest listed and logged successful local dump was `schulsani-2026-10-07-2330.dump.gpg`, 25,444 bytes, timestamp 2026-10-07 21:30 UTC. The directory held 33 items, including two older unencrypted-looking `.sql.gz` files with mode 0644. No backup file was opened or restored. The script supports `SCHULSANI_OFFSITE_TARGET` but no configured target was found in the checked root crontab/environment; an offsite copy is **not confirmed**. The scheduled job covers the production DB only, not application files, auth config, TLS, or nginx. Older local artifact backups exist with no proven retention or restore path.

## Restore Readiness

**DOCUMENTED ONLY; tested restore UNKNOWN.** `ops/backup/README.md` documents direct restore, and the repository includes `ops/backup/schulsani-restore-test.sh` for a scratch DB comparison. The restore-test script is **not installed** at `/usr/local/bin/schulsani-restore-test.sh`; no timer or cron entry ran it. No recorded successful test was found in the inspected backup setup. Actual decryption, restore integrity, and an offsite restore remain unverified. Before a production migration, perform and record a restore drill separately; do not treat a dump file as proof of restorability.

## Current Production Version

**Pre-V2, probably stabilization-era code; exact commit unproven.** Deployed app metadata says `2.1.0`, the same marketing version used before V2, so it cannot identify a build. Backend bundle mtime is 2026-09-02 15:42 UTC; web `dist/index.html` mtime is 2026-09-01 21:41 UTC. The DB has pre-V2 schema plus a separate chat/news line, but lacks V2 `0027`–`0031`. `origin/main` at inspection is `dbb17ed51b96463e316a2ce4631931247b585fc4` and includes V2 plus agent-readiness. There is no verified deployed Git SHA or API build identifier. It would be incorrect to claim production equals any particular repository commit.

## Client-Version Evidence

Production backend `.env` lacks `APP_MIN_VERSION_IOS` and `APP_MIN_VERSION_ANDROID`; public GET `/api/app/status` returned both `0.0.0`, with kill switch and maintenance false. Repository code confirms those defaults. The deployed web/app metadata says 2.1.0, but same-number mobile builds differ in whether they honor the version gate. A bounded scan of the last 1,000 lines of selected PM2 logs found no app-version or client-version labels; it cannot establish installed versions. The repository's [V2 release readiness](/Users/viktorgnjatic/dev/personal/SchulSaniApp/docs/product/V2_RELEASE_READINESS.md) identifies old compatibility paths `/activity/my` and `/loa/:id/appeal` and plaintext report location. Store/MDM/analytics data or deliberately designed version telemetry is needed to choose a supported minimum. No minimum is inferred here.

## Public Site

The new `public-site/` tree exists in `origin/main`, but `/opt/schulsani/public-site` is absent. The current production public root remains the Expo web export with only selected legal pages from `landing-site`. Current main's [agent-readiness notes](/Users/viktorgnjatic/dev/personal/SchulSaniApp/docs/product/AGENT_READINESS.md) describe planned copy/build/nginx steps. Those are release inputs, not evidence that the public site is deployed. The demo domain has its own marketing landing tree and should be checked separately when updating shared legal content.

## Email Routing Evidence

DNS MX for `schulsaniapp.com` points to `schulsaniapp.com` (preference 10), resolving to this host. Postfix virtual alias map `/etc/postfix/virtual` and compiled lookups explicitly route `support@schulsaniapp.com`, `team@schulsaniapp.com`, and `info@schulsaniapp.com` to the same respective addresses; `@schulsaniapp.com` falls back to `postmaster@schulsaniapp.com`. Postfix uses Dovecot LMTP, and `/etc/dovecot/users` has account entries for all three names. This establishes local routing/account configuration, **not delivery success or human monitoring**. `info@` has no observed forward to `support@`; per current map it routes to itself. No test mail or mailbox access was performed.

## Apple Auth Deployment Context

Production provider registry is `/etc/schulsani/auth-providers.json`, selected by `AUTH_PROVIDERS_PATH` in `/opt/schulsani/artifacts/api-server/.env`. Review uses `/etc/schulsani/auth-providers-review.json` through its PM2 environment. Both enable Apple OIDC with `clientSecretMode=apple-jwt`, `issuerUrl=https://appleid.apple.com`, a `.p8` key under `/etc/schulsani/apple/` (mode 0600), and native client ID `com.schulsaniapp.app`. Sensitive Team/Key ID values and key contents were not collected. Production callback is `https://schulsaniapp.com/api/auth/apple/callback`; **review config also names that production callback**, requiring deliberate verification in the separate Apple work. Local source says auth providers load once on process startup. Apple changes to provider JSON therefore require the affected PM2 process to restart; key-reading behavior should be verified with the final Apple fix. Safe category counts in bounded production/review PM2 log tails showed no Apple/OIDC failure terms; this is not proof of a working login. `APPLE_S2S_AUDIENCES` exists in current main's Apple notification code but is absent from the observed production `.env` names. `AUTH_RELAY_BASE_URL` is also absent from that file; confirm final Apple release requirements separately.

## Secrets / Config Locations

Production API config: `/opt/schulsani/artifacts/api-server/.env` (mode 0600), with variable names including `DATABASE_URL`, `JWT_SECRET`, `AUTH_PROVIDERS_PATH`, `APP_BASE_URL`, SMTP fields, `MAIL_FROM`, APNs/FCM/VAPID fields, and `PORT`. App web-build config: `/opt/schulsani/artifacts/paramedic-app/.env` (mode 0600), with `EXPO_PUBLIC_*` and `APP_BUNDLE_ID` names. Review override: `/opt/schulsani/artifacts/api-server/.env.review` plus PM2 environment. Auth provider JSON and Apple keys are under `/etc/schulsani/`. GPG backup key is `/root/.schulsani-backup.key`. No secret value is reproduced in this report. The old world-readable `.env.bak` and dump named above require separate restricted handling.

## Network / Services

Observed listeners: HAProxy public 443; nginx public 80 and loopback 8443; backend loopback 3002/3003; PostgreSQL loopback 5432; `sani-unlock` loopback 8081; OpenDKIM loopback 8891; SSH public 22; Postfix public 25/465/587; Dovecot public 143/993; **mitmproxy public 8080**. The public 8080 listener is surprising for a proxy associated with a 443 multiplexer and warrants an exposure review; `nft list ruleset` returned empty, so no host nft filtering was observed. Provider-side firewall policy was not inspected. No invasive scan was run. Both `/api/healthz` URLs returned 200 `{"status":"ok"}`. Public `/api/health` returned 404; later health checks should use `/api/healthz`.

## Deployment Risks

1. **Migration collision is the primary blocker:** current production's 0027–0029 contain chat/news changes absent from main; main's 0027–0031 cannot be applied by sequence number without reconciliation and data preservation. V2 0029/0030 change existing data, and 0031 deletes unbound role rows. Treat the release as forward-only unless a proven restore path exists.
2. **D2:** two production missions contain legacy patient data. V2's 0029 retains old columns; do not drop them in this release or a later one until encrypted-report import and count/content reconciliation are approved and verified.
3. **Backup/rollback:** encrypted local dumps exist but no observed successful restore; no confirmed offsite copy or point-in-time recovery. Build/artifact backups are partial. A database schema rollback depends on a tested restore plus application artifact/config snapshot.
4. **Runtime coupling:** production/review share `dist/index.cjs`. Replacing it and restarting either process changes both environments; confirm review compatibility and PM2 daemon ownership. Enabled but inactive `pm2-root.service` raises boot recovery uncertainty.
5. **Web/public release:** transfer and rebuild Expo export with required environment; transfer `public-site/`, render/include nginx snippets while preserving `/freischalten/`, then check canonical redirects, Markdown 404, asset headers, legal pages, and demo independently. Existing nginx routing does not implement the new site.
6. **Apple/client/legal gates:** separate Apple fix and config validation, actual supported mobile versions, explicit V3 version/build, and owner/legal sign-off of D1 retention/deletion wording are outstanding in repository handoffs. Production has no enforced minimum version.
7. **Security adjacent to release:** legacy mode-0644 env backup/dumps and public mitmproxy listener merit review. No remediation was made in this discovery.

## Unknowns

- Exact deployed repository commit and original full copy/rsync command, artifact manifest, and transfer exclusions.
- Whether daily encrypted backups decrypt and restore; offsite destination, backup monitoring, and full-system restore plan.
- Whether provider-side firewall limits port 8080; whether `pm2-root.service` will resurrect the current processes after a reboot.
- Installed/active iOS and Android builds, MDM deployment behavior, and a justified minimum supported version.
- Whether `support@` and `team@` are monitored, whether the three mailboxes can receive in practice, and any mailbox-level forwarding rules not visible in Postfix's alias map.
- Final Apple Sign In fault category and final config requirements, including review callback and relay design.
- Owner/legal sign-off state, readiness of the Apple fix, and the approved reconciliation for production-only migrations 0027–0029.

## Recommended Deployment Sequence

**Plan only; none of these steps was executed.** For a later authorized session: (1) resolve legal/Apple/version gates; (2) design and review a migration reconciliation from production's chat/news branch to main's V2 branch, with test data and explicit validation; (3) make a fresh encrypted production backup and prove restoration into an isolated database, recording the result and retaining config/artifact snapshots; (4) preserve and count D2 legacy fields, and confirm the V2 migration leaves them intact; (5) prepare exact reviewed transfer manifest and build artifacts, including the new public site and legal text; (6) deploy database changes in approved order with fail-fast checks, then backend artifact and both PM2 processes, then web export/public-site/nginx configuration; (7) verify database version/schema, production/review `/api/healthz`, core auth and Apple flows, static routes, Markdown/404 behavior, security headers, email routing configuration, and PM2 restart stability; (8) record deployed artifact hashes/version, restore evidence, and rollback limitations. Any later rollback that restores the DB would discard writes after the backup, so it needs a separately approved incident decision.
