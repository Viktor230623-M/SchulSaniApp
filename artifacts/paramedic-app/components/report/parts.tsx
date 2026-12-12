import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View, type KeyboardTypeOptions } from "react-native";

import { getTheme, type ThemeColors } from "@/constants/theme";
import { useAppStore } from "@/store/useAppStore";
import { useContentTranslation } from "@/utils/contentTranslation";

// Bausteine des Berichtseditors. Im Lesemodus (editable = false) zeigen sie
// nur vorhandene Werte als Text, damit ein abgeschlossener Bericht in denselben
// Abschnitten erscheint wie beim Schreiben.

function useTheme(): ThemeColors {
  return getTheme(useAppStore((s) => s.theme));
}

export interface Option<T extends string> {
  key: T;
  label: string;
}

export function Section({
  title,
  summary,
  open,
  onToggle,
  children,
  onLayout,
}: {
  title: string;
  summary?: string;
  open: boolean;
  onToggle?: () => void;
  children: React.ReactNode;
  onLayout?: (y: number) => void;
}) {
  const theme = useTheme();
  return (
    <View
      style={[styles.section, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}
      onLayout={(e) => onLayout?.(e.nativeEvent.layout.y)}
    >
      <Pressable
        onPress={onToggle}
        disabled={!onToggle}
        accessibilityRole={onToggle ? "button" : "header"}
        accessibilityState={onToggle ? { expanded: open } : undefined}
        style={styles.sectionHeader}
      >
        <View style={{ flex: 1 }}>
          <Text style={[styles.sectionTitle, { color: theme.tint }]}>{title}</Text>
          {!open && !!summary && (
            <Text style={[styles.sectionSummary, { color: theme.textSecondary }]} numberOfLines={1}>{summary}</Text>
          )}
        </View>
        {onToggle && <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={theme.textSecondary} />}
      </Pressable>
      {open && <View style={styles.sectionBody}>{children}</View>}
    </View>
  );
}

export function Field({
  label,
  value,
  onChange,
  editable,
  placeholder,
  keyboardType,
  multiline,
  invalid,
  translateReadOnly = multiline ?? false,
}: {
  label: string;
  value: string | undefined;
  onChange: (v: string) => void;
  editable: boolean;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  multiline?: boolean;
  invalid?: boolean;
  translateReadOnly?: boolean;
}) {
  const theme = useTheme();
  if (!editable) return value ? <ReadOnly label={label} value={value} translate={translateReadOnly} /> : null;
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: theme.textSecondary }]}>{label}</Text>
      <TextInput
        value={value ?? ""}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={theme.textTertiary}
        keyboardType={keyboardType}
        multiline={multiline}
        accessibilityLabel={label}
        style={[
          styles.input,
          multiline && styles.inputMulti,
          { backgroundColor: theme.background, color: theme.text, borderColor: invalid ? theme.danger : theme.cardBorder },
        ]}
      />
    </View>
  );
}

export function NumberField({
  label,
  value,
  onChange,
  editable,
  range,
  decimal,
}: {
  label: string;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  editable: boolean;
  range?: readonly [number, number];
  decimal?: boolean;
}) {
  const [text, setText] = useState(value === undefined ? "" : String(value));
  useEffect(() => {
    const parsed = Number(text.replace(",", "."));
    if (value === undefined ? text !== "" : parsed !== value) setText(value === undefined ? "" : String(value));
    // Nur bei Aenderungen von aussen nachziehen, nicht bei jeder Eingabe.
  }, [value]);
  const invalid = value !== undefined && !!range && (value < range[0] || value > range[1]);
  return (
    <Field
      label={label}
      value={editable ? text : value === undefined ? undefined : String(value)}
      editable={editable}
      keyboardType={decimal ? "decimal-pad" : "number-pad"}
      invalid={invalid}
      onChange={(t) => {
        setText(t);
        const n = Number(t.replace(",", "."));
        onChange(t.trim() === "" || !Number.isFinite(n) ? undefined : n);
      }}
    />
  );
}

