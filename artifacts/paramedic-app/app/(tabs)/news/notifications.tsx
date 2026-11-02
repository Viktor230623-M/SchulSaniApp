import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { useTabListPadding } from "@/hooks/useScreenInsets";
import { TabScreenHeader } from "@/components/TabScreenHeader";
import { HeaderIconButton } from "@/components/HeaderIconButton";
import { GlassLoader } from "@/components/GlassLoader";
import { appleCardStyle } from "@/components/AppleSurface";
import { t } from "@/constants/i18n";
import { getTheme, type ThemeColors, istDunklesThema, withAlpha } from "@/constants/theme";
import type { AppLanguage, NotificationItem, NotificationType } from "@/models";
import ApiService from "@/services/ApiService";
import { useAppStore } from "@/store/useAppStore";

function notifConfig(type: NotificationType) {
  const map: Record<string, { icon: React.ComponentProps<typeof Ionicons>["name"]; color: string }> = {
    mission_assigned: { icon: "flash", color: "#3B82F6" },
    mission_cancelled: { icon: "flash-off", color: "#EF4444" },
    mission_completed: { icon: "checkmark-circle", color: "#22C55E" },
    mission_created: { icon: "flash", color: "#3B82F6" },
    status_changed: { icon: "shield-checkmark", color: "#22C55E" },
    news: { icon: "newspaper", color: "#8B5CF6" },
    loa_update: { icon: "calendar", color: "#CA8A04" },
    reminder: { icon: "alarm", color: "#F97316" },
    high_priority_alert: { icon: "warning", color: "#EF4444" },
  };
  return map[type] ?? map["reminder"]!;
}

function timeAgo(iso: string | null | undefined, lang: AppLanguage) {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return t("time.justNow", lang);
  if (m < 60) return t("time.minutesAgo", lang).replace("{n}", String(m));
  const h = Math.floor(m / 60);
  if (h < 24) return t("time.hoursAgo", lang).replace("{n}", String(h));
  return t("time.daysAgo", lang).replace("{n}", String(Math.floor(h / 24)));
}

function HighPriorityBanner({ items, theme, lang }: { items: NotificationItem[]; theme: ThemeColors; lang: AppLanguage }) {
  if (items.length === 0) return null;
  return (
    <View role={Platform.OS === "web" ? "list" : undefined} style={[styles.hpSection, { backgroundColor: withAlpha(theme.danger, 0.08), borderColor: withAlpha(theme.danger, 0.28) }]}>
      <View style={styles.hpHeader}>
        <Ionicons
          name="warning"
          size={16}
          color={theme.danger}
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
        <Text style={[styles.hpTitle, { color: theme.dangerText }]}>{t("notifications.highPriority", lang)}</Text>
      </View>
      {items.map((n) => (
        <View
          key={n.id}
          role={Platform.OS === "web" ? "listitem" : undefined}
          accessible
          accessibilityRole="text"
          accessibilityLabel={[
            t("notifications.unread", lang),
            t("notifications.priorityHigh", lang),
            n.title,
            n.body,
            timeAgo(n.createdAt, lang),
          ].filter(Boolean).join(". ")}
          style={styles.hpCard}
        >
          <View style={[styles.hpDot, { backgroundColor: theme.danger }]} />
          <View style={styles.hpCardContent}>
            <View style={styles.hpCardTop}>
              <Text style={[styles.hpCardTitle, { color: theme.dangerText }]}>{n.title}</Text>
              <Text style={[styles.hpTime, { color: theme.textSecondary }]}>{timeAgo(n.createdAt, lang)}</Text>
            </View>
            <Text style={[styles.hpCardBody, { color: theme.text }]}>{n.body}</Text>
            <UnreadBadge theme={theme} lang={lang} />
          </View>
        </View>
      ))}
    </View>
  );
}

function UnreadBadge({ theme, lang }: { theme: ThemeColors; lang: AppLanguage }) {
  return (
    <View style={[styles.unreadBadge, { backgroundColor: theme.tintLight }]}>
      <View style={[styles.unreadDot, { backgroundColor: theme.action }]} />
      <Text style={[styles.unreadBadgeText, { color: theme.action }]}>{t("notifications.unread", lang)}</Text>
    </View>
  );
}

function NotifCard({ item, theme, lang }: { item: NotificationItem; theme: ThemeColors; lang: AppLanguage }) {
  const conf = notifConfig(item.type);
  return (
    <View
      role={Platform.OS === "web" ? "listitem" : undefined}
      accessible
      accessibilityRole="text"
      accessibilityLabel={[
        t(item.isRead ? "notifications.read" : "notifications.unread", lang),
        t(item.priority === "high" ? "notifications.priorityHigh" : "notifications.priorityNormal", lang),
        item.title,
        item.body,
        timeAgo(item.createdAt, lang),
      ].filter(Boolean).join(". ")}
      style={[styles.card, appleCardStyle(theme), { borderColor: !item.isRead ? theme.action : theme.cardBorder }]}
    >
      <View style={[styles.iconWrap, { backgroundColor: withAlpha(conf.color, 0.14) }]}>
        <Ionicons name={conf.icon as any} size={20} color={conf.color} />
      </View>
      <View style={styles.cardContent}>
        <View style={styles.cardTop}>
          <Text style={[styles.notifTitle, { color: theme.text, fontFamily: !item.isRead ? "Inter_700Bold" : "Inter_500Medium" }]}>
            {item.title}
          </Text>
          <Text style={[styles.timeText, { color: theme.textSecondary }]}>{timeAgo(item.createdAt, lang)}</Text>
        </View>
        <Text style={[styles.notifBody, { color: theme.textSecondary }]}>{item.body}</Text>
        {!item.isRead && <UnreadBadge theme={theme} lang={lang} />}
      </View>
    </View>
  );
}

