import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { GlassSurface } from "@/components/GlassSurface";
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
 * Der Titelblock schrumpft, die Knopfreihe nicht. Ohne dieses Paar schob ein
 * langer Titel — oder eine grosse Dynamic-Type-Stufe — die Knoepfe aus dem
 * Bildschirm, weil space-between in React Native nichts von sich aus staucht.
 */
export function ScreenHeader({ title, subtitle, actions, onBack, theme, lang, dunkel }: ScreenHeaderProps) {
  return (
    <View style={styles.row}>
      {onBack && (
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel={t("common.back", lang)}
          hitSlop={8}
          style={styles.back}
        >
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
      )}
      <View style={styles.titleBlock}>
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1} ellipsizeMode="tail">
          {title}
        </Text>
        {subtitle}
      </View>
      <View style={styles.actions}>
        {actions}
        <Pressable
          testID="header-settings"
          onPress={() => router.push("/settings")}
          accessibilityRole="button"
          accessibilityLabel={t("tabs.settings", lang)}
        >
          <GlassSurface variant="headerButton" theme={theme} dunkel={dunkel} style={styles.iconBtn}>
            <Ionicons name="settings-outline" size={20} color={theme.textSecondary} />
          </GlassSurface>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 12 },
  titleBlock: { flexShrink: 1, flexGrow: 1, minWidth: 0 },
  back: { paddingTop: 4, marginLeft: -6 },
  title: { fontSize: 28, fontFamily: "Inter_700Bold" },
  actions: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});
