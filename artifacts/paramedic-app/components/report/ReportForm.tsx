import * as Crypto from "expo-crypto";
import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";

import {
  CATEGORY_SUGGESTIONS,
  DISPOSITIONS,
  EMERGENCY_SERVICE_DISPOSITIONS,
  MEASURE_SUGGESTIONS,
  VITAL_RANGES,
  vitalsEntryInRange,
  type Avpu,
  type Breathing,
  type Disposition,
  type Orientation,
  type PersonType,
  type ReportContentV2,
  type ReportIssue,
  type SectionKey,
  type Skin,
  type VitalKey,
  type VitalsEntry,
  sectionHasContent,
} from "@workspace/domain";
import BodyMap, { BODY_REGION_KEYS } from "@/components/BodyMap";
import { DatePickerField } from "@/components/DatePickerField";
import { t } from "@/constants/i18n";
import { getTheme } from "@/constants/theme";
import type { AppLanguage } from "@/models";
import { useAppStore } from "@/store/useAppStore";
import {
  ActionLink,
  Chip,
  Choice,
  FocusableReportInput,
  Field,
  MultiChips,
  NumberField,
  ReadOnly,
  Section,
  TimeField,
  YesNo,
  styles,
  type Option,
} from "./parts";

type Content = ReportContentV2;

const ALWAYS_OPEN: ReadonlySet<SectionKey> = new Set(["patient", "incident", "assessment", "care", "outcome", "responders"]);

export interface ReportFormProps {
  content: Content;
  onChange: (next: Content) => void;
  editable: boolean;
  lang: AppLanguage;
  /** Vitalwerte, die die Schule anbietet; bereits erfasste Werte bleiben immer sichtbar. */
  vitalKeys: readonly VitalKey[];
  /** Name des angemeldeten Kontos fuer "Mich hinzufuegen". */
  me?: { userId: string; name: string };
  /** Auswahl aus dem Team (reduzierte Liste: nur Kennung und Name). */
  team?: readonly { userId: string; name: string }[];
  /** Meldet die Position jedes Abschnitts, damit die Fehlerliste dorthin springen kann. */
  onSectionLayout?: (section: SectionKey, y: number) => void;
  /** Von aussen geoeffneter Abschnitt (Sprung aus der Fehlerliste). */
  focusSection?: SectionKey | null;
  /** Fehlender Wert, zu dem die Fehlerliste den Fokus verschiebt. */
  focusIssue?: ReportIssue | null;
  focusRequestId?: number;
  /** Berichte ohne Einsatz tragen einen eigenen Namen. */
  withTitle: boolean;
}

function fmtTime(iso: string | undefined, lang: AppLanguage): string {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString(lang === "de" ? "de-DE" : "en-GB", { hour: "2-digit", minute: "2-digit" });
}

function firstOutOfRangeVitalKey(content: Content): string | undefined {
  for (const entry of content.vitals) {
    const readings: [string, number | undefined, readonly [number, number]][] = [
      ["pulse", entry.pulse, VITAL_RANGES.pulse],
      ["respRate", entry.respRate, VITAL_RANGES.respRate],
      ["spo2", entry.spo2, VITAL_RANGES.spo2],
      ["bpSystolic", entry.bpSystolic, VITAL_RANGES.bpSystolic],
      ["bpDiastolic", entry.bpDiastolic, VITAL_RANGES.bpDiastolic],
      ["temperature", entry.temperature, VITAL_RANGES.temperature],
      ["glucose", entry.glucose, VITAL_RANGES.glucose],
      ["painScore", entry.painScore, VITAL_RANGES.painScore],
    ];
    const invalid = readings.find(([, value, [min, max]]) => value !== undefined && (value < min || value > max));
    if (invalid) return `${entry.id}:${invalid[0]}`;
  }
  return undefined;
}

