# Roadmap 2026-09 — Sicherheitsfixes + iPad-first UI

Basis: Codex-Plan vom 10.09.2026 (`UI-Redesign-Plan.md`), `main@0eb94eb`.
Freigabe: 22.09.2026 (kompletter Durchlauf inkl. Deploy).
Standing constraints: keine KI-Erwaehnung in Code/Commits/PRs, kurze Commits (Conventional Commits, Repo-Stil), Umlaute transliteriert, kein Force-Push auf main, Deploy nur nach gruenen Tests.

## Phase 0 — Verifizieren (Orchestrator)
- [ ] `pnpm install` am Root, `pnpm run typecheck`
- [ ] Testlauf pro Branch S1–S4 (api-server, Test-Postgres via `docker-compose.test.yml`)
- [ ] Prod-Server: laufender Commit == `0eb94eb`
- Gate: typecheck + Tests gruen auf allen vier Branches

## Phase 1 — Adversarial Review S1–S3 (Terra parallel; Sonnet Zweitmeinung S3)
- [ ] S1 `fix/s1-addendum-integrity`: Cross-Tenant-Matrix, Draft-Edit-Route darf submitted nicht anfassen, Export-Bundle enthaelt Addenda korrekt, Migration expand-only
- [ ] S2 `fix/s2-push-ssrf`: IPv4-mapped-IPv6, 0.0.0.0, Redirects, Port-Abweichung, Fail-closed bei DNS-Fehler, Log-Hygiene
- [ ] S3 `fix/s3-bearer-revocation`: alle JWT-Ausgabepfade tragen `sid`, Cookie-Restore, Join-Code, Apple-Login; Logout ohne Cookie; Fehlerpfad loggt keine sid
- [ ] Befunde auf demselben Branch fixen (Luna klein / Sonnet logik), Tests gruen
- Gate: keine offenen High/Medium-Befunde

## Phase 2 — Integration (Orchestrator)
- [ ] Reihenfolge S1 → S2 → S3 → S4, je rebase auf vorherigen Stand, ff-merge in `main`
- [ ] `CHANGELOG.md`-Eintrag (Unreleased)
- [ ] Push `main`, CI gruen
- [ ] Codex-Worktrees und lokale Branches aufraeumen
- Gate: `git log main` linear, CI gruen

## Phase 3 — Deploy Backend (Orchestrator, `schulsaniapp-deploy`)
- [ ] Migration `0027_incident_addenda` per Hand in Transaktion + Journal-Eintrag
- [ ] `PUSH_ENDPOINT_HOSTS` in Prod-`.env` pruefen (Default reicht, wenn nur FCM/APNs/Mozilla)
- [ ] Backend-Build + PM2-Restart, Verifikation (restart counter, /api/auth/schools)
- [ ] Web-Export (Client-Aenderung S1 in `ApiService.ts`)
- Gate: Smoke-Checks gruen, Logs ohne Fehler

## Phase 4 — UI (je eigener Branch + Review durch Terra vor Merge)
- [ ] U0 `feat/u0-native-headers` — System-Large-Title uebernimmt Titel, In-Content-Titel raus (Sonnet). Geraete-Abnahme auf iPad offen bis Geraet angesteckt.
- [ ] U1 `feat/u1-ui-primitives` — `components/ui/` (Screen, ListRow, Section, PrimaryButton, FormError, ScreenState), `login.tsx` zerlegen (Sonnet entwirft, Luna migriert Screens)
- [ ] U2 `feat/u2-web-shell` — WebShell max-width, Sidebar-Tabs ≥768px, Playwright 768/1024/1440 (Luna)
- [ ] U3 `feat/u3-web-perf` — Blur reduzieren, FlatList auf wachsenden Listen, eslint-plugin-compat safari>=14.1 Gate (Luna)
- [ ] Web-Deploy nach jedem gemergten UI-Branch
- Gate pro Task: typecheck + Tests gruen, Review ohne Blocker, keine KI-Spuren

## Phase 5 — Ausserhalb Repo
- [ ] netcup Proxy: TLS vor :8080 oder Zugriff auf vertrauenswuerdige Netze beschraenken, Kennwort rotieren (`netcup-server-ops`)

## Offen / braucht Nutzer
- iPad-Abnahme U0 (physisches Geraet)
- Ob `PUSH_ENDPOINT_HOSTS` weitere Hosts braucht (z. B. Edge/WNS)
