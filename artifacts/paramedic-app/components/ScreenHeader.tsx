import { router } from "expo-router";
import React from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";

import { GlassSurface } from "@/components/GlassSurface";
import { AppIcon } from "@/components/AppIcon";
import { t } from "@/constants/i18n";
import { NAV_BAR_HEIGHT, TAP_TARGET, TYPE } from "@/constants/tokens";
import { SEITENRAND, useScreenInsets } from "@/hooks/useScreenInsets";
import type { KopfStil } from "@/hooks/useScrollKopf";
import type { AppLanguage } from "@/models";
import type { ThemeColors } from "@/constants/theme";
import { useAppStore } from "@/store/useAppStore";

interface Props {
  title: string;
  /** Bildschirmeigene Knoepfe, links vom Zahnrad. */
  actions?: React.ReactNode;
  /** Animierter Stil aus `useScrollKopf`: gleitet beim Scrollen aus dem Bild. */
  stil?: KopfStil;
  theme: ThemeColors;
  lang: AppLanguage;
  dunkel: boolean;
  /** Zusaetzlicher Zurueck-Pfeil links vom Titel (Inline-Details ohne Route). */
  onBack?: () => void;
  /** Glocken-Knopf links oben (Meldungen). Nur der Meldungen-Screen selbst blendet ihn aus. */
  showBell?: boolean;
}

/**
 * Kopfbereich der Tab-Bildschirme.
 *
 * Liegt als letztes Kind absolut ueber der Liste, ohne eigenen Balken: grosser
 * Titel und Aktions-Bubbles schweben ueber dem Inhalt. Beim Scrollen gleitet
 * der Kopf mit einem Fade nach oben aus dem Bild (useScrollKopf), sonst liefe
 * der Inhalt scharf durch Titel und Knoepfe.
 *
 * Das Zahnrad traegt jeder Tab: die Einstellungen hingen vorher allein am
 * News-Tab, wer auf „Dienst“ stand, musste erst zurueck wechseln.
 */

export function ScreenHeader({
  title,
  actions,
  stil,
  theme,
  lang,
  dunkel,
  onBack,
  showBell = true,
}: Props) {
  const { top } = useScreenInsets();
  const user = useAppStore((s) => s.user);
  const notifications = useAppStore((s) => s.notifications);
  const unread = Array.isArray(notifications)
    ? notifications.filter((n) => !n.isRead && n.userId === user?.id).length
    : 0;
  const aktionen = (
    <>
      {actions}
      <Pressable
        testID="header-settings"
        onPress={() => router.push("/settings")}
        accessibilityRole="button"
        accessibilityLabel={t("tabs.settings", lang)}
        hitSlop={8}
      >
        <View style={styles.iconBtn}>
          <AppIcon
            weight="bold"
            sf="gearshape"
            ion="settings-outline"
            size={20}
            color={theme.textSecondary}
          />
        </View>
      </Pressable>
    </>
  );

  return (
    <Animated.View
      style={[
        styles.kopf,
        { paddingTop: top + 6, height: top + NAV_BAR_HEIGHT + 6 },
        stil,
      ]}
    >
      <View style={styles.row}>
        {onBack && (
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={8}
            style={styles.backBtn}
          >
            <AppIcon
              weight="bold"
              sf="chevron.left"
              ion="chevron-back"
              size={22}
              color={theme.text}
            />
          </Pressable>
        )}
        {showBell && (
          <GlassSurface
            variant="headerButton"
            theme={theme}
            dunkel={dunkel}
            rand
            style={styles.bellBubble}
          >
            <Pressable
              testID="header-notifications"
              onPress={() => router.push("/notifications")}
              accessibilityRole="button"
              accessibilityLabel={t("tabs.notifications", lang)}
              hitSlop={8}
            >
              <View style={styles.iconBtn}>
                <AppIcon
                  weight="bold"
                  sf={unread > 0 ? "bell.badge" : "bell"}
                  ion="notifications"
                  size={20}
                  color={unread > 0 ? theme.tint : theme.textSecondary}
                />
                {unread > 0 && (
                  <View style={[styles.badge, { backgroundColor: theme.danger }]}>
                    <Text style={styles.badgeText}>
                      {unread > 9 ? "9+" : String(unread)}
                    </Text>
                  </View>
                )}
              </View>
            </Pressable>
          </GlassSurface>
        )}
        <Text
          style={[
            styles.title,
            { color: theme.text, flex: onBack ? 1 : undefined },
          ]}
          numberOfLines={1}
          ellipsizeMode="tail"
          accessibilityRole="header"
        >
          {title}
        </Text>
        <GlassSurface
          variant="barGroup"
          theme={theme}
          dunkel={dunkel}
          style={styles.group}
          rand
        >
          <View style={styles.actions}>{aktionen}</View>
        </GlassSurface>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  kopf: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  row: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: SEITENRAND,
    paddingBottom: 6,
  },
  title: {
    fontSize: TYPE.title1.fontSize,
    fontWeight: TYPE.title1.fontWeight,
    lineHeight: TYPE.title1.lineHeight,
  },
  backBtn: {
    width: TAP_TARGET,
    height: TAP_TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 0,
  },
  group: { paddingHorizontal: 8, paddingVertical: 6 },
  iconBtn: {
    width: TAP_TARGET,
    height: TAP_TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
  bellBubble: { marginRight: 2 },
  badge: {
    position: "absolute",
    top: 3,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
    // Rechts an der 44er-Flaeche, ueber dem Symbol.
    right: 2,
  },
  badgeText: { color: "#FFFFFF", fontSize: 10, fontWeight: "700" },
});