export default function ReportForm({ content: c, onChange, editable, lang, vitalKeys, me, team, onSectionLayout, focusSection, focusIssue, focusRequestId, withTitle }: ReportFormProps) {
  const theme = getTheme(useAppStore((s) => s.theme));
  const tr = (k: string) => t(`report.v2.${k}`, lang);
  const opts = <T extends string>(keys: readonly T[], group: string): Option<T>[] =>
    keys.map((k) => ({ key: k, label: t(`report.v2.${group}.${k}`, lang) }));
  const [opened, setOpened] = useState<Set<SectionKey>>(new Set());
  const [moreOpen, setMoreOpen] = useState<Set<string>>(new Set());
  // Lesend leere Abschnitte weglassen; beim Schreiben bleiben alle sichtbar.
  const shown = (s: SectionKey) => editable || sectionHasContent(c, s);
  const isOpen = (s: SectionKey) => ALWAYS_OPEN.has(s) || opened.has(s) || focusSection === s || (focusIssue?.code === "patient_name" && c.patient.identityUnknown && s === "incident") || !editable;
  const toggle = (s: SectionKey) => setOpened((prev) => {
    const next = new Set(prev);
    if (next.has(s)) next.delete(s); else next.add(s);
    return next;
  });
  const more = (key: string) => moreOpen.has(key) || !editable;
  const moreToggle = (id: string) => editable ? (
    <Pressable
      onPress={() => setMoreOpen((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; })}
      accessibilityRole="button"
      accessibilityLabel={moreOpen.has(id)
        ? `${lang === "de" ? "Weniger Angaben zu" : "Show fewer details for"} ${tr(`sections.${id}`)}`
        : `${lang === "de" ? "Weitere Angaben zu" : "Show more details for"} ${tr(`sections.${id}`)}`}
      accessibilityState={{ expanded: moreOpen.has(id) }}
      style={{ minHeight: 44, justifyContent: "center" }}
    >
      <Text style={{ color: theme.action, fontFamily: "Inter_500Medium" }}>{moreOpen.has(id) ? tr("less") : tr("more")}</Text>
    </Pressable>
  ) : null;

  const set = <K extends keyof Content>(key: K, value: Content[K]) => onChange({ ...c, [key]: value });
  const patient = (p: Partial<Content["patient"]>) => set("patient", { ...c.patient, ...p });
  const incident = (p: Partial<Content["incident"]>) => set("incident", { ...c.incident, ...p });
  const assessment = (p: Partial<Content["assessment"]>) => set("assessment", { ...c.assessment, ...p });
  const care = (p: Partial<Content["care"]>) => set("care", { ...c.care, ...p });
  const outcome = (p: Partial<Content["outcome"]>) => set("outcome", { ...c.outcome, ...p });
  const ems = (p: NonNullable<Content["outcome"]["emergencyServices"]>) =>
    outcome({ emergencyServices: { ...c.outcome.emergencyServices, ...p } });
  const text = (v: string) => (v.trim() === "" ? undefined : v);

  const base = c.incident.occurredAt;
  const focusFor = (code: ReportIssue["code"]) => focusIssue?.code === code ? focusRequestId : undefined;
  const invalidVitalKey = focusIssue?.code === "vital_out_of_range" ? firstOutOfRangeVitalKey(c) : undefined;
  const responderFocusIndex = focusIssue?.code === "responders"
    ? c.responders.findIndex((responder) => !responder.userId && !responder.name.trim())
    : -1;
  const needsFocusResponder = focusIssue?.code === "responders"
    && responderFocusIndex < 0
    && !c.responders.some((responder) => !responder.userId && responder.name.trim());
  const layout = (s: SectionKey) => (y: number) => onSectionLayout?.(s, y);
  const categoryOptions: Option<string>[] = CATEGORY_SUGGESTIONS.map((k) => ({ key: k, label: t(`report.categories.${k}`, lang) }));
  const measureOptions: Option<string>[] = MEASURE_SUGGESTIONS.map((k) => {
    const label = t(`report.measureLabels.${k}`, lang);
    return { key: k, label: label.startsWith("report.") ? k : label };
  });
  const regionLabel = (k: string) => t(`report.bodyRegions.${k}`, lang);
  const shownVitals = new Set<VitalKey>(vitalKeys);
  for (const v of c.vitals) {
    if (v.pulse !== undefined) shownVitals.add("pulse");
    if (v.respRate !== undefined) shownVitals.add("respRate");
    if (v.spo2 !== undefined) shownVitals.add("spo2");
    if (v.bpSystolic !== undefined || v.bpDiastolic !== undefined) shownVitals.add("bloodPressure");
    if (v.temperature !== undefined) shownVitals.add("temperature");
    if (v.glucose !== undefined) shownVitals.add("glucose");
  }
  const setVital = (id: string, p: Partial<VitalsEntry>) =>
    set("vitals", c.vitals.map((v) => (v.id === id ? { ...v, ...p } : v)));

  return (
    <View style={{ gap: 12 }}>
      {/* 1 Betroffene Person */}
      {shown("patient") && (
        <Section title={tr("sections.patient")} open={isOpen("patient")} onLayout={layout("patient")} readOnly={!editable}>
          {withTitle && (
            <Field label={tr("reportTitle")} value={c.title} editable={editable} onChange={(v) => set("title", text(v))}
              placeholder={t("report.walkinNamePlaceholder", lang)} />
          )}
          <View style={{ width: !editable ? "100%" : undefined, flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Field label={tr("firstName")} value={c.patient.firstName} editable={editable} fullWidth
                focusRequest={!c.patient.identityUnknown && !c.patient.firstName?.trim() ? focusFor("patient_name") : undefined}
                onChange={(v) => patient({ firstName: text(v) })} />
            </View>
            <View style={{ flex: 1 }}>
              <Field label={tr("lastName")} value={c.patient.lastName} editable={editable} fullWidth
                focusRequest={!c.patient.identityUnknown && !!c.patient.firstName?.trim() && !c.patient.lastName?.trim() ? focusFor("patient_name") : undefined}
                onChange={(v) => patient({ lastName: text(v) })} />
            </View>
          </View>
          <YesNo label={tr("identityUnknown")} yes={tr("yes")} no={tr("no")} editable={editable}
            value={c.patient.identityUnknown} onChange={(v) => patient({ identityUnknown: v })} />
          <Field label={tr("group")} value={c.patient.group} editable={editable} onChange={(v) => patient({ group: text(v) })}
            placeholder={t("report.placeholders.patientClass", lang)} />
          <Choice<PersonType> label={tr("personType")} options={opts(["student", "staff", "visitor", "other"] as const, "personTypes")}
            value={c.patient.type} editable={editable} onChange={(v) => patient({ type: v })} />
          {moreToggle("patient")}
          {more("patient") && (
            <NumberField label={tr("age")} value={c.patient.age} editable={editable} range={[0, 120]} onChange={(v) => patient({ age: v })} />
          )}
        </Section>
      )}

      {/* 2 Ereignis */}
      {shown("incident") && (
        <Section title={tr("sections.incident")} open={isOpen("incident")} onLayout={layout("incident")} readOnly={!editable}>
          {editable ? (
            <View style={{ gap: 8 }}>
              <DatePickerField
                label={tr("occurredAt")}
                focusRequest={focusFor("occurred_at")}
                value={base ? new Date(base) : new Date()}
                onChange={(d) => {
                  const prev = base ? new Date(base) : new Date();
                  d.setHours(prev.getHours(), prev.getMinutes(), 0, 0);
                  incident({ occurredAt: d.toISOString() });
                }}
              />
              <TimeField label={tr("time")} value={base} base={base} editable nowLabel={tr("now")}
                onChange={(v) => incident({ occurredAt: v })} />
            </View>
          ) : base ? (
            <ReadOnly label={tr("occurredAt")} value={new Date(base).toLocaleString(lang === "de" ? "de-DE" : "en-GB", { dateStyle: "medium", timeStyle: "short" })} />
          ) : null}
          <Field label={tr("location")} value={c.incident.location} editable={editable} focusRequest={focusFor("location")} onChange={(v) => incident({ location: text(v) })}
            placeholder={t("report.placeholders.location", lang)} />
          <MultiChips label={tr("categories")} options={categoryOptions} values={c.incident.categories} editable={editable}
            onChange={(v) => incident({ categories: v })} freePlaceholder={t("report.categoryPlaceholder", lang)} />
          <Field label={tr("mechanism")} value={c.incident.mechanism} editable={editable} multiline
            focusRequest={focusFor("mechanism")} placeholder={tr("mechanismPlaceholder")} onChange={(v) => incident({ mechanism: text(v) })} />
          <Field label={tr("injuryDescription")} value={c.incident.injuryDescription} editable={editable} multiline
            focusRequest={focusFor("injury") ?? (focusIssue?.code === "patient_name" && c.patient.identityUnknown ? focusRequestId : undefined)} onChange={(v) => incident({ injuryDescription: text(v) })} />
          {editable ? (
            <View style={styles.field}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>{tr("bodyRegions")}</Text>
              <BodyMap
                value={c.incident.bodyRegions.map(regionLabel).join(", ")}
                labelFor={regionLabel}
                frontLabel={t("report.bodyFront", lang)}
                backLabel={t("report.bodyBack", lang)}
                onChange={(next) => {
                  const labels = next.split(",").map((s) => s.trim()).filter(Boolean);
                  incident({
                    bodyRegions: labels.map((l) => BODY_REGION_KEYS.find((k) => regionLabel(k) === l) ?? l),
                  });
                }}
              />
            </View>
          ) : c.incident.bodyRegions.length > 0 ? (
            <ReadOnly label={tr("bodyRegions")} value={c.incident.bodyRegions.map((k) => { const l = regionLabel(k); return l.startsWith("report.") ? k : l; }).join(", ")} fullWidth />
          ) : null}
          <Field label={tr("witnesses")} value={c.incident.witnesses} editable={editable && !c.incident.noWitnesses}
            focusRequest={focusFor("witnesses")} onChange={(v) => incident({ witnesses: text(v) })} placeholder={t("report.witnessesPlaceholder", lang)} />
          <YesNo label={tr("noWitnesses")} yes={tr("yes")} no={tr("no")} editable={editable}
            value={c.incident.noWitnesses} onChange={(v) => incident({ noWitnesses: v, ...(v ? { witnesses: undefined } : {}) })} />
          {moreToggle("incident")}
          {more("incident") && (
            <Field label={tr("supervisingTeacher")} value={c.incident.supervisingTeacher} editable={editable}
              onChange={(v) => incident({ supervisingTeacher: text(v) })} placeholder={t("report.placeholders.teacherName", lang)} />
          )}
        </Section>
      )}

      {/* 3 Ersteinschaetzung */}
      {shown("assessment") && (
        <Section title={tr("sections.assessment")} open={isOpen("assessment")} onLayout={layout("assessment")} readOnly={!editable}>
          <YesNo label={tr("majorBleeding")} yes={tr("yes")} no={tr("no")} editable={editable}
            value={c.assessment.majorBleeding} onChange={(v) => assessment({ majorBleeding: v })} />
          <YesNo label={tr("airwayClear")} yes={tr("yes")} no={tr("no")} editable={editable}
            value={c.assessment.airwayClear} onChange={(v) => assessment({ airwayClear: v })} />
          <Choice<Breathing> label={tr("breathing")} options={opts(["normal", "difficult", "hyperventilation", "absent"] as const, "breathingOptions")}
            value={c.assessment.breathing} editable={editable} onChange={(v) => assessment({ breathing: v })} />
          <Choice<Skin> label={tr("skin")} options={opts(["normal", "pale", "flushed", "cyanotic", "sweaty"] as const, "skinOptions")}
            value={c.assessment.skin} editable={editable} onChange={(v) => assessment({ skin: v })} />
          <Choice<Avpu> label={tr("avpu")} options={(["A", "V", "P", "U"] as const).map((k) => ({ key: k, label: k }))}
            value={c.assessment.avpu} editable={editable} onChange={(v) => assessment({ avpu: v })} />
          <Choice<Orientation> label={tr("orientation")} options={opts(["oriented", "partly", "disoriented"] as const, "orientationOptions")}
            value={c.assessment.orientation} editable={editable} onChange={(v) => assessment({ orientation: v })} />
          <Choice<string> label={tr("painScore")}
            options={Array.from({ length: 11 }, (_, i) => ({ key: String(i), label: String(i) }))}
            value={c.assessment.painScore === undefined ? undefined : String(c.assessment.painScore)}
            editable={editable} onChange={(v) => assessment({ painScore: v === undefined ? undefined : Number(v) })} />
          <Field label={tr("painLocation")} value={c.assessment.painLocation} editable={editable}
            onChange={(v) => assessment({ painLocation: text(v) })} />
          {moreToggle("assessment")}
          {more("assessment") && (
            <>
              <Field label={tr("symptoms")} value={c.assessment.symptoms} editable={editable} multiline onChange={(v) => assessment({ symptoms: text(v) })} />
              <Field label={tr("allergies")} value={c.assessment.allergies} editable={editable} onChange={(v) => assessment({ allergies: text(v) })} />
              <Field label={tr("medications")} value={c.assessment.medications} editable={editable} onChange={(v) => assessment({ medications: text(v) })} />
              <Field label={tr("observations")} value={c.assessment.observations} editable={editable} multiline onChange={(v) => assessment({ observations: text(v) })} />
            </>
          )}
        </Section>
      )}

      {/* 4 Massnahmen */}
      {shown("care") && (
        <Section title={tr("sections.care")} open={isOpen("care")} onLayout={layout("care")} readOnly={!editable}>
          <TimeField label={tr("careStartedAt")} value={c.care.startedAt} base={base} editable={editable} nowLabel={tr("now")}
            focusRequest={focusFor("care_started_at")} onChange={(v) => care({ startedAt: v })} />
          <MultiChips label={tr("measures")} options={measureOptions} values={c.care.measures} editable={editable}
            focusRequest={focusFor("measures")} onChange={(v) => care({ measures: v })} freePlaceholder={t("report.measuresPlaceholder", lang)} />
          <Field label={tr("measuresNotes")} value={c.care.measuresNotes} editable={editable} multiline
            onChange={(v) => care({ measuresNotes: text(v) })} />
        </Section>
      )}

      {/* 5 Vitalwerte */}
      {shown("vitals") && (
        <Section
          title={tr("sections.vitals")}
          summary={c.vitals.length > 0 ? `${c.vitals.length} × · ${fmtTime(c.vitals[c.vitals.length - 1]!.at, lang)}` : undefined}
          open={isOpen("vitals")}
          onToggle={editable ? () => toggle("vitals") : undefined}
          onLayout={layout("vitals")} readOnly={!editable}
        >
          {c.vitals.map((v) => (
            <View key={v.id} style={{ width: !editable ? "100%" : undefined, gap: 8, borderTopWidth: 1, borderTopColor: theme.cardBorder, paddingTop: 8 }}>
              <TimeField label={tr("time")} value={v.at} base={base} editable={editable} nowLabel={tr("now")}
                onChange={(at) => at && setVital(v.id, { at })} />
              {!vitalsEntryInRange(v) && <Text style={{ color: theme.danger, fontFamily: "Inter_500Medium" }}>{tr("outOfRange")}</Text>}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {shownVitals.has("pulse") && (
                  <View style={{ minWidth: 120, flex: 1 }}>
                    <NumberField label={tr("pulse")} value={v.pulse} editable={editable} focusRequest={invalidVitalKey === `${v.id}:pulse` ? focusFor("vital_out_of_range") : undefined} range={VITAL_RANGES.pulse} onChange={(n) => setVital(v.id, { pulse: n })} />
                  </View>
                )}
                {shownVitals.has("respRate") && (
                  <View style={{ minWidth: 120, flex: 1 }}>
                    <NumberField label={tr("respRate")} value={v.respRate} editable={editable} focusRequest={invalidVitalKey === `${v.id}:respRate` ? focusFor("vital_out_of_range") : undefined} range={VITAL_RANGES.respRate} onChange={(n) => setVital(v.id, { respRate: n })} />
                  </View>
                )}
                {shownVitals.has("spo2") && (
                  <View style={{ minWidth: 120, flex: 1 }}>
                    <NumberField label={tr("spo2")} value={v.spo2} editable={editable} focusRequest={invalidVitalKey === `${v.id}:spo2` ? focusFor("vital_out_of_range") : undefined} range={VITAL_RANGES.spo2} onChange={(n) => setVital(v.id, { spo2: n })} />
                  </View>
                )}
                {shownVitals.has("bloodPressure") && (
                  <View style={{ minWidth: 200, flex: 2, gap: 4 }}>
                    <Text style={{ color: theme.textSecondary, fontFamily: "Inter_500Medium", fontSize: 14 }}>{tr("bloodPressure")}</Text>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <View style={{ flex: 1 }}>
                        <NumberField label={lang === "de" ? "sys" : "systolic"} accessibilityLabel={`${tr("bloodPressure")}, ${lang === "de" ? "systolisch" : "systolic"}`} value={v.bpSystolic} editable={editable} focusRequest={invalidVitalKey === `${v.id}:bpSystolic` ? focusFor("vital_out_of_range") : undefined} range={VITAL_RANGES.bpSystolic} onChange={(n) => setVital(v.id, { bpSystolic: n })} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <NumberField label={lang === "de" ? "dia" : "diastolic"} accessibilityLabel={`${tr("bloodPressure")}, ${lang === "de" ? "diastolisch" : "diastolic"}`} value={v.bpDiastolic} editable={editable} focusRequest={invalidVitalKey === `${v.id}:bpDiastolic` ? focusFor("vital_out_of_range") : undefined} range={VITAL_RANGES.bpDiastolic} onChange={(n) => setVital(v.id, { bpDiastolic: n })} />
                      </View>
                    </View>
                  </View>
                )}
                {shownVitals.has("temperature") && (
                  <View style={{ minWidth: 120, flex: 1 }}>
                    <NumberField label={tr("temperature")} value={v.temperature} editable={editable} focusRequest={invalidVitalKey === `${v.id}:temperature` ? focusFor("vital_out_of_range") : undefined} decimal range={VITAL_RANGES.temperature} onChange={(n) => setVital(v.id, { temperature: n })} />
                  </View>
                )}
                {shownVitals.has("glucose") && (
                  <View style={{ minWidth: 120, flex: 1 }}>
                    <NumberField label={tr("glucose")} value={v.glucose} editable={editable} focusRequest={invalidVitalKey === `${v.id}:glucose` ? focusFor("vital_out_of_range") : undefined} range={VITAL_RANGES.glucose} onChange={(n) => setVital(v.id, { glucose: n })} />
                  </View>
                )}
                {v.painScore !== undefined && (
                  <View style={{ minWidth: 120, flex: 1 }}>
                    <NumberField label={tr("painScore")} value={v.painScore} editable={editable} focusRequest={invalidVitalKey === `${v.id}:painScore` ? focusFor("vital_out_of_range") : undefined} range={VITAL_RANGES.painScore} onChange={(n) => setVital(v.id, { painScore: n })} />
                  </View>
                )}
              </View>
              {editable && (
                <ActionLink label={tr("removeEntry")} accessibilityLabel={tr("removeMeasurement")} icon="trash-outline" onPress={() => set("vitals", c.vitals.filter((x) => x.id !== v.id))} />
              )}
            </View>
          ))}
          {editable && (
            <ActionLink label={tr("addMeasurement")} icon="add-circle-outline"
              onPress={() => set("vitals", [...c.vitals, { id: Crypto.randomUUID(), at: new Date().toISOString() }])} />
          )}
        </Section>
      )}

      {/* 6 Verlauf */}
      {shown("timeline") && (
        <Section
          title={tr("sections.timeline")}
          summary={c.timeline.length > 0 ? `${c.timeline.length} ×` : undefined}
          open={isOpen("timeline")}
          onToggle={editable ? () => toggle("timeline") : undefined}
          onLayout={layout("timeline")} readOnly={!editable}
        >
          {c.timeline.map((e) => (
            <View key={e.id} style={{ width: !editable ? "100%" : undefined, flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
              <Text style={{ color: theme.textSecondary, fontFamily: "Inter_600SemiBold", width: 48, paddingTop: 12 }}>{fmtTime(e.at, lang)}</Text>
              <View style={{ flex: 1 }}>
                {editable ? (
                  <FocusableReportInput
                    value={e.text}
                    onChangeText={(v) => set("timeline", c.timeline.map((x) => (x.id === e.id ? { ...x, text: v } : x)))}
                    placeholder={tr("timelinePlaceholder")}
                    placeholderTextColor={theme.textTertiary}
                    accessibilityLabel={`${tr("sections.timeline")} ${fmtTime(e.at, lang)}`}
                    multiline
                    style={[styles.input, { backgroundColor: theme.background, color: theme.text, borderColor: theme.cardBorder }]}
                  />
                ) : (
                  <Text style={{ color: theme.text, paddingTop: 12 }} selectable>{e.text}</Text>
                )}
              </View>
            </View>
          ))}
          {editable && (
            <ActionLink label={tr("addTimelineEntry")} icon="time-outline"
              onPress={() => set("timeline", [...c.timeline, { id: Crypto.randomUUID(), at: new Date().toISOString(), text: "" }])} />
          )}
        </Section>
      )}

      {/* 7 Ausgang & Uebergabe */}
      {shown("outcome") && (
        <Section title={tr("sections.outcome")} open={isOpen("outcome")} onLayout={layout("outcome")} readOnly={!editable}>
          <Choice<Disposition> label={tr("disposition")} options={opts(DISPOSITIONS, "dispositions")}
            value={c.outcome.disposition} editable={editable} focusRequest={focusFor("disposition")} onChange={(v) => outcome({ disposition: v })} />
          {c.outcome.disposition && EMERGENCY_SERVICE_DISPOSITIONS.has(c.outcome.disposition) && (
            <>
              <TimeField label={tr("emsCalledAt")} value={c.outcome.emergencyServices?.calledAt} base={base} editable={editable} nowLabel={tr("now")}
                onChange={(v) => ems({ calledAt: v })} />
              <TimeField label={tr("emsArrivedAt")} value={c.outcome.emergencyServices?.arrivedAt} base={base} editable={editable} nowLabel={tr("now")}
                onChange={(v) => ems({ arrivedAt: v })} />
              <TimeField label={tr("emsHandoverAt")} value={c.outcome.emergencyServices?.handoverAt} base={base} editable={editable} nowLabel={tr("now")}
                focusRequest={focusFor("handover_time")}
                onChange={(v) => ems({ handoverAt: v })} />
            </>
          )}
          {(c.patient.type === "student" || c.outcome.guardiansInformed !== undefined) && (
            <YesNo label={tr("guardiansInformed")} yes={tr("yes")} no={tr("no")} editable={editable}
              focusRequest={focusFor("guardians")}
              value={c.outcome.guardiansInformed}
              onChange={(v) => outcome({ guardiansInformed: v, guardiansInformedAt: v ? (c.outcome.guardiansInformedAt ?? new Date().toISOString()) : undefined })} />
          )}
          <TimeField label={tr("endedAt")} value={c.outcome.endedAt} base={base} editable={editable} nowLabel={tr("now")}
            onChange={(v) => outcome({ endedAt: v })} />
          {moreToggle("outcome")}
          {more("outcome") && (
            <>
              <YesNo label={tr("careRefused")} yes={tr("yes")} no={tr("no")} editable={editable}
                value={c.outcome.careRefused} onChange={(v) => outcome({ careRefused: v })} />
              <Field label={tr("handedOverTo")} value={c.outcome.handedOverTo} editable={editable} onChange={(v) => outcome({ handedOverTo: text(v) })} />
              <Field label={tr("accompaniedBy")} value={c.outcome.accompaniedBy} editable={editable}
                placeholder={t("report.placeholders.accompaniedBy", lang)} onChange={(v) => outcome({ accompaniedBy: text(v) })} />
              <Field label={tr("belongings")} value={c.outcome.belongings} editable={editable} onChange={(v) => outcome({ belongings: text(v) })} />
              <Field label={tr("outcomeNotes")} value={c.outcome.notes} editable={editable} multiline onChange={(v) => outcome({ notes: text(v) })} />
            </>
          )}
        </Section>
      )}

      {/* 8 Helfer */}
      {shown("responders") && (
        <Section title={tr("sections.responders")} open={isOpen("responders")} onLayout={layout("responders")} readOnly={!editable}>
          {c.responders.map((r, i) => (
            <View key={`${r.userId ?? "frei"}-${i}`} style={{ width: !editable ? "100%" : undefined, flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
              <View style={{ flex: 1 }}>
                {r.userId || !editable ? (
                  <ReadOnly label={tr("responderName")} value={r.name} fullWidth />
                ) : (
                  <Field label={tr("responderName")} value={r.name} editable
                    focusRequest={i === responderFocusIndex ? focusFor("responders") : undefined}
                    onChange={(v) => set("responders", c.responders.map((x, j) => (j === i ? { ...x, name: v } : x)))} />
                )}
              </View>
              {editable && (
                <ActionLink label={tr("removeEntry")} icon="close-circle-outline"
                  onPress={() => set("responders", c.responders.filter((_, j) => j !== i))} />
              )}
            </View>
          ))}
          {editable && needsFocusResponder && (
            <View key={`frei-${c.responders.length}`} style={{ width: !editable ? "100%" : undefined, flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Field label={tr("responderName")} value="" editable focusRequest={focusFor("responders")}
                  onChange={(name) => set("responders", [...c.responders, { name }])} />
              </View>
            </View>
          )}
          {editable && (
            <View style={{ flexDirection: "row", gap: 16, flexWrap: "wrap" }}>
              {me && !c.responders.some((r) => r.userId === me.userId) && (
                <ActionLink label={tr("addMe")} icon="person-add-outline" onPress={() => set("responders", [...c.responders, { userId: me.userId, name: me.name }])} />
              )}
              <ActionLink label={tr("addResponder")} icon="add-circle-outline" onPress={() => set("responders", [...c.responders, { name: "" }])} />
            </View>
          )}
          {editable && (() => {
            const open = (team ?? []).filter((m) => m.userId !== me?.userId && !c.responders.some((r) => r.userId === m.userId));
            if (open.length === 0) return null;
            return (
              <View style={styles.field}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>{tr("addFromTeam")}</Text>
                <View style={styles.chipRow}>
                  {open.map((m) => (
                    <Chip key={m.userId} label={m.name} selected={false} editable
                      onPress={() => set("responders", [...c.responders, { userId: m.userId, name: m.name }])} />
                  ))}
                </View>
              </View>
            );
          })()}
        </Section>
      )}

      {/* 9 Notizen */}
      {shown("notes") && (
        <Section title={tr("sections.notes")} summary={c.notes} open={isOpen("notes")}
          onToggle={editable ? () => toggle("notes") : undefined} onLayout={layout("notes")} readOnly={!editable}>
          <Field label={tr("notes")} value={c.notes} editable={editable} multiline onChange={(v) => set("notes", text(v))} />
        </Section>
      )}

      {c.legacy && Object.keys(c.legacy).length > 0 && (
        <Section title={tr("legacyTitle")} open readOnly>
          {Object.entries(c.legacy).map(([k, v]) => (
            <ReadOnly key={k} label={k} value={Array.isArray(v) ? v.join(", ") : String(v)} />
          ))}
        </Section>
      )}
    </View>
  );
}
