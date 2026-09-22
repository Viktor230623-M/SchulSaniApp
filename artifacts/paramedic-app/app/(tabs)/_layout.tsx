import { DarkTheme, DefaultTheme, ThemeProvider } from "@react-navigation/native";
import { Tabs } from "expo-router";
import { Icon, Label, NativeTabs } from "expo-router/unstable-native-tabs";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import React from "react";
import { DynamicColorIOS, Platform } from "react-native";

import { GlasTabLeiste } from "@/components/GlasTabLeiste";
import { t } from "@/constants/i18n";
import { getTheme, istDunklesThema } from "@/constants/theme";
import { useAppStore } from "@/store/useAppStore";

export default function TabLayout() {
  const isIOS = Platform.OS === "ios";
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
            tabBarIcon: ({ color }) => <Ionicons name="newspaper-outline" size={22} color={color} />,
          }}
        />
        <Tabs.Screen
          name="loa"
          options={{
            title: t("tabs.loa", lang),
            tabBarLabel: t("tabs.loaShort", lang),
            tabBarIcon: ({ color }) => <Ionicons name="calendar-outline" size={22} color={color} />,
          }}
        />
        <Tabs.Screen
          name="duty"
          options={{
            title: t("tabs.duty", lang),
            tabBarLabel: t("tabs.dutyShort", lang),
            tabBarIcon: ({ color }) => (
              <MaterialCommunityIcons name="medical-bag" size={22} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="missions"
          options={{
            title: t("tabs.missions", lang),
            tabBarLabel: t("tabs.missionsShort", lang),
            tabBarIcon: ({ color }) => <Ionicons name="flash-outline" size={22} color={color} />,
          }}
        />
        <Tabs.Screen
          name="notifications"
          options={{
            title: t("tabs.notifications", lang),
            tabBarLabel: t("tabs.notificationsShort", lang),
            tabBarIcon: ({ color }) => (
              <Ionicons name="notifications-outline" size={22} color={color} />
            ),
          }}
        />
      </Tabs>
    );
  }

  // Jeder Tab ist ein eigener Ordner mit _layout.tsx (Stack) + index.tsx statt
  // einer flachen Datei: der Routenname bleibt "news"/"loa"/... (der Ordner
  // wirkt wie die Datei), aber der Stack liefert den System-Header mit
  // headerLargeTitle, der auf dem iPad den Titel traegt statt der Inhalt.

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
        // Minimiert die Leiste beim RunterScrollen (iOS 26) — sie kommt beim
        // Hochscrollen oder Tab-Wechsel zurueck. Android ignoriert die Option.
        minimizeBehavior="onScrollDown"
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
          <Icon sf={{ default: "bolt", selected: "bolt.fill" }} drawable="tab_missions" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="notifications">
          <Label>{t("tabs.notificationsShort", lang)}</Label>
          <Icon sf={{ default: "bell", selected: "bell.fill" }} drawable="tab_notifications" />
        </NativeTabs.Trigger>
      </NativeTabs>
    </ThemeProvider>
  );
}
