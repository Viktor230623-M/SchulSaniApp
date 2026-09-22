import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router, Stack } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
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
import Animated, { useSharedValue, useAnimatedStyle, withTiming, Easing } from "react-native-reanimated";

import { useListPadding } from "@/hooks/useScreenInsets";
import { TabScreenHeader } from "@/components/TabScreenHeader";
import { HeaderIconButton } from "@/components/HeaderIconButton";
import { GlassLoader } from "@/components/GlassLoader";
import { appleCardStyle } from "@/components/AppleSurface";
import { t } from "@/constants/i18n";
import { getTheme, istDunklesThema, withAlpha } from "@/constants/theme";
import { DatePickerField } from "@/components/DatePickerField";
import type { LOARequest, LOAStatus } from "@/models";
import { confirmAction, notify } from "@/lib/dialog";
import ApiService from "@/services/ApiService";
import { has, useAppStore } from "@/store/useAppStore";
import { localized } from "@/utils/localize";

function formatDisplayDate(dateStr: string): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const day = String(d.getUTCDate()).padStart(2, "0");
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const year = d.getUTCFullYear();
  return `${day}.${month}.${year}`;
}

function toYMD(d: Date): string {
  return d.toISOString().split("T")[0]!;
}

function StatusBadge({ status, lang }: { status: LOAStatus; lang: string }) {
  const cfg = {
    pending: { key: "loa.pending", color: "#F97316" },
    approved: { key: "loa.approved", color: "#22C55E" },
    rejected: { key: "loa.rejected", color: "#EF4444" },
    appealed: { key: "loa.appealed", color: "#8B5CF6" },
  }[status];
  return (
    <View style={[styles.badge, { backgroundColor: withAlpha(cfg.color, 0.14) }]}>
      <Text style={[styles.badgeText, { color: cfg.color }]}>{t(cfg.key, lang as any)}</Text>
    </View>
  );
}

