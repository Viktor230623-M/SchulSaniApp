# Feature Simplification Matrix

Basis: `feat/v2-simplification` at `f2bf4c5` (end of the audit stabilization). Every user-visible feature,
screen, setting and notable backend module was reviewed. Classification:

**KEEP** unchanged · **SIMPLIFY** keep the job, reduce the surface · **MERGE** fold into another feature ·
**REMOVE** delete (with a data plan where data exists) · **REDESIGN** same job, new model

The "Stage" column refers to `V2_IMPLEMENTATION_ROADMAP.md`.

## 1. Screens and navigation (client `artifacts/paramedic-app/app`)

| Today | Lines | Decision | V2 | Stage |
|---|---|---|---|---|
| Tab "News" `(tabs)/news` | 1076 | SIMPLIFY | Tab **Neuigkeiten**. Posts, moderation queue for moderators, meeting sign-ups stay. Machine translation is removed. | S2, S7 |
| Tab "Abwesenheit" `(tabs)/loa` | 448 | MERGE | Becomes the **Abwesenheiten** section of tab **Dienst**. One less tab for everyone. | S2 |
| Tab "Dienst" `(tabs)/duty` | 893 | REDESIGN | Tab **Dienst** = roster (week) + absences. The on-duty toggle and the 112 button move to **Einsätze**, because they belong to the live workflow. | S2 |
| Tab "Einsätze" `(tabs)/missions` | 657 | REDESIGN | Tab **Einsätze** = the live screen: on-duty toggle, alarm button, active alarms with accept → on site → complete, today's closed missions. | S2, S3 |
| Tab "Mitteilungen" `(tabs)/notifications` | 274 | MERGE | Removed as a tab. Push history moves to a bell button in the Neuigkeiten header (same screen, different entry point). Live mission alerts already show on Einsätze. | S2 |
| `report/index` (list of reports) | 289 | REDESIGN | Becomes tab **Berichte**: "Offen" (my drafts + missions waiting for a report) first, then completed; filter for Leitung. | S2, S5 |
| `report/[id]` (editor) | 1143 | REDESIGN | Structured, sectioned editor with progressive disclosure (see `INCIDENT_REPORT_V2.md`). | S5 |
| `settings` (personal + all administration) | 1374 | REDESIGN | Split. **Einstellungen** keeps only personal things: profile, sign-in methods, appearance, language, push, privacy request, delete account, legal. All administration moves to **Verwaltung**. | S2, S6 |
| User management inside settings | — | MERGE | **Verwaltung → Mitglieder**: pending approvals, member list, role change, name correction, removal in one list. | S6 |
| `admin/roles` | 640 | REDESIGN | **Verwaltung → Rollen**: roles as capability levels per area; advanced view for single permissions; duplicate, disable, delete with reassignment. | S1, S6 |
| `admin/exports` | 332 | SIMPLIFY | **Verwaltung → Schule → Export**. Interval setting stays (contractual); text explains that the school keeps the PDF for 5 years after export. | S6 |
| `admin/crypto` | 287 | SIMPLIFY | **Verwaltung → Schule → Verschlüsselung**. Technical details stay collapsed. | S6 |
| `admin/sani-activity` (per-member stats) | 415 | SIMPLIFY | **Verwaltung → Statistik**. Counts only, never patient data. | S6 |
| `activity-log` (own mission history) | 309 | MERGE | Removed. Own completed missions show on Einsätze ("Heute") and reports in Berichte. | S7 |
| `privacy-request` | 282 | KEEP | Reached from Einstellungen; the handling list moves to Verwaltung for `privacy.manage`. | S6 |
| Auth screens (`login`, `registrieren`, `schul-code`, `schul-id`, `passwort-*`, `email-bestaetigen`, `name-bestaetigen`, `freischaltung-warten`, `entsperren`, `start`) | ~1.7k | KEEP | Security-critical and recently hardened; out of scope. | — |
| `konto-loeschen`, `lizenz`, `+not-found` | — | KEEP | — | — |
| Demo mode (`services/demo`) | — | KEEP | Store review and landing demo depend on it; demo data follows the V2 roles. | S7 |

## 2. Domain concepts