export function ReadOnly({ label, value, translate = false }: { label: string; value: string; translate?: boolean }) {
  const theme = useTheme();
  const language = useAppStore((s) => s.language);
  const display = useContentTranslation(value, translate ? language : "de");
  return (
    <View style={styles.readOnly}>
      <Text style={[styles.label, { color: theme.textSecondary }]}>{label}</Text>
      <Text style={[styles.readOnlyValue, { color: theme.text }]} selectable>{display !== value ? `EN · ${display}` : display}</Text>
      {display !== value && <Text style={[styles.label, { color: theme.textTertiary }]} selectable>{`DE · ${value}`}</Text>}
    </View>
  );
}

export function Chip({ label, selected, onPress, editable }: { label: string; selected: boolean; onPress: () => void; editable: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync();
        onPress();
      }}
      disabled={!editable}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled: !editable }}
      style={[
        styles.chip,
        { backgroundColor: selected ? theme.tint : theme.background, borderColor: selected ? theme.tint : theme.cardBorder },
      ]}
    >
      <Text style={[styles.chipText, { color: selected ? "#fff" : theme.text }]}>{label}</Text>
    </Pressable>
  );
}

export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
  editable,
}: {
  label: string;
  options: Option<T>[];
  value: T | undefined;
  onChange: (v: T | undefined) => void;
  editable: boolean;
}) {
  const theme = useTheme();
  if (!editable) {
    const chosen = options.find((o) => o.key === value);
    return chosen ? <ReadOnly label={label} value={chosen.label} /> : null;
  }
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: theme.textSecondary }]}>{label}</Text>
      <View style={styles.chipRow}>
        {options.map((o) => (
          <Chip key={o.key} label={o.label} selected={o.key === value} editable={editable}
            onPress={() => onChange(o.key === value ? undefined : o.key)} />
        ))}
      </View>
    </View>
  );
}

/** Ja/Nein mit "nicht beantwortet" als drittem Zustand. */
export function YesNo({
  label,
  value,
  onChange,
  editable,
  yes,
  no,
}: {
  label: string;
  value: boolean | undefined;
  onChange: (v: boolean | undefined) => void;
  editable: boolean;
  yes: string;
  no: string;
}) {
  return (
    <Choice
      label={label}
      editable={editable}
      options={[{ key: "yes", label: yes }, { key: "no", label: no }]}
      value={value === undefined ? undefined : value ? "yes" : "no"}
      onChange={(v) => onChange(v === undefined ? undefined : v === "yes")}
    />
  );
}

/**
 * Mehrfachauswahl aus Vorschlaegen plus freie Begriffe. Gespeichert werden die
 * Schluessel der Vorschlaege bzw. der freie Text; angezeigt wird das Label.
 */
export function MultiChips({
  label,
  options,
  values,
  onChange,
  editable,
  freePlaceholder,
}: {
  label: string;
  options: Option<string>[];
  values: string[];
  onChange: (v: string[]) => void;
  editable: boolean;
  freePlaceholder?: string;
}) {
  const theme = useTheme();
  const [free, setFree] = useState("");
  const labelOf = (v: string) => options.find((o) => o.key === v)?.label ?? v;
  if (!editable) return values.length > 0 ? <ReadOnly label={label} value={values.map(labelOf).join(", ")} /> : null;
  const extra = values.filter((v) => !options.some((o) => o.key === v));
  const toggle = (key: string) => onChange(values.includes(key) ? values.filter((v) => v !== key) : [...values, key]);
  const addFree = () => {
    const term = free.trim();
    if (term && !values.includes(term)) onChange([...values, term]);
    setFree("");
  };
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: theme.textSecondary }]}>{label}</Text>
      <View style={styles.chipRow}>
        {options.map((o) => (
          <Chip key={o.key} label={o.label} selected={values.includes(o.key)} editable onPress={() => toggle(o.key)} />
        ))}
        {extra.map((v) => (
          <Chip key={v} label={v} selected editable onPress={() => toggle(v)} />
        ))}
      </View>
      {freePlaceholder !== undefined && (
        <TextInput
          value={free}
          onChangeText={setFree}
          onSubmitEditing={addFree}
          onBlur={addFree}
          placeholder={freePlaceholder}
          placeholderTextColor={theme.textTertiary}
          accessibilityLabel={`${label}: ${freePlaceholder}`}
          returnKeyType="done"
          style={[styles.input, { backgroundColor: theme.background, color: theme.text, borderColor: theme.cardBorder }]}
        />
      )}
    </View>
  );
}

