# Audit Stabilization Log

Append-only milestone history for the audit stabilization phase (branch
`fix/audit-security-stabilization`). The current-state handoff lives in
`docs/AGENT_HANDOFF.md`; this file is never rewritten, only appended.

## Milestone 0 — Workspace setup

### Completed

- Read the audit (`docs/PROJECT_HEALTH_CHECK.md` — exists only as an
  **untracked** file in the main checkout `~/dev/personal/SchulSaniApp`, not in
  this branch; read it there).
- Verified main checkout state: `main == origin/main == 9dec65c`, uncommitted
  `artifacts/paramedic-app/components/GlassSurface.tsx` (user work, untouched),
  local branches `feat/u1-ui-primitives` and `feat/u3-web-perf` (unpushed, untouched),
  their worktrees are prunable (paths under `/private/tmp` are gone) — not pruned.
- Created worktree `~/dev/personal/SchulSaniApp-audit-fixes` on new branch
  `fix/audit-security-stabilization` from `origin/main@9dec65c`; upstream unset so
  a stray `git push` cannot target `main`.
- `pnpm install --frozen-lockfile` OK.
- Created throwaway DB `schulsani_audit_fix` on local Homebrew Postgres 17,
  applied all migrations with `drizzle-kit migrate`.

### Files Changed

- `docs/AGENT_HANDOFF.md` (new), `docs/handoffs/AUDIT_STABILIZATION_LOG.md` (new).

### Tests

- `INTEGRATION_DATABASE_URL=postgres://viktorgnjatic@localhost:5432/schulsani_audit_fix pnpm exec vitest run`
  in `artifacts/api-server`: **343/343 PASS** (33 files). Matches audit baseline.

### Result

Isolated workspace ready; no user work touched.

### Remaining

Milestones 1–5 (patient info, role escalation, gates, accept race, response tests).

## Milestone 1 — Mission patient-info authorization (H1)

### Completed

- Verified the audit: `POST /missions`, `POST /:id/accept`, `POST /:id/reject`,
  `POST /:id/complete` returned the full DB row (`patientInfo`, `notes`, `schoolId`) to
  callers without `reports.see_patient_info`. Only `GET /missions` filtered (and it did not filter `notes`).
- Other paths checked, no exposure: notifications (title/location only), exports and incident
  reports (mission id/title only), no websocket/SSE layer exists, retention/account deletion don't respond with missions.
- New `src/lib/missionSerialization.ts`: allow-list projection `serializeMission(row, permissions)`;
  `patientInfo` and `notes` only with `reports.see_patient_info`. All five mission responses use it.
- `patientInfo` validated as `string ≤ 500` (was `z.unknown()`).
- At-rest encryption: **deferred** (see AGENT_HANDOFF "Known Problems").

### Files Changed

- `artifacts/api-server/src/lib/missionSerialization.ts` (new)
- `artifacts/api-server/src/routes/missions.ts`
- `artifacts/api-server/src/routes/missions.http.test.ts` (new, 11 real-DB tests)

### Tests

- New tests fail 7/11 against the old `missions.ts` (leak reproduced), pass 11/11 with the fix.
- Full API suite: **354/354 PASS**. Typecheck PASS.

### Result

Commit `419f521 fix(security): patientendaten in einsatz-antworten nur mit berechtigung`.

### Remaining

At-rest encryption of `missions.patient_info`/`notes` (product + crypto decision). Milestones 2–5.

## Milestone 2 — Role escalation (H3)

### Completed

- Verified: `routes/users.ts` used hard-coded `allowedTargetRoles`/`canModifyTarget`;
  `sanitaeter_leitung_admin` could assign `admin` (incl. to a second account it controls) and demote admins;
  a catalog-granted `users.assign_role` on `teacher` was ignored.
- Mapped all role-mutation paths: `PATCH /users/:id/role`, `PATCH /users/:id/approve` (optional role + activates
  pre-assigned OIDC-group role), `PATCH /users/:id/profile`, `DELETE /users/:id`. Registration/join-code/OIDC set
  `sanitaeter` or config-mapped roles (not actor-driven). `PUT /roles/:id/permissions` already had a subset rule.