| Concept | Decision | Rationale |
|---|---|---|
| Six system roles (`owner`, `admin`, `sanitaeter_leitung_admin`, `sanitaeter_leitung`, `teacher`, `sanitaeter`) | REDESIGN | Three default templates **Leitung**, **Sanitäter**, **Lehrkraft**; tenant custom roles; owner becomes an account flag. See `ROLE_SYSTEM_V2.md`. |
| `users.role` as Postgres enum | REDESIGN | Becomes tenant role key (text). This is what makes custom roles assignable at all. |
| Global role rows (`school_id IS NULL`) | REMOVE (S8) | Each tenant gets its own role rows. Templates live in code. |
| Mission `patientInfo` / `notes` (plaintext health data) | REMOVE | No new writes from S3. Legacy values stay visible only with `reports.see_patient_info` and expire with mission retention (12 months). Column drop is an owner-approved contract step. |
| Mission `priority` (high/medium/low) | SIMPLIFY | UI offers "Dringend" on/off (high vs. medium). `low` stays readable. |
| Mission `scheduledFor` | REMOVE (UI) | Default "now + 30 min" has no operational meaning for an alarm. Column kept for history, no longer shown or set. |
| Mission `description` | SIMPLIFY | Optional short operational note ("Was ist passiert?"), explicitly non-clinical. |
| Mission accept/respond/complete | REDESIGN | ALARM → ACCEPT → ON SITE (timestamp) → COMPLETE with "first aid given?" decision. New timestamps `accepted_at`, `arrived_at`, `completed_at`, flag `documentation_required`. |
| Mission auto-archive inside `GET /missions` | SIMPLIFY | Moves into the scheduler; GET has no side effects. |
| Mission dismiss ("not me") | KEEP | Useful for responders; renamed "Nicht verfügbar". |
| Mission reject | SIMPLIFY | Shown as "Abbrechen" (false alarm / not needed) for mission managers. |
| `missions.view_all` (not enforced today) | REDESIGN | Enforced: without it a user sees own alarms, open alarms (if they respond) and their assigned missions. |
| Incident report flat field set + v1 payload | REDESIGN | Versioned, sectioned v2 payload; v1 read and converted on the client. |
| Report status `submitted` | REDESIGN | `completed`; plus `archived`. |
| Report addenda | KEEP | Append-only, attributed — the audit trail for completed reports. Gains a kind (Nachtrag / Korrektur). |
| Machine translation (LibreTranslate) of missions, news, LOA | REMOVE | External service, optional, cached JSON. UI is already bilingual; user content stays in the language it was written. `translations_json` columns stay readable until S8. |
| LOA state `appealed` + appeal note | SIMPLIFY | Kept server-side for existing data. UI: a rejected request can be re-submitted instead of appealed. |
| `notifications.view_all` (see everyone's notifications) | REMOVE | Privacy problem (others' leave decisions, mission notes) without a clear job. |
| `loa.self_approve` | KEEP | Becomes part of the Dienst "verwalten" level only via the advanced view; owners hold it. |
| Themes (8 incl. "teal unlock") | SIMPLIFY | System / Hell / Dunkel. `isTealUnlocked` removed. Stored theme values map to the nearest of the three. |
| Meetings in news | KEEP | Trainings need sign-ups; no separate concept needed. |
| `mission_activity_log` | KEEP | Basis for statistics; anonymised after 2 years by retention. |

## 3. Settings audit

| Setting | Who | Decision | Notes |
|---|---|---|---|
| Theme (8 options) | user | SIMPLIFY | 3 options. |
| Language de/en | user | KEEP | — |
| Push enable | user | KEEP | — |
| Sign-in methods (link/unlink) | user | KEEP | — |
| Avatar image (local only) | user | REMOVE | Stored only on one device; low value. Initials are shown instead. |
| Export interval (semiannual/annual/5y) | tenant | KEEP | Contractual. Shown under Verwaltung → Schule. |
| School join code | tenant/operator | KEEP | Operator provisioning; not in the app UI. |
| Role catalog (create/rename/permissions) | tenant | REDESIGN | Capability levels; advanced view hidden by default. |
| Report vitals (which measurements are offered) | tenant | NEW (ADVANCED) | Only addition. Default: pulse, breathing rate, SpO2, blood pressure, temperature; glucose off. |
| Report retention | — | NOT CONFIGURABLE | Contractual ≥ 5 years; deliberately no setting. |
| Force-update / kill switch / maintenance | operator env | KEEP | Not a tenant setting. |

## 4. Dashboard / home

There is no dashboard today. V2 does **not** add one. The Einsätze tab is the start screen and answers
only "what needs me now": my on-duty state, open alarms, the mission I am on, and missions of mine
that still need a report. Statistics live under Verwaltung, not on the start screen.

## 5. Backend modules

| Module | Decision | Notes |
|---|---|---|
| `routes/auth.ts` (2075 lines) | KEEP | Out of scope; only role-name defaults change (`sanitaeter` default, owner bootstrap → `leitung` + owner flag). |
| `routes/roles.ts` | REDESIGN | Tenant-only scope, duplicate/disable/delete-with-reassign, template catalog endpoint. |
| `routes/users.ts` | SIMPLIFY | Role validation against tenant roles; owner transfer endpoint. |
| `routes/missions.ts` | REDESIGN | S3. |
| `routes/incidentReports.ts` | REDESIGN | S4: lifecycle, archive, addendum kind, schema version. |
| `routes/activity.ts` | SIMPLIFY | Only aggregated statistics remain; `/activity/me` removed with its screen. |
| `routes/notifications.ts` | SIMPLIFY | `view_all` branch removed. |
| `services/translator.ts`, `services/glossary.ts` | REMOVE | With machine translation. |
| `lib/permissions.ts` `hasPermission()` | REMOVE | Dead code (audit M3). |
| `middlewares/auth.ts` `signToken()` | REMOVE | Dead code (audit). |
| `lib/api-client-react`, `lib/api-spec` | REMOVE (S8) | Generated, unused (audit). Removed only after confirming no imports. |
| `routes/webhooks.ts`, `routes/appleNotifications.ts`, `routes/crashReports.ts`, `routes/appStatus.ts`, `jobs/*` | KEEP | Operational. |

## 6. Repository leftovers (from the health check)

| Item | Decision | Stage |
|---|---|---|
| `scripts/build_legal_pdfs*.py` (8 versions) | REMOVE all but latest | S8 |
| `ops/agents/` (other AI tooling) | REMOVE | S8 |
| `ANDROID_READINESS_AUDIT.md`, `APP_STORE_READINESS_AUDIT.md`, `docs/RESEARCH_BEST_PRACTICES*.md` | MOVE to `docs/archive/` | S8 |
| Migration file `0026_gauntlet_crash_reports.sql` | KEEP name | Migration names are history. |

Items in this matrix that need data migrations are tracked in `V2_IMPLEMENTATION_ROADMAP.md`.
