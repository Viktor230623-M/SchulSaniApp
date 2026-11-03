import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, findNodeHandle, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { t } from "@/constants/i18n";
import { getTheme } from "@/constants/theme";
import { useAppStore } from "@/store/useAppStore";

interface Props {
  value: Date;
  onChange: (date: Date) => void;
  label?: string;
  focusRequest?: number;
}

function isSameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function DatePickerField({ value, onChange, label, focusRequest }: Props) {
  const themeKey = useAppStore((s) => s.theme);
  const lang = useAppStore((s) => s.language);
  const theme = getTheme(themeKey);
  const { width: windowWidth } = useWindowDimensions();
  const compact = windowWidth < 400;
  const locale = lang === "de" ? "de-DE" : "en-GB";
  const [open, setOpen] = useState(false);
  const [viewDate, setViewDate] = useState(new Date(value));
  const fieldRef = useRef<View>(null);
  useEffect(() => {
    if (focusRequest === undefined || !fieldRef.current) return;
    const handle = findNodeHandle(fieldRef.current);
    if (handle !== null) void AccessibilityInfo.setAccessibilityFocus(handle);
  }, [focusRequest]);

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();

  // Build calendar grid
  const firstDay = new Date(year, month, 1);
  // Monday-based: getDay() returns 0=Sun, shift so Mon=0
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const formatDate = (date: Date) => date.toLocaleDateString(locale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const monthLabel = viewDate.toLocaleDateString(locale, { month: "long", year: "numeric" });
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    new Date(2024, 0, 1 + index).toLocaleDateString(locale, { weekday: "short" }).replace(/\.$/, ""),
  );

  const today = new Date();

  function prevMonth() {
    setViewDate(new Date(year, month - 1, 1));
  }
  function nextMonth() {
    setViewDate(new Date(year, month + 1, 1));
  }
  function select(day: number) {
    const selected = new Date(year, month, day);
    onChange(selected);
    setOpen(false);
  }

  return (
    <>
      <Pressable
        ref={fieldRef}
        testID="date-picker-field"
        onPress={() => { setViewDate(new Date(value)); setOpen(true); }}
        accessibilityRole="button"
        accessibilityLabel={label ? `${label}, ${formatDate(value)}` : formatDate(value)}
        accessibilityState={{ expanded: open }}
        style={[styles.field, { backgroundColor: theme.inputBackground, borderColor: theme.inputBorder }]}
      >
        {label && <Text style={[styles.label, { color: theme.textSecondary }]}>{label}</Text>}
        <View style={styles.fieldRow}>
          <Text style={[styles.fieldValue, { color: theme.text }]}>{formatDate(value)}</Text>
          <Ionicons name="calendar-outline" size={18} color={theme.textSecondary} accessible={false} />
        </View>
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessible={false}>
          <Pressable style={[styles.picker, compact && styles.compactPicker, { backgroundColor: theme.card, borderColor: theme.cardBorder }]} onPress={() => {}} accessible={false} accessibilityViewIsModal>
            {/* Header */}
            <View style={styles.header}>
              <Pressable
                onPress={prevMonth}
                accessibilityRole="button"
                accessibilityLabel={t("common.previousMonth", lang)}
                style={styles.navBtn}
                hitSlop={6}
              >
                <Ionicons name="chevron-back" size={20} color={theme.text} accessible={false} />
              </Pressable>
              <View accessible accessibilityRole="header" accessibilityLabel={monthLabel} style={styles.monthLabelHeader}>
                <Text accessible={false} style={[styles.monthLabel, { color: theme.text }]}>{monthLabel}</Text>
              </View>
              <Pressable
                testID="date-picker-next"
                onPress={nextMonth}
                accessibilityRole="button"
                accessibilityLabel={t("common.nextMonth", lang)}
                style={styles.navBtn}
                hitSlop={6}
              >
                <Ionicons name="chevron-forward" size={20} color={theme.text} accessible={false} />
              </Pressable>
            </View>

            {/* Day headers */}
            <View style={styles.grid}>
              {weekdays.map((day, index) => (
                <Text key={`${index}-${day}`} style={[styles.dayHeader, { color: theme.textSecondary }]}>{day}</Text>
              ))}

              {/* Calendar cells */}
              {cells.map((day, i) => {
                if (day === null) return <View key={`e${i}`} style={styles.cell} />;
                const cellDate = new Date(year, month, day);
                const isSelected = isSameDay(cellDate, value);
                const isToday = isSameDay(cellDate, today);
                return (
                  <Pressable
                    key={day}
                    testID={`date-day-${day}`}
                    onPress={() => select(day)}
                    accessibilityRole="button"
                    accessibilityLabel={cellDate.toLocaleDateString(locale, {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })}
                    accessibilityState={{ selected: isSelected }}
                    hitSlop={compact ? 2 : 0}
                    style={styles.cell}
                  >
                    <View style={[
                      styles.dayCircle,
                      isSelected && { backgroundColor: theme.actionFill },
                      !isSelected && isToday && { borderWidth: 1.5, borderColor: theme.action },
                    ]}>
                      <Text style={[
                        styles.cellText,
                        { color: isSelected ? theme.onAction : isToday ? theme.action : theme.text },
                        isSelected && { fontFamily: "Inter_700Bold" },
                      ]}>
                        {day}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <Pressable
              onPress={() => setOpen(false)}
              accessibilityRole="button"
              accessibilityLabel={t("common.close", lang)}
              style={[styles.cancelBtn, { borderColor: theme.cardBorder }]}
            >
              <Text style={[styles.cancelText, { color: theme.textSecondary }]}>{t("common.close", lang)}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  field: { padding: 14, borderRadius: 12, borderWidth: 1, minHeight: 52 },
  label: { fontSize: 12, fontFamily: "Inter_500Medium", marginBottom: 4 },
  fieldRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  fieldValue: { fontSize: 16, fontFamily: "Inter_500Medium" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", alignItems: "center", paddingHorizontal: 12 },
  picker: { width: "100%", maxWidth: 368, borderRadius: 20, padding: 16, borderWidth: 1, gap: 12 },
  compactPicker: { padding: 8 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  monthLabelHeader: { flex: 1, alignItems: "center" },
  navBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  monthLabel: { fontSize: 16, fontFamily: "Inter_700Bold" },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  dayHeader: { width: "14.28%", textAlign: "center", fontSize: 12, fontFamily: "Inter_600SemiBold", paddingBottom: 8 },
  cell: { width: "14.28%", aspectRatio: 1, minHeight: 44, alignItems: "center", justifyContent: "center" },
  dayCircle: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  cellText: { fontSize: 14, fontFamily: "Inter_400Regular", lineHeight: 34, includeFontPadding: false },
  cancelBtn: { paddingVertical: 12, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: 1, marginTop: 4, minHeight: 44 },
  cancelText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
});
