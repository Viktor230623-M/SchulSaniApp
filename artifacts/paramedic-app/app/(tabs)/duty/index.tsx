import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AccessibilityInfo,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";

import { useTabListPadding } from "@/hooks/useScreenInsets";
import { TabScreenHeader } from "@/components/TabScreenHeader";
import { HeaderIconButton } from "@/components/HeaderIconButton";
import { useRoles } from "@/hooks/useRoles";
import { appleCardStyle } from "@/components/AppleSurface";
import { DatePickerField } from "@/components/DatePickerField";
import { t } from "@/constants/i18n";
import { getTheme, istDunklesThema } from "@/constants/theme";
import type { AppLanguage, RosterCandidate, Shift, User } from "@/models";
import { confirmAction, notify } from "@/lib/dialog";
import ApiService from "@/services/ApiService";
import { useAppStore } from "@/store/useAppStore";

/** Montag der Woche, zu der das Datum gehoert (als lokaler Tagesanfang). */
function mondayOf(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const offset = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - offset);
  return x;
}

/** ISO-Kalenderwoche (Montag als Wochenstart), fuer die Wochenkennung im Plan. */
function isoWeek(d: Date): number {
  const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = (x.getUTCDay() + 6) % 7;
  x.setUTCDate(x.getUTCDate() - dayNum + 3);
  const firstThursday = new Date(Date.UTC(x.getUTCFullYear(), 0, 4));
  const firstDayNum = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDayNum + 3);
  return 1 + Math.round((x.getTime() - firstThursday.getTime()) / (7 * 24 * 3600 * 1000));
}

function fmtTime(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function fmtDay(d: Date, lang: AppLanguage): string {
  return d.toLocaleDateString(lang === "de" ? "de-DE" : "en-GB", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
  });
}

function fmtShort(d: Date, lang: AppLanguage): string {
  return d.toLocaleDateString(lang === "de" ? "de-DE" : "en-GB", { day: "2-digit", month: "2-digit" });
}

function shiftActionLabel(action: string, shift: Shift, lang: AppLanguage): string {
  const startsAt = new Date(shift.startsAt);
  const endsAt = new Date(shift.endsAt);
  const timeRange = lang === "de"
    ? `${fmtTime(startsAt)} bis ${fmtTime(endsAt)}`
    : `${fmtTime(startsAt)} to ${fmtTime(endsAt)}`;
  return `${action}: ${shift.title}, ${fmtDay(startsAt, lang)} ${timeRange}`;
}

function dateWithTime(d: Date, time: string): Date {
  const [h, m] = time.split(":").map(Number);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h ?? 0, m ?? 0);
}

interface ShiftModalProps {
  shift: Shift | null;
  defaultDate: Date;
  paramedics: RosterCandidate[];
  lang: AppLanguage;
  theme: ReturnType<typeof getTheme>;
  onClose: () => void;
  onSaved: () => void;
  onDeleted: () => void;
}

