# Incident Report Research: First-aid documentation for school SSD

Research date: 2026-10-07. Sources were read in their current published form (see list at the end).
This is product research, **not legal advice**. Where a statement is a legal or insurance baseline, the
source is named. Everything else is marked as good practice, a product decision, or tenant configuration.

Legend used throughout:

| Tag | Meaning |
|---|---|
| **[MANDATORY]** | Baseline from DGUV rules or Unfallversicherungsträger guidance. The product must support it and must not let a tenant switch it off. |
| **[GOOD PRACTICE]** | Recommended by aid organisations (JRK, ASB/ASJ, …) or Unfallkassen, but not binding. |
| **[PRODUCT]** | Our decision, derived from the two above plus data-protection and UX reasoning. |
| **[TENANT]** | Optional per-school configuration. Must never weaken a [MANDATORY] item. |

---

## 1. Legal / insurance baseline

### 1.1 Every first-aid event must be recorded [MANDATORY]

- DGUV Vorschrift 1 "Grundsätze der Prävention", § 24 Abs. 6: every first-aid service must be recorded
  ("Aufzeichnungen geführt") and the records kept for five years. They are confidential. (Quoted in
  DGUV Information 204-021, p. "Aufzeichnung der Erste-Hilfe-Leistung".)
- DGUV Information 202-059 "Erste Hilfe in Schulen" (2022), chapter 5 "Unfälle dokumentieren":
  accidents that do not need an Unfallanzeige must still be recorded ("im Meldeblock … oder in einer
  PC-Datei"). The record proves the school connection if late effects occur, and it shows that the
  school met its first-aid duty.
- Unfallkasse Berlin ("Eine gute Dokumentation ist wichtig"): even trivial cases (Bagatellfälle)
  must be recorded, because problems can appear later.

**Consequence for the product:** a mission in which first aid was given cannot be closed as
"nothing to document". The documentation duty attaches to the *first-aid event*, not to the alarm.
A false alarm or "no help needed" is not a first-aid event.

### 1.2 Minimum content [MANDATORY]

DGUV I 202-059 ch. 5 lists what the record must show. DGUV I 204-021 (Meldeblock, Jan 2023) has the
same fields as a form. The JRK Arbeitshilfe SSD (ch. 1.8.7) repeats the list for SSD.

| # | Required information | 204-021 field |
|---|---|---|
| 1 | Name of the injured/ill person | Name der verletzten bzw. erkrankten Person |
| 2 | Date and time of the accident / health problem | Datum/Uhrzeit |
| 3 | Location (part of the building) | Ort (Unternehmensteil) |
| 4 | How it happened | Hergang |
| 5 | Type and extent of injury/illness (consequences) | Art und Umfang der Verletzung/Erkrankung |
| 6 | Names of witnesses | Name der Zeugen |
| 7 | Date/time of the first-aid measures | Erste-Hilfe-Leistungen: Datum/Uhrzeit |
| 8 | Type of first-aid measures | Art und Weise der Erste-Hilfe-Maßnahmen |
| 9 | Name(s) of the person(s) who gave first aid | Name des Ersthelfers/der Ersthelferin |

Item 6 is required "if any". The product must let the author state "no witnesses" explicitly instead
of leaving the field empty, so that an empty field is never ambiguous. [PRODUCT]

### 1.3 Retention [MANDATORY]

- At least **five years** (DGUV V1 § 24 Abs. 6; DGUV I 204-021; DGUV I 202-059 ch. 5; DGUV FB Erste
  Hilfe web page "Dokumentation von Erste-Hilfe-Leistungen": "mindestens 5 Jahre").
- For a book (Verbandbuch) the five years run from the **last entry** (UK Berlin; JRK Arbeitshilfe).
  For individual records the conservative reading is five years after the record was made.

**Current implementation (unchanged by V2):** completed reports are deleted by the retention job at
the end of the 6th calendar year before the current year, i.e. ≥ 5 full years after the record year
(`artifacts/api-server/src/lib/retentionRules.ts`). This satisfies the minimum. The values are part of
the Löschkonzept (Anlage 2 of the AVV) and are contractual: they are not changed in V2.

**Tenant configuration must never shorten this.** V2 does not add any retention setting for reports.
[PRODUCT]

The existing PDF export hands completed reports to the school and then deletes them on the server.
After that, the **school** holds the record and is responsible for the five-year retention. The export
screen must say this clearly. [PRODUCT]

### 1.4 Electronic documentation is allowed [MANDATORY conditions]

- DGUV FB Erste Hilfe: electronic documentation is possible "unter geeigneten Bedingungen".
- DGUV I 202-059 explicitly mentions "einer PC-Datei".
- The sources do **not** define the "suitable conditions" in technical detail. Derived from the
  confidentiality requirement and GDPR, the product applies these conditions [PRODUCT]:
  1. Access only for authorised persons (role-based, server-enforced, tenant-isolated).
  2. Content protected from the operator as well (existing end-to-end encryption).
  3. Records cannot be silently altered after completion: corrections are separate, attributed,
     timestamped addenda; the original stays byte-for-byte intact.
  4. Every read access is logged (existing `report_access_log`, 12 months).
  5. The record can be exported in a durable format (PDF) for the five-year retention.

### 1.5 Data protection [MANDATORY]

- The content is health data under **Art. 9 GDPR**. DGUV FB Erste Hilfe: the records must be
  protected against unauthorised access; GDPR and BDSG apply. For public schools the state data-
  protection and school laws apply in addition. The school is the controller.
- DGUV I 204-021 ("Verfahrenshinweis"): collected forms must be kept where unauthorised access is
  avoided.
- Data minimisation (Art. 5 (1) c GDPR) applies: collect what the purpose needs.

### 1.6 Unfallanzeige is a separate, school-level duty [MANDATORY, outside the app]

- DGUV I 202-059 ch. 5: whenever medical treatment is used, the school sends an **Unfallanzeige** to
  the Unfallversicherungsträger **within three days**; serious accidents immediately.
- UK Berlin: an Unfallanzeige is also required when the Rettungsdienst is called, also for illness
  (e.g. fainting, epilepsy), and for fights from age 14.
- JRK Bayern 2025: the school (Schulleitung), not the pupil or parents, fills in and signs it.
- The Unfallanzeige replaces the Meldeblock entry, but SSD should still document every operation.

**Product:** SchulSaniApp does **not** file Unfallanzeigen. When the outcome involves a doctor,
hospital or Rettungsdienst, the report shows a clear hint "Unfallanzeige durch die Schule nötig
(binnen 3 Tagen)". [PRODUCT]

---

## 2. Typical SSD documentation structure [GOOD PRACTICE]

### 2.1 JRK "Einsatzprotokoll Schulsanitätsdienst" (Arbeitshilfe SSD, ch. 4.6)

JRK states that SSD protocols are "nicht bindend" but recommended, partly so that a copy can be handed
to the Rettungsdienst. The template contains, in addition to the mandatory list:

- school, running number (Lfd. Nummer)
- class of the affected person ("aus Klasse")
- time of handover to the Rettungsdienst
- vital functions: consciousness (conscious / unconscious), breathing (free / dyspnoea /
  hyperventilation), circulation (pulse regular / irregular, fast / slow) – *optional*:
  blood pressure (sys/dia) and pulse rate
- pain (no / yes, where)
- remarks: breathing, pain, **Verlauf**
- name, signature, date of the first aider

### 2.2 JRK Bayern "Ausbildungshilfe Schulsanitätsdienst" (2025)

- Ideally SSD documents **every** operation, with a protocol as a checklist so no measure is missed.
- Because of the insurance relevance, documentation should not rest on pupils alone: teachers or the
  office keep the Meldeblock. → In the app, Leitung reviews and completes reports. [PRODUCT]
- Assessment follows **xABCDE**: x (major bleeding), A (airway), B (breathing: rate, effort,
  oxygenation), C (circulation: heart rate, blood pressure, pulse quality, peripheral perfusion),
  D (disability: consciousness, **blood glucose**, paralysis, seizures), E (exposure: body
  temperature, pain, bodycheck). The same scheme structures the handover to the Rettungsdienst.
- Extended SSD training covers blood pressure and pulse oximetry.
- SSD members must use only school equipment per ARGE SSD recommendations.
- "Wer schreibt, bleibt": documenting all findings protects helpers and supports further treatment.
- Pupils receive a notification for their parents after an operation.
- Medications are not given by SSD; the school regulates this separately (DGUV I 202-091).

### 2.3 Parents / guardians and refusal of care [GOOD PRACTICE]

- JRK provides template letters for parents of injured or ill minors.
- JRK provides a declaration for adult pupils who refuse care against advice.
→ The report records *whether and when* guardians were informed and *whether care was refused*.
It does not store guardian contact data, which the school office already holds. [PRODUCT]

### 2.4 Confidentiality of SSD members [GOOD PRACTICE]

JRK Arbeitshilfe ch. 2.1.3: SSD members are bound to confidentiality, including in debriefs where
names are not mentioned. → Statistics in the app never show patient identities. [PRODUCT]

---

## 3. Specific questions

| Topic | Finding | Tag |
|---|---|---|
| First-aider identification | Name of each first aider is required. Multiple helpers are common (JRK template has one signature line per helper). Store user reference **and** a name snapshot so historic reports stay readable after account deletion. | MANDATORY (name) / PRODUCT (snapshot) |
| Vital signs | JRK: consciousness, breathing and pulse quality are core; BP and pulse rate optional. JRK Bayern: SpO2 and BP are trained; glucose and temperature appear in xABCDE. | GOOD PRACTICE |
| Repeated measurements | JRK "Verlauf" remark field; xABCDE re-assessment. Timestamped series are the natural electronic form. | PRODUCT |
| Verlauf | Recommended. A chronological timeline replaces one long remarks field. | GOOD PRACTICE / PRODUCT |
| Rettungsdienst handover | Handover time (JRK). Copy of the protocol for RD (JRK). Call time and arrival time are good practice for later questions. | GOOD PRACTICE |
| Audit / changes | Not specified by DGUV. Confidentiality and evidence purpose imply records must not be silently changed. | PRODUCT (append-only addenda) |
| Blood glucose | Only meaningful with equipment and training. Off by default; a school can enable it. | TENANT |
| Diagnosis | SSD does not diagnose. Fields describe observations ("Art und Umfang", body regions, symptoms), not diagnoses. | PRODUCT |

---

## 4. Resulting requirements for Incident Report V2

1. Fields 1–9 of §1.2 exist as structured fields and are **required to complete** a report.
   "No witnesses" is an explicit choice.
2. Class/group and person type are captured; age only as an optional number. No date of birth in new
   reports (legacy values stay readable). [PRODUCT, data minimisation]
3. Initial assessment follows a simplified xABCDE structure with first-aid wording.
4. Vitals are an optional, timestamped series. Pulse, breathing rate, SpO2, blood pressure and
   temperature are offered. Glucose only when the tenant enables it.
5. Measures are a structured multi-select plus free text.
6. Verlauf is a timeline of timestamped entries.
7. Outcome and handover: disposition, guardians informed, refusal of care, and RD times
   (call, arrival, handover) when the RD was involved. The Unfallanzeige hint appears for
   doctor/hospital/RD outcomes.
8. Responders: user references with name snapshots; at least one is required.
9. Lifecycle: draft → completed (locked) → archived. Corrections only as addenda.
10. Retention stays at the contractual ≥ 5 years; no tenant setting can shorten it.

---

## 5. Open legal / contractual question (owner decision required)

**Drafts are auto-deleted 30 days after the last change** (`retentionRules.ts`, Löschkonzept).
A draft about a real first-aid event may be the *only* record of it. Deleting it after 30 days can
conflict with the five-year duty in §1.3. Changing this alters a contractual promise (Löschkonzept is
part of the AVV), so V2 does **not** change it. V2 adds a visible "overdue draft" warning for Leitung
instead. Recommended owner decision: keep drafts that are linked to a first-aid mission until they are
completed, and amend the Löschkonzept accordingly. See `V2_IMPLEMENTATION_ROADMAP.md` → Open Decisions.

---

## Sources

- DGUV Fachbereich Erste Hilfe, "Dokumentation von Erste-Hilfe-Leistungen",
  https://dguv.de/fb-erstehilfe/themenfelder/dokumentation-von-erste-hilfe-leistungen/index.jsp
- DGUV Information 204-021 "Meldeblock zur Dokumentation von Erste-Hilfe-Leistungen" (Jan 2023),
  https://publikationen.dguv.de/regelwerk/dguv-informationen/765/meldeblock-zur-dokumentation-von-erste-hilfe-leistungen
- DGUV Information 202-059 "Erste Hilfe in Schulen" (Jul 2022), ch. 5,
  https://publikationen.dguv.de/widgets/pdf/download/article/1421
- DGUV Information 202-091 "Medikamentengabe in Schulen",
  https://publikationen.dguv.de/regelwerk/dguv-informationen/902/medikamentengabe-in-schulen
- Unfallkasse Berlin, "Eine gute Dokumentation ist wichtig",
  https://www.unfallkasse-berlin.de/fileadmin/user_data/service/broschueren/informationen-fur-lehrkrafte/Schulsekretariat/Eine_gute_Dokumentation_ist_wichtig.pdf
- Jugendrotkreuz (DRK), "Arbeitshilfe Schulsanitätsdienst" (ch. 1.8.7, 2.1.3, 4.6–4.8),
  https://jugendrotkreuz.de/fileadmin/user_upload/Mediathek_Materialien/Schularbeit/SSD/Arbeitshilfe_SSD_Schulen.pdf
- Bayerisches Jugendrotkreuz, "Ausbildungshilfe Schulsanitätsdienst" (2025), ch. 2.3, 4.2,
  https://jrk-bayern.de/sites/default/files/2025-05/ausbildungshilfe_schulsanitaetsdienst_-_2025.pdf
- Niedersächsisches Kultusministerium with ASB, DLRG, DRK, JUH, MHD and the GUVs,
  "Handreichung Schulsanitätsdienst", https://mk.niedersachsen.de/download/99188
- ASB / ASJ: no separate current German SSD documentation template was found online; the joint
  Niedersachsen handout above is co-authored by the ASB.
