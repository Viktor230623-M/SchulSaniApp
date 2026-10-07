# V2 Implementation Log

Append-only milestone history for `feat/v2-simplification`. Newest entry last.

## M0 — V2 product specification (2026-10-07)

- Worktree `~/dev/personal/SchulSaniApp-v2`, branch `feat/v2-simplification` from
  `fix/audit-security-stabilization@f2bf4c5`; ancestry `main@9dec65c ⊂ f2bf4c5` verified.
- Baseline: fresh DB `schulsani_v2` migrated to `0027`; API suite 400/400.
- Research from DGUV V1 §24(6), DGUV I 202-059 ch. 5, DGUV I 204-021, UK Berlin, JRK Arbeitshilfe SSD,
  JRK Bayern Ausbildungshilfe 2025, Niedersachsen Handreichung.
- Wrote the six product documents under `docs/product/`.
- Open decisions D1–D5 recorded in the roadmap.
- Next: S0 `lib/domain`.

## M1 — S0 foundation (2026-10-07)

- `lib/domain` package with permission catalog, capability areas/levels, role templates, Report V2 schema,
  V1 conversion and completion check; 25 unit tests; wired into verify.

## M2 — S1 role system V2 (2026-10-07)

- Migration `0028_rollen_v2`: role enum → text, owner flag, role active/template columns, per-tenant role
  materialization, implicit access made explicit, templates inserted, owners moved to `leitung` + flag.
- Upgrade harness in `lib/db/test` (fresh / seeded V1 / unseeded V1), mutation-checked.
- Server: tenant-only roles, lazy templates, owner-aware grant rules, role disable/delete-with-reassign,
  ownership transfer, roster candidates by permission; new permissions enforced.
- Bug fixed on the way: the lockout guard counted holders of the same role key in other tenants.
- Client: no role-name checks left in screens; demo data on V2 templates.
- verify green: 454 API + 25 domain + 3 migration tests.

## M3 — S2 navigation (2026-10-07, partial verification)

- Tabs by permission; Einsätze home; reports tab; absences/notifications as sub-pages; Verwaltung hub.
- Browser-verified as Leitung only. Lehrkraft/Sanitäter tour and full verify run pending (usage limit).

## M4 — S2 navigation verified (2026-10-07)

- Persona tour on the local web build: Lehrkraft 2 tabs, Sanitäter 4, Leitung 5; hidden tabs redirect deep links
  to Einsätze; admin pages deny without rights; Verwaltung hub entries open their targets; logout revokes the session.
- Bug found and fixed: the web tab bar ignored `href: null`, so every account saw all five tabs (M3 had only
  checked Leitung). Deep links into hidden tabs now redirect; the missions header hides the report shortcut without
  report rights.
- Live API probe with real tokens confirms server-side 403s for Lehrkraft/Sanitäter on admin endpoints.
- Doc drift fixed: role catalog endpoint is `GET /roles/catalog`.
- verify green: 454 API + 30 domain + 3 migration tests.
