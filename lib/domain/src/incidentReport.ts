// Inhalt eines Einsatzberichts, Schema-Version 2. Der Inhalt liegt nur
// verschluesselt beim Server; Pruefung und Umwandlung laufen deshalb auf dem
// Geraet. Grundlage: docs/product/INCIDENT_REPORT_V2.md.

export const REPORT_SCHEMA_VERSION = 2 as const;

export type PersonType = "student" | "staff" | "visitor" | "other";
export type Avpu = "A" | "V" | "P" | "U";
export type Breathing = "normal" | "difficult" | "hyperventilation" | "absent";
export type Skin = "normal" | "pale" | "flushed" | "cyanotic" | "sweaty";
export type Orientation = "oriented" | "partly" | "disoriented";

export const DISPOSITIONS = [
  "back_to_class", "rest_then_return", "handed_to_staff", "sent_home",
  "picked_up_by_parents", "family_doctor", "ambulance_112", "hospital", "other",
] as const;
export type Disposition = (typeof DISPOSITIONS)[number];

/** Ausgaenge, nach denen die Schule eine Unfallanzeige erstatten muss (DGUV I 202-059, Kap. 5). */
export const ACCIDENT_REPORT_DISPOSITIONS: ReadonlySet<Disposition> = new Set(["family_doctor", "ambulance_112", "hospital"]);
/** Ausgaenge mit Rettungsdienst oder Klinik: dann sind die Uebergabezeiten gefragt. */
export const EMERGENCY_SERVICE_DISPOSITIONS: ReadonlySet<Disposition> = new Set(["ambulance_112", "hospital"]);

export const CATEGORY_SUGGESTIONS = [
  "injury_sport", "fall", "cut_wound", "bruise", "nosebleed", "head_injury",
  "faint", "dizziness", "nausea_vomiting", "headache", "abdominal_pain",
  "allergic_reaction", "asthma", "seizure", "insect_sting", "burn",
  "dental", "psychological", "circulatory",
] as const;

export const MEASURE_SUGGESTIONS = [
  "wound_cleaning", "plaster", "bandage", "cooling", "elevation",
  "recovery_position", "warmth_maintenance", "head_to_toe_exam",
  "infection_risk_explained", "rest", "fluids", "reassurance",
  "immobilization", "monitoring", "emergency_call", "cpr", "aed", "epipen", "inhaler",
] as const;

export const VITAL_KEYS = ["pulse", "respRate", "spo2", "bloodPressure", "temperature", "glucose"] as const;
export type VitalKey = (typeof VITAL_KEYS)[number];
export const DEFAULT_REPORT_VITALS: readonly VitalKey[] = ["pulse", "respRate", "spo2", "bloodPressure", "temperature"];

export function isVitalKey(value: unknown): value is VitalKey {
  return typeof value === "string" && (VITAL_KEYS as readonly string[]).includes(value);
}

/** Plausibilitaetsgrenzen fuer die Eingabe, keine medizinische Bewertung. */
export const VITAL_RANGES = {
  pulse: [20, 250],
  respRate: [4, 80],
  spo2: [50, 100],
  bpSystolic: [50, 260],
  bpDiastolic: [20, 160],
  temperature: [30, 43],
  glucose: [20, 600],
  painScore: [0, 10],
} as const satisfies Record<string, readonly [number, number]>;

export interface VitalsEntry {
  id: string;
  at: string;
  pulse?: number;
  pulseRegular?: boolean;
  respRate?: number;
  spo2?: number;
  bpSystolic?: number;
  bpDiastolic?: number;
  temperature?: number;
  glucose?: number;
  avpu?: Avpu;
  painScore?: number;
}

export interface TimelineEntry {
  id: string;
  at: string;
  text: string;
}

export interface Responder {
  userId?: string;
  name: string;
}

export interface ReportContentV2 {
  schemaVersion: typeof REPORT_SCHEMA_VERSION;
  title?: string;
  patient: {
    firstName?: string;
    lastName?: string;
    identityUnknown?: boolean;
    group?: string;
    type?: PersonType;
    age?: number;
  };
  incident: {
    occurredAt?: string;
    location?: string;
    categories: string[];
    mechanism?: string;
    injuryDescription?: string;
    bodyRegions: string[];
    witnesses?: string;
    noWitnesses?: boolean;
    supervisingTeacher?: string;
  };
  assessment: {
    majorBleeding?: boolean;
    airwayClear?: boolean;
    breathing?: Breathing;
    skin?: Skin;
    avpu?: Avpu;
    orientation?: Orientation;
    painScore?: number;
    painLocation?: string;
    symptoms?: string;
    allergies?: string;
    medications?: string;
    observations?: string;
  };
  vitals: VitalsEntry[];
  care: {
    startedAt?: string;
    measures: string[];
    measuresNotes?: string;
  };
  timeline: TimelineEntry[];
  outcome: {
    disposition?: Disposition;
    endedAt?: string;
    guardiansInformed?: boolean;
    guardiansInformedAt?: string;
    careRefused?: boolean;
    handedOverTo?: string;
    accompaniedBy?: string;
    belongings?: string;
    emergencyServices?: { calledAt?: string; arrivedAt?: string; handoverAt?: string };
    notes?: string;
  };
  responders: Responder[];
  notes?: string;
  /** V1-Angaben ohne V2-Feld; bleiben erhalten und werden nur angezeigt. */
  legacy?: Record<string, unknown>;
}

