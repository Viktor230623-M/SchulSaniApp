import * as Haptics from "expo-haptics";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

import { useListPadding } from "@/hooks/useScreenInsets";
import { useScrollKopf } from "@/hooks/useScrollKopf";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { ScreenHeader } from "@/components/ScreenHeader";
import { GlassSurface } from "@/components/GlassSurface";
import { useRoles } from "@/hooks/useRoles";
import { MedicalCross } from "@/components/MedicalCross";
import { DatePickerField } from "@/components/DatePickerField";
import { AppIcon } from "@/components/AppIcon";
import { t } from "@/constants/i18n";
import { getTheme, istDunklesThema } from "@/constants/theme";
import type { AppLanguage, Shift, User } from "@/models";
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
  return (
    1 +
    Math.round((x.getTime() - firstThursday.getTime()) / (7 * 24 * 3600 * 1000))
  );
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
  return d.toLocaleDateString(lang === "de" ? "de-DE" : "en-GB", {
    day: "2-digit",
    month: "2-digit",
  });
}

function dateWithTime(d: Date, time: string): Date {
  const [h, m] = time.split(":").map(Number);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h ?? 0, m ?? 0);
}

interface ShiftModalProps {
  shift: Shift | null;
  defaultDate: Date;
  paramedics: User[];
  lang: AppLanguage;
  theme: ReturnType<typeof getTheme>;
  dunkel: boolean;
  onClose: () => void;
  onSaved: () => void;
  onDeleted: () => void;
}