export default function NotificationsScreen() {
  const lang = useAppStore((s) => s.language);
  const themeKey = useAppStore((s) => s.theme);
  const theme = getTheme(themeKey);
  const dunkel = istDunklesThema(theme.background);
  const { notifications, notificationsLoading, setNotifications, setNotificationsLoading, markAllNotificationsRead } = useAppStore();
  const [refreshing, setRefreshing] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [initialLoadComplete, setInitialLoadComplete] = useState(false);
  const [markAllError, setMarkAllError] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => { load(); }, []);

  async function load() {
    setNotificationsLoading(true);
    setLoadError(null);
    setMarkAllError(false);
    try {
      const data = await ApiService.getNotifications();
      setNotifications(data);
    } catch {
      setLoadError(t("notifications.loadError", lang));
    } finally {
      setNotificationsLoading(false);
      setInitialLoadComplete(true);
    }
  }

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function handleMarkAllRead() {
    setMarkingAll(true);
    setMarkAllError(false);
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch {}
    try {
      await ApiService.markAllNotificationsRead();
      markAllNotificationsRead();
    } catch {
      setMarkAllError(true);
    } finally {
      setMarkingAll(false);
    }
  }

  const user = useAppStore((s) => s.user);
  const safeNotifications = Array.isArray(notifications) ? notifications : [];
  const highPriority = safeNotifications.filter((n) => n.priority === "high" && !n.isRead);
  const normal = safeNotifications.filter((n) => n.priority !== "high" || n.isRead);
  const unread = safeNotifications.filter((n) => !n.isRead && n.userId === user?.id).length;
  const contentPadding = useTabListPadding();

  return (
    <ErrorBoundary>
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <FlatList
        accessibilityRole="list"
        data={normal}
        keyExtractor={(n) => n.id}
        contentContainerStyle={{
          ...contentPadding,
          gap: 8,
          flexGrow: 1,
          alignItems: "stretch",
        }}
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={
          <View style={styles.contentColumn}>
            {loadError && (
              <View accessibilityRole="alert" style={[styles.card, { backgroundColor: theme.danger + "20", borderColor: theme.danger }]}>
                <Text style={[styles.loadErrorText, { color: theme.dangerText }]}>{loadError}</Text>
                <Pressable onPress={load} accessibilityRole="button" accessibilityLabel={t("common.retry", lang)} style={styles.retryButton}>
                  <Text style={{ color: theme.dangerText, textDecorationLine: "underline" }}>{t("common.retry", lang)}</Text>
                </Pressable>
              </View>
            )}
            {markAllError && (
              <Text accessibilityRole="alert" style={[styles.actionError, { color: theme.dangerText }]}>
                {t("notifications.markAllFailed", lang)}
              </Text>
            )}
            <TabScreenHeader
              title={t("notifications.title", lang)}
              onBack={() => router.back()}
              theme={theme}
              lang={lang}
              dunkel={dunkel}
              subtitle={
                unread > 0 ? (
                  <Text style={[styles.unreadHint, { color: theme.action }]}>
                    {unread} {t("notifications.unread", lang)}
                  </Text>
                ) : null
              }
              actions={<HeaderIconButton testID="header-settings" onPress={() => router.push("/settings")} accessibilityLabel={t("tabs.settings", lang)} icon="settings-outline" />}
            />
            {Platform.OS !== "web" && (
              <View style={styles.contentActions}>
                {unread > 0 && (
                  <Pressable
                    onPress={handleMarkAllRead}
                    disabled={markingAll}
                    accessibilityRole="button"
                    accessibilityLabel={t("notifications.markAllRead", lang)}
                    accessibilityState={{ disabled: markingAll, busy: markingAll }}
                    style={({ pressed }) => [styles.markAllBtn, { backgroundColor: theme.card, borderColor: theme.action, opacity: markingAll ? 0.6 : pressed ? 0.85 : 1 }]}
                  >
                    {markingAll ? <ActivityIndicator size="small" color={theme.action} /> : (
                      <View style={styles.markAllContent}>
                        <Ionicons name="checkmark-done" size={16} color={theme.action} />
                        <Text style={[styles.markAllText, { color: theme.action }]}>{t("notifications.markAllRead", lang)}</Text>
                      </View>
                    )}
                  </Pressable>
                )}
                <HeaderIconButton testID="header-settings" onPress={() => router.push("/settings")} accessibilityLabel={t("tabs.settings", lang)} icon="settings-outline" />
              </View>
            )}
            {Platform.OS !== "web" && unread > 0 && (
              <Text style={[styles.unreadHint, { color: theme.action, marginBottom: 10 }]}>
                {unread} {t("notifications.unread", lang)}
              </Text>
            )}
            {Platform.OS === "web" && unread > 0 && (
              <View style={styles.markAllRow}>
                <Pressable
                  onPress={handleMarkAllRead}
                  disabled={markingAll}
                  accessibilityRole="button"
                  accessibilityLabel={t("notifications.markAllRead", lang)}
                  accessibilityState={{ disabled: markingAll, busy: markingAll }}
                  style={({ pressed }) => [styles.markAllBtn, { backgroundColor: theme.card, borderColor: theme.action, opacity: markingAll ? 0.6 : pressed ? 0.85 : 1 }]}
                >
                  {markingAll
                    ? <ActivityIndicator size="small" color={theme.action} />
                    : <Text style={[styles.markAllText, { color: theme.action }]}>{t("notifications.markAllRead", lang)}</Text>
                  }
                </Pressable>
              </View>
            )}
            <HighPriorityBanner items={highPriority} theme={theme} lang={lang} />
          </View>
        }
        ListEmptyComponent={
          notificationsLoading || !initialLoadComplete ? (
            <View style={{ marginTop: 60, alignItems: "center" }}><GlassLoader size={140} color={istDunklesThema(theme.background) ? theme.tintDark : theme.action} dark={istDunklesThema(theme.background)} /></View>
          ) : normal.length === 0 && highPriority.length === 0 && !loadError ? (
            <View style={styles.empty}>
              <MaterialCommunityIcons name="bell-outline" size={52} color={theme.textTertiary} accessible={false} />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>{t("notifications.noNotifications", lang)}</Text>
              <Text style={[styles.emptyDesc, { color: theme.textSecondary }]}>{t("notifications.noNotificationsDesc", lang)}</Text>
            </View>
          ) : null
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.action} />}
        renderItem={({ item }) => <NotifCard item={item} theme={theme} lang={lang} />}
        showsVerticalScrollIndicator
      />
    </View>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  contentActions: { flexDirection: "row", justifyContent: "flex-end", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  markAllRow: { flexDirection: "row", justifyContent: "flex-end", marginTop: 10, marginBottom: 10 },
  heading: { fontSize: 28, fontFamily: "Inter_700Bold" },
  unreadHint: { fontSize: 13, fontFamily: "Inter_400Regular", marginTop: 2 },
  markAllBtn: { minHeight: 44, maxWidth: "100%", flexShrink: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, paddingVertical: 11, borderRadius: 10, borderWidth: 1 },
  markAllContent: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  markAllText: { fontSize: 13, fontFamily: "Inter_500Medium", flexShrink: 1, textAlign: "center" },
  loadErrorText: { flexShrink: 1 },
  retryButton: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  actionError: { marginBottom: 8, fontSize: 14, lineHeight: 20, fontFamily: "Inter_500Medium" },
  hpSection: { width: "100%", maxWidth: 760, alignSelf: "center", borderRadius: 14, padding: 14, marginBottom: 14, gap: 10, borderWidth: 1 },
  hpHeader: { flexDirection: "row", alignItems: "center", gap: 6 },
  hpTitle: { fontSize: 13, fontFamily: "Inter_700Bold" },
  hpCard: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  hpDot: { width: 8, height: 8, borderRadius: 4, marginTop: 5, flexShrink: 0 },
  hpCardContent: { flex: 1, gap: 4 },
  hpCardTop: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  hpCardTitle: { flex: 1, fontSize: 13, fontFamily: "Inter_700Bold" },
  hpTime: { flexShrink: 0, fontSize: 12, fontFamily: "Inter_500Medium" },
  hpCardBody: { fontSize: 12, fontFamily: "Inter_400Regular", lineHeight: 16, marginTop: 2 },
  contentColumn: { width: "100%", maxWidth: 760, alignSelf: "center" },
  card: { width: "100%", maxWidth: 760, alignSelf: "center", flexDirection: "row", padding: 14, gap: 12, alignItems: "center" },
  iconWrap: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  cardContent: { flex: 1, gap: 4 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 },
  notifTitle: { fontSize: 14, flex: 1 },
  timeText: { fontSize: 11, fontFamily: "Inter_400Regular", flexShrink: 0 },
  notifBody: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 18 },
  unreadBadge: { alignSelf: "flex-start", minHeight: 24, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  unreadBadgeText: { fontSize: 12, fontFamily: "Inter_600SemiBold", textTransform: "capitalize" },
  unreadDot: { width: 7, height: 7, borderRadius: 4, flexShrink: 0 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 80, gap: 12 },
  emptyTitle: { fontSize: 18, fontFamily: "Inter_600SemiBold" },
  emptyDesc: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center" },
});
