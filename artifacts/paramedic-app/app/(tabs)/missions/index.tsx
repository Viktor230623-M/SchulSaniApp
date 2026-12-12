import { Feather, Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router, Stack } from "expo-router";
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
  View,
} from "react-native";

import { useTabListPadding } from "@/hooks/useScreenInsets";
import { TabScreenHeader } from "@/components/TabScreenHeader";
import { HeaderIconButton } from "@/components/HeaderIconButton";
import { ManagementHeaderButton } from "@/components/ManagementHeaderButton";
import { GlassLoader } from "@/components/GlassLoader";
import { RefreshActivity } from "@/components/RefreshActivity";
import { InlineRefreshButton } from "@/components/InlineRefreshButton";
import { appleCardStyle } from "@/components/AppleSurface";
import { t } from "@/constants/i18n";
import { getTheme, type ThemeColors, istDunklesThema, withAlpha } from "@/constants/theme";
import type { AppLanguage, Mission, MissionCompletion, MissionPriority, MissionStatus } from "@/models";
import { confirmAction, notify } from "@/lib/dialog";
import { useTabAllowed } from "@/hooks/useTabAllowed";
import ApiService from "@/services/ApiService";
import { has, useAppStore } from "@/store/useAppStore";
import { localized } from "@/utils/localize";
import { useContentTranslation } from "@/utils/contentTranslation";
import { canSeeManagement } from "@workspace/domain";

function PriorityBadge({ priority, lang }: { priority: MissionPriority; lang: AppLanguage }) {
  const cfg = {
    high: { label: t("missions.high", lang), text: "#EF4444" },
    medium: { label: t("missions.medium", lang), text: "#F97316" },
    low: { label: t("missions.low", lang), text: "#22C55E" },
  }[priority];
  return (
    <View style={[styles.priorityBadge, { backgroundColor: withAlpha(cfg.text, 0.14) }]}>
      <View style={[styles.priorityDot, { backgroundColor: cfg.text }]} />
      <Text style={[styles.priorityText, { color: cfg.text }]}>{cfg.label}</Text>
    </View>
  );
}

function StatusBadge({ status, lang }: { status: MissionStatus; lang: AppLanguage }) {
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
      <Text style={[styles.statusBadgeText, { color: cfg.text }]}>{cfg.label}</Text>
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
}

function openReport(mission: Mission) {
  // Ein angefangener Bericht liegt in der Berichtsliste; ein neuer startet mit Ort und Einsatz.
  if (mission.reportState === "draft") {
    router.push("/(tabs)/reports");
    return;
  }
  router.push({ pathname: "/report/[id]", params: { id: "new", missionId: mission.id, location: mission.location, alarmAt: mission.requestedAt } });
}

