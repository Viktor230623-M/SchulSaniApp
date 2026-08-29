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
  View,
} from "react-native";

import { useListPadding } from "@/hooks/useScreenInsets";
import { useScrollKopf } from "@/hooks/useScrollKopf";
import { ScreenHeader } from "@/components/ScreenHeader";
import { GlassSurface } from "@/components/GlassSurface";
import { GlassLoader } from "@/components/GlassLoader";
import { AppIcon } from "@/components/AppIcon";
import { t } from "@/constants/i18n";
import {
  getTheme,
  type ThemeColors,
  istDunklesThema,
  withAlpha,
} from "@/constants/theme";
import type {
  AppLanguage,
  Mission,
  MissionPriority,
  MissionStatus,
} from "@/models";
import { confirmAction, notify } from "@/lib/dialog";
import ApiService from "@/services/ApiService";
import { has, useAppStore } from "@/store/useAppStore";
import { localized } from "@/utils/localize";

function PriorityBadge({
  priority,
  lang,
}: {
  priority: MissionPriority;
  lang: AppLanguage;
}) {
  const cfg = {
    high: { label: t("missions.high", lang), text: "#EF4444" },
    medium: { label: t("missions.medium", lang), text: "#F97316" },
    low: { label: t("missions.low", lang), text: "#22C55E" },
  }[priority];
  return (
    <View
      style={[
        styles.priorityBadge,
        { backgroundColor: withAlpha(cfg.text, 0.14) },
      ]}
    >
      <View style={[styles.priorityDot, { backgroundColor: cfg.text }]} />
      <Text style={[styles.priorityText, { color: cfg.text }]}>
        {cfg.label}
      </Text>
    </View>
  );
}

function StatusBadge({
  status,
  lang,
}: {
  status: MissionStatus;
  lang: AppLanguage;
}) {
  const cfg = (
    {
      pending: { label: t("missions.pending", lang), text: "#3B82F6" },
      accepted: { label: t("missions.accepted", lang), text: "#22C55E" },
      rejected: { label: t("missions.rejected", lang), text: "#EF4444" },
      completed: { label: t("missions.completed", lang), text: "#6B7280" },
      archived: {
        label: t("activityLog.actions.dismissed", lang),
        text: "#9CA3AF",
      },
    } as Record<string, { label: string; text: string }>
  )[status] ?? { label: status, text: "#9CA3AF" };
  return (
    <View
      style={[
        styles.statusBadge,
        { backgroundColor: withAlpha(cfg.text, 0.14) },
      ]}
    >
      <Text style={[styles.statusBadgeText, { color: cfg.text }]}>
        {cfg.label}
      </Text>
    </View>
  );
}

interface MissionCardProps {
  mission: Mission;
  onAccept: () => Promise<void>;
  onReject: () => Promise<void>;
  theme: ThemeColors;
  lang: AppLanguage;
  dunkel: boolean;
  currentUserId?: string;
  canViewAllMissions: boolean;
}