function ShiftModal({
  shift,
  defaultDate,
  paramedics,
  lang,
  theme,
  dunkel,
  onClose,
  onSaved,
  onDeleted,
}: ShiftModalProps) {
  const [title, setTitle] = useState(shift?.title ?? "");
  const [location, setLocation] = useState(shift?.location ?? "");
  const [date, setDate] = useState(() =>
    shift ? new Date(shift.startsAt) : defaultDate,
  );
  const [startTime, setStartTime] = useState(() =>
    shift ? fmtTime(new Date(shift.startsAt)) : "13:00",
  );
  const [endTime, setEndTime] = useState(() =>
    shift ? fmtTime(new Date(shift.endsAt)) : "14:00",
  );
  const [memberIds, setMemberIds] = useState<Set<string>>(
    () => new Set(shift?.members.map((m) => m.userId) ?? []),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const TIME_RE = /^([01]?\d|2[0-3]):[0-5]\d$/;
  const displayName = (u: User) =>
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
      setError(
        err instanceof Error ? err.message : t("duty.rosterCreateError", lang),
      );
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
      setError(
        err instanceof Error ? err.message : t("duty.rosterDeleteError", lang),
      );
      setSaving(false);
    }
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <GlassSurface
          variant="sheet"
          theme={theme}
          dunkel={dunkel}
          style={styles.modalCard}
        >
          <Text style={[styles.modalTitle, { color: theme.text }]}>
            {shift
              ? t("duty.rosterEditTitle", lang)
              : t("duty.rosterNewTitle", lang)}
          </Text>
          <KeyboardAwareScrollView
            style={{ maxHeight: 520 }}
            contentContainerStyle={{ gap: 12 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View
              style={[
                styles.inputWrap,
                {
                  backgroundColor: theme.inputBackground,
                  borderColor: theme.inputBorder,
                },
              ]}
            >
              <Text style={[styles.inputLabel, { color: theme.textTertiary }]}>
                {t("duty.rosterFieldTitle", lang)}
              </Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder={t("duty.rosterFieldTitlePlaceholder", lang)}
                placeholderTextColor={theme.textTertiary}
                style={[styles.inputText, { color: theme.text }]}
              />
            </View>
            <View
              style={[
                styles.inputWrap,
                {
                  backgroundColor: theme.inputBackground,
                  borderColor: theme.inputBorder,
                },
              ]}
            >
              <Text style={[styles.inputLabel, { color: theme.textTertiary }]}>
                {t("duty.rosterFieldLocation", lang)}
              </Text>
              <TextInput
                value={location}
                onChangeText={setLocation}
                placeholder={t("duty.rosterFieldLocationPlaceholder", lang)}
                placeholderTextColor={theme.textTertiary}
                style={[styles.inputText, { color: theme.text }]}
              />
            </View>
            <DatePickerField
              value={date}
              onChange={setDate}
              label={t("duty.rosterFieldDate", lang)}
            />
            <View style={styles.timeRow}>
              <View
                style={[
                  styles.inputWrap,
                  {
                    flex: 1,
                    backgroundColor: theme.inputBackground,
                    borderColor: theme.inputBorder,
                  },
                ]}
              >
                <Text
                  style={[styles.inputLabel, { color: theme.textTertiary }]}
                >
                  {t("duty.rosterFieldStart", lang)}
                </Text>
                <TextInput
                  value={startTime}
                  onChangeText={setStartTime}
                  placeholder="13:00"
                  placeholderTextColor={theme.textTertiary}
                  style={[styles.inputText, { color: theme.text }]}
                  autoCapitalize="none"
                />
              </View>
              <View
                style={[
                  styles.inputWrap,
                  {
                    flex: 1,
                    backgroundColor: theme.inputBackground,
                    borderColor: theme.inputBorder,
                  },
                ]}
              >
                <Text
                  style={[styles.inputLabel, { color: theme.textTertiary }]}
                >
                  {t("duty.rosterFieldEnd", lang)}
                </Text>
                <TextInput
                  value={endTime}
                  onChangeText={setEndTime}
                  placeholder="14:00"
                  placeholderTextColor={theme.textTertiary}
                  style={[styles.inputText, { color: theme.text }]}
                  autoCapitalize="none"
                />
              </View>
            </View>
            {paramedics.length > 0 && (
              <View>
                <Text
                  style={[styles.inputLabel, { color: theme.textTertiary }]}
                >
                  {t("duty.rosterFieldMembers", lang)}
                </Text>
                <View style={styles.memberRow}>
                  {paramedics.map((u) => {
                    const active = memberIds.has(u.id);
                    return (
                      <Pressable
                        key={u.id}
                        onPress={() => toggleMember(u.id)}
                        style={[
                          styles.memberChip,
                          {
                            backgroundColor: active
                              ? theme.tint
                              : theme.inputBackground,
                            borderColor: active
                              ? theme.tint
                              : theme.inputBorder,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.memberChipText,
                            { color: active ? "#fff" : theme.text },
                          ]}
                        >
                          {displayName(u)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}
            {error && (
              <Text style={[styles.modalError, { color: theme.danger }]}>
                {error}
              </Text>
            )}
            <Pressable
              onPress={save}
              disabled={saving}
              style={[styles.modalSave, { backgroundColor: theme.tint }]}
            >
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.modalSaveText}>
                  {t("duty.rosterSave", lang)}
                </Text>
              )}
            </Pressable>
            {shift && (
              <Pressable
                onPress={remove}
                disabled={saving}
                style={[styles.modalDelete, { borderColor: theme.cardBorder }]}
              >
                <Text style={[styles.modalDeleteText, { color: theme.danger }]}>
                  {t("duty.rosterDelete", lang)}
                </Text>
              </Pressable>
            )}
          </KeyboardAwareScrollView>
          <Pressable
            onPress={onClose}
            style={[styles.modalCancel, { borderColor: theme.cardBorder }]}
          >
            <Text
              style={[styles.modalCancelText, { color: theme.textSecondary }]}
            >
              {t("common.cancel", lang)}
            </Text>
          </Pressable>
        </GlassSurface>
      </View>
    </Modal>
  );
}

export default function DutyScreen() {
  const lang = useAppStore((s) => s.language);
  const themeKey = useAppStore((s) => s.theme);
  const theme = getTheme(themeKey);
  const dunkel = istDunklesThema(theme.background);
  const user = useAppStore((s) => s.user);
  const dutyStatus = useAppStore((s) => s.dutyStatus);
  const dutyLoading = useAppStore((s) => s.dutyLoading);
  const setDutyStatus = useAppStore((s) => s.setDutyStatus);
  const setDutyLoading = useAppStore((s) => s.setDutyLoading);

  const roles = useRoles();
  const [onDutyUsers, setOnDutyUsers] = useState<User[]>([]);
  const [listLoading, setListLoading] = useState(false);

  const [weekStart, setWeekStart] = useState<Date>(() => mondayOf(new Date()));
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [modal, setModal] = useState<{ shift: Shift | null } | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [busyShiftId, setBusyShiftId] = useState<string | null>(null);
  const userId = user?.id;

  const isOnDuty = dutyStatus === "on_duty";
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const canManage = (user?.permissions ?? []).includes("roster.manage");
  const paramedics = users.filter((u) =>
    (u.role ?? "").startsWith("sanitaeter"),
  );

  useEffect(() => {
    // sync own duty status from backend so it's correct after app reopen
    ApiService.getDutyStatus()
      .then((s) => setDutyStatus(s.status))
      .catch(() => {});
    setListLoading(true);
    ApiService.getOnDutyUsers()
      .then(setOnDutyUsers)
      .catch((err) => {
        console.error("Failed to load on-duty users:", err);
        notify(t("common.error", lang), t("duty.updateFailed", lang));
      })
      .finally(() => setListLoading(false));
  }, []);

  useEffect(() => {
    setRosterLoading(true);
    const weekEnd = new Date(
      weekStart.getFullYear(),
      weekStart.getMonth(),
      weekStart.getDate() + 7,
    );
    ApiService.getShifts(weekStart.toISOString(), weekEnd.toISOString())
      .then(setShifts)
      .catch((err) => {
        console.error("Failed to load roster:", err);
        notify(t("common.error", lang), t("duty.updateFailed", lang));
      })
      .finally(() => setRosterLoading(false));
  }, [weekStart]);

  function moveWeek(delta: number) {
    setWeekStart(
      (prev) =>
        new Date(
          prev.getFullYear(),
          prev.getMonth(),
          prev.getDate() + 7 * delta,
        ),
    );
  }

  async function doJoin(shiftId: string) {
    if (busyShiftId) return;
    setBusyShiftId(shiftId);
    try {
      await ApiService.joinShift(shiftId);
      notify(t("duty.joinedShift", lang), "");
      moveWeek(0);
    } catch (err) {
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("duty.joinError", lang),
      );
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
      notify(
        t("common.error", lang),
        err instanceof Error ? err.message : t("duty.leaveError", lang),
      );
    } finally {
      setBusyShiftId(null);
    }
  }

  function openModal(shift: Shift | null) {
    setModal({ shift });
    if (users.length === 0) {
      ApiService.getAllUsers()
        .then(setUsers)
        .catch(() => {});
    }
  }

  // Zustaendliches Lock allein reicht nicht: bei schnellem Doppel-Tap sieht
  // der zweite Aufruf im selben React-Batch noch `dutyLoading === false` und
  // toggelt erneut. Der umkehrende Effekt (on -> off) waere dann falsch, das
  // Ref sperrt synchron, bevor der Zustand ueberhaupt render-string ist.
  const toggleLock = useRef(false);

  async function handleToggle() {
    if (dutyLoading || toggleLock.current) return;
    toggleLock.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    scale.value = withSpring(0.93, {}, () => {
      scale.value = withSpring(1);
    });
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
      const message =
        err instanceof Error ? err.message : t("duty.updateFailed", lang);
      notify(t("common.error", lang), message);
    } finally {
      setDutyLoading(false);
      toggleLock.current = false;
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

  const listPadding = useListPadding();
  const { scrollHandler, kopfStil } = useScrollKopf();

  const byDay = new Map<string, Shift[]>();
  for (const s of shifts) {
    const key = new Date(s.startsAt).toDateString();
    const list = byDay.get(key) ?? [];
    list.push(s);
    byDay.set(key, list);
  }
  const dayKeys = [...byDay.keys()].sort();

  const weekLast = new Date(
    weekStart.getFullYear(),
    weekStart.getMonth(),
    weekStart.getDate() + 6,
  );
  const weekRange = t("duty.rosterWeekRange", lang)
    .replace("{from}", fmtShort(weekStart, lang))
    .replace("{to}", fmtShort(weekLast, lang));

  // Wochenuebersicht Mo–Fr wie auf der Landing-Demo: pro Tag die Vornamen der
  // Eingetragenen, "Offen", wenn eine Schicht noch niemanden hat.
  const weekDays = Array.from({ length: 5 }, (_, i) => {
    const d = new Date(
      weekStart.getFullYear(),
      weekStart.getMonth(),
      weekStart.getDate() + i,
    );
    const key = d.toDateString();
    const dayShifts = byDay.get(key) ?? [];
    const names = Array.from(
      new Set(
        dayShifts.flatMap((s) =>
          s.members.map((m) => m.userName.split(" ")[0]),
        ),
      ),
    );
    return {
      d,
      key,
      names,
      open: dayShifts.some((s) => s.members.length === 0),
    };
  });
  const openShifts = shifts.filter((s) => s.members.length === 0);
  const todayKey = new Date().toDateString();
  const visibleDayKeys = selectedDay ? [selectedDay] : dayKeys;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={{
          ...listPadding,
          gap: 16,
        }}
        contentInsetAdjustmentBehavior="never"
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ alignItems: "center", gap: 24 }}>
          <MedicalCross
            size={80}
            color={isOnDuty ? theme.tint : theme.textTertiary}
            animate={isOnDuty}
          />

          <Animated.View style={animatedStyle}>
            <Pressable
              onPress={handleToggle}
              disabled={dutyLoading}
              style={[
                styles.toggleBtn,
                { backgroundColor: isOnDuty ? theme.tint : theme.textTertiary },
              ]}
            >
              {dutyLoading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <AppIcon
                    weight="bold"
                    sf={
                      isOnDuty ? "checkmark.shield.fill" : "xmark.shield.fill"
                    }
                    ion={isOnDuty ? "shield-checkmark" : "shield-outline"}
                    size={28}
                    color="#fff"
                  />
                  <Text style={styles.toggleBtnLabel}>
                    {isOnDuty
                      ? t("duty.onDuty", lang)
                      : t("duty.offDuty", lang)}
                  </Text>
                  <Text style={styles.toggleBtnHint}>
                    {t("duty.tapToToggle", lang)}
                  </Text>
                </>
              )}
            </Pressable>
          </Animated.View>
        </View>

        <View
          style={[
            styles.statusCard,
            {
              backgroundColor: isOnDuty
                ? theme.tintLight
                : theme.backgroundTertiary,
            },
          ]}
        >
          <AppIcon
            weight="medium"
            sf={isOnDuty ? "checkmark.circle.fill" : "xmark.circle.fill"}
            ion={isOnDuty ? "checkmark-circle" : "close-circle"}
            size={20}
            color={isOnDuty ? theme.tint : theme.textTertiary}
          />
          <Text
            style={[
              styles.statusText,
              { color: isOnDuty ? theme.tintDark : theme.textSecondary },
            ]}
          >
            {isOnDuty
              ? t("duty.statusAvailable", lang)
              : t("duty.statusUnavailable", lang)}
          </Text>
        </View>

        <GlassSurface
          variant="card"
          theme={theme}
          dunkel={dunkel}
          style={styles.section}
        >
          <View style={styles.rosterHeader}>
            <Text style={[styles.sectionTitle, { color: theme.textTertiary }]}>
              {t("duty.rosterTitle", lang)}
            </Text>
            {canManage && (
              <Pressable
                onPress={() => openModal(null)}
                style={[styles.addBtn, { backgroundColor: theme.tint }]}
              >
                <AppIcon
                  weight="semibold"
                  sf="plus"
                  ion="add"
                  size={18}
                  color="#fff"
                />
                <Text style={styles.addBtnText}>
                  {t("duty.rosterAdd", lang)}
                </Text>
              </Pressable>
            )}
          </View>
          <View style={styles.rosterWeekRow}>
            <Pressable
              onPress={() => moveWeek(-1)}
              hitSlop={10}
              style={styles.weekNavWrap}
            >
              <GlassSurface
                variant="segment"
                theme={theme}
                dunkel={dunkel}
                rand
                style={styles.weekNav}
              >
                <AppIcon
                  weight="semibold"
                  sf="chevron.left"
                  ion="chevron-back"
                  size={20}
                  color={theme.tint}
                />
              </GlassSurface>
            </Pressable>
            <Text style={[styles.rosterWeekLabel, { color: theme.text }]}>
              {t("duty.rosterWeekShort", lang)} {isoWeek(weekStart)} ·{" "}
              {weekRange}
            </Text>
            <Pressable
              onPress={() => moveWeek(1)}
              hitSlop={10}
              style={styles.weekNavWrap}
            >
              <GlassSurface
                variant="segment"
                theme={theme}
                dunkel={dunkel}
                rand
                style={styles.weekNav}
              >
                <AppIcon
                  weight="semibold"
                  sf="chevron.right"
                  ion="chevron-forward"
                  size={20}
                  color={theme.tint}
                />
              </GlassSurface>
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
                  style={[
                    styles.weekCellWrap,
                    selected || today
                      ? {
                          backgroundColor:
                            today && !selected ? theme.tintLight : theme.tint,
                        }
                      : null,
                  ]}
                >
                  <GlassSurface
                    variant="segment"
                    theme={theme}
                    dunkel={dunkel}
                    rand={!(selected || today)}
                    deckend={selected || today}
                    fallbackColor={
                      today && !selected ? theme.tintLight : theme.tint
                    }
                    style={styles.weekCell}
                  >
                    <Text
                      style={[
                        styles.weekCellDay,
                        {
                          color:
                            selected || today
                              ? today && !selected
                                ? theme.tint
                                : "#fff"
                              : theme.textSecondary,
                        },
                      ]}
                    >
                      {wd.d
                        .toLocaleDateString(lang === "de" ? "de-DE" : "en-GB", {
                          weekday: "short",
                        })
                        .replace(".", "")}
                    </Text>
                    <Text
                      style={[
                        styles.weekCellDate,
                        {
                          color:
                            selected || today
                              ? today && !selected
                                ? theme.tint
                                : "#fff"
                              : theme.text,
                        },
                      ]}
                    >
                      {wd.d.getDate()}
                    </Text>
                    {wd.open ? (
                      <Text
                        style={[
                          styles.weekCellOpen,
                          { color: selected || today ? "#fff" : theme.danger },
                        ]}
                      >
                        {t("duty.rosterOpen", lang)}
                      </Text>
                    ) : (
                      <Text
                        numberOfLines={2}
                        style={[
                          styles.weekCellNames,
                          {
                            color:
                              selected || today
                                ? today && !selected
                                  ? theme.tintDark
                                  : "#fff"
                                : wd.names.length
                                  ? theme.tintDark
                                  : theme.textTertiary,
                          },
                        ]}
                      >
                        {wd.names.length ? wd.names.join(" · ") : "—"}
                      </Text>
                    )}
                  </GlassSurface>
                </Pressable>
              );
            })}
          </View>

          {openShifts.length > 0 && (
            <View
              style={[styles.vertretungCard, { borderColor: theme.danger }]}
            >
              <Text style={[styles.vertretungTitle, { color: theme.danger }]}>
                {t("duty.vertretungTitle", lang)}
              </Text>
              <Text
                style={[styles.vertretungDesc, { color: theme.textSecondary }]}
              >
                {t("duty.vertretungDesc", lang)}
              </Text>
              {openShifts.map((s) => (
                <View key={s.id} style={styles.vertretungRow}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.shiftTitle, { color: theme.text }]}>
                      {s.title}
                    </Text>
                    <Text
                      style={[
                        styles.shiftMembers,
                        { color: theme.textTertiary },
                      ]}
                    >
                      {fmtDay(new Date(s.startsAt), lang)} ·{" "}
                      {fmtTime(new Date(s.startsAt))}–
                      {fmtTime(new Date(s.endsAt))}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => doJoin(s.id)}
                    disabled={busyShiftId !== null}
                    style={({ pressed }) => [
                      styles.joinBtnWrap,
                      { opacity: pressed ? 0.85 : 1 },
                    ]}
                  >
                    <GlassSurface
                      variant="segment"
                      theme={theme}
                      dunkel={dunkel}
                      rand
                      style={styles.joinBtn}
                    >
                      {busyShiftId === s.id ? (
                        <ActivityIndicator color={theme.tint} size="small" />
                      ) : (
                        <Text
                          style={[styles.joinBtnText, { color: theme.tint }]}
                        >
                          {t("duty.joinShift", lang)}
                        </Text>
                      )}
                    </GlassSurface>
                  </Pressable>
                </View>
              ))}
            </View>
          )}

          {selectedDay && (
            <Pressable onPress={() => setSelectedDay(null)} hitSlop={6}>
              <Text style={[styles.filterReset, { color: theme.tint }]}>
                {t("duty.rosterAllDays", lang)}
              </Text>
            </Pressable>
          )}

          {rosterLoading ? (
            <ActivityIndicator color={theme.tint} />
          ) : dayKeys.length === 0 ? (
            <View style={{ gap: 4 }}>
              <Text style={[styles.noOne, { color: theme.textSecondary }]}>
                {t("duty.rosterNoShifts", lang)}
              </Text>
              <Text style={[styles.hintText, { color: theme.textTertiary }]}>
                {t("duty.rosterNoShiftsDesc", lang)}
              </Text>
            </View>
          ) : visibleDayKeys.length === 0 ? (
            <Text style={[styles.noOne, { color: theme.textSecondary }]}>
              {t("duty.rosterNoShiftsDay", lang)}
            </Text>
          ) : (
            visibleDayKeys.map((k) => (
              <View key={k} style={{ gap: 8 }}>
                <Text style={[styles.rosterDay, { color: theme.textTertiary }]}>
                  {fmtDay(new Date(k), lang)}
                </Text>
                {(byDay.get(k) ?? []).map((s) => {
                  const isMember = s.members.some((m) => m.userId === userId);
                  return (
                    <View
                      key={s.id}
                      style={[
                        styles.shiftCard,
                        { backgroundColor: theme.backgroundTertiary },
                      ]}
                    >
                      <Pressable
                        onPress={canManage ? () => openModal(s) : undefined}
                        style={{
                          flex: 1,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 12,
                        }}
                      >
                        <View style={styles.shiftTimeCol}>
                          <Text
                            style={[
                              styles.shiftTime,
                              { color: theme.tintDark },
                            ]}
                          >
                            {fmtTime(new Date(s.startsAt))}
                          </Text>
                          <Text
                            style={[
                              styles.shiftTimeEnd,
                              { color: theme.textTertiary },
                            ]}
                          >
                            {fmtTime(new Date(s.endsAt))}
                          </Text>
                        </View>
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text
                            style={[styles.shiftTitle, { color: theme.text }]}
                          >
                            {s.title}
                          </Text>
                          {s.location ? (
                            <Text
                              style={[
                                styles.shiftLocation,
                                { color: theme.textSecondary },
                              ]}
                            >
                              {s.location}
                            </Text>
                          ) : null}
                          <Text
                            style={[
                              styles.shiftMembers,
                              { color: theme.textTertiary },
                            ]}
                          >
                            {s.members.length > 0
                              ? s.members.map((m) => m.userName).join(", ")
                              : t("duty.rosterNoMembers", lang)}
                          </Text>
                        </View>
                      </Pressable>
                      {!isMember && (
                        <Pressable
                          onPress={() => doJoin(s.id)}
                          disabled={busyShiftId !== null}
                          style={({ pressed }) => [
                            styles.miniWrap,
                            { opacity: pressed ? 0.85 : 1 },
                          ]}
                        >
                          <GlassSurface
                            variant="segment"
                            theme={theme}
                            dunkel={dunkel}
                            rand
                            style={styles.miniAction}
                          >
                            {busyShiftId === s.id ? (
                              <ActivityIndicator
                                color={theme.tintDark}
                                size="small"
                              />
                            ) : (
                              <Text
                                style={[
                                  styles.miniActionText,
                                  { color: theme.tintDark },
                                ]}
                              >
                                {t("duty.joinShift", lang)}
                              </Text>
                            )}
                          </GlassSurface>
                        </Pressable>
                      )}
                      {isMember && (
                        <Pressable
                          onPress={() => doLeave(s.id)}
                          disabled={busyShiftId !== null}
                          style={({ pressed }) => [
                            styles.miniWrap,
                            { opacity: pressed ? 0.85 : 1 },
                          ]}
                        >
                          <GlassSurface
                            variant="segment"
                            theme={theme}
                            dunkel={dunkel}
                            rand
                            style={styles.miniAction}
                          >
                            <Text
                              style={[
                                styles.miniActionText,
                                { color: theme.textSecondary },
                              ]}
                            >
                              {t("duty.leaveShift", lang)}
                            </Text>
                          </GlassSurface>
                        </Pressable>
                      )}
                      {canManage && (
                        <Pressable onPress={() => openModal(s)} hitSlop={8}>
                          <AppIcon
                            weight="semibold"
                            sf="pencil"
                            ion="pencil"
                            size={16}
                            color={theme.textTertiary}
                          />
                        </Pressable>
                      )}
                    </View>
                  );
                })}
              </View>
            ))
          )}
        </GlassSurface>

        <GlassSurface
          variant="card"
          theme={theme}
          dunkel={dunkel}
          style={styles.section}
        >
          <Text style={[styles.sectionTitle, { color: theme.textTertiary }]}>
            {t("duty.whoIsOnDuty", lang)}
          </Text>
          {listLoading ? (
            <ActivityIndicator color={theme.tint} />
          ) : onDutyUsers.length === 0 ? (
            <Text style={[styles.noOne, { color: theme.textSecondary }]}>
              {t("duty.noOneDuty", lang)}
            </Text>
          ) : (
            onDutyUsers.map((u) => (
              <View key={u.id} style={styles.userRow}>
                <View
                  style={[styles.avatar, { backgroundColor: theme.tintLight }]}
                >
                  <Text style={[styles.avatarText, { color: theme.tint }]}>
                    {(u.firstName?.[0] ?? "?").toUpperCase()}
                    {(u.lastName?.[0] ?? "").toUpperCase()}
                  </Text>
                </View>
                <View style={styles.userInfo}>
                  <Text style={[styles.userName, { color: theme.text }]}>
                    {u.firstName && u.lastName
                      ? `${u.firstName.charAt(0).toUpperCase() + u.firstName.slice(1).toLowerCase()} ${u.lastName.charAt(0).toUpperCase() + u.lastName.slice(1).toLowerCase()}`
                      : u.id.replace("iserv-", "")}
                  </Text>
                  <Text
                    style={[styles.userRole, { color: theme.textTertiary }]}
                  >
                    {roles.displayName(u.role, lang)}
                  </Text>
                </View>
                <View
                  style={[styles.onDutyPip, { backgroundColor: theme.tint }]}
                />
              </View>
            ))
          )}
        </GlassSurface>

        <GlassSurface
          variant="card"
          theme={theme}
          dunkel={dunkel}
          style={styles.section}
        >
          <Text style={[styles.sectionTitle, { color: theme.textTertiary }]}>
            {t("duty.notes", lang)}
          </Text>
          {[
            t("duty.hint1", lang),
            t("duty.hint2", lang),
            t("duty.hint3", lang),
          ].map((hint) => (
            <View key={hint} style={styles.hintRow}>
              <AppIcon
                sf="info.circle"
                ion="information-circle-outline"
                size={16}
                color={theme.textTertiary}
              />
              <Text style={[styles.hintText, { color: theme.textSecondary }]}>
                {hint}
              </Text>
            </View>
          ))}
        </GlassSurface>
      </ScrollView>

      <ScreenHeader
        title={t("duty.title", lang)}
        stil={kopfStil}
        theme={theme}
        lang={lang}
        dunkel={dunkel}
        actions={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("emergency.call", lang)}
            onPress={() => setEmergencyOpen(true)}
            style={({ pressed }) => [
              styles.emergencyBtn,
              { opacity: pressed ? 0.8 : 1 },
            ]}
          >
            <AppIcon
              weight="bold"
              sf="phone.fill"
              ion="call"
              size={16}
              color={theme.danger}
            />
            <Text style={[styles.emergencyText, { color: theme.danger }]}>
              {t("emergency.call", lang)}
            </Text>
          </Pressable>
        }
      />

      {modal && (
        <ShiftModal
          shift={modal.shift}
          defaultDate={weekStart}
          paramedics={paramedics}
          lang={lang}
          theme={theme}
          dunkel={dunkel}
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
        <Modal
          visible
          transparent
          animationType="fade"
          onRequestClose={() => setEmergencyOpen(false)}
        >
          <View style={styles.modalBackdrop}>
            <GlassSurface
              variant="sheet"
              theme={theme}
              dunkel={dunkel}
              style={styles.emergencyCard}
            >
              <View
                style={[
                  styles.emergencyBadge,
                  { backgroundColor: theme.danger + "1A" },
                ]}
              >
                <AppIcon
                  weight="bold"
                  sf="exclamationmark.triangle.fill"
                  ion="warning"
                  size={26}
                  color={theme.danger}
                />
              </View>
              <Text style={[styles.emergencyTitle, { color: theme.text }]}>
                {t("emergency.callConfirm", lang)}
              </Text>
              <Text
                style={[styles.emergencyBody, { color: theme.textSecondary }]}
              >
                {t("emergency.callBody", lang)}
              </Text>
              <Pressable
                onPress={dialEmergency}
                style={({ pressed }) => [
                  styles.emergencyCallBtn,
                  {
                    backgroundColor: theme.danger,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <AppIcon
                  weight="bold"
                  sf="phone.fill"
                  ion="call"
                  size={18}
                  color="#fff"
                />
                <Text style={styles.emergencyCallBtnText}>
                  {t("emergency.callNow", lang)}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setEmergencyOpen(false)}
                style={[
                  styles.emergencyCancelBtn,
                  { borderColor: theme.cardBorder },
                ]}
              >
                <Text
                  style={[
                    styles.emergencyCancelText,
                    { color: theme.textSecondary },
                  ]}
                >
                  {t("emergency.cancel", lang)}
                </Text>
              </Pressable>
            </GlassSurface>
          </View>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  heading: { fontSize: 28, fontWeight: "700" },
  emergencyBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  emergencyText: { fontSize: 13, fontWeight: "700" },
  emergencyCard: {
    width: "100%",
    maxWidth: 420,
    borderRadius: 20,
    padding: 22,
    gap: 12,
    alignItems: "center",
  },
  emergencyBadge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  emergencyTitle: { fontSize: 18, fontWeight: "700" },
  emergencyBody: {
    fontSize: 14,
    fontWeight: "400",
    textAlign: "center",
    lineHeight: 20,
  },
  emergencyCallBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    alignSelf: "stretch",
    paddingVertical: 14,
    borderRadius: 14,
  },
  emergencyCallBtnText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  emergencyCancelBtn: {
    alignSelf: "stretch",
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
  },
  emergencyCancelText: { fontSize: 14, fontWeight: "600" },
  toggleBtn: {
    width: 220,
    paddingVertical: 28,
    borderRadius: 24,
    alignItems: "center",
    gap: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 6,
  },
  toggleBtnLabel: { fontSize: 18, fontWeight: "700", color: "#fff" },
  toggleBtnHint: {
    fontSize: 12,
    fontWeight: "400",
    color: "rgba(255,255,255,0.75)",
  },
  statusCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 14,
    width: "100%",
  },
  statusText: { fontSize: 14, fontWeight: "500", flex: 1 },
  section: { width: "100%", padding: 16, gap: 12 },
  sectionTitle: { fontSize: 12, fontWeight: "600" },
  noOne: { fontSize: 14, fontWeight: "400" },
  userRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: 13, fontWeight: "700" },
  userInfo: { flex: 1 },
  userName: { fontSize: 14, fontWeight: "600" },
  userRole: { fontSize: 12, fontWeight: "400" },
  onDutyPip: { width: 8, height: 8, borderRadius: 4 },
  hintRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  hintText: { fontSize: 13, fontWeight: "400", flex: 1, lineHeight: 18 },
  rosterHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  addBtnText: { fontSize: 13, fontWeight: "600", color: "#fff" },
  rosterWeekRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  weekNavWrap: { borderRadius: 12, overflow: "hidden" },
  weekNav: { padding: 6, alignItems: "center", justifyContent: "center" },
  rosterWeekLabel: { fontSize: 13, fontWeight: "600" },
  rosterDay: {
    fontSize: 12,
    fontWeight: "600",
    textTransform: "capitalize",
    marginTop: 4,
  },
  weekRow: { flexDirection: "row", gap: 8 },
  weekCellWrap: { flex: 1, borderRadius: 12, overflow: "hidden" },
  weekCell: {
    alignItems: "center",
    gap: 3,
    paddingVertical: 10,
  },
  weekCellDay: { fontSize: 11, fontWeight: "600" },
  weekCellDate: { fontSize: 16, fontWeight: "700" },
  weekCellNames: {
    fontSize: 9.5,
    fontWeight: "500",
    textAlign: "center",
    paddingHorizontal: 3,
    lineHeight: 12,
  },
  weekCellOpen: {
    fontSize: 9.5,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  vertretungCard: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 6 },
  vertretungTitle: { fontSize: 14, fontWeight: "700" },
  vertretungDesc: { fontSize: 12.5, fontWeight: "400" },
  vertretungRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 6,
  },
  joinBtnWrap: { borderRadius: 12, overflow: "hidden" },
  joinBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    minWidth: 110,
    alignItems: "center",
  },
  joinBtnText: { fontSize: 13, fontWeight: "700" },
  filterReset: { fontSize: 13, fontWeight: "600" },
  miniWrap: { borderRadius: 12, overflow: "hidden" },
  miniAction: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: "center",
  },
  miniActionText: { fontSize: 12.5, fontWeight: "600" },
  shiftCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 14,
  },
  shiftTimeCol: { alignItems: "flex-start", minWidth: 48 },
  shiftTime: { fontSize: 15, fontWeight: "700" },
  shiftTimeEnd: { fontSize: 12, fontWeight: "400" },
  shiftTitle: { fontSize: 14, fontWeight: "600" },
  shiftLocation: { fontSize: 13, fontWeight: "400" },
  shiftMembers: { fontSize: 12, fontWeight: "400" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 420,
    borderRadius: 20,
    padding: 20,
    gap: 14,
  },
  modalTitle: { fontSize: 18, fontWeight: "700" },
  inputWrap: { padding: 12, borderRadius: 12, borderWidth: 1 },
  inputLabel: { fontSize: 12, fontWeight: "400", marginBottom: 4 },
  inputText: { fontSize: 15, fontWeight: "500", padding: 0 },
  timeRow: { flexDirection: "row", gap: 12 },
  memberRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  memberChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  memberChipText: { fontSize: 13, fontWeight: "500" },
  modalError: { fontSize: 13, fontWeight: "500" },
  modalSave: { paddingVertical: 14, borderRadius: 14, alignItems: "center" },
  modalSaveText: { fontSize: 15, fontWeight: "700", color: "#fff" },
  modalDelete: {
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: "center",
    borderWidth: 1,
  },
  modalDeleteText: { fontSize: 14, fontWeight: "600" },
  modalCancel: {
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: "center",
    borderWidth: 1,
  },
  modalCancelText: { fontSize: 14, fontWeight: "600" },
});
