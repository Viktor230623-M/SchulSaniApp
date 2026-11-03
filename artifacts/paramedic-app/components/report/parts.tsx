import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, findNodeHandle, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions, type KeyboardTypeOptions, type TextInputProps } from "react-native";

import { getTheme, type ThemeColors } from "@/constants/theme";
import { useAppStore } from "@/store/useAppStore";

// Bausteine des Berichtseditors. Im Lesemodus (editable = false) zeigen sie
// nur vorhandene Werte als Text, damit ein abgeschlossener Bericht in denselben
// Abschnitten erscheint wie beim Schreiben.

function useTheme(): ThemeColors {
  return getTheme(useAppStore((s) => s.theme));
}

export const FocusableReportInput = React.forwardRef<TextInput, TextInputProps>(function FocusableReportInput(props, ref) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const { onFocus, onBlur, style, ...inputProps } = props;
  return (
    <TextInput
      {...inputProps}
      ref={ref}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
      style={[style, focused && { borderColor: theme.action, borderWidth: 2 }]}
    />
  );
});

function useFocusRequest(ref: React.RefObject<View | TextInput | null>, request?: number) {
  useEffect(() => {
    if (request === undefined || !ref.current) return;
    const control = ref.current;
    if ("focus" in control && typeof control.focus === "function") control.focus();
    const handle = findNodeHandle(control);
    if (handle !== null) void AccessibilityInfo.setAccessibilityFocus(handle);
  }, [ref, request]);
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
  readOnly = false,
}: {
  title: string;
  summary?: string;
  open: boolean;
  onToggle?: () => void;
  children: React.ReactNode;
  onLayout?: (y: number) => void;
  readOnly?: boolean;
}) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const twoColumn = readOnly && width >= 820;
  return (
    <View
      style={[styles.section, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}
      onLayout={(e) => onLayout?.(e.nativeEvent.layout.y)}
    >
      <Pressable
        onPress={onToggle}
        accessibilityRole={onToggle ? "button" : "header"}
        accessibilityLabel={title}
        accessibilityState={onToggle ? { expanded: open } : undefined}
        style={styles.sectionHeader}
      >
        <View style={{ flex: 1 }}>
          <Text style={[styles.sectionTitle, { color: theme.action }]}>{title}</Text>
          {!open && !!summary && (
            <Text style={[styles.sectionSummary, { color: theme.textSecondary }]} numberOfLines={1}>{summary}</Text>
          )}
        </View>
        {onToggle && <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={theme.textSecondary} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />}
      </Pressable>
      {open && <View style={[styles.sectionBody, twoColumn && styles.sectionBodyGrid]}>{children}</View>}
    </View>
  );
}

export function Field({
  label,
  accessibilityLabel,
  value,
  onChange,
  editable,
  placeholder,
  keyboardType,
  multiline,
  fullWidth = false,
  invalid,
  focusRequest,
}: {
  label: string;
  accessibilityLabel?: string;
  value: string | undefined;
  onChange: (v: string) => void;
  editable: boolean;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  multiline?: boolean;
  fullWidth?: boolean;
  invalid?: boolean;
  focusRequest?: number;
}) {
  const theme = useTheme();
  const inputRef = useRef<TextInput>(null);
  useFocusRequest(inputRef as React.RefObject<View | TextInput | null>, focusRequest);
  if (!editable) return value ? <ReadOnly label={label} accessibilityLabel={accessibilityLabel} value={value} fullWidth={fullWidth || multiline} /> : null;
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: theme.textSecondary }]}>{label}</Text>
      <FocusableReportInput
        ref={inputRef}
        value={value ?? ""}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={theme.textTertiary}
        keyboardType={keyboardType}
        multiline={multiline}
        accessibilityLabel={accessibilityLabel ?? label}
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
  accessibilityLabel,
  value,
  onChange,
  editable,
  range,
  decimal,
  focusRequest,
}: {
  label: string;
  accessibilityLabel?: string;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  editable: boolean;
  range?: readonly [number, number];
  decimal?: boolean;
  focusRequest?: number;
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
      accessibilityLabel={accessibilityLabel}
      value={editable ? text : value === undefined ? undefined : String(value)}
      editable={editable}
      keyboardType={decimal ? "decimal-pad" : "number-pad"}
      invalid={invalid}
      focusRequest={focusRequest}
      onChange={(t) => {
        setText(t);
        const n = Number(t.replace(",", "."));
        onChange(t.trim() === "" || !Number.isFinite(n) ? undefined : n);
      }}
    />
  );
}

export function ReadOnly({ label, accessibilityLabel, value, fullWidth = false }: { label: string; accessibilityLabel?: string; value: string; fullWidth?: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.readOnly, fullWidth && styles.readOnlyFullWidth]}>
      <Text accessibilityLabel={accessibilityLabel ?? label} style={[styles.label, { color: theme.textSecondary }]}>{label}</Text>
      <Text style={[styles.readOnlyValue, { color: theme.text }]} selectable>{value}</Text>
    </View>
  );
}

type ChipRole = "button" | "checkbox" | "radio";

