import { Feather, Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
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
import { GlassLoader } from "@/components/GlassLoader";
import { appleCardStyle } from "@/components/AppleSurface";
import { t } from "@/constants/i18n";
import { getTheme, type ThemeColors, istDunklesThema, withAlpha } from "@/constants/theme";
import type { AppLanguage, Mission, MissionCompletion, MissionPriority, MissionStatus } from "@/models";
import { confirmAction, notify } from "@/lib/dialog";
import { useTabAllowed } from "@/hooks/useTabAllowed";
import ApiService from "@/services/ApiService";
import { has, useAppStore } from "@/store/useAppStore";
import { localized } from "@/utils/localize";

function PriorityBadge({ priority, lang, textColor }: { priority: MissionPriority; lang: AppLanguage; textColor: string }) {
  const cfg = {
    high: { label: t("missions.high", lang), text: "#EF4444" },
    medium: { label: t("missions.medium", lang), text: "#F97316" },
    low: { label: t("missions.low", lang), text: "#22C55E" },
  }[priority];
  return (
    <View style={[styles.priorityBadge, { backgroundColor: withAlpha(cfg.text, 0.14) }]}>
      <View style={[styles.priorityDot, { backgroundColor: cfg.text }]} />
      <Text style={[styles.priorityText, { color: textColor }]}>{cfg.label}</Text>
    </View>
  );
}

function StatusBadge({ status, lang, textColor }: { status: MissionStatus; lang: AppLanguage; textColor: string }) {
  const cfg = ({
    pending: { label: t("missions.pending", lang), text: "#3B82F6" },
    accepted: { label: t("missions.accepted", lang), text: "#22C55E" },
    rejected: { label: t("missions.rejected", lang), text: "#EF4444" },
    completed: { label: t("missions.completed", lang), text: "#6B7280" },
    archived: { label: t("activityLog.actions.dismissed", lang), text: "#9CA3AF" },
  } as Record<string, { label: string; text: string }>)[status]
    ?? { label: status, text: "#9CA3AF" };
  return (
    <View style={[styles.statusBadge, { backgroundColor: withAlpha(cfg.text, 0.14) }]}>
      <Text style={[styles.statusBadgeText, { color: textColor }]}>{cfg.label}</Text>
    </View>
  );
}

interface MissionCardProps {
  mission: Mission;
  onChanged: (m: Mission) => void;
  onDismissed: () => void;
  theme: ThemeColors;
  lang: AppLanguage;
  currentUserId?: string;
  canRespond: boolean;
  canModerate: boolean;
  dense?: boolean;
  compact?: boolean;
  selected?: boolean;
  onSelect?: () => void;
}

function openReport(mission: Mission) {
  // Ein angefangener Bericht liegt in der Berichtsliste; ein neuer startet mit Ort und Einsatz.
  if (mission.reportState === "draft") {
    router.push("/(tabs)/reports");
    return;
  }
  router.push({ pathname: "/report/[id]", params: { id: "new", missionId: mission.id, location: mission.location, alarmAt: mission.requestedAt } });
}

function MissionCard({ mission, onChanged, onDismissed, theme, lang, currentUserId, canRespond, canModerate, dense = false, compact = false, selected = false, onSelect }: MissionCardProps) {
  const [loading, setLoading] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);
  const isMine = !!currentUserId && mission.assignedParamedicId === currentUserId;
  const canComplete =
    (mission.status === "accepted" && (canModerate || (isMine && canRespond))) ||
    (mission.status === "pending" && canModerate);
  const reportOpen = mission.documentationRequired === true && mission.reportState !== "completed";

  // M4: Spinner darf nie haengen bleiben — Fehler melden, Zustand zuruecksetzen.
  async function run(action: () => Promise<void>) {
    setLoading(true);
    try {
      await action();
    } catch (err) {
      console.error("Mission action failed:", err);
      notify(t("common.error", lang), err instanceof Error ? err.message : t("missions.actionError", lang));
    } finally {
      setLoading(false);
    }
  }

  function doAccept() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    void run(async () => onChanged(await ApiService.acceptMission(mission.id)));
  }

  async function doDismiss() {
    const confirmed = await confirmAction({
      title: t("missions.notAvailable", lang),
      message: t("missions.notAvailableConfirm", lang),
      confirmLabel: t("missions.notAvailable", lang),
      cancelLabel: t("common.cancel", lang),
    });
    if (!confirmed) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    void run(async () => {
      await ApiService.dismissMission(mission.id);
      onDismissed();
    });
  }

  function doArrive() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    void run(async () => onChanged(await ApiService.arriveMission(mission.id)));
  }

  function doComplete(decision: MissionCompletion) {
    setCompleteOpen(false);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    void run(async () => {
      const done = await ApiService.completeMission(mission.id, decision);
      onChanged(done);
      if (decision.firstAidGiven) openReport(done);
    });
  }

  function fmt(iso: string) {
    return new Date(iso).toLocaleTimeString(lang === "de" ? "de-DE" : "en-GB", { hour: "2-digit", minute: "2-digit" });
  }

  function formatMissionDate(iso: string) {
    return new Date(iso).toLocaleDateString(lang === "de" ? "de-DE" : "en-GB", { day: "2-digit", month: "short" });
  }

  if (compact) {
    return (
      <Pressable
        onPress={onSelect}
        accessibilityRole="button"
        accessibilityLabel={[
          localized(mission, "title", lang, mission.title),
          t(`missions.${mission.priority}`, lang),
          mission.status === "archived" ? t("activityLog.actions.dismissed", lang) : t(`missions.${mission.status}`, lang),
          reportOpen ? t(mission.reportState === "draft" ? "missions.reportDraft" : "missions.reportMissing", lang) : undefined,
          mission.description ? localized(mission, "description", lang, mission.description) : undefined,
          mission.location,
          fmt(mission.requestedAt),
          formatMissionDate(mission.requestedAt),
        ].filter(Boolean).join(", ")}
        accessibilityState={{ selected }}
        style={({ pressed }) => [
          styles.card,
          styles.compactCard,
          styles.contentCard,
          styles.missionSummary,
          appleCardStyle(theme),
          { borderColor: selected ? theme.action : theme.cardBorder, opacity: pressed ? 0.82 : 1 },
        ]}
      >
        <View style={styles.cardHeader}>
          <View style={styles.badges}>
            <PriorityBadge priority={mission.priority} lang={lang} textColor={theme.text} />
            <StatusBadge status={mission.status} lang={lang} textColor={theme.text} />
          </View>
          <Text style={[styles.timeText, { color: theme.text }]}>{fmt(mission.requestedAt)}</Text>
        </View>
        <Text style={[styles.missionTitle, { color: theme.text }]} numberOfLines={2}>{localized(mission, "title", lang, mission.title)}</Text>
        {!!mission.description && <Text style={[styles.missionDesc, { color: theme.textSecondary }]} numberOfLines={2}>{localized(mission, "description", lang, mission.description)}</Text>}
        <View style={styles.metaRow}>
          <Feather name="map-pin" size={13} color={theme.textSecondary} accessible={false} />
          <Text style={[styles.metaText, { color: theme.textSecondary }]} numberOfLines={1}>{mission.location}</Text>
        </View>
      </Pressable>
    );
  }

  return (
    <View style={[styles.card, styles.contentCard, dense && styles.listCard, appleCardStyle(theme)]}>
      <View style={styles.cardHeader}>
        <View style={styles.badges}>
          <PriorityBadge priority={mission.priority} lang={lang} textColor={theme.text} />
          <StatusBadge status={mission.status} lang={lang} textColor={theme.text} />
          {reportOpen && (
            <View style={[styles.statusBadge, { backgroundColor: withAlpha(theme.danger, 0.14) }]}>
              <Text style={[styles.statusBadgeText, { color: theme.dangerText }]}>
                {t(mission.reportState === "draft" ? "missions.reportDraft" : "missions.reportMissing", lang)}
              </Text>
            </View>
          )}
        </View>
        <Text style={[styles.timeText, styles.dateTimeText, { color: theme.text }]}>
          {fmt(mission.requestedAt)} · {formatMissionDate(mission.requestedAt)}
        </Text>
      </View>

      <View accessible accessibilityRole="header" accessibilityLabel={localized(mission, "title", lang, mission.title)}>
        <Text accessible={false} style={[styles.detailTitle, { color: theme.text }]}>{localized(mission, "title", lang, mission.title)}</Text>
      </View>
      {!!mission.description && (
        <Text style={[styles.missionDesc, { color: theme.textSecondary }]}>{localized(mission, "description", lang, mission.description)}</Text>
      )}

      <View style={styles.metaRow}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Feather name="map-pin" size={13} color={theme.textTertiary} />
        </View>
        <Text style={[styles.metaText, { color: theme.textSecondary }]}>{mission.location}</Text>
      </View>
      {mission.status === "pending" && (
        <View style={styles.metaRow}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Ionicons name="time-outline" size={13} color={theme.textTertiary} />
          </View>
          <Text style={[styles.metaText, { color: theme.textSecondary }]}>{t("missions.waiting", lang)}</Text>
        </View>
      )}
      {!!mission.acceptedAt && (
        <View style={styles.metaRow}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Ionicons name="walk-outline" size={13} color={theme.textTertiary} />
          </View>
          <Text style={[styles.metaText, { color: theme.textSecondary }]}>
            {t("missions.acceptedAt", lang)} {fmt(mission.acceptedAt)}
            {mission.arrivedAt ? ` · ${t("missions.arrivedAt", lang)} ${fmt(mission.arrivedAt)}` : ""}
          </Text>
        </View>
      )}
      {!!mission.patientInfo && (
        <View style={styles.metaRow}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Ionicons name="person-outline" size={13} color={theme.textTertiary} />
          </View>
          <Text style={[styles.metaText, { color: theme.textSecondary }]}>
            {t("missions.legacyPatientInfo", lang)}: {mission.patientInfo}
          </Text>
        </View>
      )}

      {mission.status === "pending" && canRespond && (
        <View style={[styles.actionRow, dense && styles.denseActionRow]}>
          <Pressable
            onPress={doDismiss}
            disabled={loading}
            accessibilityRole="button"
            accessibilityLabel={t("missions.notAvailable", lang)}
            accessibilityState={{ disabled: loading }}
            style={({ pressed }) => [styles.rejectBtn, { opacity: pressed ? 0.7 : 1, borderColor: theme.textTertiary }]}
          >
            <Text style={[styles.rejectBtnText, { color: theme.textSecondary }]}>{t("missions.notAvailable", lang)}</Text>
          </Pressable>
          <Pressable
            onPress={doAccept}
            disabled={loading}
            accessibilityRole="button"
            accessibilityLabel={lang === "de" ? "Einsatz annehmen" : "Accept mission"}
            accessibilityState={{ disabled: loading }}
            style={({ pressed }) => [styles.acceptBtn, { opacity: pressed ? 0.7 : 1, backgroundColor: theme.actionFill }]}
          >
            {loading ? <ActivityIndicator size="small" color={theme.onAction} /> : (
              <>
                <Ionicons name="checkmark" size={16} color={theme.onAction} accessible={false} />
                <Text style={[styles.acceptBtnText, { color: theme.onAction }]}>{t("missions.accept", lang)}</Text>
              </>
            )}
          </Pressable>
        </View>
      )}

      {(canComplete || (mission.status === "accepted" && isMine && !mission.arrivedAt)) && (
        <View style={[styles.actionRow, dense && styles.denseActionRow]}>
          {mission.status === "accepted" && isMine && canRespond && !mission.arrivedAt && (
            <Pressable
              onPress={doArrive}
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel={lang === "de" ? "Am Einsatzort angekommen" : "Mark as arrived at scene"}
              style={({ pressed }) => [styles.rejectBtn, { opacity: pressed ? 0.7 : 1, borderColor: theme.action }]}
            >
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Ionicons name="location-outline" size={16} color={theme.action} />
              </View>
              <Text style={[styles.rejectBtnText, { color: theme.action }]}>{t("missions.arrive", lang)}</Text>
            </Pressable>
          )}
          {canComplete && (
            <Pressable
              onPress={() => setCompleteOpen(true)}
              disabled={loading}
              accessibilityRole="button"
              style={({ pressed }) => [styles.acceptBtn, { opacity: pressed ? 0.7 : 1, backgroundColor: theme.actionFill }]}
            >
              {loading ? <ActivityIndicator size="small" color={theme.onAction} /> : (
                <Text style={[styles.acceptBtnText, { color: theme.onAction }]}>{t("missions.complete", lang)}</Text>
              )}
            </Pressable>
          )}
        </View>
      )}

      {reportOpen && isMine && (
        <Pressable
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            openReport(mission);
          }}
          accessibilityRole="button"
          accessibilityLabel={t(mission.reportState === "draft" ? "missions.continueReport" : "missions.writeReport", lang)}
          style={[styles.documentBtn, { backgroundColor: theme.actionFill + "15", borderColor: theme.action }]}
        >
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Ionicons name="document-text-outline" size={16} color={theme.action} />
          </View>
          <Text style={[styles.documentBtnText, { color: theme.action }]}>
            {t(mission.reportState === "draft" ? "missions.continueReport" : "missions.writeReport", lang)}
          </Text>
        </Pressable>
      )}

      <CompleteMissionModal
        visible={completeOpen}
        onClose={() => setCompleteOpen(false)}
        onDecide={doComplete}
        theme={theme}
        lang={lang}
      />
    </View>
  );
}