export default function LOAScreen() {
  const lang = useAppStore((s) => s.language);
  const themeKey = useAppStore((s) => s.theme);
  const theme = getTheme(themeKey);
  const dunkel = istDunklesThema(theme.background);
  const user = useAppStore((s) => s.user);
  const { loaRequests, setLOARequests, addLOA, updateLOA } = useAppStore();

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [fromDate, setFromDate] = useState<Date>(new Date(today));
  const [toDate, setToDate] = useState<Date>(new Date(today));
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [appealText, setAppealText] = useState("");
  const [appealId, setAppealId] = useState<string | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const canModerate = has("loa.moderate");
  // Keine Berechtigung im Katalog deckt diese Ausnahme exakt ab — Lehrkraft
  // hat serverseitig loa.create, darf hier aber bewusst nicht anlegen.
  const canCreate = ["sanitaeter", "sanitaeter_leitung", "sanitaeter_leitung_admin", "admin", "owner"].includes(user?.role ?? "");
  const [tab, setTab] = useState<"mine" | "all">("mine");
  const [segmentWidth, setSegmentWidth] = useState(0);
  const tabAnim = useSharedValue(0);
  const pillWidth = segmentWidth > 0 ? (segmentWidth - 6) / 2 : 0;
  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tabAnim.value * pillWidth }],
  }));

  function switchTab(newTab: "mine" | "all") {
    setTab(newTab);
    tabAnim.value = withTiming(newTab === "all" ? 1 : 0, { duration: 300, easing: Easing.out(Easing.cubic) });
    Haptics.selectionAsync().catch(() => {});
  }

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    try {
      const data = await ApiService.getLOARequests();
      setLOARequests(data);
    } catch (err) {
      console.error("Failed to load LOA requests:", err);
    } finally {
      setLoading(false);
    }
  }

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function handleCreate() {
    if (!reason.trim()) return;
    setSubmitting(true);
    try {
      const req = await ApiService.createLOA({
        userId: user?.id ?? "",
        userName: `${user?.firstName} ${user?.lastName}`.trim(),
        fromDate: toYMD(fromDate),
        toDate: toYMD(toDate),
        reason,
      });
      if (has("loa.self_approve")) {
        const approved = await ApiService.approveLOA(req.id, t("loa.autoApproved", lang));
        addLOA(approved);
      } else {
        addLOA(req);
      }
      setFromDate(new Date(today));
      setToDate(new Date(today));
      setReason("");
      setShowCreate(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      const message = err instanceof Error ? err.message : t("loa.createError", lang);
      notify(t("common.error", lang), message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleApprove(id: string) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const updated = await ApiService.approveLOA(id);
    updateLOA(id, updated);
  }

  async function handleReject(id: string) {
    if (!rejectReason.trim()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const updated = await ApiService.rejectLOA(id, rejectReason);
    updateLOA(id, updated);
    setRejectId(null);
    setRejectReason("");
  }

  async function handleAppeal(id: string) {
    if (!appealText.trim()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const updated = await ApiService.appealLOA(id, appealText);
    updateLOA(id, updated);
    setAppealId(null);
    setAppealText("");
  }

  const ownRequests = loaRequests.filter((r) => r.userId === user?.id);
  const othersRequests = loaRequests.filter((r) => r.userId !== user?.id);
  const visible = !canModerate
    ? ownRequests
    : tab === "mine"
    ? ownRequests
    : othersRequests;
  const showModerationActions = canModerate && tab === "all";

  const listPadding = useListPadding();
  const contentPadding = Platform.OS === "web" ? listPadding : { ...listPadding, paddingTop: 0 };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={styles.headerBtns}>
              {canCreate && (
                <HeaderIconButton onPress={() => setShowCreate(true)} accessibilityLabel={t("loa.modalTitle", lang)}>
                  <Ionicons name="add" size={22} color={theme.tint} />
                </HeaderIconButton>
              )}
              <HeaderIconButton
                testID="header-settings"
                onPress={() => router.push("/settings")}
                accessibilityLabel={t("tabs.settings", lang)}
              >
                <Ionicons name="settings-outline" size={20} color={theme.textSecondary} />
              </HeaderIconButton>
            </View>
          ),
        }}
      />
      <FlatList
        data={visible}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{
          ...contentPadding,
          gap: 10,
          flexGrow: 1,
        }}
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 4 }}>
            <TabScreenHeader
              title={t("loa.title", lang)}
              theme={theme}
              lang={lang}
              dunkel={dunkel}
              actions={
                canCreate ? (
                  <Pressable
                    onPress={() => setShowCreate(true)}
                    style={[styles.iconBtn, { backgroundColor: theme.tint }]}
                  >
                    <Ionicons name="add" size={20} color="#fff" />
                  </Pressable>
                ) : null
              }
            />
            {canModerate && (
              <View
                style={[styles.segmentRow, { backgroundColor: theme.backgroundTertiary }]}
                onLayout={(e) => setSegmentWidth(e.nativeEvent.layout.width)}
              >
                {segmentWidth > 0 && (
                  <Animated.View
                    style={[styles.segmentPill, { backgroundColor: theme.tint, width: pillWidth }, pillStyle]}
                  />
                )}
                <Pressable onPress={() => switchTab("mine")} style={styles.segmentBtn}>
                  <Text style={[styles.segmentText, { color: tab === "mine" ? "#fff" : theme.textSecondary }]}>
                    {t("loa.myRequests", lang)}
                  </Text>
                </Pressable>
                <Pressable onPress={() => switchTab("all")} style={styles.segmentBtn}>
                  <Text style={[styles.segmentText, { color: tab === "all" ? "#fff" : theme.textSecondary }]}>
                    {t("loa.allRequests", lang)}
                    {othersRequests.filter((r) => r.status === "pending").length > 0 && (
                      <Text style={{ color: tab === "all" ? "#fff" : theme.tint }}>{" "}({othersRequests.filter((r) => r.status === "pending").length})</Text>
                    )}
                  </Text>
                </Pressable>
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          !loading ? (
            <View style={styles.empty}>
              <Ionicons name="calendar-outline" size={52} color={theme.textTertiary} />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>{t("loa.noRequests", lang)}</Text>
            </View>
          ) : (
            <View style={{ marginTop: 60, alignItems: "center" }}><GlassLoader size={140} color={theme.tint} dark={istDunklesThema(theme.background)} /></View>
          )
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.tint} />}
        renderItem={({ item }) => (
          <View style={[styles.card, appleCardStyle(theme)]}>
            <View style={styles.cardRow}>
              <Text style={[styles.name, { color: theme.text }]}>{item.userName}</Text>
              <StatusBadge status={item.status} lang={lang} />
            </View>
            <Text style={[styles.dates, { color: theme.textSecondary }]}>
              {formatDisplayDate(item.fromDate)} – {formatDisplayDate(item.toDate)}
            </Text>
            <Text style={[styles.reason, { color: theme.text }]}>{localized(item, "reason", lang, item.reason)}</Text>
            {item.adminNote && (
              <View style={[styles.noteBox, { backgroundColor: theme.backgroundTertiary }]}>
                <Text style={[styles.noteText, { color: theme.textSecondary }]}>{item.adminNote}</Text>
              </View>
            )}
            {showModerationActions && item.status === "pending" && (
              <View style={styles.actions}>
                <Pressable
                  onPress={() => { setRejectId(item.id); }}
                  style={[styles.btn, { borderColor: theme.danger }]}
                >
                  <Text style={[styles.btnText, { color: theme.danger }]}>{t("loa.reject", lang)}</Text>
                </Pressable>
                <Pressable
                  onPress={() => handleApprove(item.id)}
                  style={[styles.btn, { backgroundColor: theme.tint, borderColor: theme.tint }]}
                >
                  <Text style={[styles.btnText, { color: "#fff" }]}>{t("loa.approve", lang)}</Text>
                </Pressable>
              </View>
            )}
            {item.userId === user?.id && item.status === "rejected" && (
              <Pressable
                onPress={() => setAppealId(item.id)}
                style={[styles.btn, { borderColor: "#8B5CF6", marginTop: 8 }]}
              >
                <Text style={[styles.btnText, { color: "#8B5CF6" }]}>{t("loa.appeal", lang)}</Text>
              </Pressable>
            )}
          </View>
        )}
      />

      {/* Create Modal */}
      <Modal visible={showCreate} animationType="slide" presentationStyle="formSheet">
        <View style={[styles.modal, { backgroundColor: theme.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.cardBorder }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>{t("loa.modalTitle", lang)}</Text>
            <Pressable onPress={() => setShowCreate(false)}>
              <Ionicons name="close" size={24} color={theme.text} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
            <DatePickerField
              value={fromDate}
              onChange={setFromDate}
              label={t("loa.from", lang)}
            />
            <DatePickerField
              value={toDate}
              onChange={setToDate}
              label={t("loa.to", lang)}
            />
            <TextInput
              value={reason}
              onChangeText={setReason}
              placeholder={t("loa.reasonPlaceholder", lang)}
              placeholderTextColor={theme.textTertiary}
              multiline
              numberOfLines={4}
              style={[styles.input, { backgroundColor: theme.inputBackground, borderColor: theme.inputBorder, color: theme.text, height: 100, textAlignVertical: "top" }]}
            />
            <Pressable
              onPress={handleCreate}
              disabled={submitting}
              style={[styles.submitBtn, { backgroundColor: theme.tint }]}
            >
              {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitBtnText}>{t("loa.submit", lang)}</Text>}
            </Pressable>
          </ScrollView>
        </View>
      </Modal>

      {/* Reject Modal */}
      <Modal visible={!!rejectId} animationType="slide" presentationStyle="formSheet">
        <View style={[styles.modal, { backgroundColor: theme.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.cardBorder }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>{t("loa.rejectTitle", lang)}</Text>
            <Pressable onPress={() => setRejectId(null)}>
              <Ionicons name="close" size={24} color={theme.text} />
            </Pressable>
          </View>
          <View style={{ padding: 20, gap: 14 }}>
            <TextInput
              value={rejectReason}
              onChangeText={setRejectReason}
              placeholder={t("loa.rejectPlaceholder", lang)}
              placeholderTextColor={theme.textTertiary}
              multiline
              numberOfLines={4}
              style={[styles.input, { backgroundColor: theme.inputBackground, borderColor: theme.inputBorder, color: theme.text, height: 100, textAlignVertical: "top" }]}
            />
            <Pressable
              onPress={() => rejectId && handleReject(rejectId)}
              style={[styles.submitBtn, { backgroundColor: "#EF4444" }]}
            >
              <Text style={styles.submitBtnText}>{t("loa.reject", lang)}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Appeal Modal */}
      <Modal visible={!!appealId} animationType="slide" presentationStyle="formSheet">
        <View style={[styles.modal, { backgroundColor: theme.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.cardBorder }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>{t("loa.appealModalTitle", lang)}</Text>
            <Pressable onPress={() => setAppealId(null)}>
              <Ionicons name="close" size={24} color={theme.text} />
            </Pressable>
          </View>
          <View style={{ padding: 20, gap: 14 }}>
            <TextInput
              value={appealText}
              onChangeText={setAppealText}
              placeholder={t("loa.appealPlaceholder", lang)}
              placeholderTextColor={theme.textTertiary}
              multiline
              numberOfLines={4}
              style={[styles.input, { backgroundColor: theme.inputBackground, borderColor: theme.inputBorder, color: theme.text, height: 100, textAlignVertical: "top" }]}
            />
            <Pressable
              onPress={() => appealId && handleAppeal(appealId)}
              style={[styles.submitBtn, { backgroundColor: "#8B5CF6" }]}
            >
              <Text style={styles.submitBtnText}>{t("loa.appealSubmit", lang)}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  heading: { fontSize: 28, fontFamily: "Inter_700Bold" },
  headerBtns: { flexDirection: "row", alignItems: "center" },
  iconBtn: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  card: { padding: 14, gap: 8 },
  cardRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  name: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  dates: { fontSize: 13, fontFamily: "Inter_400Regular" },
  reason: { fontSize: 14, fontFamily: "Inter_400Regular" },
  noteBox: { padding: 10, borderRadius: 8 },
  noteText: { fontSize: 12, fontFamily: "Inter_400Regular" },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  badgeText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  actions: { flexDirection: "row", gap: 8, marginTop: 8 },
  btn: { flex: 1, paddingVertical: 12, borderRadius: 10, borderWidth: 1, alignItems: "center" },
  btnText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  segmentRow: { flexDirection: "row", borderRadius: 12, padding: 3 },
  segmentPill: { position: "absolute", top: 3, bottom: 3, left: 3, borderRadius: 10 },
  segmentBtn: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: "center", zIndex: 1 },
  segmentText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 80, gap: 12 },
  emptyTitle: { fontSize: 18, fontFamily: "Inter_600SemiBold" },
  modal: { flex: 1 },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 20, borderBottomWidth: 1 },
  modalTitle: { fontSize: 18, fontFamily: "Inter_700Bold" },
  input: { padding: 14, borderRadius: 12, borderWidth: 1, fontSize: 16, fontFamily: "Inter_400Regular" },
  submitBtn: { paddingVertical: 15, borderRadius: 12, alignItems: "center" },
  submitBtnText: { fontSize: 16, fontFamily: "Inter_600SemiBold", color: "#fff" },
});