export function Chip({
  label,
  accessibilityLabel,
  selected,
  onPress,
  editable,
  accessibilityRole = "button",
  focusRequest,
}: {
  label: string;
  accessibilityLabel?: string;
  selected: boolean;
  onPress: () => void;
  editable: boolean;
  accessibilityRole?: ChipRole;
  focusRequest?: number;
}) {
  const theme = useTheme();
  const controlRef = useRef<View>(null);
  useFocusRequest(controlRef, focusRequest);
  return (
    <Pressable
      ref={controlRef}
      onPress={() => {
        Haptics.selectionAsync();
        onPress();
      }}
      disabled={!editable}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={accessibilityRole === "checkbox"
        ? { checked: selected, disabled: !editable }
        : { selected, disabled: !editable }}
      style={[
        styles.chip,
        { backgroundColor: selected ? theme.actionFill : theme.background, borderColor: selected ? theme.action : theme.cardBorder },
      ]}
    >
      {selected && <Ionicons name="checkmark-circle" size={16} color={theme.onAction} />}
      <Text style={[styles.chipText, { color: selected ? theme.onAction : theme.text }]}>{label}</Text>
    </Pressable>
  );
}

export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
  editable,
  focusRequest,
}: {
  label: string;
  options: Option<T>[];
  value: T | undefined;
  onChange: (v: T | undefined) => void;
  editable: boolean;
  focusRequest?: number;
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
        {options.map((o, index) => (
          <Chip key={o.key} label={o.label} accessibilityLabel={`${label}: ${o.label}`} selected={o.key === value} editable={editable} accessibilityRole="radio" focusRequest={index === 0 ? focusRequest : undefined}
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
  focusRequest,
}: {
  label: string;
  value: boolean | undefined;
  onChange: (v: boolean | undefined) => void;
  editable: boolean;
  yes: string;
  no: string;
  focusRequest?: number;
}) {
  return (
    <Choice
      label={label}
      editable={editable}
      options={[{ key: "yes", label: yes }, { key: "no", label: no }]}
      focusRequest={focusRequest}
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
  focusRequest,
}: {
  label: string;
  options: Option<string>[];
  values: string[];
  onChange: (v: string[]) => void;
  editable: boolean;
  freePlaceholder?: string;
  focusRequest?: number;
}) {
  const theme = useTheme();
  const [free, setFree] = useState("");
  const extra = values.filter((v) => !options.some((o) => o.key === v));
  const freeInputRef = useRef<TextInput>(null);
  useFocusRequest(freeInputRef as React.RefObject<View | TextInput | null>, freePlaceholder !== undefined ? focusRequest : undefined);
  const labelOf = (v: string) => options.find((o) => o.key === v)?.label ?? v;
  if (!editable) return values.length > 0 ? <ReadOnly label={label} value={values.map(labelOf).join(", ")} fullWidth /> : null;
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
        {options.map((o, index) => (
          <Chip key={o.key} label={o.label} selected={values.includes(o.key)} editable accessibilityRole="checkbox" focusRequest={index === 0 && freePlaceholder === undefined ? focusRequest : undefined} onPress={() => toggle(o.key)} />
        ))}
        {extra.map((v) => (
          <Chip key={v} label={v} selected editable accessibilityRole="checkbox" onPress={() => toggle(v)} />
        ))}
      </View>
      {freePlaceholder !== undefined && (
        <FocusableReportInput
          ref={freeInputRef}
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
  focusRequest,
}: {
  label: string;
  value: string | undefined;
  onChange: (iso: string | undefined) => void;
  editable: boolean;
  /** Tag, auf den sich die Uhrzeit bezieht (Zeitpunkt des Ereignisses). */
  base?: string;
  nowLabel: string;
  focusRequest?: number;
}) {
  const theme = useTheme();
  const [text, setText] = useState(hhmm(value));
  const inputRef = useRef<TextInput>(null);
  useFocusRequest(inputRef as React.RefObject<View | TextInput | null>, focusRequest);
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
        <FocusableReportInput
          ref={inputRef}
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
          style={[styles.nowBtn, { borderColor: theme.action }]}
        >
          <Text style={[styles.chipText, { color: theme.action }]}>{nowLabel}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function ActionLink({ label, accessibilityLabel = label, icon, onPress, focusRequest }: { label: string; accessibilityLabel?: string; icon: keyof typeof Ionicons.glyphMap; onPress: () => void; focusRequest?: number }) {
  const theme = useTheme();
  const controlRef = useRef<View>(null);
  useFocusRequest(controlRef, focusRequest);
  return (
    <Pressable ref={controlRef} onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel} style={styles.actionLink}>
      <Ionicons name={icon} size={18} color={theme.action} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
      <Text style={[styles.chipText, { color: theme.action }]}>{label}</Text>
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  section: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  sectionHeader: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14, minHeight: 48, gap: 8 },
  sectionTitle: { fontSize: 15, fontFamily: "Inter_700Bold" },
  sectionSummary: { fontSize: 13, fontFamily: "Inter_400Regular", marginTop: 2 },
  sectionBody: { paddingHorizontal: 16, paddingBottom: 16, gap: 12 },
  sectionBodyGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  field: { gap: 6 },
  label: { fontSize: 13, fontFamily: "Inter_500Medium" },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, fontFamily: "Inter_400Regular", minHeight: 44 },
  inputMulti: { minHeight: 88, textAlignVertical: "top" },
  readOnly: { gap: 2, width: "48%" },
  readOnlyFullWidth: { width: "100%" },
  readOnlyValue: { fontSize: 15, fontFamily: "Inter_400Regular", maxWidth: 720 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8, minHeight: 44, justifyContent: "center" },
  chipText: { fontSize: 14, fontFamily: "Inter_500Medium" },
  timeRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  timeInput: { flex: 1 },
  nowBtn: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, minHeight: 44, justifyContent: "center" },
  actionLink: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
});
