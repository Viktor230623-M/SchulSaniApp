import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  GestureHandlerRootView,
  Swipeable,
} from "react-native-gesture-handler";
import { Ionicons } from "@expo/vector-icons";

import { useListPadding } from "@/hooks/useScreenInsets";
import { useScrollKopf } from "@/hooks/useScrollKopf";
import { ScreenHeader } from "@/components/ScreenHeader";
import { GlassSurface } from "@/components/GlassSurface";
import { GlassLoader } from "@/components/GlassLoader";
import {
  AppIcon,
  type IoniconName,
  type SymbolName,
} from "@/components/AppIcon";
import { t } from "@/constants/i18n";
import { WEIGHT } from "@/constants/tokens";
import { getTheme, type ThemeColors, istDunklesThema } from "@/constants/theme";
import type { AppLanguage, NotificationItem, NotificationType } from "@/models";
import { notify } from "@/lib/dialog";
import ApiService from "@/services/ApiService";
import { useAppStore } from "@/store/useAppStore";

function notifConfig(type: NotificationType) {
  const map: Record<
    string,
    { icon: IoniconName; sf: SymbolName; color: string }
  > = {
    mission_assigned: { icon: "flash", sf: "bolt.fill", color: "#3B82F6" },
    mission_cancelled: {
      icon: "flash-off",
      sf: "bolt.slash.fill",
      color: "#EF4444",
    },
    mission_completed: {
      icon: "checkmark-circle",
      sf: "checkmark.circle.fill",
      color: "#22C55E",
    },
    mission_created: { icon: "flash", sf: "bolt.fill", color: "#3B82F6" },
    status_changed: {
      icon: "shield-checkmark",
      sf: "checkmark.shield.fill",
      color: "#22C55E",
    },
    news: { icon: "newspaper", sf: "newspaper.fill", color: "#8B5CF6" },
    chat: {
      icon: "chatbubbles",
      sf: "bubble.left.and.bubble.right.fill",
      color: "#3B82F6",
    },
    loa_update: { icon: "calendar", sf: "calendar", color: "#CA8A04" },
    reminder: { icon: "alarm", sf: "alarm.fill", color: "#F97316" },
    high_priority_alert: {
      icon: "warning",
      sf: "exclamationmark.triangle.fill",
      color: "#EF4444",
    },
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

function HighPriorityBanner({
  items,
  theme,
  lang,
}: {
  items: NotificationItem[];
  theme: ThemeColors;
  lang: AppLanguage;
}) {
  if (items.length === 0) return null;
  return (
    <View
      style={[
        styles.hpSection,
        {
          backgroundColor: theme.danger + "20",
          borderColor: theme.danger + "40",
        },
      ]}
    >
      <View style={styles.hpHeader}>
        <AppIcon
          weight="bold"
          sf="exclamationmark.triangle.fill"
          ion="warning"
          size={16}
          color={theme.danger}
        />
        <Text style={[styles.hpTitle, { color: theme.danger }]}>
          {t("notifications.highPriority", lang)}
        </Text>
      </View>
      {items.map((n) => (
        <View key={n.id} style={styles.hpCard}>
          <View style={[styles.hpDot, { backgroundColor: theme.danger }]} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.hpCardTitle, { color: theme.danger }]}>
              {n.title}
            </Text>
            <Text style={[styles.hpCardBody, { color: theme.danger }]}>
              {n.body}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function NotifCard({
  item,
  theme,
  lang,
  dunkel,
  onDelete,
}: {
  item: NotificationItem;
  theme: ThemeColors;
  lang: AppLanguage;
  dunkel: boolean;
  onDelete: (id: string) => Promise<boolean>;
}) {
  const conf = notifConfig(item.type);
  const swipeRef = useRef<Swipeable>(null);

  // Apple-Verhalten: der volle Wisch loescht direkt, ein Teilwisch zeigt den
  // Button. Bei Fehlschlag schwingt die Karte zurueck statt offen zu bleiben.
  async function deleteItem() {
    const ok = await onDelete(item.id);
    if (!ok) swipeRef.current?.close();
  }

  const renderRightActions = () => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("notifications.delete", lang)}
      onPress={() => void deleteItem()}
      style={({ pressed }) => [
        styles.deleteAction,
        { backgroundColor: theme.danger, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <Ionicons name="trash-outline" size={20} color="#FFFFFF" />
      <Text style={styles.deleteActionText}>
        {t("notifications.delete", lang)}
      </Text>
    </Pressable>
  );
  return (
    <Swipeable
      ref={swipeRef}
      renderRightActions={renderRightActions}
      overshootRight={false}
      onSwipeableOpen={(direction) => {
        if (direction === "right") void deleteItem();
      }}
    >
      <GlassSurface
        variant="card"
        theme={theme}
        dunkel={dunkel}
        style={styles.card}
      >
        <GlassSurface
          variant="headerButton"
          theme={theme}
          dunkel={dunkel}
          style={styles.iconWrap}
          rand
        >
          <AppIcon sf={conf.sf} ion={conf.icon} size={20} color={conf.color} />
        </GlassSurface>
        <View style={styles.cardContent}>
          <View style={styles.cardTop}>
            <Text
              style={[
                styles.notifTitle,
                {
                  color: theme.text,
                  fontWeight: !item.isRead ? WEIGHT.bold : WEIGHT.medium,
                },
              ]}
              numberOfLines={1}
            >
              {item.title}
            </Text>
            <Text style={[styles.timeText, { color: theme.textTertiary }]}>
              {timeAgo(item.createdAt, lang)}
            </Text>
          </View>
          <Text
            style={[styles.notifBody, { color: theme.textSecondary }]}
            numberOfLines={2}
          >
            {item.body}
          </Text>
        </View>
        {!item.isRead && (
          <View style={[styles.unreadDot, { backgroundColor: theme.tint }]} />
        )}
      </GlassSurface>
    </Swipeable>
  );
}

export default function NotificationsScreen() {
  const lang = useAppStore((s) => s.language);
  const themeKey = useAppStore((s) => s.theme);
  const theme = getTheme(themeKey);
  const dunkel = istDunklesThema(theme.background);
  const {
    notifications,
    notificationsLoading,
    setNotifications,
    setNotificationsLoading,
    markAllNotificationsRead,
    removeNotifications,
  } = useAppStore();
  const [refreshing, setRefreshing] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    load();
  }, []);

  const [loadError, setLoadError] = useState<string | null>(null);

  async function load() {
    setNotificationsLoading(true);
    setLoadError(null);
    try {
      const data = await ApiService.getNotifications();
      setNotifications(data);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Failed to load notifications",
      );
    } finally {
      setNotificationsLoading(false);
    }
  }

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function handleMarkAllRead() {
    setMarkingAll(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    try {
      await ApiService.markAllNotificationsRead();
      markAllNotificationsRead();
    } finally {
      setMarkingAll(false);
    }
  }

  // Loeschen passiert serverseitig zuerst; die UI-Liste wird erst bei Erfolg
  // aktualisiert, damit bei einem Fehler nichts verschwindet, das noch da ist.
  // Rueckgabe true nur bei Erfolg — die Swipe-Karte schwingt sonst zurueck.
  async function handleDelete(ids: string[]): Promise<boolean> {
    if (ids.length === 0 || deleting) return false;
    setDeleting(true);
    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {}
    try {
      await ApiService.deleteNotifications(ids);
      removeNotifications(ids);
      return true;
    } catch {
      notify(
        t("notifications.deleteFailedTitle", lang),
        t("notifications.deleteFailed", lang),
      );
      return false;
    } finally {
      setDeleting(false);
    }
  }

  function confirmDeleteAll() {
    if (safeIds.length === 0) return;
    Alert.alert(
      t("notifications.deleteAllTitle", lang),
      t("notifications.deleteAllBody", lang),
      [
        { text: t("common.cancel", lang), style: "cancel" },
        {
          text: t("notifications.delete", lang),
          style: "destructive",
          onPress: () => {
            void handleDelete(safeIds);
          },
        },
      ],
    );
  }

  const user = useAppStore((s) => s.user);
  const safeNotifications = Array.isArray(notifications) ? notifications : [];
  // Loeschbar ist nur, was dem Nutzer gehoert — Meldungen aus dem
  // High-Priority-Banner (fremde) bleiben vom Bulk-Delete ausgenommen.
  const safeIds = safeNotifications
    .filter((n) => n.userId === user?.id)
    .map((n) => n.id);
  const highPriority = safeNotifications.filter(
    (n) => n.priority === "high" && !n.isRead,
  );
  const normal = safeNotifications.filter((n) => n.priority !== "high");
  const unread = safeNotifications.filter(
    (n) => !n.isRead && n.userId === user?.id,
  ).length;
  const listPadding = useListPadding();
  const { scrollHandler, kopfStil } = useScrollKopf();

  // Meldungen ist ein Stack-Screen ohne Tab (die Glocke in den Tab-Koepfen
  // fuehrt hierher): der Bildschirm traegt seinen Rueckweg selbst. Ueber einen
  // Deep-Link kann er der erste Screen im Stack sein — dann geht es zurueck
  // auf die Startseite statt ins Leere.
  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/news");
  };

  return (
    <ErrorBoundary>
      <GestureHandlerRootView
        style={[styles.container, { backgroundColor: theme.background }]}
      >
        <FlatList
          data={normal}
          keyExtractor={(n) => n.id}
          contentContainerStyle={{
            ...listPadding,
            gap: 8,
            flexGrow: 1,
          }}
          contentInsetAdjustmentBehavior="never"
          onScroll={scrollHandler}
          scrollEventThrottle={16}
          ListHeaderComponent={
            <View>
              {loadError && (
                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: theme.danger + "20",
                      borderColor: theme.danger,
                    },
                  ]}
                >
                  <Text style={{ color: theme.danger }}>{loadError}</Text>
                  <Pressable onPress={load}>
                    <Text
                      style={{
                        color: theme.danger,
                        textDecorationLine: "underline",
                      }}
                    >
                      {t("common.retry", lang)}
                    </Text>
                  </Pressable>
                </View>
              )}
              {unread > 0 && (
                <View style={styles.unreadRow}>
                  <Text style={[styles.unreadHint, { color: theme.tint }]}>
                    {unread} {t("notifications.unread", lang)}
                  </Text>
                  <Pressable
                    onPress={handleMarkAllRead}
                    disabled={markingAll}
                    style={({ pressed }) => [
                      styles.markAllWrap,
                      { opacity: markingAll ? 0.6 : pressed ? 0.85 : 1 },
                    ]}
                  >
                    <GlassSurface
                      variant="segment"
                      theme={theme}
                      dunkel={dunkel}
                      rand
                      style={styles.markAllBtn}
                    >
                      {markingAll ? (
                        <ActivityIndicator
                          size="small"
                          color={theme.tintDark}
                        />
                      ) : (
                        <Text
                          style={[
                            styles.markAllText,
                            { color: theme.tintDark },
                          ]}
                        >
                          {t("notifications.markAllRead", lang)}
                        </Text>
                      )}
                    </GlassSurface>
                  </Pressable>
                </View>
              )}
              {safeIds.length > 0 && (
                <View style={styles.unreadRow}>
                  <Text
                    style={[styles.unreadHint, { color: theme.textTertiary }]}
                  >
                    {safeIds.length} {t("notifications.total", lang)}
                  </Text>
                  <Pressable
                    onPress={confirmDeleteAll}
                    disabled={deleting}
                    style={({ pressed }) => [
                      styles.markAllWrap,
                      { opacity: deleting ? 0.6 : pressed ? 0.85 : 1 },
                    ]}
                  >
                    <GlassSurface
                      variant="segment"
                      theme={theme}
                      dunkel={dunkel}
                      rand
                      style={styles.markAllBtn}
                    >
                      {deleting ? (
                        <ActivityIndicator size="small" color={theme.danger} />
                      ) : (
                        <Text
                          style={[styles.markAllText, { color: theme.danger }]}
                        >
                          {t("notifications.deleteAll", lang)}
                        </Text>
                      )}
                    </GlassSurface>
                  </Pressable>
                </View>
              )}
              <HighPriorityBanner
                items={highPriority}
                theme={theme}
                lang={lang}
              />
            </View>
          }
          ListEmptyComponent={
            !notificationsLoading ? (
              <View style={styles.empty}>
                <AppIcon
                  weight="semibold"
                  sf="bell"
                  ion="notifications-outline"
                  size={52}
                  color={theme.textTertiary}
                />
                <Text style={[styles.emptyTitle, { color: theme.text }]}>
                  {t("notifications.noNotifications", lang)}
                </Text>
                <Text
                  style={[styles.emptyDesc, { color: theme.textSecondary }]}
                >
                  {t("notifications.noNotificationsDesc", lang)}
                </Text>
              </View>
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
            <NotifCard
              item={item}
              theme={theme}
              lang={lang}
              dunkel={dunkel}
              onDelete={(id) => handleDelete([id])}
            />
          )}
          showsVerticalScrollIndicator={false}
        />

        <ScreenHeader
          title={t("notifications.title", lang)}
          stil={kopfStil}
          theme={theme}
          lang={lang}
          dunkel={dunkel}
          onBack={handleBack}
          showBell={false}
        />
      </GestureHandlerRootView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  unreadRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 10,
  },
  heading: { fontSize: 28, fontWeight: "700" },
  unreadHint: { fontSize: 13, fontWeight: "400" },
  markAllWrap: { borderRadius: 12, overflow: "hidden" },
  markAllBtn: {
    paddingHorizontal: 12,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  markAllText: { fontSize: 13, fontWeight: "500" },
  deleteAction: {
    width: 88,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: 14,
    marginLeft: 8,
  },
  deleteActionText: { color: "#FFFFFF", fontSize: 12, fontWeight: "600" },
  hpSection: {
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
    gap: 10,
    borderWidth: 1,
  },
  hpHeader: { flexDirection: "row", alignItems: "center", gap: 6 },
  hpTitle: { fontSize: 13, fontWeight: "700" },
  hpCard: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  hpDot: { width: 8, height: 8, borderRadius: 4, marginTop: 5, flexShrink: 0 },
  hpCardTitle: { fontSize: 13, fontWeight: "700" },
  hpCardBody: { fontSize: 12, fontWeight: "400", lineHeight: 16, marginTop: 2 },
  card: { flexDirection: "row", padding: 14, gap: 12, alignItems: "center" },
  iconWrap: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  cardContent: { flex: 1, gap: 4 },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
  },
  notifTitle: { fontSize: 14, flex: 1 },
  timeText: { fontSize: 11, fontWeight: "400", flexShrink: 0 },
  notifBody: { fontSize: 13, fontWeight: "400", lineHeight: 18 },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    alignSelf: "center",
    flexShrink: 0,
  },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 80,
    gap: 12,
  },
  emptyTitle: { fontSize: 18, fontWeight: "600" },
  emptyDesc: { fontSize: 14, fontWeight: "400", textAlign: "center" },
});
