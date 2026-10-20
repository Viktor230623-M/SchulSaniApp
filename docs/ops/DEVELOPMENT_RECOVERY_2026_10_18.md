# Development recovery, 2026-10-18

The four latest Claude Code transcripts concern SchulSaniApp. Their completed work was left on local branches. Branch `codex/development-recovery` now collects all six existing commits and has been independently verified. It starts at `8690a94`, six commits ahead of `origin/main` at `b18f4a5`, confirmed by fetching origin on 2026-10-18. No commits were rewritten.

## Recovered work

| Commit | Change |
|---|---|
| `4e8107f` | Reconciliation plan and scripts for the divergent production migration history |
| `fb97274` | Migration 0032, schema definitions, journal entry and snapshot for existing chat and news data |
| `8a1d897` | Account deletion removes chat communication and anonymizes retained references |
| `c2c38fb` | Template roles and permissions are created in one transaction |
| `b14857e` | HTTP tests share a server bound explicitly to 127.0.0.1 |
| `8690a94` | Apple authentication test stubs discovery before starting authentication |

Source sessions, newest local transcript files by modification time:

* `47df0b12-bfb2-425e-aab0-ea09e8b180ec`: HTTP test reliability
* `90b37c32-8ae9-404e-8cb5-a769ce3d6a8e`: migration 0032, account deletion and role creation
* `f3d7cae7-e300-4a42-ab03-e1ea14def269`: project and deployment investigation
* `c23d34e6-08d8-4cb7-aee2-af95691da15a`: production migration reconciliation design

The transcripts are evidence of earlier work, not current server state. No server inspection or production changes were performed during this recovery.

## Fresh verification

All checks below passed on 2026-10-18 in an isolated Codex worktree. PostgreSQL 17 ran in a newly initialized local cluster bound to 127.0.0.1, port 55439, with Unix sockets disabled. Only synthetic data was used.

| Check | Result |
|---|---|
| Frozen lockfile installation | Passed without dependency changes |
| Workspace typechecks | Passed |
| Migration journal consistency | 33 migrations, indexes 0 through 32 |
| Drizzle generation | No schema changes |
| Reconciliation rehearsal | Passed all 11 stages, including restore drills, fault rollback, schema equality and refusal of a repeated apply |
| API tests against a freshly migrated database | 532 passed, 48 files |
| Database migration tests with integration enabled | 8 passed, 4 files |
| Domain tests | 35 passed, 3 files |
| Full `pnpm run verify` with integration enabled | Passed, including compliance, public pages, secret scan and dependency audit |
| `git diff --check main..HEAD` | Passed |

The earlier Claude report of 30 consecutive API runs was not reproduced here. This recovery ran the full API suite twice, once directly and once through the repository verification script.

Commands used after starting the disposable local cluster:

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
PATH="/opt/homebrew/opt/postgresql@17/bin:$PATH" PGHOST=127.0.0.1 PGPORT=55439 PGUSER=postgres bash ops/migrations/v2-reconcile/rehearse.sh
DATABASE_URL=postgresql://postgres@127.0.0.1:55439/api_verification pnpm --filter @workspace/db migrate
INTEGRATION_DATABASE_URL=postgresql://postgres@127.0.0.1:55439/api_verification pnpm --filter @workspace/api-server test
INTEGRATION_DATABASE_URL=postgresql://postgres@127.0.0.1:55439/api_verification pnpm --filter @workspace/db test
pnpm --filter @workspace/domain exec vitest run
DATABASE_URL=postgresql://postgres@127.0.0.1:55439/api_verification pnpm --filter @workspace/db generate
INTEGRATION_DATABASE_URL=postgresql://postgres@127.0.0.1:55439/api_verification pnpm run verify
```

## Next development and release steps

1. Review and publish the recovered branch as a pull request. Merge after CI passes. This completes gate G1 only when migration 0032 actually reaches main.
2. Perform gate G2 from [the reconciliation runbook](V2_MIGRATION_RECONCILIATION.md): restore and reconcile a disposable copy of production data on the server, keeping that data on the host. Synthetic local rehearsal does not complete G2.
3. Resolve gate G3: agree retention periods for the six chat and news tables and record them in the contractual deletion policy before implementing automatic cleanup. Account deletion coverage is present; automatic retention remains open.
4. Clear gate G4: the Apple configuration, minimum client versions and legal release approvals described in the production discovery document. That document remains untracked in the original checkout; consult it there rather than assuming these gates are complete.
5. Schedule deployment using the reconciliation runbook once all gates are met. The chat feature port remains separate work against the V2 permission model. Preserve `ui/apple-grade` until the port or purge decision is made.

The original checkout's `GlassSurface.tsx` edit and untracked health and production discovery documents were left untouched. This document is a local handoff; the recovered branch has not been pushed, merged or deployed.

Terminal evidence is stored in `recovery-evidence-2026-10-18/`. Trailing whitespace and extra final blank lines were normalized when committing the logs.