function CompleteMissionModal({
  visible,
  onClose,
  onDecide,
  theme,
  lang,
}: {
  visible: boolean;
  onClose: () => void;
  onDecide: (decision: MissionCompletion) => void;
  theme: ThemeColors;
  lang: AppLanguage;
}) {
  const option = (label: string, decision: MissionCompletion, primary = false, hint?: string) => (
    <Pressable
      onPress={() => onDecide(decision)}
      accessibilityRole="button"
      accessibilityHint={hint}
      style={({ pressed }) => [
        styles.decisionBtn,
        primary
          ? { backgroundColor: theme.actionFill, borderColor: theme.action }
          : { backgroundColor: theme.card, borderColor: theme.cardBorder },
        { opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <Text style={[styles.decisionText, { color: primary ? theme.onAction : theme.text }]}>{label}</Text>
      {!!hint && <Text style={[styles.decisionHint, { color: primary ? theme.onAction : theme.textSecondary }]}>{hint}</Text>}
    </Pressable>
  );
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.decisionBackdrop} accessibilityViewIsModal>
        <Pressable
          style={styles.decisionBackdropDismiss}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t("common.cancel", lang)}
        />
        <View style={[styles.decisionSheet, { backgroundColor: theme.background }]}>
          <View accessible accessibilityRole="header" accessibilityLabel={t("missions.completeQuestion", lang)}>
            <Text style={[styles.modalTitle, { color: theme.text, textAlign: "center" }]}>{t("missions.completeQuestion", lang)}</Text>
          </View>
          {option(t("missions.completeFirstAid", lang), { firstAidGiven: true }, true, t("missions.completeFirstAidHint", lang))}
          {option(t("missions.closeNoHelp", lang), { firstAidGiven: false, closeReason: "no_help_needed" })}
          {option(t("missions.closeFalseAlarm", lang), { firstAidGiven: false, closeReason: "false_alarm" })}
          <Pressable onPress={onClose} accessibilityRole="button" style={styles.decisionCancel}>
            <Text style={[styles.modalCancel, { color: theme.textSecondary }]}>{t("common.cancel", lang)}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function CreateMissionModal({
  visible,
  onClose,
  onCreated,
  theme,
  lang,
}: {
  visible: boolean;
  onClose: () => void;
  onCreated: (m: Mission) => void;
  theme: ThemeColors;
  lang: AppLanguage;
}) {
  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [focusedField, setFocusedField] = useState<"title" | "location" | "description" | null>(null);
  const [priority, setPriority] = useState<MissionPriority>("medium");
  const [submitting, setSubmitting] = useState(false);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const windowed = windowWidth >= 700;
  const canSubmit = !!title.trim() && !!location.trim();

  function reset() {
    setTitle("");
    setLocation("");
    setDescription("");
    setPriority("medium");
  }

  async function submit() {
    if (!title.trim() || !location.trim()) {
      notify(t("common.error", lang), t("missions.requiredFieldsError", lang));
      return;
    }
    setSubmitting(true);
    try {
      const m = await ApiService.createMission({
        title: title.trim(),
        location: location.trim(),
        description: description.trim() || undefined,
        priority,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onCreated(m);
      reset();
      onClose();
    } catch (e) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      const message = e instanceof Error ? e.message : t("missions.createError", lang);
      notify(t("common.error", lang), message);
    } finally {
      setSubmitting(false);
    }
  }

  const priorities: { key: MissionPriority; label: string; color: string }[] = [
    { key: "low", label: t("missions.low", lang), color: "#22C55E" },
    { key: "medium", label: t("missions.medium", lang), color: "#F97316" },
    { key: "high", label: t("missions.high", lang), color: "#EF4444" },
  ];

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={() => { if (!submitting) onClose(); }}
    >
      <KeyboardAvoidingView
        style={[styles.modalRoot, { backgroundColor: theme.background }, windowed ? styles.modalRootWindowed : undefined]}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={[
          styles.modalSheet,
          { backgroundColor: theme.background, borderColor: theme.cardBorder },
          windowed ? { flex: 0, width: Math.min(760, windowWidth - 40), maxWidth: 760, height: Math.max(0, Math.min(520, windowHeight - 40)), backgroundColor: theme.card, borderWidth: 1, borderRadius: 20, overflow: "hidden" } : undefined,
        ]} accessibilityViewIsModal>
          <View style={[styles.modalHeader, { borderBottomColor: theme.cardBorder }]}>
            <Pressable onPress={onClose} disabled={submitting} hitSlop={10} accessibilityRole="button" accessibilityLabel={t("common.cancel", lang)} accessibilityState={{ disabled: submitting }} style={styles.modalHeaderAction}>
              <Text style={[styles.modalCancel, { color: theme.textSecondary }]}>{t("common.cancel", lang)}</Text>
            </Pressable>
            <View accessible accessibilityRole="header" accessibilityLabel={t("missions.createTitle", lang)}>
              <Text accessible={false} style={[styles.modalTitle, { color: theme.text }]}>{t("missions.createTitle", lang)}</Text>
            </View>
            <Pressable
              onPress={submit}
              disabled={submitting || !canSubmit}
              accessibilityRole="button"
              accessibilityLabel={t("news.create", lang)}
              accessibilityState={{ disabled: submitting || !canSubmit }}
              style={styles.modalHeaderAction}
            >
              {submitting ? (
                <ActivityIndicator size="small" color={theme.action} />
              ) : (
                <Text style={[styles.modalSubmit, { color: canSubmit ? theme.action : theme.textTertiary }]}>{t("news.create", lang)}</Text>
              )}
            </Pressable>
          </View>

          <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
            <Text style={[styles.fieldLabel, { color: theme.text }]}>{t("missions.fieldTitle", lang)}</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              onFocus={() => setFocusedField("title")}
              onBlur={() => setFocusedField(null)}
              accessibilityLabel={t("missions.fieldTitle", lang)}
              accessibilityHint={lang === "de" ? "Pflichtfeld" : "Required field"}
              placeholder={t("missions.fieldTitlePlaceholder", lang)}
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { backgroundColor: windowed ? theme.background : theme.card, color: theme.text, borderColor: focusedField === "title" ? theme.action : theme.cardBorder, borderWidth: focusedField === "title" ? 2 : 1 }]}
            />

            <Text style={[styles.fieldLabel, { color: theme.text }]}>{t("missions.fieldLocation", lang)}</Text>
            <TextInput
              value={location}
              onChangeText={setLocation}
              onFocus={() => setFocusedField("location")}
              onBlur={() => setFocusedField(null)}
              accessibilityLabel={t("missions.fieldLocation", lang)}
              accessibilityHint={lang === "de" ? "Pflichtfeld" : "Required field"}
              placeholder={t("missions.fieldLocationPlaceholder", lang)}
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { backgroundColor: windowed ? theme.background : theme.card, color: theme.text, borderColor: focusedField === "location" ? theme.action : theme.cardBorder, borderWidth: focusedField === "location" ? 2 : 1 }]}
            />

            <Text style={[styles.fieldLabel, { color: theme.text }]}>{t("common.priority", lang)}</Text>
            <View style={styles.priorityRow}>
              {priorities.map((p) => {
                const selected = priority === p.key;
                const priorityTint = p.color;
                return (
                  <Pressable
                    key={p.key}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setPriority(p.key);
                    }}
                    accessibilityRole="radio"
                    accessibilityLabel={p.label}
                    accessibilityState={{ selected }}
                    style={[
                      styles.priorityChip,
                      {
                        backgroundColor: selected ? withAlpha(priorityTint, istDunklesThema(theme.background) ? 0.24 : 0.12) : theme.card,
                        borderColor: selected ? priorityTint : theme.cardBorder,
                      },
                    ]}
                  >
                    {selected ? (
                      <Ionicons name="checkmark-circle" size={16} color={theme.text} accessible={false} />
                    ) : (
                      <View style={[styles.priorityChipDot, { backgroundColor: priorityTint }]} />
                    )}
                    <Text style={[styles.priorityChipText, { color: theme.text }]}>{p.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.fieldLabel, { color: theme.text }]}>{t("missions.fieldDescription", lang)}</Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              onFocus={() => setFocusedField("description")}
              onBlur={() => setFocusedField(null)}
              accessibilityLabel={t("missions.fieldDescription", lang)}
              placeholder={t("missions.fieldDescriptionPlaceholder", lang)}
              placeholderTextColor={theme.textSecondary}
              multiline
              numberOfLines={4}
              style={[styles.input, styles.textarea, { backgroundColor: windowed ? theme.background : theme.card, color: theme.text, borderColor: focusedField === "description" ? theme.action : theme.cardBorder, borderWidth: focusedField === "description" ? 2 : 1 }]}
            />

          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export default function MissionsScreen() {
  const lang = useAppStore((s) => s.language);
  const themeKey = useAppStore((s) => s.theme);
  const user = useAppStore((s) => s.user);
  const theme = getTheme(themeKey);
  const dunkel = istDunklesThema(theme.background);
  const {
    missions,
    missionsLoading,
    setMissions,
    setMissionsLoading,
    updateMission,
    removeMission,
  } = useAppStore();
  const [refreshing, setRefreshing] = useState(false);
  const [initialLoadComplete, setInitialLoadComplete] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [selectedMissionId, setSelectedMissionId] = useState<string | null>(null);
  const [missionCollection, setMissionCollection] = useState<"all" | "active" | "closed">("all");
  const { width: windowWidth } = useWindowDimensions();
  const isWide = windowWidth >= 1024;
  const masterPaneWidth = Math.min(760, Math.max(520, (windowWidth - 56) * 0.4));
  const selectedMission = missions.find((mission) => mission.id === selectedMissionId) ?? null;
  const visibleMissions = missions.filter((mission) => {
    if (missionCollection === "active") return mission.status === "pending" || mission.status === "accepted";
    if (missionCollection === "closed") return mission.status === "completed" || mission.status === "rejected" || mission.status === "archived";
    return true;
  });

  const canCreate = has("missions.create");
  const canRespond = has("missions.respond");
  const canModerate = has("missions.moderate");
  const canOpenReports = useTabAllowed("reports");

  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (!missions.some((mission) => mission.id === selectedMissionId)) {
      setSelectedMissionId(missions[0]?.id ?? null);
    }
  }, [missions, selectedMissionId]);

  async function load() {
    setMissionsLoading(true);
    try {
      const data = await ApiService.getMissions();
      setMissions(data);
      setLoadError(false);
    } catch (err) {
      // Wichtig im Ernstfall: Netzfehler ist KEIN „keine Einsaetze". Der
      // Fehlerzustand mit Retry ist von der leeren Liste getrennt (M3).
      console.error("Failed to load missions:", err);
      setLoadError(true);
    } finally {
      setMissionsLoading(false);
      setInitialLoadComplete(true);
    }
  }

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  function handleCreated(m: Mission) {
    setSelectedMissionId(m.id);
    setMissions([m, ...missions]);
  }

  const contentPadding = useTabListPadding();

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={[styles.workspace, isWide && styles.workspaceWide]}>
      <FlatList
        style={isWide ? [styles.masterList, { width: masterPaneWidth }] : styles.fullList}
        data={visibleMissions}
        accessibilityRole="list"
        keyExtractor={(m) => m.id}
        contentContainerStyle={{
          ...contentPadding,
          gap: 8,
          flexGrow: 1,
          alignItems: "stretch",
        }}
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={
          <View style={styles.contentColumn}>
            {loadError && visibleMissions.length > 0 && (
              <View style={[styles.inlineLoadError, { backgroundColor: withAlpha(theme.danger, 0.1), borderColor: theme.danger }]}>
                <Text accessibilityRole="alert" style={[styles.inlineLoadErrorText, { color: theme.dangerText }]}>{t("missions.loadError", lang)}</Text>
                <Pressable
                  onPress={() => { void load(); }}
                  accessibilityRole="button"
                  accessibilityLabel={t("common.retry", lang)}
                  style={[styles.rejectBtn, styles.inlineRetry, { borderColor: theme.action }]}
                >
                  <Text style={[styles.rejectBtnText, { color: theme.action }]}>{t("common.retry", lang)}</Text>
                </Pressable>
              </View>
            )}
            <TabScreenHeader title={t("missions.title", lang)} theme={theme} lang={lang} dunkel={dunkel} />
            <View style={styles.collectionToolbar}>
            <View style={styles.collectionTabs} accessibilityRole="tablist">
              {([
                ["all", lang === "de" ? "Alle" : "All", missions.length],
                ["active", lang === "de" ? "Offen" : "Active", missions.filter((mission) => mission.status === "pending" || mission.status === "accepted").length],
                ["closed", lang === "de" ? "Abgeschlossen" : "History", missions.filter((mission) => mission.status === "completed" || mission.status === "rejected" || mission.status === "archived").length],
              ] as const).map(([collection, label, count]) => {
                const selected = missionCollection === collection;
                return (
                  <Pressable
                    key={collection}
                    onPress={() => setMissionCollection(collection)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    style={[styles.collectionTab, { backgroundColor: selected ? withAlpha(theme.tint, dunkel ? 0.24 : 0.1) : theme.card, borderColor: selected ? theme.action : theme.cardBorder }]}
                  >
                    <Text style={[styles.collectionTabText, { color: selected ? theme.action : theme.textSecondary }]}>{label}</Text>
                    <Text style={[styles.collectionCount, { color: selected ? theme.action : theme.textSecondary }]}>{count}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.contentActions}>
              {canOpenReports && <HeaderIconButton testID="missions-doc-btn" onPress={() => router.push("/(tabs)/reports")} accessibilityLabel={t("tabs.reports", lang)} icon="document-text-outline" tone="accent" />}
              {canCreate && <HeaderIconButton onPress={() => setCreateOpen(true)} accessibilityLabel={t("missions.createTitle", lang)} icon="add" tone="accent" />}
              <HeaderIconButton testID="header-settings" onPress={() => router.push("/settings")} accessibilityLabel={t("tabs.settings", lang)} icon="settings-outline" />
            </View>
            </View>
          </View>
        }
        ListEmptyComponent={
          !missionsLoading && initialLoadComplete ? (
            loadError ? (
              <View style={styles.empty}>
                <Ionicons name="cloud-offline-outline" size={52} color={theme.danger} accessible={false} />
                  <Text accessibilityRole="alert" style={[styles.emptyTitle, { color: theme.text }]}>{t("missions.loadError", lang)}</Text>
                <Text style={[styles.emptyDesc, { color: theme.textSecondary }]}>{t("missions.loadErrorDesc", lang)}</Text>
                <Pressable
                  onPress={() => { void load(); }}
                  accessibilityRole="button"
                  accessibilityLabel={t("common.retry", lang)}
                  style={[styles.rejectBtn, { marginTop: 8, paddingHorizontal: 24, borderColor: theme.action }]}
                >
                  <Ionicons name="refresh" size={16} color={theme.action} accessible={false} />
                  <Text style={[styles.rejectBtnText, { color: theme.action }]}>{t("common.retry", lang)}</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.empty}>
                <MaterialCommunityIcons name="ambulance" size={52} color={theme.textTertiary} accessible={false} />
                <Text style={[styles.emptyTitle, { color: theme.text }]}>{visibleMissions.length === 0 && missions.length > 0 ? (lang === "de" ? "Keine Einsätze in dieser Sammlung" : "No missions in this collection") : t("missions.noMissions", lang)}</Text>
                <Text style={[styles.emptyDesc, { color: theme.textSecondary }]}>{visibleMissions.length === 0 && missions.length > 0 ? (lang === "de" ? "Wähle eine andere Sammlung, um weitere Einsätze zu sehen." : "Choose another collection to view more missions.") : t("missions.noMissionsDesc", lang)}</Text>
              </View>
            )
          ) : (
            <View style={{ marginTop: 60, alignItems: "center" }}><GlassLoader size={140} color={istDunklesThema(theme.background) ? theme.tintDark : theme.action} dark={istDunklesThema(theme.background)} /></View>
          )
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.action} />}
        renderItem={({ item }) => (
          <MissionCard
            mission={item}
            onChanged={(m) => updateMission(item.id, m)}
            onDismissed={() => removeMission(item.id)}
            theme={theme}
            lang={lang}
            currentUserId={user?.id}
            canRespond={canRespond}
            canModerate={canModerate}
            dense={!isWide}
            compact={isWide}
            selected={selectedMissionId === item.id}
            onSelect={() => {
              setSelectedMissionId(item.id);
              Haptics.selectionAsync().catch(() => {});
            }}
          />
        )}
        showsVerticalScrollIndicator
      />
      {isWide && (
        <ScrollView style={styles.detailPane} contentContainerStyle={styles.detailContent}>
          {selectedMission ? (
            <MissionCard
              mission={selectedMission}
              onChanged={(mission) => updateMission(selectedMission.id, mission)}
              onDismissed={() => removeMission(selectedMission.id)}
              theme={theme}
              lang={lang}
              currentUserId={user?.id}
              canRespond={canRespond}
              canModerate={canModerate}
            />
          ) : (
            <View style={[styles.detailEmpty, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
              <MaterialCommunityIcons name="ambulance" size={36} color={theme.textTertiary} accessible={false} />
              <Text style={[styles.detailEmptyText, { color: theme.textSecondary }]}>
                {lang === "de" ? "Wähle einen Einsatz aus, um die Details anzuzeigen." : "Select a mission to view its details."}
              </Text>
            </View>
          )}
        </ScrollView>
      )}
      </View>

      <CreateMissionModal
        visible={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={handleCreated}
        theme={theme}
        lang={lang}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  contentColumn: { width: "100%", maxWidth: 720, alignSelf: "center" },
  contentCard: { width: "100%", maxWidth: 720, alignSelf: "center" },
  collectionToolbar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 },
  contentActions: { flexDirection: "row", alignItems: "center", gap: 4 },
  workspace: { flex: 1 },
  workspaceWide: { width: "100%", maxWidth: 1800, alignSelf: "center", flexDirection: "row", gap: 24, paddingHorizontal: 16 },
  fullList: { width: "100%" },
  masterList: { flexGrow: 0, flexShrink: 0 },
  detailPane: { flex: 1 },
  detailContent: { flexGrow: 1, paddingTop: 20, paddingBottom: 24, alignItems: "center" },
  detailEmpty: { width: "100%", maxWidth: 760, minHeight: 200, borderRadius: 16, borderWidth: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  detailEmptyText: { fontSize: 15, fontFamily: "Inter_500Medium", textAlign: "center", lineHeight: 22 },
  missionSummary: { borderWidth: 1.5 },
  compactCard: { padding: 10, gap: 4 },
  listCard: { padding: 10, gap: 4 },
  collectionTabs: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  collectionTab: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1 },
  inlineLoadError: { width: "100%", flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, padding: 10, borderRadius: 12, borderWidth: 1, marginBottom: 8 },
  inlineLoadErrorText: { flexShrink: 1, fontSize: 14, fontFamily: "Inter_600SemiBold" },
  inlineRetry: { flex: 0, minWidth: 88 },
  collectionTabText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  collectionCount: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  heading: { fontSize: 28, fontFamily: "Inter_700Bold" },
  card: { padding: 16, gap: 8 },
  decisionBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", alignItems: "center", padding: 16 },
  decisionBackdropDismiss: { ...StyleSheet.absoluteFillObject },
  decisionSheet: { borderRadius: 20, padding: 20, gap: 12, width: "100%", maxWidth: 420, alignSelf: "center" },
  decisionBtn: { borderRadius: 14, borderWidth: 1, paddingVertical: 14, paddingHorizontal: 16, minHeight: 48, justifyContent: "center" },
  decisionText: { fontSize: 16, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  decisionHint: { fontSize: 12, fontFamily: "Inter_400Regular", textAlign: "center", marginTop: 2 },
  decisionCancel: { alignItems: "center", paddingVertical: 8, minHeight: 44, justifyContent: "center" },
  modalRoot: { flex: 1, justifyContent: "flex-start", alignItems: "stretch" },
  modalRootWindowed: { justifyContent: "center", alignItems: "center", padding: 20 },
  modalSheet: { flex: 1, width: "100%", alignSelf: "center" },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  badges: { flexDirection: "row", gap: 6, flexWrap: "wrap", flex: 1 },
  timeText: { fontSize: 13, fontFamily: "Inter_600SemiBold", textAlign: "right" },
  dateTimeText: { flexShrink: 0 },
  priorityBadge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  priorityDot: { width: 6, height: 6, borderRadius: 3 },
  priorityText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  statusBadgeText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  missionTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  detailTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  missionDesc: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 18 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  metaText: { fontSize: 12, fontFamily: "Inter_400Regular" },
  actionRow: { width: "100%", maxWidth: 640, alignSelf: "center", flexDirection: "row", gap: 10, marginTop: 4 },
  denseActionRow: { marginTop: 2, gap: 8 },
  acceptBtn: { flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 11, borderRadius: 12 },
  acceptBtnText: { fontSize: 14, fontFamily: "Inter_600SemiBold", color: "#fff" },
  rejectBtn: { flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 11, borderRadius: 12, borderWidth: 1, backgroundColor: "transparent" },
  rejectBtnText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  documentBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 4,
  },
  documentBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 80, gap: 12 },
  emptyTitle: { fontSize: 18, fontFamily: "Inter_600SemiBold" },
  emptyDesc: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center", paddingHorizontal: 40 },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  modalHeaderAction: { minWidth: 64, minHeight: 44, justifyContent: "center" },
  modalTitle: { fontSize: 17, fontFamily: "Inter_700Bold" },
  modalCancel: { fontSize: 15, fontFamily: "Inter_400Regular" },
  modalSubmit: { fontSize: 15, fontFamily: "Inter_700Bold" },
  modalScroll: { flex: 1 },
  modalBody: { padding: 16, gap: 4, paddingBottom: 28 },
  fieldLabel: { fontSize: 12, fontFamily: "Inter_600SemiBold", marginTop: 12, marginBottom: 4, textTransform: "uppercase", letterSpacing: 0.5 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
  },
  textarea: { minHeight: 104, textAlignVertical: "top" },
  priorityRow: { flexDirection: "row", gap: 8, marginTop: 4 },
  priorityChip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 48,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  priorityChipDot: { width: 8, height: 8, borderRadius: 4 },
  priorityChipText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
});
