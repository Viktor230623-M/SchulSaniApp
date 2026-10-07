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