function ShiftModal({ shift, defaultDate, paramedics, lang, theme, onClose, onSaved, onDeleted }: ShiftModalProps) {
  const { height: windowHeight } = useWindowDimensions();
  const scrollMaxHeight = Math.max(80, Math.min(640, windowHeight - 260));
  const [title, setTitle] = useState(shift?.title ?? "");
  const [location, setLocation] = useState(shift?.location ?? "");
  const [date, setDate] = useState(() => (shift ? new Date(shift.startsAt) : defaultDate));
  const [startTime, setStartTime] = useState(() => (shift ? fmtTime(new Date(shift.startsAt)) : "13:00"));
  const [endTime, setEndTime] = useState(() => (shift ? fmtTime(new Date(shift.endsAt)) : "14:00"));
  const [memberIds, setMemberIds] = useState<Set<string>>(() => new Set(shift?.members.map((m) => m.userId) ?? []));
  const [focusedField, setFocusedField] = useState<"title" | "location" | "startTime" | "endTime" | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS === "ios" && error) {
      AccessibilityInfo.announceForAccessibility(error);
    }
  }, [error]);

  const TIME_RE = /^([01]?\d|2[0-3]):[0-5]\d$/;
  const canSave = title.trim().length > 0
    && TIME_RE.test(startTime)
    && TIME_RE.test(endTime)
    && dateWithTime(date, endTime) > dateWithTime(date, startTime);
  const saveDisabled = saving || !canSave;
  const displayName = (u: RosterCandidate) =>
    u.firstName && u.lastName
      ? `${u.firstName.charAt(0).toUpperCase() + u.firstName.slice(1).toLowerCase()} ${u.lastName.charAt(0).toUpperCase() + u.lastName.slice(1).toLowerCase()}`
      : u.id.replace("iserv-", "");

  function toggleMember(id: string) {
    setMemberIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function save() {
    if (!title.trim()) {
      setError(t("duty.rosterTitleRequired", lang));
      return;
    }
    if (!TIME_RE.test(startTime) || !TIME_RE.test(endTime)) {
      setError(t("duty.rosterTimeInvalid", lang));
      return;
    }
    const startsAt = dateWithTime(date, startTime);
    const endsAt = dateWithTime(date, endTime);
    if (endsAt <= startsAt) {
      setError(t("duty.rosterTimeInvalid", lang));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (shift) {
        await ApiService.updateShift(shift.id, {
          title: title.trim(),
          location: location.trim() || null,
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
        });
      } else {
        await ApiService.createShift({
          title: title.trim(),
          location: location.trim() || undefined,
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
          memberIds: [...memberIds],
        });
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("duty.rosterCreateError", lang));
      setSaving(false);
    }
  }

  async function remove() {
    if (!shift) return;
    const ok = await confirmAction({
      title: t("duty.rosterDelete", lang),
      message: t("duty.rosterDeleteConfirm", lang),
      confirmLabel: t("common.delete", lang),
      destructive: true,
    });
    if (!ok) return;
    setSaving(true);
    setError(null);
    try {
      await ApiService.deleteShift(shift.id);
      onDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("duty.rosterDeleteError", lang));
      setSaving(false);
    }
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "height" : undefined}
        style={styles.modalKeyboardAvoider}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[styles.modalCard, { height: "90%", maxHeight: Math.min(windowHeight - 40, 760), backgroundColor: theme.card, borderColor: theme.cardBorder }]}
            accessibilityViewIsModal
          >
            <View
              accessible
              accessibilityRole="header"
              accessibilityLabel={shift ? t("duty.rosterEditTitle", lang) : t("duty.rosterNewTitle", lang)}
            >
              <Text accessible={false} style={[styles.modalTitle, { color: theme.text }]}>
                {shift ? t("duty.rosterEditTitle", lang) : t("duty.rosterNewTitle", lang)}
              </Text>
            </View>
            <View style={styles.modalScrollCue}>
              <Ionicons accessible={false} accessibilityElementsHidden name="chevron-down" size={14} color={theme.textSecondary} />
              <Text style={[styles.modalScrollCueText, { color: theme.textSecondary }]}>{t("duty.rosterScrollHint", lang)}</Text>
            </View>
            <ScrollView
              testID="shift-form-scroll-view"
              style={{ flex: 1, flexBasis: 0, minHeight: 0, maxHeight: scrollMaxHeight }}
              contentContainerStyle={{ gap: 12, paddingBottom: 16 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator
              accessibilityHint={t("duty.rosterScrollHint", lang)}
            >
              <View style={[styles.inputWrap, { backgroundColor: theme.inputBackground, borderColor: focusedField === "title" ? theme.action : theme.inputBorder, borderWidth: focusedField === "title" ? 2 : 1 }]}>
                <Text style={[styles.inputLabel, { color: theme.textTertiary }]}>{t("duty.rosterFieldTitle", lang)}</Text>
                <TextInput
                  value={title}
                  onChangeText={setTitle}
                  onFocus={() => setFocusedField("title")}
                  onBlur={() => setFocusedField(null)}
                  accessibilityLabel={t("duty.rosterFieldTitle", lang)}
                  placeholder={t("duty.rosterFieldTitlePlaceholder", lang)}
                  placeholderTextColor={theme.textTertiary}
                  style={[styles.inputText, { color: theme.text }]}
                />
              </View>
              <View style={[styles.inputWrap, { backgroundColor: theme.inputBackground, borderColor: focusedField === "location" ? theme.action : theme.inputBorder, borderWidth: focusedField === "location" ? 2 : 1 }]}>
                <Text style={[styles.inputLabel, { color: theme.textTertiary }]}>{t("duty.rosterFieldLocation", lang)}</Text>
                <TextInput
                  value={location}
                  onChangeText={setLocation}
                  onFocus={() => setFocusedField("location")}
                  onBlur={() => setFocusedField(null)}
                  accessibilityLabel={t("duty.rosterFieldLocation", lang)}
                  placeholder={t("duty.rosterFieldLocationPlaceholder", lang)}
                  placeholderTextColor={theme.textTertiary}
                  style={[styles.inputText, { color: theme.text }]}
                />
              </View>
              <DatePickerField value={date} onChange={setDate} label={t("duty.rosterFieldDate", lang)} />
              <View style={styles.timeRow}>
                <View style={[styles.inputWrap, { flex: 1, backgroundColor: theme.inputBackground, borderColor: focusedField === "startTime" ? theme.action : theme.inputBorder, borderWidth: focusedField === "startTime" ? 2 : 1 }]}>
                  <Text style={[styles.inputLabel, { color: theme.textTertiary }]}>{t("duty.rosterFieldStart", lang)}</Text>
                  <TextInput
                    value={startTime}
                    onChangeText={setStartTime}
                    onFocus={() => setFocusedField("startTime")}
                    onBlur={() => setFocusedField(null)}
                    accessibilityLabel={t("duty.rosterFieldStart", lang)}
                    placeholder="13:00"
                    placeholderTextColor={theme.textTertiary}
                    style={[styles.inputText, { color: theme.text }]}
                    autoCapitalize="none"
                  />
                </View>
                <View style={[styles.inputWrap, { flex: 1, backgroundColor: theme.inputBackground, borderColor: focusedField === "endTime" ? theme.action : theme.inputBorder, borderWidth: focusedField === "endTime" ? 2 : 1 }]}>
                  <Text style={[styles.inputLabel, { color: theme.textTertiary }]}>{t("duty.rosterFieldEnd", lang)}</Text>
                  <TextInput
                    value={endTime}
                    onChangeText={setEndTime}
                    onFocus={() => setFocusedField("endTime")}
                    onBlur={() => setFocusedField(null)}
                    accessibilityLabel={t("duty.rosterFieldEnd", lang)}
                    placeholder="14:00"
                    placeholderTextColor={theme.textTertiary}
                    style={[styles.inputText, { color: theme.text }]}
                    autoCapitalize="none"
                  />
                </View>
              </View>
              {paramedics.length > 0 && (
                <View>
                  <Text style={[styles.inputLabel, { color: theme.textTertiary }]}>{t("duty.rosterFieldMembers", lang)}</Text>
                  <View style={styles.memberRow}>
                    {paramedics.map((u) => {
                      const active = memberIds.has(u.id);
                      return (
                        <Pressable
                          key={u.id}
                          onPress={() => toggleMember(u.id)}
                          accessibilityRole="checkbox"
                          accessibilityLabel={displayName(u)}
                          accessibilityState={{ checked: active }}
                          style={[
                            styles.memberChip,
                            {
                              backgroundColor: active ? theme.actionFill : theme.inputBackground,
                              borderColor: active ? theme.action : theme.inputBorder,
                            },
                          ]}
                        >
                          <Text accessibilityElementsHidden style={[styles.memberChipMark, { color: active ? theme.onAction : theme.textSecondary }]}>
                            {active ? "✓" : "○"}
                          </Text>
                          <Text style={[styles.memberChipText, { color: active ? theme.onAction : theme.text }]}>{displayName(u)}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )}
              {shift && (
                <Pressable onPress={remove} disabled={saving} accessibilityRole="button" accessibilityLabel={t("duty.rosterDelete", lang)} accessibilityState={{ disabled: saving }} style={[styles.modalDelete, { borderColor: theme.cardBorder }]}>
                  <Text style={[styles.modalDeleteText, { color: theme.danger }]}>{t("duty.rosterDelete", lang)}</Text>
                </Pressable>
              )}
            </ScrollView>
            <View style={styles.modalFooter}>
              {error && <Text accessibilityRole="alert" style={[styles.modalError, { color: theme.dangerText }]}>{error}</Text>}
              <View style={styles.modalFooterButtons}>
                <Pressable onPress={save} disabled={saveDisabled} accessibilityRole="button" accessibilityLabel={t("duty.rosterSave", lang)} accessibilityState={{ disabled: saveDisabled }} style={[styles.modalSave, { backgroundColor: saveDisabled ? theme.backgroundTertiary : theme.actionFill, borderColor: saveDisabled ? theme.textTertiary : theme.action, borderWidth: 1 }]}>
                  {saving ? <ActivityIndicator color={theme.text} /> : <Text style={[styles.modalSaveText, { color: saveDisabled ? theme.text : theme.onAction }]}>{t("duty.rosterSave", lang)}</Text>}
                </Pressable>
                <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t("common.cancel", lang)} style={[styles.modalCancel, { backgroundColor: theme.inputBackground, borderColor: theme.cardBorder }]}>
                  <Text style={[styles.modalCancelText, { color: theme.textSecondary }]}>{t("common.cancel", lang)}</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export default function DutyScreen() {
  const { width: windowWidth } = useWindowDimensions();
  const weekCellWidth = windowWidth < 500 ? "48%" : windowWidth < 850 ? "31%" : "18.4%";
  const lang = useAppStore((s) => s.language);
  const themeKey = useAppStore((s) => s.theme);
  const theme = getTheme(themeKey);
  const dunkel = istDunklesThema(theme.background);
  const dutyMetaTextColor = dunkel ? "#C4C7D0" : "#4B5563";
  const user = useAppStore((s) => s.user);
  const dutyStatus = useAppStore((s) => s.dutyStatus);
  const dutyLoading = useAppStore((s) => s.dutyLoading);
  const setDutyStatus = useAppStore((s) => s.setDutyStatus);
  const setDutyLoading = useAppStore((s) => s.setDutyLoading);

  const roles = useRoles();
  const [onDutyUsers, setOnDutyUsers] = useState<User[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState(false);

  const [weekStart, setWeekStart] = useState<Date>(() => mondayOf(new Date()));
  const rosterRequestVersion = useRef(0);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [rosterLoading, setRosterLoading] = useState(true);
  const [rosterError, setRosterError] = useState(false);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState(false);
  const [modal, setModal] = useState<{ shift: Shift | null } | null>(null);
  const [candidates, setCandidates] = useState<RosterCandidate[]>([]);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [busyShiftId, setBusyShiftId] = useState<string | null>(null);
  const userId = user?.id;

  const isOnDuty = dutyStatus === "on_duty";

  const canManage = (user?.permissions ?? []).includes("roster.manage");
  const canSeeAbsences = ["loa.create", "loa.moderate"].some((p) => (user?.permissions ?? []).includes(p));

  async function loadDutyStatus() {
    setStatusLoading(true);
    setStatusError(false);
    try {
      const status = await ApiService.getDutyStatus();
      setDutyStatus(status.status);
    } catch (err) {
      console.error("Failed to load duty status:", err);
      setStatusError(true);
    } finally {
      setStatusLoading(false);
    }
  }

  async function loadOnDutyUsers() {
    setListLoading(true);
    setListError(false);
    try {
      setOnDutyUsers(await ApiService.getOnDutyUsers());
    } catch (err) {
      console.error("Failed to load on-duty users:", err);
      setListError(true);
    } finally {
      setListLoading(false);
    }
  }

  async function loadRoster() {
    const requestVersion = ++rosterRequestVersion.current;
    const requestedWeek = weekStart;
    setRosterLoading(true);
    setRosterError(false);
    const weekEnd = new Date(requestedWeek.getFullYear(), requestedWeek.getMonth(), requestedWeek.getDate() + 7);
    try {
      const result = await ApiService.getShifts(requestedWeek.toISOString(), weekEnd.toISOString());
      if (requestVersion !== rosterRequestVersion.current) return;
      setShifts(result);
    } catch (err) {
      if (requestVersion !== rosterRequestVersion.current) return;
      console.error("Failed to load roster:", err);
      setRosterError(true);
    } finally {
      if (requestVersion === rosterRequestVersion.current) setRosterLoading(false);
    }
  }

  useEffect(() => {
    // Sync the backend status after app reopen and load both duty lists.
    void loadDutyStatus();
    void loadOnDutyUsers();
  }, []);

  useEffect(() => { void loadRoster(); }, [weekStart]);

  function moveWeek(delta: number) {
    rosterRequestVersion.current += 1;
    setRosterLoading(true);
    setRosterError(false);
    if (delta !== 0) {
      setShifts([]);
      setSelectedDay(null);
    }
    setWeekStart((prev) => new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + 7 * delta));
  }

  async function doJoin(shiftId: string) {
    if (busyShiftId) return;
    setBusyShiftId(shiftId);
    try {
      await ApiService.joinShift(shiftId);
      notify(t("duty.joinedShift", lang), "");
      moveWeek(0);
    } catch (err) {
      notify(t("common.error", lang), err instanceof Error ? err.message : t("duty.joinError", lang));
    } finally {
      setBusyShiftId(null);
    }
  }

  async function doLeave(shiftId: string) {
    if (busyShiftId) return;
    setBusyShiftId(shiftId);
    try {
      await ApiService.leaveShift(shiftId);
      notify(t("duty.leftShift", lang), "");
      moveWeek(0);
    } catch (err) {
      notify(t("common.error", lang), err instanceof Error ? err.message : t("duty.leaveError", lang));
    } finally {
      setBusyShiftId(null);
    }
  }

  function openModal(shift: Shift | null) {
    setModal({ shift });
    if (candidates.length === 0) {
      ApiService.getRosterCandidates()
        .then(setCandidates)
        .catch(() => {});
    }
  }

  async function handleToggle() {
    if (dutyLoading) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setDutyLoading(true);
    const newStatus = isOnDuty ? "off_duty" : "on_duty";
    const previous = dutyStatus;
    // Optimistisch: UI schaltet sofort um, Ruecksetzen erst bei Fehler.
    setDutyStatus(newStatus);
    try {
      await ApiService.updateDutyStatus(newStatus);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const updated = await ApiService.getOnDutyUsers();
      setOnDutyUsers(updated);
    } catch (err) {
      // Rollback auf den vorherigen Zustand, damit der Nutzer nicht glaubt,
      // der Wechsel sei durchgegangen.
      setDutyStatus(previous);
      console.error("Failed to update duty status:", err);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      const message = err instanceof Error ? err.message : t("duty.updateFailed", lang);
      notify(t("common.error", lang), message);
    } finally {
      setDutyLoading(false);
    }
  }

  // Notruf mit Sicherheitsabfrage: Ein eigener Modal statt der Standard-Dialoge,
  // damit klar ist, was gleich passiert, und versehentliche/faelschliche Notrufe
  // (strafbar nach § 145 StGB) vermieden werden. Die App setzt selbst keinen
  // Notruf ab -- sie oeffnet nur die Telefon-App des Geraets mit der 112.
  const [emergencyOpen, setEmergencyOpen] = useState(false);

  async function dialEmergency() {
    setEmergencyOpen(false);
    try {
      if (Platform.OS === "web") {
        // tel: funktioniert in mobilen Browsern (iPad/Smartphone); auf dem
        // Desktop ist es ein No-op, daher der Fallback mit angezeigter Nummer.
        window.open("tel:112", "_self");
      } else {
        await Linking.openURL("tel:112");
      }
    } catch {
      notify(t("common.error", lang), t("emergency.callFailed", lang));
    }
  }

  const contentPadding = useTabListPadding();

  const chronologicalShifts = [...shifts].sort(
    (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime(),
  );
  const byDay = new Map<string, Shift[]>();
  for (const s of chronologicalShifts) {
    const key = new Date(s.startsAt).toDateString();
    const list = byDay.get(key) ?? [];
    list.push(s);
    byDay.set(key, list);
  }
  // Map insertion order follows chronologicalShifts, so day groups are already chronological.
  const dayKeys = [...byDay.keys()];

  const weekLast = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6);
  const weekRange = t("duty.rosterWeekRange", lang)
    .replace("{from}", fmtShort(weekStart, lang))
    .replace("{to}", fmtShort(weekLast, lang));

  // Wochenuebersicht Mo–Fr wie auf der Landing-Demo: pro Tag die Vornamen der
  // Eingetragenen, "Offen", wenn eine Schicht noch niemanden hat.
  const weekDays = Array.from({ length: 5 }, (_, i) => {
    const d = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + i);
    const key = d.toDateString();
    const dayShifts = byDay.get(key) ?? [];
    const names = Array.from(
      new Set(dayShifts.flatMap((s) => s.members.map((m) => m.userName.split(" ")[0]))),
    );
    return { d, key, names, open: dayShifts.some((s) => s.members.length === 0) };
  });
  const openShifts = chronologicalShifts.filter((s) => s.members.length === 0);
  const todayKey = new Date().toDateString();
  const rosterDayKeys = selectedDay ? [selectedDay] : dayKeys;
  const visibleDayKeys = rosterDayKeys.filter((key) =>
    (byDay.get(key) ?? []).some((shift) => shift.members.length > 0),
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={{
          ...contentPadding,
          alignItems: "center",
        }}
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator
      >
        <View style={{ width: "100%", maxWidth: 900, gap: 12 }}>
        <TabScreenHeader
          title={t("duty.title", lang)}
          theme={theme}
          lang={lang}
          dunkel={dunkel}
          actions={
            <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("emergency.call", lang)}
            onPress={() => setEmergencyOpen(true)}
            style={({ pressed }) => [
              styles.emergencyBtn,
              { backgroundColor: theme.card, borderColor: theme.danger, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Ionicons accessible={false} accessibilityElementsHidden name="call" size={16} color={theme.danger} />
            <Text style={[styles.emergencyText, { color: theme.text }]}>{t("emergency.call", lang)}</Text>
          </Pressable>
              <HeaderIconButton testID="header-settings" onPress={() => router.push("/settings")} accessibilityLabel={t("tabs.settings", lang)} icon="settings-outline" />
            </>
          }
        />
        {Platform.OS !== "web" && (
          <View style={styles.contentActions}>
            <HeaderIconButton onPress={() => setEmergencyOpen(true)} accessibilityLabel={t("emergency.call", lang)} icon="call" tone="danger" />
            <HeaderIconButton testID="header-settings" onPress={() => router.push("/settings")} accessibilityLabel={t("tabs.settings", lang)} icon="settings-outline" />
          </View>
        )}

        <View style={[styles.statusRegion, { backgroundColor: isOnDuty ? theme.tintLight : theme.backgroundTertiary }]}>
          {statusLoading ? (
            <View style={styles.statusLoadState}>
              <ActivityIndicator color={theme.action} />
              <Text style={[styles.statusText, { color: theme.textSecondary }]}>{t("duty.statusLoading", lang)}</Text>
            </View>
          ) : statusError ? (
            <View accessibilityRole="alert" style={styles.statusLoadState}>
              <Text style={[styles.statusLoadErrorText, { color: theme.dangerText }]}>{t("duty.statusLoadFailed", lang)}</Text>
              <Pressable onPress={() => { void loadDutyStatus(); }} accessibilityRole="button" accessibilityLabel={t("common.retry", lang)} style={styles.inlineRetryButton}>
                <Text style={[styles.inlineRetryText, { color: theme.action }]}>{t("common.retry", lang)}</Text>
              </Pressable>
            </View>
          ) : (
          <>
          <View style={styles.statusInfo}>
            <Ionicons
              accessible={false}
              accessibilityElementsHidden
              name={isOnDuty ? "checkmark-circle" : "close-circle"}
              size={22}
              color={isOnDuty ? theme.action : theme.textSecondary}
            />
            <View style={styles.statusCopy}>
              <Text style={[styles.statusTitle, { color: isOnDuty ? theme.action : theme.text }]}>
                {isOnDuty ? t("duty.onDuty", lang) : t("duty.offDuty", lang)}
              </Text>
              <Text style={[styles.statusText, { color: isOnDuty ? theme.action : theme.text }]}>
                {isOnDuty ? t("duty.statusAvailable", lang) : t("duty.statusUnavailable", lang)}
              </Text>
            </View>
          </View>
          <View style={styles.toggleFrame}>
            <Pressable
              onPress={handleToggle}
              disabled={dutyLoading}
              accessibilityRole="button"
              accessibilityLabel={`${isOnDuty ? t("duty.onDuty", lang) : t("duty.offDuty", lang)}. ${t("duty.tapToToggle", lang)}`}
              accessibilityState={{ disabled: dutyLoading, busy: dutyLoading }}
              style={({ pressed }) => [
                styles.toggleBtn,
                { backgroundColor: theme.actionFill, borderColor: theme.action, borderWidth: 1, opacity: dutyLoading ? 0.6 : pressed ? 0.85 : 1 },
              ]}
            >
              {dutyLoading ? (
                <ActivityIndicator color={theme.onAction} />
              ) : (
                <>
                  <MaterialCommunityIcons
                    accessible={false}
                    accessibilityElementsHidden
                    name={isOnDuty ? "shield-check" : "shield-off"}
                    size={24}
                    color={theme.onAction}
                  />
                  <View style={styles.toggleCopy}>
                    <Text style={[styles.toggleBtnLabel, { color: theme.onAction }]}>
                      {isOnDuty ? t("duty.onDuty", lang) : t("duty.offDuty", lang)}
                    </Text>
                    <Text style={[styles.toggleBtnHint, { color: theme.onAction }]}>{t("duty.tapToToggle", lang)}</Text>
                  </View>
                </>
              )}
            </Pressable>
          </View>
          </>
          )}
        </View>

        {openShifts.length > 0 && (
          <View style={[styles.vertretungCard, { borderColor: theme.danger }]}>
            <Text style={[styles.vertretungTitle, { color: theme.danger }]}>{t("duty.vertretungTitle", lang)}</Text>
            <Text style={[styles.vertretungDesc, { color: theme.textSecondary }]}>{t("duty.vertretungDesc", lang)}</Text>
            {openShifts.map((s) => (
              <View key={s.id} style={styles.vertretungRow}>
                <View style={styles.shiftInfo}>
                  <Text style={[styles.shiftTitle, { color: theme.text }]}>{s.title}</Text>
                  <Text style={[styles.shiftMembers, { color: dutyMetaTextColor }]}>
                    {fmtDay(new Date(s.startsAt), lang)} · {fmtTime(new Date(s.startsAt))}–{fmtTime(new Date(s.endsAt))}
                  </Text>
                  {s.location ? <Text style={[styles.shiftLocation, { color: dutyMetaTextColor }]}>{s.location}</Text> : null}
                </View>
                <Pressable
                  onPress={() => doJoin(s.id)}
                  disabled={busyShiftId !== null}
                  accessibilityRole="button"
                  accessibilityLabel={shiftActionLabel(t("duty.joinShift", lang), s, lang)}
                  accessibilityState={{ disabled: busyShiftId !== null, busy: busyShiftId === s.id }}
                  style={({ pressed }) => [styles.joinBtn, { backgroundColor: theme.actionFill, borderColor: theme.action, borderWidth: 1, opacity: pressed ? 0.85 : 1 }]}
                >
                  {busyShiftId === s.id ? (
                    <ActivityIndicator color={theme.onAction} size="small" />
                  ) : (
                    <Text style={[styles.joinBtnText, { color: theme.onAction }]}>{t("duty.joinShift", lang)}</Text>
                  )}
                </Pressable>
              </View>
            ))}
          </View>
        )}

        {canSeeAbsences && <Pressable
          testID="duty-absences-row"
          onPress={() => router.push("/(tabs)/duty/absences")}
          accessibilityRole="button"
          accessibilityLabel={t("loa.title", lang)}
          style={({ pressed }) => [styles.absenceRow, { backgroundColor: theme.card, borderColor: theme.cardBorder, opacity: pressed ? 0.8 : 1 }]}
        >
          <Ionicons accessible={false} accessibilityElementsHidden name="calendar-outline" size={20} color={theme.action} />
          <Text style={[styles.absenceRowText, { color: theme.text }]}>{t("loa.title", lang)}</Text>
          <Ionicons accessible={false} accessibilityElementsHidden name="chevron-forward" size={18} color={theme.textTertiary} />
        </Pressable>}

        <View style={[styles.section, appleCardStyle(theme)]}>
          <View style={styles.rosterHeader}>
            <Text style={[styles.sectionTitle, { color: dutyMetaTextColor }]}>{t("duty.rosterTitle", lang)}</Text>
            {canManage && (
              <Pressable onPress={() => openModal(null)} accessibilityRole="button" accessibilityLabel={t("duty.rosterAdd", lang)} style={({ pressed }) => [styles.addBtn, { backgroundColor: theme.actionFill, borderColor: theme.action, borderWidth: 1, opacity: pressed ? 0.85 : 1 }]}>
                <Ionicons accessible={false} accessibilityElementsHidden name="add" size={18} color={theme.onAction} />
                <Text style={[styles.addBtnText, { color: theme.onAction }]}>{t("duty.rosterAdd", lang)}</Text>
              </Pressable>
            )}
          </View>
          <View style={styles.rosterWeekRow}>
            <Pressable onPress={() => moveWeek(-1)} accessibilityRole="button" accessibilityLabel={t("duty.prevWeek", lang)} hitSlop={10} style={styles.weekNav}>
              <Ionicons accessible={false} accessibilityElementsHidden name="chevron-back" size={20} color={theme.action} />
            </Pressable>
            <Text style={[styles.rosterWeekLabel, { color: theme.text }]}>
              {t("duty.rosterWeekShort", lang)} {isoWeek(weekStart)} · {weekRange}
            </Text>
            <Pressable onPress={() => moveWeek(1)} accessibilityRole="button" accessibilityLabel={t("duty.nextWeek", lang)} hitSlop={10} style={styles.weekNav}>
              <Ionicons accessible={false} accessibilityElementsHidden name="chevron-forward" size={20} color={theme.action} />
            </Pressable>
          </View>

          <View style={styles.weekRow}>
            {weekDays.map((wd) => {
              const selected = selectedDay === wd.key;
              const today = wd.key === todayKey;
              return (
                <Pressable
                  key={wd.key}
                  onPress={() => setSelectedDay(selected ? null : wd.key)}
                  accessibilityRole="button"
                  accessibilityLabel={`${fmtDay(wd.d, lang)}. ${wd.open ? t("duty.rosterOpen", lang) : wd.names.length ? wd.names.join(", ") : "—"}`}
                  accessibilityState={{ selected }}
                  style={[
                    styles.weekCell,
                    { width: weekCellWidth },
                    { borderColor: selected || today ? theme.action : theme.cardBorder },
                    today && { backgroundColor: theme.tintLight },
                  ]}
                >
                  <Text style={[styles.weekCellDay, { color: theme.textSecondary }]}>
                    {wd.d.toLocaleDateString(lang === "de" ? "de-DE" : "en-GB", { weekday: "short" }).replace(".", "")}
                  </Text>
                  <Text style={[styles.weekCellDate, { color: theme.text }]}>{wd.d.getDate()}</Text>
                  {wd.open ? (
                    <Text style={[styles.weekCellOpen, { color: theme.danger }]}>{t("duty.rosterOpen", lang)}</Text>
                  ) : (
                    <Text style={[styles.weekCellNames, { color: wd.names.length ? theme.action : theme.textTertiary }]}>
                      {wd.names.length ? wd.names.join(" · ") : "—"}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>

          {selectedDay && (
            <Pressable onPress={() => setSelectedDay(null)} accessibilityRole="button" accessibilityLabel={t("duty.rosterAllDays", lang)} style={styles.filterReset}>
              <Text style={[styles.filterResetText, { color: theme.action }]}>{t("duty.rosterAllDays", lang)}</Text>
            </Pressable>
          )}

          {rosterError && (
            <View accessibilityRole="alert" style={styles.loadErrorRegion}>
              <Text style={[styles.loadErrorText, { color: theme.dangerText }]}>{t("duty.rosterLoadFailed", lang)}</Text>
              <Pressable onPress={() => { void loadRoster(); }} accessibilityRole="button" accessibilityLabel={t("common.retry", lang)} style={styles.inlineRetryButton}>
                <Text style={[styles.inlineRetryText, { color: theme.action }]}>{t("common.retry", lang)}</Text>
              </Pressable>
            </View>
          )}
          {rosterLoading && shifts.length === 0 ? (
            <ActivityIndicator color={theme.action} />
          ) : !rosterLoading && !rosterError && dayKeys.length === 0 ? (
            <View style={{ gap: 4 }}>
              <Text style={[styles.noOne, { color: theme.textSecondary }]}>{t("duty.rosterNoShifts", lang)}</Text>
              <Text style={[styles.hintText, { color: theme.textTertiary }]}>{t("duty.rosterNoShiftsDesc", lang)}</Text>
            </View>
          ) : !rosterLoading && !rosterError && selectedDay && visibleDayKeys.length === 0 ? (
            <Text style={[styles.noOne, { color: theme.textSecondary }]}>{t("duty.rosterNoShiftsDay", lang)}</Text>
          ) : (
            visibleDayKeys.map((k) => (
              <View key={k} style={{ gap: 8 }}>
                <Text style={[styles.rosterDay, { color: dutyMetaTextColor }]}>{fmtDay(new Date(k), lang)}</Text>
                {(byDay.get(k) ?? []).filter((s) => s.members.length > 0).map((s) => {
                  const isMember = s.members.some((m) => m.userId === userId);
                  return (
                    <View key={s.id} style={[styles.shiftCard, { backgroundColor: theme.backgroundTertiary }]}>
                      <Pressable
                        onPress={canManage ? () => openModal(s) : undefined}
                        accessibilityRole={canManage ? "button" : undefined}
                        accessibilityLabel={canManage ? `${t("common.edit", lang)}: ${s.title}` : undefined}
                        style={styles.shiftDetails}
                      >
                        <View style={styles.shiftTimeCol}>
                          <Text style={[styles.shiftTime, { color: theme.action }]}>{fmtTime(new Date(s.startsAt))}</Text>
                          <Text style={[styles.shiftTimeEnd, { color: dutyMetaTextColor }]}>{fmtTime(new Date(s.endsAt))}</Text>
                        </View>
                        <View style={styles.shiftInfo}>
                          <Text style={[styles.shiftTitle, { color: theme.text }]}>{s.title}</Text>
                          {s.location ? <Text style={[styles.shiftLocation, { color: dutyMetaTextColor }]}>{s.location}</Text> : null}
                          <Text style={[styles.shiftMembers, { color: dutyMetaTextColor }]}>
                            {s.members.length > 0 ? s.members.map((m) => m.userName).join(", ") : t("duty.rosterNoMembers", lang)}
                          </Text>
                        </View>
                      </Pressable>
                      {!isMember && (
                        <Pressable
                          onPress={() => doJoin(s.id)}
                          disabled={busyShiftId !== null}
                          accessibilityRole="button"
                          accessibilityLabel={shiftActionLabel(t("duty.joinShift", lang), s, lang)}
                          accessibilityState={{ disabled: busyShiftId !== null, busy: busyShiftId === s.id }}
                          style={({ pressed }) => [styles.miniAction, { backgroundColor: theme.actionFill, borderColor: theme.action, borderWidth: 1, opacity: pressed ? 0.85 : 1 }]}
                        >
                          {busyShiftId === s.id ? (
                            <ActivityIndicator color={theme.onAction} size="small" />
                          ) : (
                            <Text style={[styles.miniActionText, { color: theme.onAction }]}>{t("duty.joinShift", lang)}</Text>
                          )}
                        </Pressable>
                      )}
                      {isMember && (
                        <Pressable
                          onPress={() => doLeave(s.id)}
                          disabled={busyShiftId !== null}
                          accessibilityRole="button"
                          accessibilityLabel={shiftActionLabel(t("duty.leaveShift", lang), s, lang)}
                          accessibilityState={{ disabled: busyShiftId !== null, busy: busyShiftId === s.id }}
                          style={({ pressed }) => [styles.miniAction, { backgroundColor: theme.card, borderColor: theme.cardBorder, opacity: pressed ? 0.85 : 1 }]}
                        >
                          <Text style={[styles.miniActionText, { color: theme.text }]}>{t("duty.leaveShift", lang)}</Text>
                        </Pressable>
                      )}
                      {canManage && (
                        <Pressable
                          onPress={() => openModal(s)}
                          accessibilityRole="button"
                          accessibilityLabel={`${t("common.edit", lang)}: ${s.title}`}
                          style={({ pressed }) => [styles.editShiftButton, { backgroundColor: theme.background, borderColor: theme.cardBorder, opacity: pressed ? 0.72 : 1 }]}
                        >
                    <Ionicons accessible={false} accessibilityElementsHidden name="pencil" size={18} color={theme.action} />
                        </Pressable>
                      )}
                    </View>
                  );
                })}
              </View>
            ))
          )}
        </View>

        <View style={[styles.section, appleCardStyle(theme)]}>
          <Text style={[styles.sectionTitle, { color: theme.textTertiary }]}>
            {t("duty.whoIsOnDuty", lang)}
          </Text>
          {listError && (
            <View accessibilityRole="alert" style={styles.loadErrorRegion}>
              <Text style={[styles.loadErrorText, { color: theme.dangerText }]}>{t("duty.onDutyLoadFailed", lang)}</Text>
              <Pressable onPress={() => { void loadOnDutyUsers(); }} accessibilityRole="button" accessibilityLabel={t("common.retry", lang)} style={styles.inlineRetryButton}>
                <Text style={[styles.inlineRetryText, { color: theme.action }]}>{t("common.retry", lang)}</Text>
              </Pressable>
            </View>
          )}
          {listLoading && onDutyUsers.length === 0 ? (
            <ActivityIndicator color={theme.action} />
          ) : !listLoading && !listError && onDutyUsers.length === 0 ? (
            <Text style={[styles.noOne, { color: theme.textSecondary }]}>
              {t("duty.noOneDuty", lang)}
            </Text>
          ) : (
            onDutyUsers.map((u) => (
              <View key={u.id} style={styles.userRow}>
                <View style={[styles.avatar, { backgroundColor: theme.tintLight }]}>
                  <Text style={[styles.avatarText, { color: theme.action }]}>
                    {(u.firstName?.[0] ?? "?").toUpperCase()}{(u.lastName?.[0] ?? "").toUpperCase()}
                  </Text>
                </View>
                <View style={styles.userInfo}>
                  <Text style={[styles.userName, { color: theme.text }]}>
                    {u.firstName && u.lastName ? `${u.firstName.charAt(0).toUpperCase() + u.firstName.slice(1).toLowerCase()} ${u.lastName.charAt(0).toUpperCase() + u.lastName.slice(1).toLowerCase()}` : u.id.replace("iserv-", "")}
                  </Text>
                  <Text style={[styles.userRole, { color: theme.textTertiary }]}>
                    {roles.displayName(u.role, lang)}
                  </Text>
                </View>
                <View style={[styles.onDutyPip, { backgroundColor: theme.actionFill }]} />
              </View>
            ))
          )}
        </View>

        <View style={[styles.section, appleCardStyle(theme)]}>
          <Text style={[styles.sectionTitle, { color: theme.textTertiary }]}>{t("duty.notes", lang)}</Text>
          {[t("duty.hint1", lang), t("duty.hint2", lang), t("duty.hint3", lang)].map((hint) => (
            <View key={hint} style={styles.hintRow}>
              <Ionicons accessible={false} accessibilityElementsHidden name="information-circle-outline" size={16} color={theme.textTertiary} />
              <Text style={[styles.hintText, { color: theme.textSecondary }]}>{hint}</Text>
            </View>
          ))}
        </View>
        </View>
      </ScrollView>

      {modal && (
        <ShiftModal
          shift={modal.shift}
          defaultDate={weekStart}
          paramedics={candidates}
          lang={lang}
          theme={theme}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            moveWeek(0);
          }}
          onDeleted={() => {
            setModal(null);
            moveWeek(0);
          }}
        />
      )}

      {emergencyOpen && (
        <Modal visible transparent animationType="fade" onRequestClose={() => setEmergencyOpen(false)}>
          <View style={styles.modalBackdrop}>
            <View style={[styles.emergencyCard, { backgroundColor: theme.card, borderColor: theme.danger }]}>
              <View style={[styles.emergencyBadge, { backgroundColor: theme.danger + "1A" }]}>
                <Ionicons accessible={false} accessibilityElementsHidden name="warning" size={26} color={theme.danger} />
              </View>
              <View accessible accessibilityRole="header" accessibilityLabel={t("emergency.callConfirm", lang)}>
                <Text accessible={false} style={[styles.emergencyTitle, { color: theme.text }]}>{t("emergency.callConfirm", lang)}</Text>
              </View>
              <Text style={[styles.emergencyBody, { color: theme.textSecondary }]}>{t("emergency.callBody", lang)}</Text>
              <Pressable
                onPress={dialEmergency}
                accessibilityRole="button"
                accessibilityLabel={t("emergency.callNow", lang)}
                style={({ pressed }) => [styles.emergencyCallBtn, { backgroundColor: theme.danger, opacity: pressed ? 0.85 : 1 }]}
              >
                <Ionicons accessible={false} accessibilityElementsHidden name="call" size={18} color="#fff" />
                <Text style={styles.emergencyCallBtnText}>{t("emergency.callNow", lang)}</Text>
              </Pressable>
              <Pressable onPress={() => setEmergencyOpen(false)} accessibilityRole="button" accessibilityLabel={t("emergency.cancel", lang)} style={[styles.emergencyCancelBtn, { borderColor: theme.cardBorder }]}>
                <Text style={[styles.emergencyCancelText, { color: theme.textSecondary }]}>{t("emergency.cancel", lang)}</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  absenceRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1 },
  absenceRowText: { flex: 1, fontSize: 16, fontFamily: "Inter_600SemiBold" },
  container: { flex: 1 },
  heading: { fontSize: 28, fontFamily: "Inter_700Bold" },
  contentActions: { flexDirection: "row", justifyContent: "flex-end", flexWrap: "wrap", gap: 8 },
  emergencyBtn: {
    minHeight: 44,
    maxWidth: "100%",
    flexShrink: 1,
    paddingVertical: 10,
    justifyContent: "center",
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1.5,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  emergencyText: { fontSize: 13, fontFamily: "Inter_700Bold", flexShrink: 1, textAlign: "center" },
  emergencyCard: { width: "100%", maxWidth: 420, borderRadius: 20, padding: 22, borderWidth: 1.5, gap: 12, alignItems: "center" },
  emergencyBadge: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center" },
  emergencyTitle: { fontSize: 18, fontFamily: "Inter_700Bold" },
  emergencyBody: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 20 },
  emergencyCallBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
    alignSelf: "stretch", paddingVertical: 14, borderRadius: 14,
  },
  emergencyCallBtnText: { color: "#111827", fontSize: 15, fontFamily: "Inter_700Bold" },
  emergencyCancelBtn: { alignSelf: "stretch", paddingVertical: 12, borderRadius: 14, borderWidth: 1, alignItems: "center" },
  emergencyCancelText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  statusRegion: { width: "100%", flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10, padding: 8, borderRadius: 14 },
  statusLoadState: { width: "100%", minHeight: 56, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10, paddingHorizontal: 8 },
  statusLoadErrorText: { flexShrink: 1, minWidth: 0, fontSize: 14, lineHeight: 20, fontFamily: "Inter_600SemiBold" },
  inlineRetryButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
  inlineRetryText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  loadErrorRegion: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  loadErrorText: { flexShrink: 1, minWidth: 0, fontSize: 14, lineHeight: 20, fontFamily: "Inter_500Medium" },
  statusInfo: { flexGrow: 1, flexShrink: 1, flexBasis: 200, minWidth: 170, flexDirection: "row", alignItems: "center", gap: 10 },
  statusCopy: { flex: 1, minWidth: 0, gap: 2 },
  statusTitle: { fontSize: 16, fontFamily: "Inter_700Bold" },
  toggleFrame: { flexGrow: 1, flexShrink: 1, flexBasis: 220, minWidth: 200, maxWidth: 280 },
  toggleBtn: {
    width: "100%", minHeight: 44, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10,
    shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.10, shadowRadius: 10, elevation: 6,
  },
  toggleCopy: { flexShrink: 1, minWidth: 0, gap: 2 },
  toggleBtnLabel: { fontSize: 16, fontFamily: "Inter_700Bold" },
  toggleBtnHint: { fontSize: 12, fontFamily: "Inter_400Regular" },
  statusText: { fontSize: 14, fontFamily: "Inter_500Medium" },
  section: { width: "100%", padding: 16, gap: 12 },
  sectionTitle: { fontSize: 13, fontFamily: "Inter_600SemiBold", flexShrink: 1, maxWidth: "100%" },
  noOne: { fontSize: 14, fontFamily: "Inter_400Regular" },
  userRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 13, fontFamily: "Inter_700Bold" },
  userInfo: { flex: 1 },
  userName: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  userRole: { fontSize: 12, fontFamily: "Inter_400Regular" },
  onDutyPip: { width: 8, height: 8, borderRadius: 4 },
  hintRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  hintText: { fontSize: 13, fontFamily: "Inter_400Regular", flex: 1, lineHeight: 18 },
  rosterHeader: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  addBtn: { minHeight: 44, maxWidth: "100%", flexShrink: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  addBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold", flexShrink: 1, textAlign: "center" },
  rosterWeekRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  weekNav: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  rosterWeekLabel: { fontSize: 13, fontFamily: "Inter_600SemiBold", flex: 1, textAlign: "center" },
  rosterDay: { fontSize: 12, fontFamily: "Inter_600SemiBold", textTransform: "capitalize", marginTop: 4 },
  weekRow: { width: "100%", minWidth: 0, flexDirection: "row", flexWrap: "wrap", gap: 8 },
  weekCell: {
    flex: 0, minWidth: 0, minHeight: 72, alignItems: "center", gap: 3,
    paddingVertical: 10, borderRadius: 14, borderWidth: 1,
  },
  weekCellDay: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  weekCellDate: { fontSize: 16, fontFamily: "Inter_700Bold" },
  weekCellNames: { flexShrink: 1, fontSize: 11, fontFamily: "Inter_500Medium", textAlign: "center", paddingHorizontal: 3, lineHeight: 15 },
  weekCellOpen: { fontSize: 11, fontFamily: "Inter_700Bold", textTransform: "uppercase", letterSpacing: 0.4 },
  vertretungCard: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 6 },
  vertretungTitle: { fontSize: 14, fontFamily: "Inter_700Bold" },
  vertretungDesc: { fontSize: 12.5, fontFamily: "Inter_400Regular" },
  vertretungRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12, marginTop: 6 },
  joinBtn: { minHeight: 44, maxWidth: "100%", flexShrink: 1, paddingHorizontal: 16, paddingVertical: 9, borderRadius: 999, minWidth: 110, alignItems: "center", justifyContent: "center" },
  joinBtnText: { fontSize: 13, fontFamily: "Inter_700Bold", textAlign: "center" },
  filterReset: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start", paddingHorizontal: 8 },
  filterResetText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  miniAction: { minHeight: 44, maxWidth: "100%", flexShrink: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  miniActionText: { fontSize: 12.5, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  editShiftButton: { width: 44, height: 44, flexShrink: 0, alignItems: "center", justifyContent: "center", borderRadius: 12, borderWidth: 1 },
  shiftCard: {
    flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12,
    padding: 12, borderRadius: 14,
  },
  shiftInfo: { flexGrow: 1, flexShrink: 1, flexBasis: 140, minWidth: 0, gap: 2 },
  shiftDetails: { flexGrow: 1, flexShrink: 1, flexBasis: "60%", minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12 },
  shiftTimeCol: { alignItems: "flex-start", minWidth: 48 },
  shiftTime: { fontSize: 15, fontFamily: "Inter_700Bold" },
  shiftTimeEnd: { fontSize: 12, fontFamily: "Inter_400Regular" },
  shiftTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  shiftLocation: { fontSize: 13, fontFamily: "Inter_400Regular" },
  shiftMembers: { fontSize: 12, fontFamily: "Inter_400Regular" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", alignItems: "center", padding: 20 },
  modalKeyboardAvoider: { flex: 1 },
  modalCard: { width: "100%", maxWidth: 420, borderRadius: 20, padding: 16, borderWidth: 1, gap: 4 },
  modalTitle: { fontSize: 18, fontFamily: "Inter_700Bold" },
  modalScrollCue: { flexDirection: "row", alignItems: "center", gap: 4 },
  modalScrollCueText: { fontSize: 12, fontFamily: "Inter_500Medium" },
  modalFooter: { gap: 8 },
  modalFooterButtons: { flexDirection: "row", gap: 8 },
  inputWrap: { padding: 8, borderRadius: 12, borderWidth: 1 },
  inputLabel: { fontSize: 12, fontFamily: "Inter_400Regular", marginBottom: 4 },
  inputText: { fontSize: 15, fontFamily: "Inter_500Medium", padding: 0 },
  timeRow: { flexDirection: "row", gap: 12 },
  memberRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  memberChip: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  memberChipMark: { width: 14, fontSize: 14, fontFamily: "Inter_700Bold", textAlign: "center" },
  memberChipText: { fontSize: 13, fontFamily: "Inter_500Medium" },
  modalError: { fontSize: 13, fontFamily: "Inter_500Medium" },
  modalSave: { flex: 1, minHeight: 48, paddingHorizontal: 10, paddingVertical: 12, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  modalSaveText: { fontSize: 15, fontFamily: "Inter_700Bold", color: "#fff" },
  modalDelete: { minHeight: 48, paddingVertical: 12, borderRadius: 14, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  modalDeleteText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  modalCancel: { flex: 1, minHeight: 48, paddingHorizontal: 10, paddingVertical: 12, borderRadius: 14, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  modalCancelText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
});
