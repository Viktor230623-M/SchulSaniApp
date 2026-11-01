import { router } from "expo-router";
import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { HeaderIconButton } from "@/components/HeaderIconButton";
import { t } from "@/constants/i18n";
import type { AppLanguage } from "@/models";
import type { ThemeColors } from "@/constants/theme";

export interface ScreenHeaderProps {
  title: string;
  /** Zweite Zeile unter dem Titel, z. B. "3 ungelesen". */
  subtitle?: React.ReactNode;
  /** Bildschirmeigene Knoepfe, links vom Zahnrad. */
  actions?: React.ReactNode;
  /** Unterseiten eines Tabs (z. B. Abwesenheiten unter Dienst) zeigen einen Zurueck-Pfeil. */
  onBack?: () => void;
  theme: ThemeColors;
  lang: AppLanguage;
  dunkel: boolean;
}

/**
 * Kopfzeile der Tab-Bildschirme.
 *
 * Traegt das Zahnrad in jedem Tab: die Einstellungen hingen vorher allein am
 * News-Tab, wer auf "Dienst" stand, musste erst zurueck wechseln.
 *
 * Bei grossen Schriftstufen darf die Aktionsgruppe in eine weitere Zeile
 * umbrechen, damit Titel und beschriftete Knoepfe genug Platz behalten.
 */
export function ScreenHeader({ title, subtitle, actions, onBack, theme, lang }: ScreenHeaderProps) {
  return (
    <View style={styles.row}>
      {onBack && (
        <HeaderIconButton
          icon="chevron-back"
          onPress={onBack}
          accessibilityLabel={t("common.back", lang)}
        />
      )}
      <View style={styles.titleBlock}>
        <View accessible accessibilityRole="header" accessibilityLabel={title}>
          <Text accessible={false} style={[styles.title, { color: theme.text }]} numberOfLines={1} ellipsizeMode="tail">
            {title}
          </Text>
        </View>
        {subtitle}
      </View>
      <View style={styles.actions}>
        {actions}
        <HeaderIconButton
          icon="settings-outline"
          testID="header-settings"
          onPress={() => router.push("/settings")}
          accessibilityLabel={t("tabs.settings", lang)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  titleBlock: { flexShrink: 1, flexGrow: 1, minWidth: 0 },
  title: { fontSize: 28, fontFamily: "Inter_700Bold" },
  actions: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap", maxWidth: "100%", flexShrink: 1 },
});