function MissionCard({ mission, onChanged, onDismissed, theme, lang, currentUserId, canRespond, canModerate }: MissionCardProps) {
  const translatedTitle = useContentTranslation(mission.title, lang);
  const translatedDescription = useContentTranslation(mission.description, lang);
  const title = localized(mission, "title", lang, translatedTitle);
  const description = localized(mission, "description", lang, translatedDescription);
  const location = useContentTranslation(mission.location, lang);
  const patientInfo = useContentTranslation(mission.patientInfo, lang);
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

  return (
    <View style={[styles.card, appleCardStyle(theme)]}>
      <View style={styles.cardHeader}>
        <View style={styles.badges}>
          <PriorityBadge priority={mission.priority} lang={lang} />
          <StatusBadge status={mission.status} lang={lang} />
          {reportOpen && (
            <View style={[styles.statusBadge, { backgroundColor: withAlpha(theme.danger, 0.14) }]}>
              <Text style={[styles.statusBadgeText, { color: theme.danger }]}>
                {t(mission.reportState === "draft" ? "missions.reportDraft" : "missions.reportMissing", lang)}
              </Text>
            </View>
          )}
        </View>
        <View>
          <Text style={[styles.timeText, { color: theme.text }]}>{fmt(mission.requestedAt)}</Text>
          <Text style={[styles.dateText, { color: theme.textTertiary }]}>
            {new Date(mission.requestedAt).toLocaleDateString(lang === "de" ? "de-DE" : "en-GB", { day: "2-digit", month: "short" })}
          </Text>
        </View>
      </View>

      <Text style={[styles.missionTitle, { color: theme.text }]}>{lang === "en" && title !== mission.title ? `EN · ${title}` : title}</Text>
      {lang === "en" && title !== mission.title && <Text style={[styles.missionDesc, { color: theme.textTertiary, fontSize: 11, opacity: 0.72 }]}>{`DE · ${mission.title}`}</Text>}
      {!!mission.description && (
        <View>
          <Text style={[styles.missionDesc, { color: theme.textSecondary }]}>{lang === "en" && description !== mission.description ? `EN · ${description}` : description}</Text>
          {lang === "en" && description !== mission.description && <Text style={[styles.missionDesc, { color: theme.textTertiary, fontSize: 11, opacity: 0.72 }]}>{`DE · ${mission.description}`}</Text>}
        </View>
      )}

      <View style={styles.metaRow}>
        <Feather name="map-pin" size={13} color={theme.textTertiary} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.metaText, { color: theme.textTertiary }]}>{lang === "en" && location !== mission.location ? `EN · ${location}` : location}</Text>
          {lang === "en" && location !== mission.location && <Text style={[styles.metaText, { color: theme.textTertiary, opacity: 0.72 }]}>{`DE · ${mission.location}`}</Text>}
        </View>
      </View>
      {mission.status === "pending" && (
        <View style={styles.metaRow}>
          <Ionicons name="time-outline" size={13} color={theme.textTertiary} />
          <Text style={[styles.metaText, { color: theme.textTertiary }]}>{t("missions.waiting", lang)}</Text>
        </View>
      )}
      {!!mission.acceptedAt && (
        <View style={styles.metaRow}>
          <Ionicons name="walk-outline" size={13} color={theme.textTertiary} />
          <Text style={[styles.metaText, { color: theme.textTertiary }]}>
            {t("missions.acceptedAt", lang)} {fmt(mission.acceptedAt)}
            {mission.arrivedAt ? ` · ${t("missions.arrivedAt", lang)} ${fmt(mission.arrivedAt)}` : ""}
          </Text>
        </View>
      )}
      {!!mission.patientInfo && (
        <View style={styles.metaRow}>
          <Ionicons name="person-outline" size={13} color={theme.textTertiary} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.metaText, { color: theme.textTertiary }]}>{t("missions.legacyPatientInfo", lang)}: {lang === "en" && patientInfo !== mission.patientInfo ? `EN · ${patientInfo}` : patientInfo}</Text>
            {lang === "en" && patientInfo !== mission.patientInfo && <Text style={[styles.metaText, { color: theme.textTertiary, opacity: 0.72 }]}>{`DE · ${mission.patientInfo}`}</Text>}
          </View>
        </View>
      )}

      {mission.status === "pending" && canRespond && (
        <View style={styles.actionRow}>
          <Pressable
            onPress={doDismiss}
            disabled={loading}
            accessibilityRole="button"
            style={({ pressed }) => [styles.rejectBtn, { opacity: pressed ? 0.7 : 1, borderColor: theme.textTertiary }]}
          >
            <Text style={[styles.rejectBtnText, { color: theme.textSecondary }]}>{t("missions.notAvailable", lang)}</Text>
          </Pressable>
          <Pressable
            onPress={doAccept}
            disabled={loading}
            accessibilityRole="button"
            style={({ pressed }) => [styles.acceptBtn, { opacity: pressed ? 0.7 : 1, backgroundColor: theme.tint }]}
          >
            {loading ? <ActivityIndicator size="small" color="#fff" /> : (
              <>
                <Ionicons name="checkmark" size={16} color="#fff" />
                <Text style={styles.acceptBtnText}>{t("missions.accept", lang)}</Text>
              </>
            )}
          </Pressable>
        </View>
      )}

      {(canComplete || (mission.status === "accepted" && isMine && !mission.arrivedAt)) && (
        <View style={styles.actionRow}>
          {mission.status === "accepted" && isMine && canRespond && !mission.arrivedAt && (
            <Pressable
              onPress={doArrive}
              disabled={loading}
              accessibilityRole="button"
              style={({ pressed }) => [styles.rejectBtn, { opacity: pressed ? 0.7 : 1, borderColor: theme.tint }]}
            >
              <Ionicons name="location-outline" size={16} color={theme.tint} />
              <Text style={[styles.rejectBtnText, { color: theme.tint }]}>{t("missions.arrive", lang)}</Text>
            </Pressable>
          )}
          {canComplete && (
            <Pressable
              onPress={() => setCompleteOpen(true)}
              disabled={loading}
              accessibilityRole="button"
              style={({ pressed }) => [styles.acceptBtn, { opacity: pressed ? 0.7 : 1, backgroundColor: theme.tint }]}
            >
              {loading ? <ActivityIndicator size="small" color="#fff" /> : (
                <Text style={styles.acceptBtnText}>{t("missions.complete", lang)}</Text>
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
          style={[styles.documentBtn, { backgroundColor: theme.tint + "15", borderColor: theme.tint + "40" }]}
        >
          <Ionicons name="document-text-outline" size={16} color={theme.tint} />
          <Text style={[styles.documentBtnText, { color: theme.tint }]}>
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
          ? { backgroundColor: theme.tint, borderColor: theme.tint }
          : { backgroundColor: theme.card, borderColor: theme.cardBorder },
        { opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <Text style={[styles.decisionText, { color: primary ? "#fff" : theme.text }]}>{label}</Text>
      {!!hint && <Text style={[styles.decisionHint, { color: primary ? "#fff" : theme.textSecondary }]}>{hint}</Text>}
    </Pressable>
  );
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.decisionBackdrop} onPress={onClose} accessibilityLabel={t("common.cancel", lang)}>
        <Pressable style={[styles.decisionSheet, { backgroundColor: theme.background }]} onPress={() => {}}>
          <Text style={[styles.modalTitle, { color: theme.text, textAlign: "center" }]}>{t("missions.completeQuestion", lang)}</Text>
          {option(t("missions.completeFirstAid", lang), { firstAidGiven: true }, true, t("missions.completeFirstAidHint", lang))}
          {option(t("missions.closeNoHelp", lang), { firstAidGiven: false, closeReason: "no_help_needed" })}
          {option(t("missions.closeFalseAlarm", lang), { firstAidGiven: false, closeReason: "false_alarm" })}
          <Pressable onPress={onClose} accessibilityRole="button" style={styles.decisionCancel}>
            <Text style={[styles.modalCancel, { color: theme.textSecondary }]}>{t("common.cancel", lang)}</Text>
          </Pressable>
        </Pressable>
      </Pressable>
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
  const [priority, setPriority] = useState<MissionPriority>("medium");
  const [submitting, setSubmitting] = useState(false);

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
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: theme.background }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={[styles.modalHeader, { borderBottomColor: theme.cardBorder }]}>
          <Pressable onPress={onClose} hitSlop={10}>
            <Text style={[styles.modalCancel, { color: theme.textSecondary }]}>{t("common.cancel", lang)}</Text>
          </Pressable>
          <Text style={[styles.modalTitle, { color: theme.text }]}>{t("missions.createTitle", lang)}</Text>
          <Pressable onPress={submit} disabled={submitting} hitSlop={10}>
            {submitting ? (
              <ActivityIndicator size="small" color={theme.tint} />
            ) : (
              <Text style={[styles.modalSubmit, { color: theme.tint }]}>{t("news.create", lang)}</Text>
            )}
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>{t("missions.fieldTitle", lang)}</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder={t("missions.fieldTitlePlaceholder", lang)}
            placeholderTextColor={theme.textTertiary}
            style={[styles.input, { backgroundColor: theme.card, color: theme.text, borderColor: theme.cardBorder }]}
          />

          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>{t("missions.fieldLocation", lang)}</Text>
          <TextInput
            value={location}
            onChangeText={setLocation}
            placeholder={t("missions.fieldLocationPlaceholder", lang)}
            placeholderTextColor={theme.textTertiary}
            style={[styles.input, { backgroundColor: theme.card, color: theme.text, borderColor: theme.cardBorder }]}
          />

          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>{t("common.priority", lang)}</Text>
          <View style={styles.priorityRow}>
            {priorities.map((p) => {
              const selected = priority === p.key;
              return (
                <Pressable
                  key={p.key}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setPriority(p.key);
                  }}
                  style={[
                    styles.priorityChip,
                    {
                      backgroundColor: selected ? p.color : theme.card,
                      borderColor: selected ? p.color : theme.cardBorder,
                    },
                  ]}
                >
                  <View style={[styles.priorityChipDot, { backgroundColor: selected ? "#fff" : p.color }]} />
                  <Text
                    style={[
                      styles.priorityChipText,
                      { color: selected ? "#fff" : theme.text },
                    ]}
                  >
                    {p.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>{t("missions.fieldDescription", lang)}</Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder={t("missions.fieldDescriptionPlaceholder", lang)}
            placeholderTextColor={theme.textTertiary}
            multiline
            numberOfLines={4}
            style={[styles.input, styles.textarea, { backgroundColor: theme.card, color: theme.text, borderColor: theme.cardBorder }]}
          />

</ScrollView>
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
  const [createOpen, setCreateOpen] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const canCreate = has("missions.create");
  const canRespond = has("missions.respond");
  const canModerate = has("missions.moderate");
  const canOpenReports = useTabAllowed("reports");

  useEffect(() => { load(); }, []);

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
    }
  }

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  function handleCreated(m: Mission) {
    setMissions([m, ...missions]);
  }

  const contentPadding = useTabListPadding();
  const permissions = useAppStore((s) => s.user?.permissions ?? []);
  const canSeeAdmin = canSeeManagement(permissions);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Stack.Screen
        options={{
          ...(canSeeAdmin ? { headerLeft: () => <ManagementHeaderButton /> } : {}),
          headerRight: () => (
            <View style={styles.headerBtns}>
              {canOpenReports && (
              <HeaderIconButton
                testID="missions-doc-btn"
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  router.push("/(tabs)/reports");
                }}
                accessibilityLabel={t("report.documentAndComplete", lang)}
                icon="document-text-outline"
                tone="accent"
              />
              )}
              {canCreate && (
                <HeaderIconButton
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    setCreateOpen(true);
                  }}
                  accessibilityLabel={t("missions.createTitle", lang)}
                  icon="add"
                  tone="accent"
                />
              )}
              <HeaderIconButton
                testID="header-settings"
                onPress={() => router.push("/settings")}
                accessibilityLabel={t("tabs.settings", lang)}
                icon="settings-outline"
              />
            </View>
          ),
        }}
      />
      <FlatList
        data={missions}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{
          ...contentPadding,
          gap: 12,
          flexGrow: 1,
        }}
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={
          <View>
            <TabScreenHeader
              title={t("missions.title", lang)}
              theme={theme}
              lang={lang}
              dunkel={dunkel}
              actions={
                <>
                {canOpenReports && (
                <HeaderIconButton
                  testID="missions-doc-btn"
                  accessibilityLabel={t("tabs.reports", lang)}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    router.push("/(tabs)/reports");
                  }}
                  icon="document-text-outline"
                  tone="accent"
                />
                )}
                {canCreate && (
                  <HeaderIconButton
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                      setCreateOpen(true);
                    }}
                    accessibilityLabel={t("missions.createTitle", lang)}
                    icon="add"
                    tone="accent"
                  />
                )}
                {canSeeAdmin && <ManagementHeaderButton />}
                </>
              }
            />
            {Platform.OS === "web" && <InlineRefreshButton onPress={() => { void onRefresh(); }} refreshing={refreshing} label={t("common.refresh", lang)} theme={theme} />}
          </View>
        }
        ListEmptyComponent={
          !missionsLoading ? (
            loadError ? (
              <View style={styles.empty}>
                <Ionicons name="cloud-offline-outline" size={52} color={theme.danger} />
                <Text style={[styles.emptyTitle, { color: theme.text }]}>{t("missions.loadError", lang)}</Text>
                <Text style={[styles.emptyDesc, { color: theme.textSecondary }]}>{t("missions.loadErrorDesc", lang)}</Text>
                <Pressable
                  onPress={() => { void load(); }}
                  accessibilityRole="button"
                  accessibilityLabel={t("common.retry", lang)}
                  style={[styles.rejectBtn, { marginTop: 8, paddingHorizontal: 24, borderColor: theme.tint }]}
                >
                  <Ionicons name="refresh" size={16} color={theme.tint} />
                  <Text style={[styles.rejectBtnText, { color: theme.tint }]}>{t("common.retry", lang)}</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.empty}>
                <MaterialCommunityIcons name="ambulance" size={52} color={theme.textTertiary} />
                <Text style={[styles.emptyTitle, { color: theme.text }]}>{t("missions.noMissions", lang)}</Text>
                <Text style={[styles.emptyDesc, { color: theme.textSecondary }]}>{t("missions.noMissionsDesc", lang)}</Text>
              </View>
            )
          ) : (
            <View style={{ marginTop: 60, alignItems: "center" }}><GlassLoader size={140} color={theme.tint} dark={istDunklesThema(theme.background)} /></View>
          )
        }
        refreshControl={Platform.OS === "web" ? undefined : <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="transparent" colors={["transparent"]} progressBackgroundColor="transparent" />}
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
          />
        )}
        showsVerticalScrollIndicator={false}
      />
      <RefreshActivity visible={refreshing} color={theme.action} backgroundColor={theme.background} dark={dunkel} />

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
  heading: { fontSize: 28, fontFamily: "Inter_700Bold" },
  headerBtns: { flexDirection: "row", alignItems: "center", gap: 8 },
  card: { padding: 16, gap: 8 },
  decisionBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", padding: 16 },
  decisionSheet: { borderRadius: 20, padding: 20, gap: 12, width: "100%", maxWidth: 420, alignSelf: "center" },
  decisionBtn: { borderRadius: 14, borderWidth: 1, paddingVertical: 14, paddingHorizontal: 16, minHeight: 48, justifyContent: "center" },
  decisionText: { fontSize: 16, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  decisionHint: { fontSize: 12, fontFamily: "Inter_400Regular", textAlign: "center", marginTop: 2 },
  decisionCancel: { alignItems: "center", paddingVertical: 8, minHeight: 44, justifyContent: "center" },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  badges: { flexDirection: "row", gap: 6, flexWrap: "wrap", flex: 1 },
  timeText: { fontSize: 13, fontFamily: "Inter_600SemiBold", textAlign: "right" },
  dateText: { fontSize: 11, fontFamily: "Inter_400Regular", textAlign: "right" },
  priorityBadge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  priorityDot: { width: 6, height: 6, borderRadius: 3 },
  priorityText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  statusBadgeText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  missionTitle: { fontSize: 16, fontFamily: "Inter_700Bold" },
  missionDesc: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 18 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  metaText: { fontSize: 12, fontFamily: "Inter_400Regular" },
  actionRow: { flexDirection: "row", gap: 10, marginTop: 4 },
  acceptBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 11, borderRadius: 12 },
  acceptBtnText: { fontSize: 14, fontFamily: "Inter_600SemiBold", color: "#fff" },
  rejectBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 11, borderRadius: 12, borderWidth: 1, backgroundColor: "transparent" },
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
  modalTitle: { fontSize: 17, fontFamily: "Inter_700Bold" },
  modalCancel: { fontSize: 15, fontFamily: "Inter_400Regular" },
  modalSubmit: { fontSize: 15, fontFamily: "Inter_700Bold" },
  modalBody: { padding: 16, gap: 6, paddingBottom: 60 },
  fieldLabel: { fontSize: 12, fontFamily: "Inter_600SemiBold", marginTop: 12, marginBottom: 4, textTransform: "uppercase", letterSpacing: 0.5 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
  },
  textarea: { minHeight: 80, textAlignVertical: "top" },
  priorityRow: { flexDirection: "row", gap: 8, marginTop: 4 },
  priorityChip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  priorityChipDot: { width: 8, height: 8, borderRadius: 4 },
  priorityChipText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
});
