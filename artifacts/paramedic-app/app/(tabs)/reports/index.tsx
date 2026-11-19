import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router, Stack } from "expo-router";
import React, { useEffect, useState } from "react";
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
import { FilterButton } from "@/components/FilterButton";
import { HeaderIconButton } from "@/components/HeaderIconButton";
import { ManagementHeaderButton } from "@/components/ManagementHeaderButton";
import { GlassLoader } from "@/components/GlassLoader";
import { RefreshActivity } from "@/components/RefreshActivity";
import { InlineRefreshButton } from "@/components/InlineRefreshButton";
import { t } from "@/constants/i18n";
import { getTheme, istDunklesThema } from "@/constants/theme";
import type { IncidentReport } from "@/models";
import ApiService from "@/services/ApiService";
import { has, useAppStore } from "@/store/useAppStore";
import { canSeeManagement } from "@workspace/domain";

export default function ReportsIndexScreen() {
  const lang = useAppStore((s) => s.language);
  const themeKey = useAppStore((s) => s.theme);
  const theme = getTheme(themeKey);
  const dunkel = istDunklesThema(theme.background);

  const isLeadership = has("reports.read_all");
  const [reports, setReports] = useState<IncidentReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [mine, setMine] = useState(!isLeadership);
  const [view, setView] = useState<"open" | "completed" | "archive">("open");

  const contentPadding = useTabListPadding();
  const canWrite = has("reports.write");
  const permissions = useAppStore((s) => s.user?.permissions ?? []);
  const canSeeAdmin = canSeeManagement(permissions);

  function newReport() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push("/report/new");
  }

  useEffect(() => { load(); }, [mine, view === "archive"]);

  async function load() {
    try {
      const data = await ApiService.getIncidentReports({ mine: mine || undefined, archived: view === "archive" || undefined });
      setReports(data);
      setLoadError(false);
    } catch (e) {
      // M3: Netzfehler ist KEIN „keine Protokolle" — der Fehlerzustand ist
      // getrennt, damit niemand glaubt, seine Protokolle seien weg.
      console.error("Failed to load reports:", e);
      setLoadError(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  async function onRefresh() {
    setRefreshing(true);
    await load();
  }

  const outcomeColor = (o: string | null | undefined) => {
    if (!o) return "#9CA3AF";
    if (["ambulance_112", "hospital"].includes(o)) return "#EF4444";
    if (["sent_home", "picked_up_by_parents", "family_doctor"].includes(o)) return "#F97316";
    return "#22C55E";
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Stack.Screen
        options={{
          ...(canSeeAdmin ? { headerLeft: () => <ManagementHeaderButton /> } : {}),
          headerRight: () => (
            <View style={styles.headerBtns}>
              {canWrite && (
                <HeaderIconButton testID="report-new" onPress={newReport} accessibilityLabel={t("report.walkin", lang)} icon="add" tone="accent" />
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
        data={view === "archive" ? reports : reports.filter((r) => (view === "open" ? r.status === "draft" : r.status === "submitted"))}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{
          ...contentPadding,
          gap: 10,
          flexGrow: 1,
        }}
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={
          <View>
            <TabScreenHeader
              title={t("tabs.reports", lang)}
              theme={theme}
              lang={lang}
              dunkel={dunkel}
              actions={
                <>
                  {canWrite && (
                    <Pressable onPress={newReport} accessibilityRole="button" accessibilityLabel={t("report.walkin", lang)} style={({ pressed }) => [styles.newBtn, { backgroundColor: theme.actionFill, borderColor: theme.action, borderWidth: 1, opacity: pressed ? 0.85 : 1 }]}>
                      <Ionicons name="add" size={18} color={theme.onAction} />
                      <Text style={[styles.newBtnText, { color: theme.onAction }]}>{t("report.walkin", lang)}</Text>
                    </Pressable>
                  )}
                  {canSeeAdmin && <ManagementHeaderButton />}
                </>
              }
            />

            <View style={styles.filterRow}>
              {([
                ["open", "filterOpen"],
                ["completed", "filterCompleted"],
                ...(isLeadership ? [["archive", "filterArchive"]] : []),
              ] as [typeof view, string][]).map(([value, key]) => (
                <FilterButton
                  key={value}
                  label={t(`report.v2.${key}`, lang)}
                  selected={view === value}
                  onPress={() => { if (value !== view) { setView(value); setLoading(value === "archive" || view === "archive"); } }}
                  theme={theme}
                />
              ))}
            </View>
            {Platform.OS === "web" && <InlineRefreshButton onPress={() => { void onRefresh(); }} refreshing={refreshing} label={t("common.refresh", lang)} theme={theme} />}
            {isLeadership && (
              <View style={styles.filterRow}>
                {[
                  { label: lang === "de" ? "Meine" : "Mine", value: true },
                  { label: lang === "de" ? "Alle" : "All", value: false },
                ].map((opt) => (
                  <Pressable
                    key={String(opt.value)}
                    onPress={() => { setMine(opt.value); setLoading(true); }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: mine === opt.value }}
                    style={[styles.scopeFilterBtn, {
                      backgroundColor: mine === opt.value ? theme.tint + "22" : "transparent",
                      borderColor: mine === opt.value ? theme.tint : theme.cardBorder,
                    }]}
                  >
                    <Text style={[styles.scopeFilterText, { color: mine === opt.value ? theme.tint : theme.textSecondary }]}>{opt.label}</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <View style={{ marginTop: 60, alignItems: "center" }}><GlassLoader size={140} color={theme.tint} dark={istDunklesThema(theme.background)} /></View>
          ) : loadError ? (
            <View style={styles.empty}>
              <Ionicons name="cloud-offline-outline" size={52} color={theme.danger} />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>{t("report.loadError", lang)}</Text>
              <Text style={[styles.emptyDesc, { color: theme.textSecondary }]}>{t("report.loadErrorDesc", lang)}</Text>
              <Pressable
                onPress={() => { setLoading(true); void load(); }}
                accessibilityRole="button"
                accessibilityLabel={t("common.retry", lang)}
                style={[styles.retryBtn, { borderColor: theme.tint }]}
              >
                <Ionicons name="refresh" size={16} color={theme.tint} />
                <Text style={[styles.retryBtnText, { color: theme.tint }]}>{t("common.retry", lang)}</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.empty}>
              <Ionicons name="document-text-outline" size={52} color={theme.textTertiary} />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>{t("report.noReports", lang)}</Text>
              <Text style={[styles.emptyDesc, { color: theme.textSecondary }]}>{t("report.noReportsDesc", lang)}</Text>
            </View>
          )
        }
        refreshControl={Platform.OS === "web" ? undefined : <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="transparent" colors={["transparent"]} progressBackgroundColor="transparent" />}
        renderItem={({ item }) => {
          const c = item.content;
          const disposition = c?.outcome.disposition ?? (item.outcome as string | undefined);
          const category = c?.incident.categories[0];
          const catLabel = category
            ? (t(`report.categories.${category}`, lang).startsWith("report.") ? category : t(`report.categories.${category}`, lang))
            : null;
          const title = item.missionTitle ?? c?.title ?? catLabel ?? t("report.v2.noTitle", lang);
          const meta = [
            disposition ? t(`report.v2.dispositions.${disposition}`, lang) : null,
            c?.incident.location ?? item.location ?? null,
            item.missionTitle && catLabel ? catLabel : null,
          ].filter(Boolean).join(" · ");
          const color = outcomeColor(disposition ?? null);
          return (
            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                router.push(`/report/${item.id}`);
              }}
              accessibilityRole="button"
              style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}
            >
              <View style={styles.cardTop}>
                <View style={[styles.outcomeIndicator, { backgroundColor: color + "20", borderColor: color + "40" }]}>
                  <Ionicons
                    name={
                      disposition === "ambulance_112" || disposition === "hospital"
                        ? "warning"
                        : disposition === "back_to_class"
                          ? "checkmark-circle"
                          : "arrow-forward-circle"
                    }
                    size={20}
                    color={color}
                  />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[styles.cardTitle, { color: theme.text }]} numberOfLines={1}>
                    {title}
                  </Text>
                  {!!meta && (
                    <Text style={[styles.cardMeta, { color: theme.textSecondary }]} numberOfLines={1}>{meta}</Text>
                  )}
                </View>
                <View style={[
                  styles.statusPill,
                  { backgroundColor: item.status === "submitted" ? "#22C55E20" : theme.tintLight }
                ]}>
                  <Text style={[
                    styles.statusPillText,
                    { color: item.status === "submitted" ? "#22C55E" : theme.tint }
                  ]}>
                    {item.status === "submitted"
                      ? t(item.archivedAt ? "report.v2.archived" : "report.v2.completed", lang)
                      : t(item.documentationRequired ? "report.v2.incomplete" : "report.draft", lang)}
                  </Text>
                </View>
              </View>
              <Text style={[styles.cardDate, { color: theme.textTertiary }]}>
                {new Date(item.createdAt).toLocaleDateString(lang === "de" ? "de-DE" : "en-US", {
                  day: "2-digit", month: "2-digit", year: "numeric",
                })}
                {item.missionId ? (lang === "de" ? " · Einsatz" : " · Mission") : ` · ${t("report.noMission", lang)}`}
                {item.status === "draft" && item.documentationRequired ? ` · ${lang === "de" ? "geschützt" : "protected"}` : ""}
              </Text>
            </Pressable>
          );
        }}
        showsVerticalScrollIndicator={false}
      />
      <RefreshActivity visible={refreshing} color={theme.action} backgroundColor={theme.background} dark={dunkel} />
    </View>
  );
}

const styles = StyleSheet.create({
  headerBtns: { flexDirection: "row", alignItems: "center", gap: 8 },
  container: { flex: 1 },
  newBtn: {
    minHeight: 44, maxWidth: "100%", flexShrink: 1, justifyContent: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  newBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold", flexShrink: 1, textAlign: "center" },
  retryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 24,
    borderRadius: 12,
    borderWidth: 1,
    backgroundColor: "transparent",
    marginTop: 8,
  },
  retryBtnText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  filterRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  scopeFilterBtn: { minHeight: 44, justifyContent: "center", paddingHorizontal: 14, borderRadius: 10, borderWidth: 1 },
  scopeFilterText: { fontSize: 13, fontFamily: "Inter_500Medium" },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  outcomeIndicator: {
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  cardTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  cardMeta: { fontSize: 12, fontFamily: "Inter_400Regular" },
  cardDate: { fontSize: 11, fontFamily: "Inter_400Regular" },
  statusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, alignSelf: "flex-start" },
  statusPillText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 80, gap: 12 },
  emptyTitle: { fontSize: 18, fontFamily: "Inter_600SemiBold" },
  emptyDesc: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center" },
});
