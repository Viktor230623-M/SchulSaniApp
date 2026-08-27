import { router } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { GlassSurface } from "@/components/GlassSurface";
import { AppIcon } from "@/components/AppIcon";
import { t } from "@/constants/i18n";
import type { AppLanguage } from "@/models";
import type { ThemeColors } from "@/constants/theme";

interface Props {
  title: string;
  /** Zweite Zeile unter dem Titel, z. B. "3 ungelesen". */
  subtitle?: React.ReactNode;
  /** Bildschirmeigene Knoepfe, links vom Zahnrad. */
  actions?: React.ReactNode;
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
export function ScreenHeader({ title, subtitle, actions, theme, lang, dunkel }: Props) {
  return (
    <View style={styles.row}>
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
            <AppIcon weight="bold" sf="gearshape" ion="settings-outline" size={20} color={theme.textSecondary} />
          </GlassSurface>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 12 },
  titleBlock: { flexShrink: 1, minWidth: 0 },
  title: { fontSize: 28, fontWeight: "700" },
  actions: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});
