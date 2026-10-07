# Incident Report V2 (Einsatzbericht)

Grounded in `INCIDENT_REPORT_RESEARCH.md`. Mission and report are separate concepts:

- **Mission (Einsatz):** live, operational, minimal, plaintext metadata only. See
  `SCHULSANIAPP_V2_SIMPLIFICATION.md` §4.
- **Incident report (Bericht):** the first-aid documentation. Sensitive. Content is end-to-end
  encrypted with the school DEK, exactly as today. The server stores metadata and ciphertext.

## 1. What stays from V1 (deliberately)

- End-to-end encryption with the existing libsodium school DEK (`crypto_secretbox`), DEK wrapped per
  user (`box_seal`). No new cryptography.
- Optimistic concurrency on drafts (`updatedAt` precondition).
- Completed reports are immutable. Changes are **addenda**: separate rows, server-set author and time,
  own ciphertext, max 50 per report.
- Report access logging (`report_access_log`).
- Retention (contractual): completed ≥ 5 years, drafts 30 days (see Open Decision D1).
- Export → PDF on the client → confirmed download deletes server copies.

## 2. Server metadata (plaintext)

| Column | V2 meaning | Change |
|---|---|---|
| `id`, `school_id` | identity, tenant | — |
| `mission_id` | optional link; several reports may link one mission (several patients) | — |
| `author_id` | creator | — |
| `responder_ids_json` | user ids that may read the report (access rule) | — |
| `status` | `draft` or `submitted` (= **completed**, label "Abgeschlossen") | value kept for deployed clients |
| `archived_at`, `archived_by` | archive flag; archived reports are read-only and hidden from default lists | **new** |
| `incident_at` | event time (needed for retention/export period) | — |
| `location` | **no longer written** by V2 clients (data minimisation; it is inside the ciphertext) | write stopped |
| `content_encrypted`, `content_key_version` | ciphertext of the content payload | — |
| `created_at`, `updated_at`, `submitted_at` | system timestamps | — |

The legacy plaintext health columns (`patient_*`, `pulse_bpm`, …) stay untouched and are never
returned (`withoutReportPlaintext`). Dropping them is an S8 task gated on a production check.

### Lifecycle

```
draft ──complete──▶ completed ──archive──▶ archived
  │                    │  ▲                  │
  │ edit (author,      │  └──unarchive───────┘
  │ responders?,       │
  │ reports.read_all)  └─ addendum (Nachtrag / Korrektur), append-only
```

- **draft:** editable by the author and by `reports.read_all`. Autosaved locally (encrypted at rest
  on the device, existing `incidentDraftStore`), saved to the server on demand.
- **completed:** locked. Requires the completion check (§4). Sets `submitted_at`.
- **archived:** completed reports only, by `reports.read_all`. Reversible. Archive is a list filter,
  not a deletion; retention is unaffected.

Three states, no review/approval state. "Leitung prüft" is not a state: Leitung reads completed
reports and adds a Korrektur addendum if something is wrong.

## 3. Content payload (encrypted) — schema version 2

Defined and validated in `lib/domain/src/incidentReport.ts` (`@workspace/domain`), shared by client
code and tests. The server cannot see or validate it.

```ts
interface ReportContentV2 {
  schemaVersion: 2;
  title?: string;                       // only for reports without a mission
  patient: {
    firstName?: string; lastName?: string;
    identityUnknown?: boolean;          // person could not be identified
    group?: string;                     // class / course / department
    type?: "student" | "staff" | "visitor" | "other";
    age?: number;                       // optional, no date of birth in new reports
  };
  incident: {
    occurredAt?: string;                // ISO
    location?: string;
    categories: string[];               // suggestion keys or free text
    mechanism?: string;                 // Hergang
    injuryDescription?: string;         // Art und Umfang der Verletzung/Erkrankung
    bodyRegions: string[];              // body map keys
    witnesses?: string;
    noWitnesses?: boolean;              // explicit "keine Zeugen"
    supervisingTeacher?: string;        // Aufsicht
  };
  assessment: {                         // simplified xABCDE, first-aid wording
    majorBleeding?: boolean;            // x
    airwayClear?: boolean;              // A
    breathing?: "normal" | "difficult" | "hyperventilation" | "absent";   // B
    skin?: "normal" | "pale" | "flushed" | "cyanotic" | "sweaty";         // C (observation)
    avpu?: "A" | "V" | "P" | "U";       // D
    orientation?: "oriented" | "partly" | "disoriented";
    painScore?: number;                 // 0–10
    painLocation?: string;              // E
    symptoms?: string;                  // what the person reports
    allergies?: string;
    medications?: string;               // own regular medication, as stated by the person
    observations?: string;
  };
  vitals: VitalsEntry[];                // timestamped series, empty by default
  care: {
    startedAt?: string;                 // time of first aid (mandatory field 7)
    measures: string[];                 // structured keys
    measuresNotes?: string;
  };
  timeline: { id: string; at: string; text: string }[];   // Verlauf
  outcome: {
    disposition?: Disposition;
    endedAt?: string;
    guardiansInformed?: boolean; guardiansInformedAt?: string;
    careRefused?: boolean;              // documented refusal (JRK template 4.8)
    handedOverTo?: string;              // person/institution, when not RD
    accompaniedBy?: string;
    belongings?: string;
    emergencyServices?: { calledAt?: string; arrivedAt?: string; handoverAt?: string };
    notes?: string;
  };
  responders: { userId?: string; name: string }[];        // name snapshot keeps history readable
  notes?: string;
  legacy?: Record<string, unknown>;     // V1 values without a V2 field (kept, shown read-only)
}

interface VitalsEntry {
  id: string; at: string;
  pulse?: number; pulseRegular?: boolean;
  respRate?: number; spo2?: number;
  bpSystolic?: number; bpDiastolic?: number;
  temperature?: number; glucose?: number;
  avpu?: "A" | "V" | "P" | "U"; painScore?: number;
}

type Disposition =
  | "back_to_class" | "rest_then_return" | "handed_to_staff" | "sent_home"
  | "picked_up_by_parents" | "family_doctor" | "ambulance_112" | "hospital" | "other";
```