- New `src/lib/roleAssignment.ts`: `targetRolePerms ⊆ actorPerms` (DB catalog via `permissionsForRole`), owner
  special case (only owner assigns/modifies owner), documented exemption `missions.receive_alerts`. Used by all four routes.
- `/approve` with an unknown role now returns 400 instead of silently keeping the old role.

### Files Changed

- `artifacts/api-server/src/lib/roleAssignment.ts` (new), `roleAssignment.test.ts` (new, 7 unit tests)
- `artifacts/api-server/src/routes/users.ts`
- `artifacts/api-server/src/routes/users.roleEscalation.http.test.ts` (new, 16 real-DB tests, assert persisted state)
- `artifacts/api-server/src/routes/users.approve.test.ts` (mock serves catalog; fixtures use realistic admin perms)

### Tests

- New HTTP tests: 6/16 fail against old `users.ts`, 16/16 pass now.
- Full API suite **377/377 PASS**; typecheck PASS.

### Result

Commit `591db18 fix(auth): rollenvergabe nur innerhalb der eigenen rechte`.

### Remaining

Behaviour deltas need owner sign-off (see AGENT_HANDOFF Security Decisions). Milestone 3 (gates).

## Milestone 3A — Dependency advisories (H2)

### Completed

- `pnpm audit --prod` before: 27 (2 critical, 15 high). After: only 4 documented, unfixable (2 high, 2 moderate) + 2 pre-existing ignored image-size GHSAs.
- Backend: `compression` 1.8.1→1.8.2 (patch), `proxy-addr` 2.0.7→2.0.8 via override (patch; express range already `^2.0.7`),
  `nodemailer` 9.1.1→10.0.15 (**major**: only breaking change is Node ≥ 20; installer and CI use Node 24; ships own
  types → removed `@types/nodemailer`, `mailer.ts` now types the transporter as `Mail`).
- App tooling (all via `expo` → `@expo/cli`), within-major overrides in `pnpm-workspace.yaml` (existing pattern):
  undici 6.28.1, brace-expansion 1.1.21/2.1.7/5.0.12, shell-quote 1.11.0, source-map-js 1.2.2.
- Unfixable (no patched version published / fix is ESM-only): node-forge GHSA-86w9-cpqp-85rv, braces GHSA-vfj7-8cjw-p6xm,
  sprintf-js GHSA-hp3w-g68c-fv3c, decode-uri-component GHSA-vcc3-ghjq-m6fr → documented in `scripts/check_audit.mjs`
  with reason and `reviewBy` date; `check_audit` now fails once a `reviewBy` passes.
- CI `audit` job now runs `node scripts/check_audit.mjs` (same gate as verify; stricter: all severities) instead of
  `pnpm audit --audit-level high`, which would have stayed red on the two unfixable highs.

### Files Changed

