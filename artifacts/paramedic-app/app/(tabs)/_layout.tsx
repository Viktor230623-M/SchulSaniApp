import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider,
} from "@react-navigation/native";
import { Tabs } from "expo-router";
import { Icon, Label, NativeTabs } from "expo-router/unstable-native-tabs";
import React from "react";
import { DynamicColorIOS, Platform } from "react-native";

import { GlasTabLeiste } from "@/components/GlasTabLeiste";
import { AppIcon } from "@/components/AppIcon";
import { t } from "@/constants/i18n";
import { getTheme, istDunklesThema } from "@/constants/theme";
import { useAppStore } from "@/store/useAppStore";

export default function TabLayout() {
  const lang = useAppStore((s) => s.language);
  const themeKey = useAppStore((s) => s.theme);
  const theme = getTheme(themeKey);
  const dunkel = istDunklesThema(theme.background);

  // Web: Die nativen Bottom-Tabs gibt es nur auf iOS/Android — im Web rendert
  // das System keine Leiste (leeres View), und ohne Leiste gaebe es keine
  // Navigation. Deshalb bleibt das Web bei der eigenen schwebenden
  // GlasTabLeiste. Das ist kein Liquid-Glass-Nachbau, sondern die einzige
  // Tab-Leiste, die eine Web-App ueberhaupt haben kann.
  if (Platform.OS === "web") {
    return (
      <Tabs
        tabBar={(props) => (
          <GlasTabLeiste
            state={props.state}
            descriptors={props.descriptors}
            navigation={props.navigation}
            theme={theme}
          />
        )}
        screenOptions={{
          // Kein globaler Header: jeder Bildschirm haelt oben mit useTopPad()
          // und unten mit `insets.bottom + LEISTE_PLATZ` selbst Abstand.
          headerShown: false,
          sceneStyle: { backgroundColor: theme.background },
        }}
      >
        <Tabs.Screen
          name="news"
          options={{
            title: t("tabs.news", lang),
            tabBarLabel: t("tabs.newsShort", lang),
            tabBarIcon: ({ color }) => (
              <AppIcon
                sf="newspaper"
                ion="newspaper-outline"
                size={22}
                color={color}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="chat"
          options={{
            title: t("tabs.chat", lang),
            tabBarLabel: t("tabs.chatShort", lang),
            tabBarIcon: ({ color }) => (
              <AppIcon
                sf="bubble.left.and.bubble.right"
                ion="chatbubbles-outline"
                size={22}
                color={color}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="loa"
          options={{
            title: t("tabs.loa", lang),
            tabBarLabel: t("tabs.loaShort", lang),
            tabBarIcon: ({ color }) => (
              <AppIcon
                sf="calendar"
                ion="calendar-outline"
                size={22}
                color={color}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="duty"
          options={{
            title: t("tabs.duty", lang),
            tabBarLabel: t("tabs.dutyShort", lang),
            tabBarIcon: ({ color }) => (
              <AppIcon
                sf="cross.case.fill"
                ion="medkit-outline"
                size={22}
                color={color}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="missions"
          options={{
            title: t("tabs.missions", lang),
            tabBarLabel: t("tabs.missionsShort", lang),
            tabBarIcon: ({ color }) => (
              <AppIcon sf="bolt" ion="flash-outline" size={22} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="notifications"
          options={{
            title: t("tabs.notifications", lang),
            tabBarLabel: t("tabs.notificationsShort", lang),
            tabBarIcon: ({ color }) => (
              <AppIcon
                sf="bell"
                ion="notifications-outline"
                size={22}
                color={color}
              />
            ),
          }}
        />
      </Tabs>
    );
  }

  // iOS/Android: echte native Tab-Leiste. Auf iOS 26 zeichnet das System die
  // Liquid-Glass-Leiste aus dem Inhalt dahinter; backgroundColor, blurEffect
  // und Schatten haben dort keine Wirkung und bleiben deshalb weg. Das Glas
  // kippt mit dem System-Schema, ohne dass JS davon erfaehrt — die Farben
  // muessen deshalb dynamisch sein (DynamicColorIOS auf iOS, fester Wert auf
  // Android, wo es kein automatisches Kippen gibt).
  const labelFarbe =
    Platform.OS === "ios"
      ? DynamicColorIOS({ dark: "#F9FAFB", light: "#111827" })
      : dunkel
        ? "#F9FAFB"
        : "#111827";

  return (
    <ThemeProvider value={dunkel ? DarkTheme : DefaultTheme}>
      <NativeTabs
        // Die Leiste bleibt immer aufgeklappt. Das Minimieren beim Scrollen
        // (iOS 26) beobachtet die Scroll-Views nativ und hat beim Ziehen an
        // den Tabs Abstuerze verursacht; "never" schaltet das ab. Android
        // ignoriert die Option.
        minimizeBehavior="never"
        tintColor={theme.tabBarActive}
        labelStyle={{ color: labelFarbe }}
      >
        <NativeTabs.Trigger name="news">
          <Label>{t("tabs.newsShort", lang)}</Label>
          <Icon
            sf={{ default: "newspaper", selected: "newspaper.fill" }}
            drawable="tab_news"
          />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="chat">
          <Label>{t("tabs.chatShort", lang)}</Label>
          <Icon
            sf={{
              default: "bubble.left.and.bubble.right",
              selected: "bubble.left.and.bubble.right.fill",
            }}
          />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="loa">
          <Label>{t("tabs.loaShort", lang)}</Label>
          <Icon sf="calendar.badge.clock" drawable="tab_loa" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="duty">
          <Label>{t("tabs.dutyShort", lang)}</Label>
          <Icon
            sf={{ default: "cross.circle", selected: "cross.circle.fill" }}
            drawable="tab_duty"
          />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="missions">
          <Label>{t("tabs.missionsShort", lang)}</Label>
          <Icon
            sf={{ default: "bolt", selected: "bolt.fill" }}
            drawable="tab_missions"
          />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="notifications">
          <Label>{t("tabs.notificationsShort", lang)}</Label>
          <Icon
            sf={{ default: "bell", selected: "bell.fill" }}
            drawable="tab_notifications"
          />
        </NativeTabs.Trigger>
      </NativeTabs>
    </ThemeProvider>
  );
}
