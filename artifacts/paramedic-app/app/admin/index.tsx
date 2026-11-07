import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { Redirect, router, Stack, type Href } from "expo-router";
import React from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { useTabListPadding } from "@/hooks/useScreenInsets";
import { TabScreenHeader } from "@/components/TabScreenHeader";
import { HeaderIconButton } from "@/components/HeaderIconButton";
import { appleCardStyle } from "@/components/AppleSurface";
import { t } from "@/constants/i18n";
import { getTheme, istDunklesThema, type ThemeColors } from "@/constants/theme";
import { useNativeTabHeaderOptions } from "@/components/nativeTabHeader";
import { canSeeManagement } from "@workspace/domain";
import { HOME_ROUTE } from "@/constants/routes";
import { has, useAppStore } from "@/store/useAppStore";

interface Eintrag {
  key: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  title: string;
  desc: string;
  href: Href;
  visible: boolean;
}

function Gruppe({ title, eintraege, theme }: { title: string; eintraege: Eintrag[]; theme: ThemeColors }) {
  const sichtbar = eintraege.filter((e) => e.visible);
  if (sichtbar.length === 0) return null;
  return (
    <View style={styles.group}>
      <Text style={[styles.groupTitle, { color: theme.textTertiary }]}>{title}</Text>
      <View style={[styles.card, appleCardStyle(theme)]}>
        {sichtbar.map((e, i) => (
          <Pressable
            key={e.key}
            testID={`manage-${e.key}`}
            accessibilityRole="button"
            onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); router.push(e.href); }}
            style={({ pressed }) => [
              styles.row,
              i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.cardBorder },
              pressed && { opacity: 0.7 },
            ]}
          >
            <Ionicons name={e.icon} size={22} color={theme.tint} />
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
  const permissions = useAppStore((s) => s.user?.permissions);
  const isOwner = useAppStore((s) => s.user?.isOwner === true);
  const theme = getTheme(themeKey);
  const dunkel = istDunklesThema(theme.background);
  const contentPadding = useTabListPadding();
  const nativeHeaderOptions = useNativeTabHeaderOptions(t("tabs.manage", lang));
  const berichteVerwalten = has("reports.read_all") && has("reports.see_patient_info");

  if (!canSeeManagement(permissions ?? [])) return <Redirect href={HOME_ROUTE} />;

  const team: Eintrag[] = [
    {
      key: "accounts", icon: "people-circle-outline", title: t("manage.accountGroups", lang), desc: t("manage.accountGroupsDesc", lang),
      href: "/admin/account-groups" as Href, visible: isOwner,
    },
    {
      key: "members", icon: "people-outline", title: t("manage.members", lang), desc: t("manage.membersDesc", lang),
      href: "/admin/members", visible: has("users.read_all") || has("users.read_pending"),
    },
    {
      key: "roles", icon: "key-outline", title: t("manage.roles", lang), desc: t("manage.rolesDesc", lang),
      href: "/admin/roles", visible: has("roles.manage"),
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

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Stack.Screen
        options={{
          ...nativeHeaderOptions,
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
      <ScrollView contentContainerStyle={{ ...contentPadding, gap: 20 }} contentInsetAdjustmentBehavior="automatic" showsVerticalScrollIndicator={false}>
        <TabScreenHeader
          title={t("tabs.manage", lang)}
          theme={theme}
          lang={lang}
          dunkel={dunkel}
          actions={Platform.OS === "web" ? (
            <HeaderIconButton
              onPress={() => router.replace(HOME_ROUTE)}
              accessibilityLabel={t("common.back", lang)}
              icon="arrow-back"
            />
          ) : undefined}
        />
        <Gruppe title={t("manage.team", lang)} eintraege={team} theme={theme} />
        <Gruppe title={t("manage.school", lang)} eintraege={schule} theme={theme} />
        <Gruppe title={t("manage.statistics", lang)} eintraege={statistik} theme={theme} />
        {leer && <Text style={[styles.empty, { color: theme.textSecondary }]}>{t("manage.empty", lang)}</Text>}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  group: { gap: 8 },
  groupTitle: { fontSize: 12, fontFamily: "Inter_600SemiBold", textTransform: "uppercase", letterSpacing: 0.8, marginLeft: 4 },
  card: { borderRadius: 16, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, paddingHorizontal: 16, minHeight: 56 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  rowDesc: { fontSize: 13, fontFamily: "Inter_400Regular" },
  empty: { textAlign: "center", marginTop: 40, fontSize: 15 },
});