`artifacts/api-server/package.json`, `artifacts/api-server/src/services/mailer.ts`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`,
`scripts/check_audit.mjs`, `.github/workflows/ci.yml`.

### Tests

- `node scripts/check_audit.mjs` PASS; `pnpm run typecheck` PASS; `pnpm --filter @workspace/api-server run build` PASS;
  API suite 377/377 PASS (12 runs: 11 clean, 1 unidentified intermittent failure that didn't reproduce in 11 reruns).
- nodemailer 10 smoke: `sendMail` with the app's exact field set over `streamTransport` → OK.

### Result

Commit `1918e6e chore(deps): sicherheitsmeldungen der abhaengigkeiten beheben`.

### Remaining

Real SMTP send with nodemailer 10 not exercised (no SMTP sink run). image-size now has 2.0.3+, still blocked by Expo 1.x API (pre-existing ignore). 3B, 3C.

## Milestone 3B — Compliance check scripts

### Completed

- `check_legal_links`: the check was right — `landing-site/konto-loeschen.html` never existed although
  `datenschutz.html`, nginx (`ops/install/nginx-locations.conf`), `docs/STORE_LISTING.md` (Google data-deletion URL) and
  `Löschkonzept.md` point to it. Drafted the page from `POST /auth/account/delete` + `Löschkonzept.md`, same style as
  `datenschutz.html`; added `!landing-site/konto-loeschen.html` to `.gitignore` (like impressum/datenschutz).
  **Operator must review the wording before deploying the landing site.**
- `check_dsfa_measures`: stale path `app/(tabs)/missions.tsx` → `app/(tabs)/missions/index.tsx` (verified the screen has a real
  `loadError` + retry state); a missing file is now reported as FAIL instead of crashing the script.
- `check_identity_consistency`: required `AVV_SchulSaniApp_Gymnasium_Blankenese.md`, which `.gitignore` explicitly keeps out
  of the repo → could never pass in CI. Now: tracked texts mandatory as before; the local-only AVV is fully checked when
  present (SKIP noted otherwise); drift patterns (wrong spelling, "Viktor als alleiniger Betreiber") now scan **all**
  tracked `docs/datenschutz/*.md` and `landing-site/*.html` (18 files) — stricter than before.
- New `scripts/compliance-checks.test.mjs` (node:test, 11 cases): each check passes on the real tree and fails on a
  broken fixture. Added as a step to `scripts/verify.sh`.

### Files Changed

`landing-site/konto-loeschen.html` (new), `.gitignore`, `scripts/check_dsfa_measures.mjs`,
`scripts/check_identity_consistency.mjs`, `scripts/compliance-checks.test.mjs` (new), `scripts/verify.sh`.

### Tests

`node scripts/check_legal_links.mjs` PASS · `node scripts/check_dsfa_measures.mjs` PASS ·
`node scripts/check_identity_consistency.mjs` PASS · `node --test scripts/compliance-checks.test.mjs` 11/11 PASS.

### Result

Commits `5c1e5cc docs(datenschutz): …kontoloeschungs-seite…`, `7e3af5e fix(compliance): pruefskripte…`.

### Remaining

3C (static-build secret scan), then full verify.

## Milestone 3C — static-build secret scan

### Completed

- `artifacts/paramedic-app/static-build/` (4 files, 8.6 MB) is the output of `artifacts/paramedic-app/scripts/build.js`
  (native manifests + bundles; consumed only by the local `server/serve.js`). It was swept into git by the unrelated
  commit `b04ba67` (time-field fix). No deploy path reads it from git: web = `expo export` → `dist/` served by nginx
  (`ops/install/nginx-locations.conf`, deploy runbook), native = EAS/fastlane.
- The flagged "secret" was a false positive: a German UI label for the password field inside a minified bundle line
  (the rule requires a digit somewhere on the line, which minified code always has).
- Fix: `git rm -r --cached` + `.gitignore` entry. `scripts/check_secrets.mjs` unchanged (no allowlist).

### Files Changed

`.gitignore`, `artifacts/paramedic-app/static-build/**` (untracked; files remain on disk where they exist).

### Tests

`node scripts/check_secrets.mjs` → PASS ("keine live Secrets", 405 tracked files + history).

### Result

Commit `57ffef4 chore(build): generierten static-build nicht mehr versionieren`.

### Remaining

After this branch is merged and pulled on the server, git deletes `static-build/` there too — harmless (unused), but noted.

## Milestone 3 FINAL — verify gate

### Completed

`INTEGRATION_DATABASE_URL=postgres://viktorgnjatic@localhost:5432/schulsani_audit_fix pnpm run verify` → **VERIFY OK**:
typecheck ✓ · compliance self-test 11/11 ✓ · check_legal_links ✓ · check_dsfa_measures ✓ · check_identity_consistency ✓ ·
check_migrations ✓ · drizzle-kit check ✓ · check_secrets ✓ · check_audit ✓ · API tests 377/377 ✓.

### Files Changed

None beyond 3A–3C.

### Tests

As above.

### Result

Gate green without weakening any check (two checks became stricter: `check_audit` reviewBy expiry, identity drift scan).

### Remaining

Milestone 4 (mission accept race), 5 (response-content tests).

## Milestone 4 — Mission accept race (M5)

### Completed

- Reproduced locally: two concurrent `POST /missions/:id/accept` both returned 200 (first round of the new test).
- Fix: single conditional `UPDATE … WHERE id AND school_id AND status = 'pending' RETURNING`. Under Postgres READ COMMITTED the
  second UPDATE waits for the first's row lock, re-evaluates the predicate on the committed row and updates nothing → 409.
  Zero rows then distinguishes 404 (no such mission in this school) from 409 (not pending).
- Sequential accept of a non-pending mission now also returns 409 (was 400). Same error text; the client shows `data.error`
  for any non-2xx, so no client change needed.
- No migration needed (no new constraint).

### Files Changed

`artifacts/api-server/src/routes/missions.ts`, `artifacts/api-server/src/routes/missions.http.test.ts` (+3 tests).

### Tests

- Concurrency test (15 rounds of two simultaneous accepts per run): FAIL on old code (`[200, 200]`), PASS 5/5 runs after fix (75 pairs).
- Full API suite **380/380 PASS**; typecheck PASS.

### Result

Commit `4ab318c fix(missions): einsatz-annahme atomar machen`.

### Remaining

`reject`/`complete` still have no state-transition precondition (audit L4) — follow-up. Milestone 5.

## Milestone 5 — Response-content authorization tests

### Completed

- Reviewed read paths for LOA, news, roles, users. No new leak found: LOA list is own-only without `loa.moderate`;
  news hides others' pending/rejected posts without `news.moderate`; `GET /roles` is a projection without permission
  lists; `GET /users/:id` is own-only without `users.read_all`; `safeUser` strips `passwordHash`.
- New real-DB test file locks these boundaries in, asserting body content (ids, absent sensitive strings, exact key sets).
- Missions already covered in Milestone 1/4; role assignment in Milestone 2.
- Noted, not changed: `safeUser` still returns `loginSalt`, `externalSubject`, `iservUsername`, `phone` to `users.read_all`
  holders (audit L3) — needs a client-usage check before narrowing.

### Files Changed

`artifacts/api-server/src/routes/responseContent.http.test.ts` (new, 10 tests).

### Tests

New file 10/10 PASS; full API suite **390/390 PASS**; typecheck PASS.

### Result

Commit `d5376c9 test(auth): antwortinhalte sensibler lese-endpunkte pruefen`.

### Remaining

Optional medium findings (M1 `/auth/params` enumeration, M3 LOA self-approval), healthz (L1), final validation + report.

## Milestone 6 — Medium: `/auth/params` account enumeration (M1)

### Completed

- Verified: unknown identifiers got fresh random `saltLogin`/`saltEnc` per call; existing accounts stable → two calls revealed existence.
  Existing accounts without keypair also got a random `saltEnc` per call.
- Fix (`routes/auth.ts`): replacement salts = first 16 bytes of `HMAC-SHA256(HMAC(JWT_SECRET, "auth-params-ersatzsalz-v1"), kind\0schoolId\0provider\0lower(identifier))`,
  base64 (same format as real client-generated salts). Unknown identifiers now report `hasKeypair: true` (the common case for real accounts).
  Real accounts unchanged (real `saltLogin`, real `saltEnc` + `hasKeypair: true` if a keypair exists) → login unaffected.
- Client check: the app only reads `saltLogin` from `/auth/params` (keypair state comes from authenticated `/crypto/key`), so
  `hasKeypair` for unknown identifiers affects no client version (unknown users cannot log in).
- Residual signal (documented, not fixed): an existing account **without** a keypair still answers `hasKeypair: false`.
  Changing that for real accounts could affect older clients; `authLimiter` (5/min) still throttles probing.
- Rotating `JWT_SECRET` changes the replacement salts (harmless: they are only stable per secret).

### Files Changed

`artifacts/api-server/src/routes/auth.ts`, `artifacts/api-server/src/routes/auth.params.http.test.ts` (new, 5 real-DB tests).

### Tests

New tests: 3/5 FAIL on old code, 5/5 PASS now. Full API suite **395/395 PASS**; typecheck PASS.

### Result

Commit `0bdcbba fix(auth): /auth/params verraet keine konten mehr`.

### Remaining

M3 LOA self-approval, L1 healthz, final validation.

## Milestone 7 — Medium: LOA self-approval (part of M3)

### Completed

- Verified: `POST /loa/:id/approve` only required `loa.moderate`; `loa.self_approve` (catalog: "Den eigenen
  Abwesenheitsantrag selbst genehmigen") was never checked.
- Fix: approving one's own request now requires `loa.self_approve` (403 otherwise, nothing written). 404 for unknown ids unchanged.
- Behaviour change: with the default catalog only `owner` holds `loa.self_approve`, so admins/teachers/leads need a
  second moderator for their own leave. Rejecting one's own request is still allowed (equivalent to withdrawing).

### Files Changed

`artifacts/api-server/src/routes/loa.ts`, `artifacts/api-server/src/routes/loa.selfApprove.http.test.ts` (new, 4 tests).

### Tests

Self-approval test FAILS on old code; 4/4 PASS now. Full API suite **399/399 PASS**; typecheck PASS.

### Result

Commit `bde28f2 fix(loa): eigenen antrag nur mit loa.self_approve genehmigen`.

### Remaining

Rest of M3 (`missions.view_all` unenforced on GET /missions, `hasPermission()` trap), M2 privacy permission, M4 key lifecycle,
L1 healthz, L3 safeUser projection, L4 validation — see AGENT_HANDOFF Known Problems.

## Milestone 8 — Low: `/healthz` in ESM dev (L1)

### Completed

- Reproduced with a real-DB test: `GET /api/healthz` → 503 under vitest/tsx because `health.ts` called `require()`.
- Fix: static `import { db, usersTable }`. Smoke: dev server (`tsx src/index.ts`) and prod bundle (`node dist/index.cjs`)
  both answer `{"status":"ok"}` 200 against the throwaway DB.
- `app.http.test.ts` had a case ("error when DB unreachable") that only passed because of the bug. It now simulates the
  DB failure explicitly with `vi.spyOn(db, "select")`. Note: commit `9d54064` alone has this test red; `b6ac8fc` fixes it —
  keep both together when cherry-picking.

### Files Changed

`artifacts/api-server/src/routes/health.ts`, `artifacts/api-server/src/routes/health.http.test.ts` (new),
`artifacts/api-server/src/app.http.test.ts`.

### Tests

Full API suite **400/400 PASS** (3 consecutive runs).

### Result

Commits `9d54064 fix(api): healthz ohne require im esm-modul`, `b6ac8fc test(api): healthz-fehlerzweig …`.

### Remaining

Final validation (fresh DB, verify, web export), result report.

## Milestone 9 — Final validation and report

### Completed

- New empty DB `schulsani_audit_final`: all 28 migrations applied with `drizzle-kit migrate`.
- `INTEGRATION_DATABASE_URL=postgres://viktorgnjatic@localhost:5432/schulsani_audit_final pnpm run verify` → VERIFY OK (400/400 API tests).
  The first attempt failed `check_secrets` on a sample line in this log (my own wording). I reworded the line; no scanner change.
- Web export: `pnpm exec expo export --platform web --output-dir $TMPDIR/web-export` with the `.env.example` values inline → PASS.
- Main checkout verified untouched; branch has no upstream; `git ls-remote` shows nothing pushed.
- Wrote `docs/AUDIT_STABILIZATION_RESULT.md`; rewrote `docs/AGENT_HANDOFF.md` for a zero-context successor.

### Files Changed

`docs/AUDIT_STABILIZATION_RESULT.md` (new), `docs/AGENT_HANDOFF.md`, this log.

### Tests

As above. All gates PASS.

### Result

Phase complete; waiting for owner decisions (role deltas, deletion-page wording, patient-data storage).

### Remaining

See `docs/AUDIT_STABILIZATION_RESULT.md` → Remaining Findings / Deferred Work.
