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

## M5 — Owner decisions recorded, S3 mission V2 (2026-10-07)

- D1–D5 recorded in the product docs: draft-vs-record design (`INCIDENT_REPORT_V2.md` §8), legacy mission data plan
  (`SCHULSANIAPP_V2_SIMPLIFICATION.md` §4.1), role deltas confirmed, deletion-page wording held back.
- Confirmed `0028` was the latest migration on disk and on every local branch before creating `0029_einsatz_v2`.
- Migration `0029`: additive columns, check constraint, two indexes, backfill from the activity log; tested fresh and as
  upgrade with V1 data (legacy plaintext untouched; cross-tenant log/report rows ignored; mutation-checked).
- API: arrive, decision-based complete, reject only for open missions, `view_all` enforced, `reportState`, archive job,
  report submit sets the documentation flag; no new writes of mission plaintext; unknown priority now 400 instead of
  a DB error (found while rewriting create).
- Retention: missions with "Erste Hilfe geleistet" are kept until the report deadline; Löschkonzept row added.
- Client: live mission card and completion question; demo data without mission patient info.
- verify green: 476 API + 30 domain + 5 migration tests. Browser click-through of the full flow as Leitung.

## M6 — S4 report backend and D1 record protection (2026-10-07)

- Migration `0030_bericht_v2` (record flag, archive, discard log, report vitals, two check constraints); all existing
  reports protected; tested fresh and as upgrade (ciphertext and legacy plaintext untouched).
- Retention split into disposable drafts (30 days) and records (5-year rule); tenant-correct mission link; discard log
  12 months. Löschkonzept rows added (owner must agree the AVV annex change before deploy).
- API: monotonic record flag, archive/unarchive, audited discard, `reports.write` gate on drafts, responder validation,
  report vitals endpoints.
- Found on the way: report mission titles were looked up without a tenant filter (fixed); the client sent report
  `location` only as plaintext metadata, so the server must keep accepting it from older apps — V2 client now encrypts it.
- verify green: 495 API + 30 domain + 7 migration tests.

## M7 — S5 report UI (2026-10-07)

- Sectioned V2 editor with progress, completion check, vitals series (tenant setting), timeline, handover, responders,
  read-only view, addendum/correction, archive and audited discard; first-aid question for reports without mission.
- Client data layer: normalized V2 `content` on every decrypted report (V1 converted in memory only), V2 save path;
  the flat V1 save path is gone.
- PDF rewritten on V2 content with wrapping and pagination (the old renderer overflowed a single page).
- Browser click-through of mission → report → complete as Leitung; Node smoke test of the PDF bundle.
- verify green: 495 API + 30 domain + 7 migration tests.

## M8 — S6 administration (2026-10-07)

- Verwaltung: Mitglieder, Rollen (capability levels, advanced view, duplicate, disable, delete with transfer,
  legacy-role badge), Berichte (vitals, open documentation); Settings reduced to personal items.
- Fixed: new admin screens and `privacy-request` showed the raw route name as header; a job test could collide with
  the parallel retention tests.
- Browser click-through as Leitung; verify green twice: 495 API + 30 domain + 7 migration tests.

## M9 — S7 consolidation (2026-10-07)

- Removed machine translation, own activity log (client), colour themes beyond System/Hell/Dunkel (+ teal unlock),
  avatar (+ image picker and photo permission), LOA appeal UI, unused tab labels. Server endpoints that pre-V2 apps
  still call are kept and marked for S8.
- Bug found in browser smoke and fixed: a `useEffect` returned zustand's `set()` Promise → web app crash.
- verify green: 491 API + 30 domain + 7 migration tests (translator tests removed). One unexplained flake in
  `login.http.test.ts`, not reproducible; follow-up proposed.

## M10 — S8 legacy cleanup (2026-10-07)

- Migration `0031`: global role rows deleted, `roles.school_id` NOT NULL; upgrade test; 0028 test pinned to 0028.
- Removed unused generated packages (`api-client-react`, `api-spec`, orval), `ops/agents/`, old PDF script versions;
  archived old audits/research under `docs/archive/`.
- Items that would break pre-V2 apps are listed in the handoff and wait for the owner (minimum supported app version).
- verify green: 491 API + 30 domain + 8 migration tests.

## Recovery after interrupted session (2026-10-07)

- New session after a quota cutoff. Git was authoritative: tree clean at `8b4e92c`; the in-flight work (deletion
  pseudonymisation of V2 columns, D5 review, Bericht terminology) was already committed in `a67d993`, `6f60b5d`, `8b4e92c`.
- Handoff updated with a recovery section; S9 continues (English terms, states/a11y, tablet, S5/S6 gaps).

## M11 — S9 polish (2026-10-07)

- Verwaltung load errors shown as errors with retry (fixed: failed vitals load let one tap overwrite the school's
  vitals; failed open-documentation load hid overdue protected drafts).
- a11y labels on icon-only buttons; read-only report hides empty sections (`sectionHasContent`, domain tests);
  mission title on new mission report; English role name editable; web mission counter layout; typo.
- PDF export kept line breaks/symbols as "?" — fixed and visually checked.
- Browser smoke (local stack, fresh local test account): error states + retry, role rename, tablet 768 px.
- One non-reproducible flake in `auth.params.http.test.ts` (empty body for the known account); test made diagnosable.
- verify green twice: 492 API + 35 domain + 8 migration tests.

## M12 — Owner decisions and release readiness (2026-10-07)

- D1: logout warns about unsaved local reports; Löschkonzept, Anlage 1/3, DSFA, VVT split disposable drafts (30 days)
  from first-aid documentation (5 years); legal-review list in Löschkonzept §5.
- D5: self-deletion of the last owner refused (409 `LAST_OWNER`; before, the school was open to bootstrap takeover by
  the next verified external login); four more user references pseudonymised; deletion page and privacy policy §7
  rewritten to match the implementation (unpublished).
- Member visibility: `GET /incident-reports/responder-candidates` (`reports.write`, id + name, tenant-scoped); new
  responder ids must belong to the school; responder picker in the report editor; removed responders now lose access.
- Minimum app version not decidable without store data; compat paths kept, candidate cutoff and required data in
  `V2_RELEASE_READINESS.md`. D2: no write path confirmed, columns kept.
- Missing measure labels fixed.
- verify green twice: 496 API + 35 domain + 8 migration tests; builds and browser smoke OK. Recommendation READY FOR PR.