export type AddendumKind = "addendum" | "correction";

export interface AddendumContent {
  kind: AddendumKind;
  section?: SectionKey;
  authorName: string;
  text: string;
}

export const SECTION_KEYS = [
  "patient", "incident", "assessment", "care", "vitals", "timeline", "outcome", "responders", "notes",
] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

export function emptyReportContent(): ReportContentV2 {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    patient: {},
    incident: { categories: [], bodyRegions: [] },
    assessment: {},
    vitals: [],
    care: { measures: [] },
    timeline: [],
    outcome: {},
    responders: [],
  };
}

function hasValue(v: unknown): boolean {
  if (v === undefined || v === null) return false;
  if (typeof v === "string") return v.trim().length > 0;
  if (typeof v === "number" || typeof v === "boolean") return true;
  if (Array.isArray(v)) return v.some(hasValue);
  if (typeof v === "object") return Object.values(v).some(hasValue);
  return false;
}

/** Ob ein Abschnitt etwas enthaelt. Ein dokumentiertes "Nein" (false) und 0 zaehlen als Inhalt. */
export function sectionHasContent(c: ReportContentV2, section: SectionKey): boolean {
  if (section === "patient") return hasValue(c.patient) || hasValue(c.title);
  return hasValue(c[section]);
}

// --- V1 -> V2 -------------------------------------------------------------

/** Flache Felder eines V1-Berichts, so wie sie im Chiffrat oder als Entwurf vorliegen. */
export type ReportContentV1 = Record<string, unknown>;

/** Feldnamen, die nur V1 kennt; ein Inhalt mit einem davon ist sicher V1. */
const V1_MARKERS = ["patientFirstName", "patientLastName", "category", "description", "measures", "outcome", "pulseBpm", "consciousnessAvpu"];

export function isV2Content(raw: unknown): raw is ReportContentV2 {
  return typeof raw === "object" && raw !== null && (raw as { schemaVersion?: unknown }).schemaVersion === REPORT_SCHEMA_VERSION;
}

function str(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  return t.length > 0 ? t : undefined;
}

function num(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return undefined;
}

function list(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(str).filter((s): s is string => !!s);
  const s = str(v);
  return s ? s.split(",").map((x) => x.trim()).filter(Boolean) : [];
}