function MissionCard({
  mission,
  onAccept,
  onReject,
  theme,
  lang,
  dunkel,
  currentUserId,
  canViewAllMissions,
}: MissionCardProps) {
  const [loading, setLoading] = useState(false);

  async function doAccept() {
    setLoading(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await onAccept();
    } catch (err) {
      // M4: Spinner darf nie haengen bleiben — Fehler melden, Zustand zuruecksetzen.
      console.error("Failed to accept mission:", err);
      const message =
        err instanceof Error ? err.message : t("missions.acceptError", lang);
      notify(t("common.error", lang), message);
    } finally {
      setLoading(false);
    }
  }

  async function doReject() {
    const confirmed = await confirmAction({
      title: t("missions.reject", lang),
      message: t("missions.rejectConfirm", lang),
      confirmLabel: t("missions.reject", lang),
      cancelLabel: t("common.cancel", lang),
      destructive: true,
    });
    if (!confirmed) return;
    setLoading(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await onReject();
    } catch (err) {
      // M4: Spinner nie haengen lassen; onReject zeigt bereits eine Meldung,
      // hier nur loggen und zuruecksetzen.
      console.error("Failed to reject mission:", err);
    } finally {
      setLoading(false);
    }
  }

  function fmt(iso: string) {
    return new Date(iso).toLocaleTimeString(lang === "de" ? "de-DE" : "en-GB", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  return (
    <GlassSurface
      variant="card"
      theme={theme}
      dunkel={dunkel}
      style={styles.card}
    >
      <View style={styles.cardHeader}>
        <View style={styles.badges}>
          <PriorityBadge priority={mission.priority} lang={lang} />
          <StatusBadge status={mission.status} lang={lang} />
        </View>
        <View>
          <Text style={[styles.timeText, { color: theme.text }]}>
            {fmt(mission.requestedAt)}
          </Text>
          <Text style={[styles.dateText, { color: theme.textTertiary }]}>
            {new Date(mission.requestedAt).toLocaleDateString(
              lang === "de" ? "de-DE" : "en-GB",
              { day: "2-digit", month: "short" },
            )}
          </Text>
        </View>
      </View>

      <Text style={[styles.missionTitle, { color: theme.text }]}>
        {localized(mission, "title", lang, mission.title)}
      </Text>
      <Text style={[styles.missionDesc, { color: theme.textSecondary }]}>
        {localized(mission, "description", lang, mission.description)}
      </Text>

      <View style={styles.metaRow}>
        <AppIcon
          sf="mappin"
          ion="location-outline"
          size={13}
          color={theme.textTertiary}
        />
        <Text style={[styles.metaText, { color: theme.textTertiary }]}>
          {mission.location}
        </Text>
      </View>
      {mission.patientInfo && (
        <View style={styles.metaRow}>
          <AppIcon
            sf="person"
            ion="person-outline"
            size={13}
            color={theme.textTertiary}
          />
          <Text style={[styles.metaText, { color: theme.textTertiary }]}>
            {mission.patientInfo}
          </Text>
        </View>
      )}

      {mission.status === "pending" && (
        <View style={styles.actionRow}>
          <Pressable
            onPress={doReject}
            disabled={loading}
            style={({ pressed }) => [
              styles.actionWrap,
              { opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <GlassSurface
              variant="segment"
              theme={theme}
              dunkel={dunkel}
              rand
              style={styles.rejectBtn}
            >
              {loading ? (
                <ActivityIndicator size="small" color={theme.danger} />
              ) : (
                <>
                  <AppIcon
                    weight="semibold"
                    sf="xmark"
                    ion="close"
                    size={16}
                    color={theme.danger}
                  />
                  <Text style={[styles.rejectBtnText, { color: theme.danger }]}>
                    {t("missions.reject", lang)}
                  </Text>
                </>
              )}
            </GlassSurface>
          </Pressable>
          <Pressable
            onPress={doAccept}
            disabled={loading}
            style={({ pressed }) => [
              styles.acceptBtn,
              { opacity: pressed ? 0.7 : 1, backgroundColor: theme.tint },
            ]}
          >
            {loading ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <>
                <AppIcon
                  weight="semibold"
                  sf="checkmark"
                  ion="checkmark"
                  size={16}
                  color="#fff"
                />
                <Text style={styles.acceptBtnText}>
                  {t("missions.accept", lang)}
                </Text>
              </>
            )}
          </Pressable>
        </View>
      )}

      {mission.status === "accepted" &&
        (mission.assignedParamedicId === currentUserId ||
          canViewAllMissions) && (
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              router.push({
                pathname: "/report/[id]",
                params: {
                  id: "new",
                  missionId: mission.id,
                  location: mission.location,
                },
              });
            }}
            style={({ pressed }) => [
              styles.documentWrap,
              { opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <GlassSurface
              variant="segment"
              theme={theme}
              dunkel={dunkel}
              rand
              style={styles.documentBtn}
            >
              <AppIcon
                weight="semibold"
                sf="doc.text"
                ion="document-text-outline"
                size={16}
                color={theme.tint}
              />
              <Text style={[styles.documentBtnText, { color: theme.tint }]}>
                {t("report.documentAndComplete", lang)}
              </Text>
            </GlassSurface>
          </Pressable>
        )}
    </GlassSurface>
  );
}

function CreateMissionModal({
  visible,
  onClose,
  onCreated,
  theme,
  lang,
  dunkel,
}: {
  visible: boolean;
  onClose: () => void;
  onCreated: (m: Mission) => void;
  theme: ThemeColors;
  lang: AppLanguage;
  dunkel: boolean;
}) {
  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [patientInfo, setPatientInfo] = useState("");
  const [priority, setPriority] = useState<MissionPriority>("medium");
  const [submitting, setSubmitting] = useState(false);

  function reset() {
    setTitle("");
    setLocation("");
    setDescription("");
    setPatientInfo("");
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
        patientInfo: patientInfo.trim() || undefined,
        priority,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onCreated(m);
      reset();
      onClose();
    } catch (e) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      const message =
        e instanceof Error ? e.message : t("missions.createError", lang);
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
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: theme.background }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View
          style={[styles.modalHeader, { borderBottomColor: theme.cardBorder }]}
        >
          <Pressable onPress={onClose} hitSlop={10}>
            <Text style={[styles.modalCancel, { color: theme.textSecondary }]}>
              {t("common.cancel", lang)}
            </Text>
          </Pressable>
          <Text style={[styles.modalTitle, { color: theme.text }]}>
            {t("missions.createTitle", lang)}
          </Text>
          <Pressable onPress={submit} disabled={submitting} hitSlop={10}>
            {submitting ? (
              <ActivityIndicator size="small" color={theme.tint} />
            ) : (
              <Text style={[styles.modalSubmit, { color: theme.tint }]}>
                {t("news.create", lang)}
              </Text>
            )}
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.modalBody}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
            {t("missions.fieldTitle", lang)}
          </Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder={t("missions.fieldTitlePlaceholder", lang)}
            placeholderTextColor={theme.textTertiary}
            style={[
              styles.input,
              {
                backgroundColor: theme.card,
                color: theme.text,
                borderColor: theme.cardBorder,
              },
            ]}
          />

          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
            {t("missions.fieldLocation", lang)}
          </Text>
          <TextInput
            value={location}
            onChangeText={setLocation}
            placeholder={t("missions.fieldLocationPlaceholder", lang)}
            placeholderTextColor={theme.textTertiary}
            style={[
              styles.input,
              {
                backgroundColor: theme.card,
                color: theme.text,
                borderColor: theme.cardBorder,
              },
            ]}
          />

          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
            {t("common.priority", lang)}
          </Text>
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
                    styles.priorityWrap,
                    selected ? { backgroundColor: p.color } : null,
                  ]}
                >
                  <GlassSurface
                    variant="segment"
                    theme={theme}
                    dunkel={dunkel}
                    rand={!selected}
                    style={styles.priorityChip}
                  >
                    <View
                      style={[
                        styles.priorityChipDot,
                        { backgroundColor: selected ? "#fff" : p.color },
                      ]}
                    />
                    <Text
                      style={[
                        styles.priorityChipText,
                        { color: selected ? "#fff" : theme.text },
                      ]}
                    >
                      {p.label}
                    </Text>
                  </GlassSurface>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
            {t("missions.fieldDescription", lang)}
          </Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder={t("missions.fieldDescriptionPlaceholder", lang)}
            placeholderTextColor={theme.textTertiary}
            multiline
            numberOfLines={4}
            style={[
              styles.input,
              styles.textarea,
              {
                backgroundColor: theme.card,
                color: theme.text,
                borderColor: theme.cardBorder,
              },
            ]}
          />

          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
            {t("missions.fieldPatient", lang)}
          </Text>
          <TextInput
            value={patientInfo}
            onChangeText={setPatientInfo}
            placeholder={t("missions.fieldPatientPlaceholder", lang)}
            placeholderTextColor={theme.textTertiary}
            multiline
            numberOfLines={3}
            style={[
              styles.input,
              styles.textarea,
              {
                backgroundColor: theme.card,
                color: theme.text,
                borderColor: theme.cardBorder,
              },
            ]}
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
  const canViewAllMissions = has("missions.view_all");

  useEffect(() => {
    load();
  }, []);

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

  const listPadding = useListPadding();
  const { scrollHandler, kopfStil } = useScrollKopf();

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <FlatList
        data={missions}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{
          ...listPadding,
          gap: 12,
          flexGrow: 1,
        }}
        contentInsetAdjustmentBehavior="never"
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        ListEmptyComponent={
          !missionsLoading ? (
            loadError ? (
              <View style={styles.empty}>
                <AppIcon
                  weight="semibold"
                  sf="icloud.slash"
                  ion="cloud-offline-outline"
                  size={52}
                  color={theme.danger}
                />
                <Text style={[styles.emptyTitle, { color: theme.text }]}>
                  {t("missions.loadError", lang)}
                </Text>
                <Text
                  style={[styles.emptyDesc, { color: theme.textSecondary }]}
                >
                  {t("missions.loadErrorDesc", lang)}
                </Text>
                <Pressable
                  onPress={() => {
                    void load();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={t("common.retry", lang)}
                  style={[
                    styles.rejectBtn,
                    {
                      marginTop: 8,
                      paddingHorizontal: 24,
                      borderColor: theme.tint,
                    },
                  ]}
                >
                  <AppIcon
                    weight="semibold"
                    sf="arrow.clockwise"
                    ion="refresh"
                    size={16}
                    color={theme.tint}
                  />
                  <Text style={[styles.rejectBtnText, { color: theme.tint }]}>
                    {t("common.retry", lang)}
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.empty}>
                <AppIcon
                  weight="semibold"
                  sf="cross.case.fill"
                  ion="medkit-outline"
                  size={52}
                  color={theme.textTertiary}
                />
                <Text style={[styles.emptyTitle, { color: theme.text }]}>
                  {t("missions.noMissions", lang)}
                </Text>
                <Text
                  style={[styles.emptyDesc, { color: theme.textSecondary }]}
                >
                  {t("missions.noMissionsDesc", lang)}
                </Text>
              </View>
            )
          ) : (
            <View style={{ marginTop: 60, alignItems: "center" }}>
              <GlassLoader
                size={140}
                color={theme.tint}
                dark={istDunklesThema(theme.background)}
              />
            </View>
          )
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.tint}
            progressViewOffset={listPadding.paddingTop}
          />
        }
        renderItem={({ item }) => (
          <MissionCard
            mission={item}
            onAccept={async () => {
              await ApiService.acceptMission(item.id);
              updateMission(item.id, { status: "accepted" });
            }}
            onReject={async () => {
              try {
                await ApiService.dismissMission(item.id);
                removeMission(item.id);
              } catch (err) {
                console.error("Failed to dismiss mission:", err);
                const message =
                  err instanceof Error
                    ? err.message
                    : t("missions.dismissError", lang);
                notify(t("common.error", lang), message);
              }
            }}
            theme={theme}
            lang={lang}
            dunkel={dunkel}
            currentUserId={user?.id}
            canViewAllMissions={canViewAllMissions}
          />
        )}
        showsVerticalScrollIndicator={false}
      />

      <ScreenHeader
        title={t("missions.title", lang)}
        stil={kopfStil}
        theme={theme}
        lang={lang}
        dunkel={dunkel}
        actions={
          <>
            <Pressable
              testID="missions-doc-btn"
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                router.push("/report");
              }}
              hitSlop={8}
            >
              <View style={styles.iconBtn}>
                <AppIcon
                  weight="bold"
                  sf="doc.text"
                  ion="document-text-outline"
                  size={20}
                  color={theme.tint}
                />
              </View>
            </Pressable>
            {canCreate && (
              <Pressable
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  setCreateOpen(true);
                }}
                hitSlop={8}
              >
                <View style={styles.iconBtn}>
                  <AppIcon
                    weight="semibold"
                    sf="plus"
                    ion="add"
                    size={20}
                    color={theme.tint}
                  />
                </View>
              </Pressable>
            )}
          </>
        }
      />

      <CreateMissionModal
        visible={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={handleCreated}
        theme={theme}
        lang={lang}
        dunkel={dunkel}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  heading: { fontSize: 28, fontWeight: "700" },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  card: { padding: 16, gap: 8 },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  badges: { flexDirection: "row", gap: 6, flexWrap: "wrap", flex: 1 },
  timeText: { fontSize: 13, fontWeight: "600", textAlign: "right" },
  dateText: { fontSize: 11, fontWeight: "400", textAlign: "right" },
  priorityBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  priorityDot: { width: 6, height: 6, borderRadius: 3 },
  priorityText: { fontSize: 11, fontWeight: "600" },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  statusBadgeText: { fontSize: 11, fontWeight: "600" },
  missionTitle: { fontSize: 16, fontWeight: "700" },
  missionDesc: { fontSize: 13, fontWeight: "400", lineHeight: 18 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  metaText: { fontSize: 12, fontWeight: "400" },
  actionRow: { flexDirection: "row", gap: 10, marginTop: 4 },
  actionWrap: { flex: 1, borderRadius: 12, overflow: "hidden" },
  acceptBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
  },
  acceptBtnText: { fontSize: 14, fontWeight: "600", color: "#fff" },
  rejectBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
  },
  rejectBtnText: { fontSize: 14, fontWeight: "600" },
  documentWrap: { borderRadius: 12, overflow: "hidden", marginTop: 4 },
  documentBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
  },
  documentBtnText: { fontSize: 13, fontWeight: "600" },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 80,
    gap: 12,
  },
  emptyTitle: { fontSize: 18, fontWeight: "600" },
  emptyDesc: {
    fontSize: 14,
    fontWeight: "400",
    textAlign: "center",
    paddingHorizontal: 40,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  modalTitle: { fontSize: 17, fontWeight: "700" },
  modalCancel: { fontSize: 15, fontWeight: "400" },
  modalSubmit: { fontSize: 15, fontWeight: "700" },
  modalBody: { padding: 16, gap: 6, paddingBottom: 60 },
  fieldLabel: {
    fontSize: 12,
    fontWeight: "600",
    marginTop: 12,
    marginBottom: 4,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: "400",
  },
  textarea: { minHeight: 80, textAlignVertical: "top" },
  priorityRow: { flexDirection: "row", gap: 8, marginTop: 4 },
  priorityWrap: { flex: 1, borderRadius: 12, overflow: "hidden" },
  priorityChip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
  },
  priorityChipDot: { width: 8, height: 8, borderRadius: 4 },
  priorityChipText: { fontSize: 13, fontWeight: "600" },
});
