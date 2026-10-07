# SchulSaniApp V2: Simplification Architecture

**Simpler product, same or stronger safety.** Navigation, roles, settings, the live mission flow and
administration get simpler. Authorisation, tenant isolation, encryption, auditability and documentation
quality stay as they are or get stricter.

Companion documents:
[research](INCIDENT_REPORT_RESEARCH.md) · [feature matrix](FEATURE_SIMPLIFICATION_MATRIX.md) ·
[roles](ROLE_SYSTEM_V2.md) · [report](INCIDENT_REPORT_V2.md) · [roadmap](V2_IMPLEMENTATION_ROADMAP.md)

## 1. Personas and their jobs

| Persona | Default role | Jobs |
|---|---|---|
| Teacher (Lehrkraft) | `lehrkraft` | Call the SSD quickly and see that someone is coming. Read announcements. |
| School paramedic (Sanitäter) | `sanitaeter` | Be on duty, get alarmed, accept, help, document, see the roster, request absence. |
| Leitung (supervising teacher / SSD lead) | `leitung` | Everything a Sanitäter does, plus see all missions and reports, plan duty, manage members and roles, publish news, look after school settings. |
| Owner | any role + owner flag | Ownership transfer and last-resort recovery. Not a daily persona. |

## 2. Navigation

Tabs are derived from permissions on the client. The server enforces every action independently.

| Tab | Content | Visible when |
|---|---|---|
| **Einsätze** | On-duty toggle, alarm button, my current mission, open alarms, today's closed missions, missions waiting for my report, 112 button | always |
| **Berichte** | "Offen" (my drafts, missions needing a report), completed, archive filter (Leitung) | `reports.write` or `reports.read_all` |
| **Dienst** | Week roster, absences (request / review) | `loa.create`, `loa.moderate` or `roster.manage` |
| **Neuigkeiten** | Posts, meetings, review queue (moderators); bell → push history | always |
| **Verwaltung** | Mitglieder · Rollen · Schule (Export, Verschlüsselung, Berichte-Einstellungen, Datenschutzanfragen) · Statistik | any of `users.read_all`, `users.read_pending`, `roles.manage`, `settings.manage`, `privacy.manage`, `activity.view`, or export rights |

Personal **Einstellungen** (profile, sign-in methods, appearance, language, push, privacy request,
delete account, legal) open from the avatar button in each tab header. They are not a tab.

Resulting tab counts: **Lehrkraft 2** (Einsätze, Neuigkeiten) · **Sanitäter 4** · **Leitung 5**.
Today every user sees five tabs, and administration is hidden in the settings screen.

Removed entry points: the Mitteilungen tab (now a bell in Neuigkeiten), the Abwesenheit tab (part of
Dienst), the own activity log (Einsätze/Berichte cover it), and settings as the admin hub.

## 3. Information architecture rules

1. One place per job. No admin action is reachable from two screens.
2. Visibility follows permissions, never role names. The client reads `user.permissions`; there is no
   role-name check in client code.
3. No dashboard of counters. The start screen shows only what needs action now.
4. Technical details (keys, DEK versions, permission keys) appear only in collapsed "Details" or the
   advanced role view.

## 4. Mission V2 (Einsatz)

### Flow

```
ALARM ──accept──▶ ACCEPTED ──on site──▶ (arrived_at set) ──complete──▶ COMPLETED
  │                  │                                         │
  └──cancel──▶ CANCELLED (missions.moderate)                    ├─ "Erste Hilfe geleistet" → documentation_required = true → report
                                                               └─ "Keine Hilfe nötig / Fehlalarm" → documentation_required = false
```

- **ALARM** (`pending`): who (requester), where (location, required), what (title/keyword),
  optional short non-clinical note, urgent flag. Push to on-duty members with
  `missions.receive_alerts`.
- **ACCEPT** (`accepted`, `accepted_at`): one atomic conditional UPDATE (unchanged guarantee).
- **ON SITE** (`arrived_at`): one tap; no status change, only a timestamp. Shown as "vor Ort".
- **COMPLETE** (`completed`, `completed_at`): one question: "Wurde Erste Hilfe geleistet?"
  Yes → `documentation_required = true` and the report opens pre-filled (mission link, time, place,
  responder). No → reason "Keine Hilfe nötig" / "Fehlalarm", no report.
- **CANCEL** (`rejected`, label "Abgebrochen"): `missions.moderate`.
- "Nicht verfügbar" (dismiss) hides an alarm for one responder (unchanged).

The responder can complete the mission **before** writing the report. The report is a separate task
that shows up in Einsätze ("Bericht fehlt") and Berichte ("Offen") until a report linked to the mission
is completed.

### Data

| Field | V2 |
|---|---|
| `title`, `location`, `description` (non-clinical note), `priority` (urgent: high / normal: medium) | kept |
| `status`, `requested_at`, `requested_by`, `assigned_paramedic_id` | kept |
| `accepted_at`, `arrived_at`, `completed_at` | **new** timestamps |
| `documentation_required` (bool, null until completed), `close_reason` (`no_help_needed` / `false_alarm`) | **new** |
| `patient_info`, `notes` | **no new writes**. Legacy values stay visible only with `reports.see_patient_info` and expire with mission retention (12 months). Column drop in S8 after owner sign-off. |
| `scheduled_for` | no longer set or shown (DB default keeps the column valid) |
| `translations_json` | no longer written |

### Visibility (`GET /missions`)

- `missions.view_all`: all missions of the tenant.
- otherwise: missions I requested, missions assigned to me, and — if I hold `missions.respond` —
  open (`pending`) alarms.
- Each mission carries `reportState`: `none` / `draft` / `completed` for missions with
  `documentation_required`, computed from linked reports (metadata only).
- Auto-archiving of stale `pending`/`accepted` missions moves from the GET handler into the
  scheduler job.

## 5. Settings

Personal settings: appearance (System/Hell/Dunkel), language, push, sign-in methods, profile.
Tenant settings: export interval (contractual), report vitals (advanced), encryption keys.
Nothing else is configurable. Report retention is deliberately **not** a setting.

## 6. Security invariants (must hold after every stage)

1. Patient-data response filtering: missions leave the API only through `serializeMission`; report
   rows only through `withoutReportPlaintext`.
2. Privilege-escalation prevention: subset grant rule; owner-only actions; self-target block;
   lockout guard in the same transaction.
3. Tenant isolation: every query on tenant data filters on `school_id` from the session, never from
   the request. Role keys resolve only inside the actor's tenant.
4. Atomic mission acceptance (single conditional UPDATE).
5. Anti-account-enumeration on `/auth/params`.
6. LOA self-approval only with `loa.self_approve`.
7. `/healthz` works in ESM dev and prod.
8. Dependency audit gate, secret scan, compliance checks (`pnpm run verify`).
9. Reports: E2E encryption, immutable after completion, addenda append-only, access logged.