function isoOrUndefined(v: unknown): string | undefined {
  const s = str(v);
  if (!s) return undefined;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

/** "HH:MM" am Tag von base (lokale Zeit) als ISO; sonst undefined. */
function clockOnDay(clock: unknown, base: string | undefined): string | undefined {
  const s = str(clock);
  const m = s?.match(/^(\d{1,2})[:.](\d{2})$/);
  if (!m || !base) return undefined;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return undefined;
  const d = new Date(base);
  d.setHours(h, min, 0, 0);
  return d.toISOString();
}

function regularity(v: unknown): boolean | undefined {
  const s = str(v)?.toLowerCase();
  if (!s) return undefined;
  if (["regular", "regelmaessig", "regelmäßig", "ja", "yes"].includes(s)) return true;
  if (["irregular", "unregelmaessig", "unregelmäßig", "nein", "no"].includes(s)) return false;
  return undefined;
}

function avpu(v: unknown): Avpu | undefined {
  return v === "A" || v === "V" || v === "P" || v === "U" ? v : undefined;
}

function personType(v: unknown): PersonType | undefined {
  if (v === "student" || v === "visitor" || v === "other") return v;
  if (v === "teacher" || v === "staff") return "staff";
  return undefined;
}

function disposition(v: unknown): Disposition | undefined {
  return typeof v === "string" && (DISPOSITIONS as readonly string[]).includes(v) ? (v as Disposition) : undefined;
}

function bloodPressure(v: unknown): { bpSystolic?: number; bpDiastolic?: number } {
  const m = str(v)?.match(/^(\d{2,3})\s*\/\s*(\d{2,3})$/);
  return m ? { bpSystolic: Number(m[1]), bpDiastolic: Number(m[2]) } : {};
}

function dropUndefined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

/** V1-Felder ohne V2-Gegenstueck; sie wandern unveraendert nach `legacy`. */
const V1_LEGACY_FIELDS = [
  "patientSex", "patientBirthDate", "emergencyContactName", "emergencyContactPhone",
  "pupilsLeft", "pupilsRight", "pupilReaction",
] as const;

/**
 * Wandelt einen V1-Inhalt in V2. Fuer Anzeige und PDF; ein abgeschlossener
 * V1-Bericht wird dadurch nie neu verschluesselt.
 */
export function fromV1(v1: ReportContentV1, meta: { incidentAt?: string | null; careStartedAt?: string | null } = {}): ReportContentV2 {
  const occurredAt = isoOrUndefined(meta.incidentAt ?? v1["incidentAt"]);
  const vitals: VitalsEntry[] = [];

  const first = dropUndefined<VitalsEntry>({
    id: "v1-1",
    at: occurredAt ?? "",
    pulse: num(v1["pulseBpm"]),
    pulseRegular: regularity(v1["pulseRegular"]),
    respRate: num(v1["respRate"]),
    spo2: num(v1["spo2"]),
    ...bloodPressure(v1["bloodPressure"]),
    avpu: avpu(v1["consciousnessAvpu"]),
    painScore: num(v1["painScore"]),
  });
  if (Object.keys(first).length > 2) vitals.push(first);

  for (const n of [2, 3]) {
    const pulse = num(v1[`recheckPulse${n}`]);
    const pulseRegular = regularity(v1[`recheckRegular${n}`]);
    const clock = str(v1[`recheckTime${n}`]);
    if (pulse === undefined && pulseRegular === undefined) continue;
    vitals.push(dropUndefined<VitalsEntry>({
      id: `v1-${n}`,
      at: clockOnDay(clock, occurredAt) ?? occurredAt ?? "",
      pulse,
      pulseRegular,
    }));
  }

  const timeline: TimelineEntry[] = [];
  const progress = str(v1["progressNotes"]);
  if (progress) timeline.push({ id: "v1-progress", at: occurredAt ?? "", text: progress });

  const signatures = list(v1["signatures"]);
  const legacy: Record<string, unknown> = {};
  for (const key of V1_LEGACY_FIELDS) {
    if (v1[key] !== undefined && v1[key] !== null && v1[key] !== "") legacy[key] = v1[key];
  }
  const breathingText = str(v1["breathing"]);
  const skinText = str(v1["skinColor"]);
  const orientationText = str(v1["orientation"]);
  if (breathingText) legacy["breathing"] = breathingText;
  if (skinText) legacy["skinColor"] = skinText;
  if (orientationText) legacy["orientation"] = orientationText;

  const content: ReportContentV2 = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    title: str(v1["title"]),
    patient: dropUndefined({
      firstName: str(v1["patientFirstName"]),
      lastName: str(v1["patientLastName"]),
      group: str(v1["patientClass"]),
      type: personType(v1["patientType"]),
      age: num(v1["patientAge"]),
    }),
    incident: dropUndefined({
      occurredAt,
      location: str(v1["location"]),
      categories: list(v1["category"]),
      mechanism: str(v1["description"]),
      injuryDescription: str(v1["leadingSymptom"]),
      bodyRegions: list(v1["injurySites"]),
      witnesses: str(v1["witnesses"]),
      supervisingTeacher: str(v1["teacherName"]),
    }),
    assessment: dropUndefined({
      avpu: avpu(v1["consciousnessAvpu"]),
      painScore: num(v1["painScore"]),
      symptoms: str(v1["complaintHistory"]),
      allergies: str(v1["allergies"]),
      medications: str(v1["medications"]),
    }),
    vitals,
    care: dropUndefined({
      startedAt: isoOrUndefined(meta.careStartedAt ?? v1["careStartedAt"]),
      measures: list(v1["measures"]),
      measuresNotes: str(v1["treatmentNotes"]),
    }),
    timeline,
    outcome: dropUndefined({
      disposition: disposition(v1["outcome"]),
      endedAt: isoOrUndefined(v1["careEndedAt"]),
      accompaniedBy: str(v1["accompaniedBy"]),
      belongings: str(v1["handoverProperty"]),
      notes: str(v1["outcomeNotes"]),
    }),
    responders: signatures.map((name) => ({ name })),
  };
  if (Object.keys(legacy).length > 0) content.legacy = legacy;
  return dropUndefined(content);
}