Plausibility ranges (input validation, not diagnosis): pulse 20–250, respRate 4–80, SpO2 50–100,
BP systolic 50–260 / diastolic 20–160, temperature 30–43 °C, glucose 20–600 mg/dl, pain 0–10.

### Addendum payload

`{ kind: "addendum" | "correction", section?: SectionKey, authorName: string, text: string }`.
A correction names the section it corrects. The original content is never rewritten.

### Reading V1 reports

`fromV1(flat)` converts the V1 flat payload on read: patient/incident/assessment fields map 1:1,
the single vitals set becomes the first `VitalsEntry` (at `incidentAt`), `recheck*2/3` become further
entries, `progressNotes` becomes one timeline entry, `signatures` become responders, comma-separated
categories/measures/body regions become arrays. Anything without a V2 field (`patientBirthDate`,
`emergencyContact*`, `pupils*`, `leadingSymptom`, …) goes to `legacy` and is shown read-only.

- Completed V1 reports are **never re-encrypted**: the ciphertext stays byte-for-byte as it was;
  conversion happens only in memory for display and PDF.
- A V1 **draft** is saved as V2 the next time its author saves it.
- No server-side data migration of content is needed (the server cannot read it anyway).

## 4. Completion check (`validateForCompletion`)

Errors block completion; warnings are shown but do not block.

| Requirement | Source | Rule |
|---|---|---|
| Name of the person | DGUV §24(6) | first + last name, or `identityUnknown` with `injuryDescription` |
| Date/time | DGUV | `incident.occurredAt` |
| Location | DGUV | `incident.location` |
| Hergang | DGUV | `incident.mechanism` |
| Art und Umfang | DGUV | `incident.injuryDescription` or ≥ 1 category |
| Witnesses | DGUV | `witnesses` or `noWitnesses` |
| Time of first aid | DGUV | `care.startedAt` |
| Measures | DGUV | ≥ 1 measure or `measuresNotes` |
| First aider name(s) | DGUV | ≥ 1 responder |
| Outcome | product | `outcome.disposition` |
| RD handover time | JRK (good practice) | warning if disposition is `ambulance_112` and `handoverAt` missing |
| Guardians informed | JRK (good practice) | warning for `student` when not answered |
| Unfallanzeige hint | DGUV 202-059 ch. 5 | info for `family_doctor`, `ambulance_112`, `hospital` |

## 5. Tenant configuration (Advanced)

`school_settings.report_vitals` (text array). Default `["pulse","respRate","spo2","bloodPressure","temperature"]`.
Allowed values: the six vitals keys. `glucose` is opt-in. Changing it never hides values already
recorded. Read: every member. Write: `settings.manage`.

No other report settings. Mandatory fields cannot be configured away.

## 6. UX

Sections, in order. "Always" sections are expanded; the others are collapsed with a one-line summary.

| # | Section | Visibility | Notes |
|---|---|---|---|
| 1 | Betroffene Person | always | Name, class, type; age under "mehr". |
| 2 | Ereignis | always | Time (defaults to mission alarm time), place (from mission), categories (chips), Hergang, Art und Umfang, body map, witnesses with "Keine Zeugen" toggle. |
| 3 | Ersteinschätzung | always, compact | Segmented choices for x/A/B/C/D, pain slider; symptoms/allergies/medication under "mehr". |
| 4 | Maßnahmen | always | Start time, measure chips, notes. |
| 5 | Vitalwerte | collapsed | "Messung hinzufügen" adds a timestamped row with the tenant's vitals. |
| 6 | Verlauf | collapsed | "Eintrag jetzt" adds a timestamped line. |
| 7 | Ausgang & Übergabe | always | Disposition; RD times appear only for ambulance/hospital; guardians; refusal. |
| 8 | Helfer | always | Pre-filled with me (+ mission responder); add team members or a free name. |
| 9 | Notizen | collapsed | Free text. |

- Progress: "7 von 10 Pflichtangaben" with a list that jumps to the missing field.
- Tablet/desktop (≥ 768 pt): section index on the left, content on the right. Phone: one column with a
  sticky section bar.
- Completed reports render read-only in the same sections, followed by addenda/corrections.
- Keyboard: numeric keyboards for vitals, "next" moves to the next field.

## 7. Authorisation

| Action | Rule |
|---|---|
| Create | `reports.write` |
| Read | author, listed responders, or `reports.read_all` (unchanged) |
| Edit draft | author or `reports.read_all` |
| Complete | author or `reports.read_all` |
| Addendum / correction | anyone who can read it |
| Archive / unarchive | `reports.read_all` |
| Decrypt | holds a DEK wrap (granted by `reports.read_all` + `reports.see_patient_info`, unchanged) |

All queries filter on the actor's `school_id`.
