import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useTabListPadding } from "@/hooks/useScreenInsets";
import { TabScreenHeader } from "@/components/TabScreenHeader";
import { FilterButton } from "@/components/FilterButton";
import { HeaderIconButton } from "@/components/HeaderIconButton";
import { GlassLoader } from "@/components/GlassLoader";
import { t } from "@/constants/i18n";
import { getTheme, istDunklesThema } from "@/constants/theme";
import type { IncidentReport } from "@/models";
import ApiService from "@/services/ApiService";
import { has, useAppStore } from "@/store/useAppStore";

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
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const { width: windowWidth } = useWindowDimensions();
  // My Mac reports the app's point width, which can be much smaller than the
  // rendered screenshot width. A 720 pt pane still fits a readable list and
  // detail column while avoiding the single-column layout on desktop windows.
  const isWide = windowWidth >= 1024;
  const visibleReports = useMemo(
    () => view === "archive" ? reports : reports.filter((report) => (view === "open" ? report.status === "draft" : report.status === "submitted")),
    [reports, view],
  );
  const selectedReport = visibleReports.find((report) => report.id === selectedReportId) ?? null;

  const contentPadding = useTabListPadding();
  const canWrite = has("reports.write");

  function newReport() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push("/report/new");
  }

  useEffect(() => { load(); }, [mine, view === "archive"]);

  useEffect(() => {
    if (!visibleReports.some((report) => report.id === selectedReportId)) {
      setSelectedReportId(visibleReports[0]?.id ?? null);
    }
  }, [selectedReportId, visibleReports]);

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

  const renderDetailField = (label: string, value: string) => (
    <View
      style={[styles.detailField, styles.detailFieldGrid]}
      accessible
      accessibilityLabel={`${label}: ${value}`}
    >
      <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>{label}</Text>
      <Text style={[styles.detailValue, { color: theme.text }]}>{value}</Text>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={[styles.workspace, isWide && styles.workspaceWide]}>
      <FlatList
        style={isWide ? [styles.masterList, { backgroundColor: theme.backgroundTertiary, borderColor: theme.cardBorder }] : undefined}
        data={visibleReports}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{
          ...contentPadding,
          gap: 10,
          flexGrow: 1,
          alignItems: "stretch",
        }}
        stickyHeaderIndices={isWide ? [0] : undefined}
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={
          <View style={[styles.contentColumn, isWide && styles.stickyMasterHeader, isWide && { backgroundColor: theme.backgroundTertiary }]}>
            <TabScreenHeader
              title={t("tabs.reports", lang)}
              theme={theme}
              lang={lang}
              dunkel={dunkel}
              actions={canWrite ? (
                <View style={styles.headerActions}>
                  <Pressable onPress={newReport} accessibilityRole="button" accessibilityLabel={t("report.walkin", lang)} style={({ pressed }) => [styles.newBtn, { backgroundColor: theme.actionFill, borderColor: theme.action, borderWidth: 1, opacity: pressed ? 0.85 : 1 }]}>
                    <Ionicons name="add" size={18} color={theme.onAction} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                    <Text style={[styles.newBtnText, { color: theme.onAction }]}>{t("report.walkin", lang)}</Text>
                  </Pressable>
                  <HeaderIconButton testID="header-settings" onPress={() => router.push("/settings")} accessibilityLabel={t("tabs.settings", lang)} icon="settings-outline" />
                </View>
              ) : <HeaderIconButton testID="header-settings" onPress={() => router.push("/settings")} accessibilityLabel={t("tabs.settings", lang)} icon="settings-outline" />}
            />
            {Platform.OS !== "web" && (
              <View style={styles.paneHeader}>
                <View style={styles.paneTitleGroup}>
                  <Text accessible={false} style={[styles.paneTitle, { color: theme.text }]}>{t("tabs.reports", lang)}</Text>
                  {!loading && !loadError && (
                    <View style={[styles.paneCount, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
                      <Text style={[styles.paneCountText, { color: theme.textSecondary }]}>{visibleReports.length}</Text>
                    </View>
                  )}
                </View>
                <View style={styles.paneActions}>
                  {canWrite && (
                    <Pressable
                      testID="report-new"
                      onPress={newReport}
                      accessibilityRole="button"
                      accessibilityLabel={t("report.newReport", lang)}
                      style={({ pressed }) => [
                        styles.newBtn,
                        {
                          backgroundColor: theme.actionFill,
                          borderColor: theme.action,
                          borderWidth: 1,
                          opacity: pressed ? 0.85 : 1,
                        },
                      ]}
                    >
                      <Ionicons name="add" size={18} color={theme.onAction} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                      <Text style={[styles.newBtnText, { color: theme.onAction }]}>{t("report.newReport", lang)}</Text>
                    </Pressable>
                  )}
                  <HeaderIconButton testID="header-settings" onPress={() => router.push("/settings")} accessibilityLabel={t("tabs.settings", lang)} icon="settings-outline" />
                </View>
              </View>
            )}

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
                  accessibilityRole="button"
                  onPress={() => { if (value !== view) { setView(value); setLoading(value === "archive" || view === "archive"); } }}
                  theme={theme}
                />
              ))}
            </View>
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
                      backgroundColor: mine === opt.value ? theme.actionFill + "22" : "transparent",
                      borderColor: mine === opt.value ? theme.action : theme.cardBorder,
                    }]}
                  >
                    <Text style={[styles.scopeFilterText, { color: mine === opt.value ? theme.action : theme.textSecondary }]}>{opt.label}</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <View style={{ marginTop: 60, alignItems: "center" }}><GlassLoader size={140} color={istDunklesThema(theme.background) ? theme.tintDark : theme.action} dark={istDunklesThema(theme.background)} /></View>
          ) : loadError ? (
            <View style={styles.empty}>
              <Ionicons name="cloud-offline-outline" size={52} color={theme.danger} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>{t("report.loadError", lang)}</Text>
              <Text style={[styles.emptyDesc, { color: theme.textSecondary }]}>{t("report.loadErrorDesc", lang)}</Text>
              <Pressable
                onPress={() => { setLoading(true); void load(); }}
                accessibilityRole="button"
                accessibilityLabel={t("common.retry", lang)}
                style={[styles.retryBtn, { borderColor: theme.action }]}
              >
                <Ionicons name="refresh" size={16} color={theme.action} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                <Text style={[styles.retryBtnText, { color: theme.action }]}>{t("common.retry", lang)}</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.empty}>
              <Ionicons name="document-text-outline" size={52} color={theme.textTertiary} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>{t("report.noReports", lang)}</Text>
              <Text style={[styles.emptyDesc, { color: theme.textSecondary }]}>{t("report.noReportsDesc", lang)}</Text>
            </View>
          )
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.action} />}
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
          const statusLabel = item.status === "submitted"
            ? t(item.archivedAt ? "report.v2.archived" : "report.v2.completed", lang)
            : t(item.documentationRequired ? "report.v2.incomplete" : "report.draft", lang);
          const statusColor = item.archivedAt
            ? theme.textSecondary
            : item.status === "submitted"
              ? theme.action
              : item.documentationRequired
                ? theme.warning
                : theme.textSecondary;
          const dateLabel = `${new Date(item.createdAt).toLocaleDateString(lang === "de" ? "de-DE" : "en-US", {
            day: "2-digit", month: "2-digit", year: "numeric",
          })}${item.missionId ? (lang === "de" ? " · Einsatz" : " · Mission") : ` · ${t("report.noMission", lang)}`}${item.status === "draft" && item.documentationRequired ? ` · ${lang === "de" ? "geschützt" : "protected"}` : ""}`;
          const color = outcomeColor(disposition ?? null);
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={[title, meta, statusLabel, dateLabel].filter(Boolean).join(", ")}
              accessibilityHint={isWide ? (lang === "de" ? "Details rechts anzeigen" : "Show details on the right") : (lang === "de" ? "Bericht öffnen" : "Open report")}
              accessibilityState={{ selected: isWide && selectedReportId === item.id }}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                if (isWide) setSelectedReportId(item.id);
                else router.push(`/report/${item.id}`);
              }}
              style={({ pressed }) => [styles.card, styles.contentCard, { backgroundColor: theme.card, borderColor: isWide && selectedReportId === item.id ? theme.action : theme.cardBorder, opacity: pressed ? 0.84 : 1 }]}
            >
              <View style={styles.cardTop}>
                <View style={[styles.outcomeIndicator, { backgroundColor: color + "20", borderColor: color + "40" }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <Ionicons
                    name={
                      disposition === "ambulance_112" || disposition === "hospital"
                        ? "warning"
                        : disposition === "back_to_class"
                          ? "checkmark-circle"
                          : "arrow-forward-circle"
                    }
                    size={20}
                    color={color} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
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
                  { backgroundColor: `${statusColor}20` }
                ]}>
                  <Text style={[
                    styles.statusPillText,
                    { color: statusColor }
                  ]}>
                    {statusLabel}
                  </Text>
                </View>
              </View>
              <Text style={[styles.cardDate, { color: theme.textSecondary }]}>
                {dateLabel}
              </Text>
            </Pressable>
          );
        }}
        showsVerticalScrollIndicator
      />
      {isWide && (
        <ScrollView
          style={styles.detailPane}
          contentContainerStyle={styles.detailPaneContent}
          showsVerticalScrollIndicator
        >
          {selectedReport ? (
            <View style={styles.detailCard}>
              <View style={styles.detailHeadingRow}>
                <View style={styles.detailIcon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <Ionicons name="document-text-outline" size={22} color={theme.action} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                </View>
                <View
                  style={{ flex: 1, gap: 4 }}
                  accessible
                  accessibilityRole="header"
                  accessibilityLabel={selectedReport.missionTitle ?? selectedReport.content?.title ?? selectedReport.title ?? t("report.v2.noTitle", lang)}
                >
                  <Text accessible={false} style={[styles.detailTitle, { color: theme.text }]}>{selectedReport.missionTitle ?? selectedReport.content?.title ?? selectedReport.title ?? t("report.v2.noTitle", lang)}</Text>
                  <Text style={[styles.cardMeta, { color: theme.textSecondary }]}>
                    {selectedReport.status === "submitted" ? t(selectedReport.archivedAt ? "report.v2.archived" : "report.v2.completed", lang) : t("report.draft", lang)}
                  </Text>
                </View>
              </View>
              <View style={styles.detailFields}>
                {renderDetailField(lang === "de" ? "Datum" : "Date", new Date(selectedReport.createdAt).toLocaleDateString(lang === "de" ? "de-DE" : "en-GB", { day: "2-digit", month: "long", year: "numeric" }))}
                {renderDetailField(lang === "de" ? "Ort" : "Location", selectedReport.content?.incident.location ?? selectedReport.location ?? (lang === "de" ? "Nicht angegeben" : "Not provided"))}
                {renderDetailField(lang === "de" ? "Einsatz" : "Mission", selectedReport.missionTitle ?? (selectedReport.missionId ? (lang === "de" ? "Verknüpft" : "Linked") : t("report.noMission", lang)))}
                {selectedReport.content?.incident.categories.length || selectedReport.category ? (
                  renderDetailField(lang === "de" ? "Kategorie" : "Category", (selectedReport.content?.incident.categories.length ? selectedReport.content.incident.categories : [selectedReport.category!]).map((value) => {
                      const key = `report.categories.${value}`;
                      const translated = t(key, lang);
                      return translated.startsWith("report.") ? value : translated;
                    }).join(", "))
                ) : null}
                {(selectedReport.content?.outcome.disposition ?? selectedReport.outcome) ? (
                  renderDetailField(lang === "de" ? "Ergebnis" : "Outcome", (() => {
                        const disposition = selectedReport.content?.outcome.disposition ?? selectedReport.outcome!;
                        const translated = t(`report.v2.dispositions.${disposition}`, lang);
                        return translated.startsWith("report.") ? disposition : translated;
                      })())
                ) : null}
              </View>
              {!!(selectedReport.content?.incident.injuryDescription?.trim() || selectedReport.content?.incident.mechanism?.trim() || selectedReport.description?.trim()) && (
                <View style={[styles.detailSummary, { borderTopColor: theme.cardBorder }]}>
                  <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>{lang === "de" ? "Ereignis" : "Incident"}</Text>
                  <Text style={[styles.detailSummaryText, { color: theme.text }]} numberOfLines={4}>
                    {selectedReport.content?.incident.injuryDescription?.trim() || selectedReport.content?.incident.mechanism?.trim() || selectedReport.description?.trim()}
                  </Text>
                </View>
              )}
              <Pressable
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  router.push(`/report/${selectedReport.id}`);
                }}
                accessibilityRole="button"
                accessibilityLabel={lang === "de" ? "Bericht öffnen" : "Open report"}
                style={({ pressed }) => [styles.openReportButton, { backgroundColor: theme.actionFill, borderColor: theme.action, opacity: pressed ? 0.84 : 1 }]}
              >
                <Ionicons name="arrow-forward" size={18} color={theme.onAction} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                <Text style={[styles.openReportText, { color: theme.onAction }]}>{lang === "de" ? "Bericht öffnen" : "Open report"}</Text>
              </Pressable>
            </View>
          ) : (
              <View style={styles.detailEmpty}>
              <Ionicons name="document-text-outline" size={36} color={theme.textTertiary} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
              <Text style={[styles.detailEmptyText, { color: theme.textSecondary }]}>{lang === "de" ? "Wähle einen Bericht aus, um die Details anzuzeigen." : "Select a report to view its details."}</Text>
            </View>
          )}
        </ScrollView>
      )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  contentColumn: { width: "100%", maxWidth: 760, alignSelf: "center" },
  contentCard: { width: "100%", maxWidth: 760, alignSelf: "center" },
  paneHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48, marginBottom: 8 },
  paneTitleGroup: { flexDirection: "row", alignItems: "center", gap: 8 },
  paneTitle: { fontSize: 20, fontFamily: "Inter_700Bold" },
  paneCount: { minWidth: 28, height: 24, paddingHorizontal: 7, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  paneCountText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  paneActions: { flexDirection: "row", alignItems: "center", gap: 4 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  workspace: { flex: 1 },
  workspaceWide: { width: "100%", maxWidth: 1600, alignSelf: "center", flexDirection: "row", gap: 24, paddingHorizontal: 16 },
  masterList: { width: "42%", minWidth: 320, maxWidth: 520, flexGrow: 0, flexShrink: 0, borderWidth: 1, borderRadius: 16, overflow: "hidden" },
  stickyMasterHeader: { paddingBottom: 8, zIndex: 1 },
  detailPane: { flex: 1, minWidth: 320 },
  detailPaneContent: { flexGrow: 1, paddingTop: 20, paddingBottom: 24, alignItems: "stretch" },
  detailCard: { width: "100%", maxWidth: 900, alignSelf: "flex-start", paddingHorizontal: 24, paddingVertical: 8, gap: 24 },
  detailHeadingRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  detailIcon: { width: 48, height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(59,130,246,0.12)" },
  detailTitle: { fontSize: 18, lineHeight: 24, fontFamily: "Inter_600SemiBold" },
  detailFields: { flexDirection: "row", flexWrap: "wrap", gap: 16, paddingTop: 8, paddingBottom: 8 },
  detailField: { gap: 4 },
  detailFieldGrid: { flexGrow: 1, flexBasis: "42%", minWidth: 140 },
  detailSummary: { gap: 8, paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth },
  detailSummaryText: { fontSize: 16, lineHeight: 24, fontFamily: "Inter_400Regular" },
  detailLabel: { fontSize: 12, fontFamily: "Inter_600SemiBold", textTransform: "uppercase", letterSpacing: 0.4 },
  detailValue: { fontSize: 16, lineHeight: 23, fontFamily: "Inter_500Medium" },
  openReportButton: { minHeight: 48, borderRadius: 12, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 16 },
  openReportText: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  detailEmpty: { width: "100%", maxWidth: 900, flexGrow: 1, minHeight: 200, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  detailEmptyText: { fontSize: 15, fontFamily: "Inter_500Medium", textAlign: "center", lineHeight: 22 },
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
  filterRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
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