/** Liest einen entschluesselten Inhalt beliebiger Version als V2. */
export function normalizeReportContent(raw: unknown, meta: { incidentAt?: string | null } = {}): ReportContentV2 {
  if (isV2Content(raw)) {
    const base = emptyReportContent();
    return {
      ...base,
      ...raw,
      patient: { ...raw.patient },
      incident: { ...base.incident, ...raw.incident },
      assessment: { ...raw.assessment },
      vitals: Array.isArray(raw.vitals) ? raw.vitals : [],
      care: { ...base.care, ...raw.care },
      timeline: Array.isArray(raw.timeline) ? raw.timeline : [],
      outcome: { ...raw.outcome },
      responders: Array.isArray(raw.responders) ? raw.responders : [],
    };
  }
  if (typeof raw === "object" && raw !== null) return fromV1(raw as ReportContentV1, meta);
  return emptyReportContent();
}

export function isV1Content(raw: unknown): boolean {
  return typeof raw === "object" && raw !== null && !isV2Content(raw) && V1_MARKERS.some((k) => k in raw);
}

// --- Pruefung vor dem Abschliessen -----------------------------------------

export type IssueCode =
  | "patient_name" | "occurred_at" | "location" | "mechanism" | "injury" | "witnesses"
  | "care_started_at" | "measures" | "responders" | "disposition"
  | "vital_out_of_range" | "handover_time" | "guardians" | "accident_report";

export interface ReportIssue {
  code: IssueCode;
  section: SectionKey;
}

export interface CompletionCheck {
  /** Blockieren das Abschliessen: Pflichtangaben nach DGUV V1 § 24 Abs. 6 und Ausgang. */
  errors: ReportIssue[];
  /** Gute Praxis, blockiert nicht. */
  warnings: ReportIssue[];
  /** Hinweise ohne Handlungsbedarf im Bericht (z. B. Unfallanzeige durch die Schule). */
  infos: ReportIssue[];
  /** Anzahl erfuellter und aller Pflichtangaben, fuer die Fortschrittsanzeige. */
  requiredDone: number;
  requiredTotal: number;
}

const has = (s: string | undefined): boolean => !!s && s.trim().length > 0;

function inRange(value: number | undefined, [min, max]: readonly [number, number]): boolean {
  return value === undefined || (value >= min && value <= max);
}

export function vitalsEntryInRange(v: VitalsEntry): boolean {
  return inRange(v.pulse, VITAL_RANGES.pulse)
    && inRange(v.respRate, VITAL_RANGES.respRate)
    && inRange(v.spo2, VITAL_RANGES.spo2)
    && inRange(v.bpSystolic, VITAL_RANGES.bpSystolic)
    && inRange(v.bpDiastolic, VITAL_RANGES.bpDiastolic)
    && inRange(v.temperature, VITAL_RANGES.temperature)
    && inRange(v.glucose, VITAL_RANGES.glucose)
    && inRange(v.painScore, VITAL_RANGES.painScore);
}

export function validateForCompletion(c: ReportContentV2): CompletionCheck {
  const required: [boolean, ReportIssue][] = [
    [
      (has(c.patient.firstName) && has(c.patient.lastName)) || (!!c.patient.identityUnknown && has(c.incident.injuryDescription)),
      { code: "patient_name", section: "patient" },
    ],
    [has(c.incident.occurredAt), { code: "occurred_at", section: "incident" }],
    [has(c.incident.location), { code: "location", section: "incident" }],
    [has(c.incident.mechanism), { code: "mechanism", section: "incident" }],
    [has(c.incident.injuryDescription) || c.incident.categories.length > 0, { code: "injury", section: "incident" }],
    [has(c.incident.witnesses) || !!c.incident.noWitnesses, { code: "witnesses", section: "incident" }],
    [has(c.care.startedAt), { code: "care_started_at", section: "care" }],
    [c.care.measures.length > 0 || has(c.care.measuresNotes), { code: "measures", section: "care" }],
    [c.responders.some((r) => has(r.name)), { code: "responders", section: "responders" }],
    [!!c.outcome.disposition, { code: "disposition", section: "outcome" }],
  ];

  const errors = required.filter(([ok]) => !ok).map(([, issue]) => issue);
  if (!c.vitals.every(vitalsEntryInRange)) errors.push({ code: "vital_out_of_range", section: "vitals" });

  const warnings: ReportIssue[] = [];
  const disposition = c.outcome.disposition;
  if (disposition && EMERGENCY_SERVICE_DISPOSITIONS.has(disposition) && !has(c.outcome.emergencyServices?.handoverAt)) {
    warnings.push({ code: "handover_time", section: "outcome" });
  }
  if (c.patient.type === "student" && c.outcome.guardiansInformed === undefined) {
    warnings.push({ code: "guardians", section: "outcome" });
  }

  const infos: ReportIssue[] = [];
  if (disposition && ACCIDENT_REPORT_DISPOSITIONS.has(disposition)) {
    infos.push({ code: "accident_report", section: "outcome" });
  }

  return {
    errors,
    warnings,
    infos,
    requiredDone: required.filter(([ok]) => ok).length,
    requiredTotal: required.length,
  };
}