function hhmm(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** Setzt eine Uhrzeit "HH:MM" auf den Tag von `base` (oder heute). */
export function atClock(clock: string, base: string | undefined): string | undefined {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(clock.trim());
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return undefined;
  const d = base && !Number.isNaN(new Date(base).getTime()) ? new Date(base) : new Date();
  d.setHours(h, min, 0, 0);
  return d.toISOString();
}

export function TimeField({
  label,
  value,
  onChange,
  editable,
  base,
  nowLabel,
}: {
  label: string;
  value: string | undefined;
  onChange: (iso: string | undefined) => void;
  editable: boolean;
  /** Tag, auf den sich die Uhrzeit bezieht (Zeitpunkt des Ereignisses). */
  base?: string;
  nowLabel: string;
}) {
  const theme = useTheme();
  const [text, setText] = useState(hhmm(value));
  useEffect(() => { setText(hhmm(value)); }, [value]);
  if (!editable) return value ? <ReadOnly label={label} value={hhmm(value)} /> : null;
  const commit = () => {
    if (text.trim() === "") { onChange(undefined); return; }
    const iso = atClock(text, base ?? value);
    if (iso) onChange(iso);
    else setText(hhmm(value));
  };
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: theme.textSecondary }]}>{label}</Text>
      <View style={styles.timeRow}>
        <TextInput
          value={text}
          onChangeText={setText}
          onBlur={commit}
          onSubmitEditing={commit}
          placeholder="HH:MM"
          placeholderTextColor={theme.textTertiary}
          keyboardType="numbers-and-punctuation"
          accessibilityLabel={label}
          style={[styles.input, styles.timeInput, { backgroundColor: theme.background, color: theme.text, borderColor: theme.cardBorder }]}
        />
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            onChange(new Date().toISOString());
          }}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${nowLabel}`}
          style={[styles.nowBtn, { borderColor: theme.tint }]}
        >
          <Text style={[styles.chipText, { color: theme.tint }]}>{nowLabel}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function ActionLink({ label, icon, onPress }: { label: string; icon: keyof typeof Ionicons.glyphMap; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={styles.actionLink}>
      <Ionicons name={icon} size={18} color={theme.tint} />
      <Text style={[styles.chipText, { color: theme.tint }]}>{label}</Text>
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  section: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  sectionHeader: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14, minHeight: 48, gap: 8 },
  sectionTitle: { fontSize: 15, fontFamily: "Inter_700Bold" },
  sectionSummary: { fontSize: 13, fontFamily: "Inter_400Regular", marginTop: 2 },
  sectionBody: { paddingHorizontal: 16, paddingBottom: 16, gap: 12 },
  field: { gap: 6 },
  label: { fontSize: 13, fontFamily: "Inter_500Medium" },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, fontFamily: "Inter_400Regular", minHeight: 44 },
  inputMulti: { minHeight: 88, textAlignVertical: "top" },
  readOnly: { gap: 2 },
  readOnlyValue: { fontSize: 15, fontFamily: "Inter_400Regular" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8, minHeight: 36, justifyContent: "center" },
  chipText: { fontSize: 14, fontFamily: "Inter_500Medium" },
  timeRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  timeInput: { flex: 1 },
  nowBtn: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, minHeight: 44, justifyContent: "center" },
  actionLink: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
});
