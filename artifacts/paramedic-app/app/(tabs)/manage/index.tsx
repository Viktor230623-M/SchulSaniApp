import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router, type Href } from "expo-router";
import React from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { useTabListPadding } from "@/hooks/useScreenInsets";
import { TabScreenHeader } from "@/components/TabScreenHeader";
import { appleCardStyle } from "@/components/AppleSurface";
import { t } from "@/constants/i18n";
import { getTheme, istDunklesThema, type ThemeColors } from "@/constants/theme";
import { has, useAppStore } from "@/store/useAppStore";

interface Eintrag {
  key: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  title: string;
  desc: string;
  href: Href;
  visible: boolean;
}

function Gruppe({ title, eintraege, theme, grid }: { title: string; eintraege: Eintrag[]; theme: ThemeColors; grid: boolean }) {
  const sichtbar = eintraege.filter((e) => e.visible);
  if (sichtbar.length === 0) return null;
  return (
    <View style={[styles.group, grid && styles.groupGridItem]}>
      <View accessible accessibilityRole="header" accessibilityLabel={title}>
        <Text accessible={false} style={[styles.groupTitle, { color: theme.textTertiary }]}>{title}</Text>
      </View>
      <View style={[styles.card, appleCardStyle(theme)]}>
        {sichtbar.map((e, i) => (
          <Pressable
            key={e.key}
            testID={`manage-${e.key}`}
            accessibilityRole="button"
            accessibilityLabel={`${e.title}. ${e.desc}`}
            onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); router.push(e.href); }}
            style={({ pressed }) => [
              styles.row,
              i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.cardBorder },
              pressed && { opacity: 0.7 },
            ]}
          >
            <Ionicons name={e.icon} size={22} color={theme.action} />
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, { color: theme.text }]}>{e.title}</Text>
              <Text style={[styles.rowDesc, { color: theme.textSecondary }]}>{e.desc}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.textTertiary} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Verwaltung: ein Ort fuer alles, was nicht Einsatzalltag ist. */
export default function ManageScreen() {
  const lang = useAppStore((s) => s.language);
  const themeKey = useAppStore((s) => s.theme);
  useAppStore((s) => s.user?.permissions);
  const theme = getTheme(themeKey);
  const dunkel = istDunklesThema(theme.background);
  const contentPadding = useTabListPadding();
  const { width } = useWindowDimensions();
  const berichteVerwalten = has("reports.read_all") && has("reports.see_patient_info");

  const team: Eintrag[] = [
    {
      key: "members", icon: "people-outline", title: t("manage.members", lang), desc: t("manage.membersDesc", lang),
      href: "/admin/members", visible: has("users.read_all") || has("users.read_pending"),
    },
    {
      key: "roles", icon: "key-outline", title: t("manage.roles", lang), desc: t("manage.rolesDesc", lang),
      href: "/admin/roles", visible: has("roles.manage"),
    },
  ];
  const account: Eintrag[] = [
    {
      key: "settings", icon: "settings-outline", title: t("tabs.settings", lang), desc: t("manage.settingsDesc", lang),
      href: "/settings", visible: true,
    },
  ];
  const schule: Eintrag[] = [
    {
      key: "export", icon: "archive-outline", title: t("manage.export", lang), desc: t("manage.exportDesc", lang),
      href: "/admin/exports", visible: berichteVerwalten,
    },
    {
      key: "crypto", icon: "lock-closed-outline", title: t("manage.crypto", lang), desc: t("manage.cryptoDesc", lang),
      href: "/admin/crypto", visible: berichteVerwalten,
    },
    {
      key: "reports", icon: "document-text-outline", title: t("adminV2.school.reportSettings", lang), desc: t("adminV2.school.vitalsTitle", lang),
      href: "/admin/report-settings", visible: has("settings.manage") || has("reports.read_all"),
    },
    {
      key: "privacy", icon: "shield-checkmark-outline", title: t("manage.privacy", lang), desc: t("manage.privacyDesc", lang),
      href: "/privacy-request", visible: has("privacy.manage"),
    },
  ];
  const statistik: Eintrag[] = [
    {
      key: "statistics", icon: "bar-chart-outline", title: t("manage.statistics", lang), desc: t("manage.statisticsDesc", lang),
      href: "/admin/sani-activity", visible: has("activity.view"),
    },
  ];
  const leer = [...team, ...schule, ...statistik].every((e) => !e.visible);
  const grid = width >= 1600 && [team, account, schule, statistik].filter((group) => group.some((entry) => entry.visible)).length > 1;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={{ ...contentPadding, paddingTop: grid ? 24 : contentPadding.paddingTop, flexGrow: 1, justifyContent: "flex-start", gap: 20, width: "100%", maxWidth: grid ? 1120 : 760, alignSelf: "center" }} contentInsetAdjustmentBehavior="automatic">
        <TabScreenHeader title={t("tabs.manage", lang)} theme={theme} lang={lang} dunkel={dunkel} />
        {Platform.OS !== "web" && (
          <View accessible accessibilityRole="header" accessibilityLabel={t("tabs.manage", lang)}>
            <Text accessible={false} style={[styles.pageTitle, { color: theme.text }]}>
              {t("tabs.manage", lang)}
            </Text>
          </View>
        )}
        <View style={grid ? styles.groupsGrid : styles.groupsStack}>
          <Gruppe title={t("tabs.settings", lang)} eintraege={account} theme={theme} grid={grid} />
          <Gruppe title={t("manage.team", lang)} eintraege={team} theme={theme} grid={grid} />
          <Gruppe title={t("manage.school", lang)} eintraege={schule} theme={theme} grid={grid} />
          <Gruppe title={t("manage.statistics", lang)} eintraege={statistik} theme={theme} grid={grid} />
        </View>
        {leer && <Text style={[styles.empty, { color: theme.textSecondary }]}>{t("manage.empty", lang)}</Text>}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  group: { gap: 8 },
  groupsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 16 },
  groupsStack: { gap: 20 },
  groupGridItem: { width: "48%", minWidth: 280, flexGrow: 1 },
  pageTitle: { fontSize: 28, lineHeight: 36, fontFamily: "Inter_700Bold" },
  groupTitle: { fontSize: 12, fontFamily: "Inter_600SemiBold", textTransform: "uppercase", letterSpacing: 0.8, marginLeft: 4 },
  card: { borderRadius: 16, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, paddingHorizontal: 16, minHeight: 56 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  rowDesc: { fontSize: 13, fontFamily: "Inter_400Regular" },
  empty: { textAlign: "center", marginTop: 40, fontSize: 15 },
});
