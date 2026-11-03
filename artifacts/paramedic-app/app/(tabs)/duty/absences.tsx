import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router, Stack } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AccessibilityInfo,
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
import Animated, { ReduceMotion, useSharedValue, useAnimatedStyle, withTiming } from "react-native-reanimated";

import { SELECTION_DURATION_MS } from "@/constants/motion";
import { useReduceMotion } from "@/hooks/useReduceMotion";
import { useTabListPadding } from "@/hooks/useScreenInsets";
import { TabScreenHeader } from "@/components/TabScreenHeader";
import { HeaderIconButton } from "@/components/HeaderIconButton";
import { GlassLoader } from "@/components/GlassLoader";
import { appleCardStyle } from "@/components/AppleSurface";
import { t } from "@/constants/i18n";
import { getTheme, istDunklesThema, withAlpha } from "@/constants/theme";
import { DatePickerField } from "@/components/DatePickerField";
import { LOA_STATUS_BADGE_ALPHA, LOA_STATUS_BADGE_PALETTE } from "@/constants/loaStatusBadge";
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
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function fromYMD(value: string): Date {
  const [year = 1970, month = 1, day = 1] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function StatusBadge({ status, lang, dunkel }: { status: LOAStatus; lang: string; dunkel: boolean }) {
  const cfg = LOA_STATUS_BADGE_PALETTE[status];
  return (
    <View style={[styles.badge, { backgroundColor: withAlpha(cfg.color, LOA_STATUS_BADGE_ALPHA) }]}>
      <Text style={[styles.badgeText, { color: cfg.text[dunkel ? "dark" : "light"] }]}>{t(`loa.${status}`, lang as any)}</Text>
    </View>
  );
}

export default function LOAScreen() {
  const lang = useAppStore((s) => s.language);
  const themeKey = useAppStore((s) => s.theme);
  const theme = getTheme(themeKey);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const showDatesSideBySide = windowWidth >= 700;
  const compactAbsenceModal = windowWidth >= 700;
  const spreadFormContent = windowHeight >= 800 && !compactAbsenceModal;
  const dunkel = istDunklesThema(theme.background);
  const user = useAppStore((s) => s.user);
  const { loaRequests, setLOARequests, addLOA, updateLOA } = useAppStore();

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [fromDate, setFromDate] = useState<Date>(new Date(today));
  const [toDate, setToDate] = useState<Date>(new Date(today));
  const [reason, setReason] = useState("");
  const [isReasonFocused, setIsReasonFocused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectSubmitting, setRejectSubmitting] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [moderatingId, setModeratingId] = useState<string | null>(null);
  const [approveErrorId, setApproveErrorId] = useState<string | null>(null);
  const moderationInFlight = useRef(false);

  const canModerate = has("loa.moderate");
  const canCreate = has("loa.create");
  const [tab, setTab] = useState<"mine" | "all">("mine");
  const [segmentWidth, setSegmentWidth] = useState(0);
  const tabAnim = useSharedValue(0);
  const reduceMotion = useReduceMotion();
  const pillWidth = segmentWidth > 0 ? (segmentWidth - 6) / 2 : 0;
  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tabAnim.value * pillWidth }],
  }));

  useEffect(() => {
    tabAnim.value = reduceMotion
      ? (tab === "all" ? 1 : 0)
      : withTiming(tab === "all" ? 1 : 0, { duration: SELECTION_DURATION_MS, reduceMotion: ReduceMotion.Never });
  }, [tab, reduceMotion, tabAnim]);

  function switchTab(newTab: "mine" | "all") {
    setTab(newTab);
    Haptics.selectionAsync().catch(() => {});
  }

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    setLoadError(false);
    try {
      const data = await ApiService.getLOARequests();
      setLOARequests(data);
    } catch (err) {
      console.error("Failed to load LOA requests:", err);
      setLoadError(true);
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
    if (!reason.trim() || toYMD(toDate) < toYMD(fromDate)) return;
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

  const reasonMissing = !reason.trim();
  const dateRangeInvalid = toYMD(toDate) < toYMD(fromDate);
  const createDisabled = submitting || reasonMissing || dateRangeInvalid;
  const rejectReasonMissing = !rejectReason.trim();
  const rejectDisabled = rejectSubmitting || rejectReasonMissing || moderatingId !== null || moderationInFlight.current;

  useEffect(() => {
    if (Platform.OS === "ios" && dateRangeInvalid) {
      AccessibilityInfo.announceForAccessibility(t("loa.dateRangeInvalid", lang));
    }
  }, [dateRangeInvalid, lang]);

  useEffect(() => {
    if (Platform.OS === "ios" && approveErrorId) {
      AccessibilityInfo.announceForAccessibility(t("loa.approveError", lang));
    }
  }, [approveErrorId, lang]);

  async function handleApprove(id: string) {
    if (moderationInFlight.current) return;
    moderationInFlight.current = true;
    setModeratingId(id);
    setApprovingId(id);
    setApproveErrorId(null);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const updated = await ApiService.approveLOA(id);
      updateLOA(id, updated);
    } catch {
      setApproveErrorId(id);
    } finally {
      moderationInFlight.current = false;
      setModeratingId(null);
      setApprovingId(null);
    }
  }

  async function handleReject(id: string) {
    if (rejectDisabled || moderationInFlight.current) return;
    moderationInFlight.current = true;
    setModeratingId(id);
    setRejectSubmitting(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const updated = await ApiService.rejectLOA(id, rejectReason.trim());
      updateLOA(id, updated);
      setRejectId(null);
      setRejectReason("");
    } catch (err) {
      const message = err instanceof Error ? err.message : t("common.error", lang);
      void notify(t("common.error", lang), message);
    } finally {
      moderationInFlight.current = false;
      setModeratingId(null);
      setRejectSubmitting(false);
    }
  }

  function closeRejectModal() {
    if (moderationInFlight.current) return;
    setRejectId(null);
    setRejectReason("");
  }

  // Statt Widerspruch: einen abgelehnten Antrag mit denselben Daten neu stellen.
  function resubmit(item: { fromDate: string; toDate: string; reason: string }) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setFromDate(fromYMD(item.fromDate));
    setToDate(fromYMD(item.toDate));
    setReason(item.reason);
    setShowCreate(true);
  }

  const ownRequests = loaRequests.filter((r) => r.userId === user?.id);
  const othersRequests = loaRequests.filter((r) => r.userId !== user?.id);
  const visible = !canModerate
    ? ownRequests
    : tab === "mine"
    ? ownRequests
    : othersRequests;
  const pendingRequestCount = othersRequests.filter((r) => r.status === "pending").length;
  const allRequestsLabel = pendingRequestCount > 0
    ? t("loa.allRequests", lang) + ", " + pendingRequestCount + " " + t("loa.pending", lang).toLocaleLowerCase(lang === "de" ? "de-DE" : "en-GB")
    : t("loa.allRequests", lang);
  const showModerationActions = canModerate && tab === "all";
  const showHeaderCreateAction = canCreate && (loading || visible.length > 0);

  const contentPadding = useTabListPadding();
  const segmentWidthForLayout = Math.max(0, Math.min(760, windowWidth - contentPadding.paddingLeft - contentPadding.paddingRight));

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderIconButton
              testID="header-settings"
              onPress={() => router.push("/settings")}
              accessibilityLabel={t("tabs.settings", lang)}
              icon="settings-outline"
            />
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
          alignItems: "center",
        }}
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={
          <View style={[styles.contentColumn, { gap: 12, marginBottom: 4 }]}>
            {loadError && (
              <View accessibilityRole="alert" style={[styles.loadError, { backgroundColor: theme.danger + "14", borderColor: theme.danger }]}>
                <Text style={[styles.loadErrorTitle, { color: theme.dangerText }]}>{t("loa.loadError", lang)}</Text>
                <Text style={[styles.loadErrorDescription, { color: theme.textSecondary }]}>{t("loa.loadErrorDesc", lang)}</Text>
                <Pressable
                  onPress={() => { void load(); }}
                  accessibilityRole="button"
                  accessibilityLabel={t("common.retry", lang)}
                  style={[styles.retryBtn, { borderColor: theme.action }]}
                >
                  <Ionicons name="refresh" size={16} color={theme.action} accessible={false} />
                  <Text style={[styles.retryBtnText, { color: theme.action }]}>{t("common.retry", lang)}</Text>
                </Pressable>
              </View>
            )}
            <TabScreenHeader
              title={t("loa.title", lang)}
              onBack={() => router.back()}
              theme={theme}
              lang={lang}
              dunkel={dunkel}
              actions={
                <View style={styles.headerActions}>
                  {showHeaderCreateAction && <HeaderIconButton icon="add" tone="accent" onPress={() => setShowCreate(true)} accessibilityLabel={t("loa.modalTitle", lang)} />}
                  <HeaderIconButton testID="header-settings" onPress={() => router.push("/settings")} accessibilityLabel={t("tabs.settings", lang)} icon="settings-outline" />
                </View>
              }
            />
            {Platform.OS !== "web" && showHeaderCreateAction && (
              <View style={styles.contentActions}>
                <HeaderIconButton onPress={() => setShowCreate(true)} accessibilityLabel={t("loa.modalTitle", lang)} icon="add" tone="accent" />
              </View>
            )}
            {canModerate && (
              <View
                accessibilityRole="tablist"
                style={[styles.segmentRow, { width: segmentWidthForLayout, backgroundColor: theme.backgroundTertiary }]}
                onLayout={(e) => setSegmentWidth(e.nativeEvent.layout.width)}
              >
                {segmentWidth > 0 && (
                  <Animated.View
                    style={[styles.segmentPill, { backgroundColor: theme.actionFill, borderColor: theme.action, borderWidth: 1, width: pillWidth }, pillStyle]}
                  />
                )}
                <Pressable
                  onPress={() => switchTab("mine")}
                  accessibilityRole="tab"
                  accessibilityLabel={t("loa.myRequests", lang)}
                  accessibilityState={{ selected: tab === "mine" }}
                  style={styles.segmentBtn}
                >
                  <Text style={[styles.segmentText, { color: tab === "mine" ? theme.onAction : theme.textSecondary }]}>
                    {t("loa.myRequests", lang)}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => switchTab("all")}
                  accessibilityRole="tab"
                  accessibilityLabel={allRequestsLabel}
                  accessibilityState={{ selected: tab === "all" }}
                  style={styles.segmentBtn}
                >
                  <Text style={[styles.segmentText, { color: tab === "all" ? theme.onAction : theme.textSecondary }]}>
                    {t("loa.allRequests", lang)}
                    {pendingRequestCount > 0 && (
                      <Text style={{ color: tab === "all" ? theme.onAction : theme.action }}> ({pendingRequestCount})</Text>
                    )}
                  </Text>
                </Pressable>
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          !loading && !loadError ? (
            <View
              accessible={false}
              style={[
                styles.empty,
                appleCardStyle(theme),
                {
                  backgroundColor: theme.card,
                  borderColor: theme.cardBorder,
                  marginTop: 0,
                },
              ]}
            >
              <View
                accessible={false}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={[styles.emptyIconWrap, { backgroundColor: theme.tintLight }]}
              >
                <Ionicons name="calendar-outline" size={30} color={theme.action} />
              </View>
              <View accessible={true} accessibilityRole="header" accessibilityLabel={t("loa.noRequests", lang)}>
                <Text accessible={false} style={[styles.emptyTitle, { color: theme.text }]}>{t("loa.noRequests", lang)}</Text>
              </View>
              <Text style={[styles.emptyDesc, { color: theme.textSecondary }]}>
                {t(canModerate && tab === "all" ? "loa.noOtherRequestsDesc" : "loa.noRequestsDesc", lang)}
              </Text>
              {canCreate && (
                <Pressable
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setShowCreate(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={t("loa.newRequest", lang)}
                  style={({ pressed }) => [styles.emptyAction, { backgroundColor: theme.actionFill, opacity: pressed ? 0.84 : 1 }]}
                >
                  <Ionicons name="add" size={18} color={theme.onAction} accessible={false} />
                  <Text style={[styles.emptyActionText, { color: theme.onAction }]}>{t("loa.newRequest", lang)}</Text>
                </Pressable>
              )}
            </View>
          ) : loading ? (
            <View style={{ marginTop: 60, alignItems: "center" }}><GlassLoader size={140} color={istDunklesThema(theme.background) ? theme.tintDark : theme.action} dark={istDunklesThema(theme.background)} /></View>
          ) : null
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.action} />}
        renderItem={({ item }) => (
          <View style={[styles.card, styles.contentCard, appleCardStyle(theme)]}>
            <View style={styles.cardRow}>
              <Text style={[styles.name, { color: theme.text }]}>{item.userName}</Text>
              <StatusBadge status={item.status} lang={lang} dunkel={dunkel} />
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
            {approveErrorId === item.id && (
              <Text accessibilityRole="alert" style={[styles.approveError, { color: theme.dangerText }]}>
                {t("loa.approveError", lang)}
              </Text>
            )}
            {showModerationActions && item.status === "pending" && (
              <View style={styles.actions}>
                <Pressable
                  onPress={() => { setRejectReason(""); setRejectId(item.id); }}
                  disabled={moderatingId !== null}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: moderatingId !== null, busy: moderatingId === item.id }}
                  style={[styles.btn, { borderColor: theme.danger, opacity: moderatingId !== null ? 0.6 : 1 }]}
                >
                  <Text style={[styles.btnText, { color: theme.dangerText }]}>{t("loa.reject", lang)}</Text>
                </Pressable>
                <Pressable
                  onPress={() => handleApprove(item.id)}
                  disabled={moderatingId !== null}
                  accessibilityRole="button"
                  accessibilityLabel={t("loa.approve", lang)}
                  accessibilityState={{ disabled: moderatingId !== null, busy: approvingId === item.id }}
                  style={[styles.btn, { backgroundColor: theme.actionFill, borderColor: theme.action, opacity: moderatingId !== null ? 0.6 : 1 }]}
                >
                  {approvingId === item.id
                    ? <ActivityIndicator color={theme.onAction} />
                    : <Text style={[styles.btnText, { color: theme.onAction }]}>{t("loa.approve", lang)}</Text>}
                </Pressable>
              </View>
            )}
            {item.userId === user?.id && item.status === "rejected" && (
              <Pressable
                onPress={() => resubmit(item)}
                accessibilityRole="button"
                style={[styles.btn, { borderColor: theme.action, marginTop: 8 }]}
              >
                <Text style={[styles.btnText, { color: theme.action }]}>{t("loa.resubmit", lang)}</Text>
              </Pressable>
            )}
          </View>
        )}
      />

      {/* Create Modal */}
      <Modal
        visible={showCreate}
        animationType={compactAbsenceModal ? "fade" : "slide"}
        presentationStyle={compactAbsenceModal ? "fullScreen" : "formSheet"}
        onRequestClose={() => { if (!submitting) setShowCreate(false); }}
      >
        <KeyboardAvoidingView
          accessibilityViewIsModal
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={compactAbsenceModal
            ? [styles.modalBackdrop, { backgroundColor: theme.background }]
            : [styles.modal, { backgroundColor: theme.background }]}
        >
        <View style={[
          compactAbsenceModal ? styles.compactModal : styles.formSheet,
          { backgroundColor: theme.background, borderColor: theme.cardBorder },
        ]}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.cardBorder }]}>
            <View accessible accessibilityRole="header" accessibilityLabel={t("loa.modalTitle", lang)} style={{ flex: 1, minWidth: 0 }}>
              <Text accessible={false} style={[styles.modalTitle, { color: theme.text }]}>{t("loa.modalTitle", lang)}</Text>
            </View>
            <Pressable
              onPress={() => setShowCreate(false)}
              disabled={submitting}
              accessibilityRole="button"
              accessibilityLabel={t("common.close", lang)}
              accessibilityState={{ disabled: submitting }}
              style={styles.modalCloseButton}
              hitSlop={6}
            >
              <Ionicons name="close" size={24} color={theme.text} accessible={false} />
            </Pressable>
          </View>
          <ScrollView
            style={compactAbsenceModal ? styles.compactFormScroll : styles.formScroll}
            contentContainerStyle={[
              compactAbsenceModal ? styles.compactFormContent : styles.formContent,
              spreadFormContent && styles.formContentSpread,
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator
          >
            <View style={styles.formFields}>
              <View style={[styles.dateFields, showDatesSideBySide && styles.dateFieldsRow]}>
                <View style={showDatesSideBySide && styles.dateFieldColumn}>
                  <DatePickerField
                    value={fromDate}
                    onChange={setFromDate}
                    label={t("loa.from", lang)}
                  />
                </View>
                <View style={showDatesSideBySide && styles.dateFieldColumn}>
                  <DatePickerField
                    value={toDate}
                    onChange={setToDate}
                    label={t("loa.to", lang)}
                  />
                </View>
              </View>
              {dateRangeInvalid && (
                <Text accessibilityRole="alert" style={[styles.fieldHint, { color: theme.dangerText }]}>
                  {t("loa.dateRangeInvalid", lang)}
                </Text>
              )}
              <View style={styles.reasonField}>
                <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>{t("loa.reason", lang)}</Text>
                <TextInput
                  value={reason}
                  onChangeText={setReason}
                  onFocus={() => setIsReasonFocused(true)}
                  onBlur={() => setIsReasonFocused(false)}
                  placeholder={t("loa.reasonPlaceholder", lang)}
                  placeholderTextColor={theme.textSecondary}
                  accessibilityLabel={t("loa.reason", lang)}
                  accessibilityHint={t("loa.reasonPlaceholder", lang)}
                  multiline
                  numberOfLines={4}
                  style={[styles.input, { backgroundColor: theme.inputBackground, borderColor: isReasonFocused ? (dunkel ? "#C4B5FD" : "#6D28D9") : theme.inputBorder, borderWidth: isReasonFocused ? 2 : 1, color: theme.text, height: 82, textAlignVertical: "top" }]}
                />
                {reasonMissing && (
                  <Text style={[styles.fieldHint, { color: theme.textSecondary }]}>
                    {t("loa.reasonRequiredHint", lang)}
                  </Text>
                )}
              </View>
            </View>
            <Pressable
              onPress={handleCreate}
              disabled={createDisabled}
              accessibilityRole="button"
              accessibilityLabel={t("loa.submit", lang)}
              accessibilityHint={reasonMissing
                ? t("loa.reasonRequiredHint", lang)
                : dateRangeInvalid ? t("loa.dateRangeInvalid", lang) : undefined}
              accessibilityState={{ disabled: createDisabled, busy: submitting }}
              style={[styles.submitBtn, { backgroundColor: createDisabled ? theme.backgroundTertiary : theme.actionFill }]}
            >
              {submitting ? <ActivityIndicator color={theme.text} /> : <Text style={[styles.submitBtnText, { color: createDisabled ? theme.text : theme.onAction }]}>{t("loa.submit", lang)}</Text>}
            </Pressable>
          </ScrollView>
        </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Reject Modal */}
      <Modal visible={!!rejectId} animationType="slide" presentationStyle="formSheet" onRequestClose={closeRejectModal}>
        <KeyboardAvoidingView
          accessibilityViewIsModal
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={[styles.modal, { backgroundColor: theme.background }]}
        >
        <View style={styles.modal}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.cardBorder }]}>
            <View accessible accessibilityRole="header" accessibilityLabel={t("loa.rejectTitle", lang)} style={{ flex: 1, minWidth: 0 }}>
              <Text accessible={false} style={[styles.modalTitle, { color: theme.text }]}>{t("loa.rejectTitle", lang)}</Text>
            </View>
            <Pressable onPress={closeRejectModal} disabled={rejectSubmitting || moderatingId !== null} accessibilityRole="button" accessibilityLabel={t("common.close", lang)} accessibilityState={{ disabled: rejectSubmitting || moderatingId !== null }} style={styles.modalCloseButton} hitSlop={6}>
              <Ionicons name="close" size={24} color={theme.text} accessible={false} />
            </Pressable>
          </View>
          <ScrollView
            style={styles.formScroll}
            contentContainerStyle={styles.formContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator
          >
            <View style={styles.reasonField}>
              <Text style={[styles.fieldLabel, { color: theme.text }]}>{t("loa.rejectReason", lang)}</Text>
              <TextInput
                value={rejectReason}
                onChangeText={setRejectReason}
                placeholder={t("loa.rejectPlaceholder", lang)}
                placeholderTextColor={theme.textTertiary}
                accessibilityLabel={t("loa.rejectReason", lang)}
                accessibilityHint={t("loa.rejectPlaceholder", lang)}
                multiline
                numberOfLines={4}
                editable={!rejectSubmitting && moderatingId === null}
                style={[styles.input, { backgroundColor: theme.inputBackground, borderColor: theme.inputBorder, color: theme.text, height: 100, textAlignVertical: "top" }]}
              />
              {rejectReasonMissing && (
                <Text style={[styles.fieldHint, { color: theme.textSecondary }]}>
                  {t("loa.rejectReasonRequiredHint", lang)}
                </Text>
              )}
            </View>
            <Pressable
              onPress={() => rejectId && handleReject(rejectId)}
              disabled={rejectDisabled}
              accessibilityRole="button"
              accessibilityLabel={t("loa.reject", lang)}
              accessibilityHint={rejectReasonMissing ? t("loa.rejectReasonRequiredHint", lang) : undefined}
              accessibilityState={{ disabled: rejectDisabled, busy: rejectSubmitting }}
              style={[styles.submitBtn, { backgroundColor: rejectDisabled ? theme.backgroundTertiary : theme.danger }]}
            >
              {rejectSubmitting ? <ActivityIndicator color={theme.text} /> : <Text style={[styles.submitBtnText, { color: rejectDisabled ? theme.text : "#111827" }]}>{t("loa.reject", lang)}</Text>}
            </Pressable>
          </ScrollView>
        </View>
        </KeyboardAvoidingView>
      </Modal>

    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  contentColumn: { width: "100%", maxWidth: 760, alignSelf: "center" },
  contentCard: { width: "100%", maxWidth: 760 },
  contentActions: { flexDirection: "row", justifyContent: "flex-end", flexWrap: "wrap", gap: 8 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  heading: { fontSize: 28, fontFamily: "Inter_700Bold" },
  card: { padding: 14, gap: 8 },
  loadError: { padding: 14, gap: 8, borderRadius: 14, borderWidth: 1 },
  loadErrorTitle: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  loadErrorDescription: { fontSize: 13, lineHeight: 19, fontFamily: "Inter_400Regular" },
  retryBtn: { minHeight: 44, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1 },
  retryBtnText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  cardRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  name: { fontSize: 16, fontFamily: "Inter_600SemiBold", flexShrink: 1, minWidth: 0 },
  dates: { fontSize: 13, fontFamily: "Inter_400Regular" },
  reason: { fontSize: 14, fontFamily: "Inter_400Regular" },
  approveError: { fontSize: 13, lineHeight: 18, fontFamily: "Inter_500Medium" },
  noteBox: { padding: 10, borderRadius: 8 },
  noteText: { fontSize: 12, fontFamily: "Inter_400Regular" },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, flexShrink: 0 },
  badgeText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  actions: { flexDirection: "row", gap: 8, marginTop: 8 },
  btn: { flex: 1, minHeight: 44, paddingVertical: 12, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  btnText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  segmentRow: { maxWidth: 760, alignSelf: "center", flexDirection: "row", borderRadius: 12, padding: 3 },
  segmentPill: { position: "absolute", top: 3, bottom: 3, left: 3, borderRadius: 10 },
  segmentBtn: { flex: 1, flexBasis: 0, minWidth: 0, minHeight: 44, paddingVertical: 9, borderRadius: 10, alignItems: "center", justifyContent: "center", zIndex: 1 },
  segmentText: { fontSize: 13, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  empty: { width: "100%", maxWidth: 760, alignSelf: "center", alignItems: "center", paddingHorizontal: 24, paddingVertical: 24, gap: 10, borderRadius: 22, borderWidth: 1 },
  emptyIconWrap: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", marginBottom: 2 },
  emptyTitle: { fontSize: 20, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  emptyDesc: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 20 },
  emptyAction: { alignSelf: "stretch", minHeight: 50, borderRadius: 12, paddingHorizontal: 18, marginTop: 6, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  emptyActionText: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  fieldLabel: { fontSize: 14, fontFamily: "Inter_600SemiBold", marginBottom: -8 },
  fieldHint: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 18, marginTop: -8 },
  modal: { flex: 1 },
  modalBackdrop: { flex: 1, justifyContent: "center", alignItems: "center", padding: 20 },
  compactModal: { width: "100%", maxWidth: 680, maxHeight: "90%", borderRadius: 20, borderWidth: 1, overflow: "hidden" },
  formSheet: { flex: 1 },
  compactFormScroll: { flexShrink: 1, maxHeight: 520 },
  compactFormContent: { padding: 20, gap: 14 },
  formScroll: { flex: 1 },
  formContent: { flexGrow: 1, padding: 20, gap: 14 },
  formContentSpread: { justifyContent: "space-between" },
  formFields: { gap: 14 },
  dateFields: { gap: 14 },
  dateFieldsRow: { flexDirection: "row" },
  dateFieldColumn: { flex: 1, minWidth: 0 },
  reasonField: { gap: 10 },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 20, borderBottomWidth: 1 },
  modalCloseButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  modalTitle: { fontSize: 18, fontFamily: "Inter_700Bold" },
  input: { padding: 14, borderRadius: 12, borderWidth: 1, fontSize: 16, fontFamily: "Inter_400Regular" },
  submitBtn: { paddingVertical: 15, borderRadius: 12, alignItems: "center" },
  submitBtnText: { fontSize: 16, fontFamily: "Inter_600SemiBold", color: "#fff" },
});
