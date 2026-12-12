import { DarkTheme, DefaultTheme, ThemeProvider } from "@react-navigation/native";
import { Tabs } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import React from "react";
import { DynamicColorIOS, Platform } from "react-native";

import { visibleTabs, type TabKey } from "@workspace/domain";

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
  const permissions = useAppStore((s) => s.user?.permissions);
  // Sichtbarkeit nach Rechten; der Server prueft jede Aktion selbst. Abwesenheiten
  // und Meldungen sind Unterseiten von Dienst und Neuigkeiten, keine Tabs.
  const visible = new Set<TabKey>(visibleTabs(permissions ?? []));
  const webHref = (tab: TabKey) => (visible.has(tab) ? {} : { href: null });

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
            emitter={props.emitter}
            navigateToTab={props.navigateToTab}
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
          name="missions"
          options={{
            ...webHref("missions"),
            title: t("tabs.missions", lang),
            tabBarLabel: t("tabs.missionsShort", lang),
            tabBarIcon: ({ color }) => <Ionicons name="flash-outline" size={22} color={typeof color === "number" ? theme.tabBarInactive : color ?? undefined} />,
          }}
        />
        <Tabs.Screen
          name="reports"
          options={{
            ...webHref("reports"),
            title: t("tabs.reports", lang),
            tabBarLabel: t("tabs.reportsShort", lang),
            tabBarIcon: ({ color }) => <Ionicons name="document-text-outline" size={22} color={typeof color === "number" ? theme.tabBarInactive : color ?? undefined} />,
          }}
        />
        <Tabs.Screen
          name="duty"
          options={{
            ...webHref("duty"),
            title: t("tabs.duty", lang),
            tabBarLabel: t("tabs.dutyShort", lang),
            tabBarIcon: ({ color }) => (
              <MaterialCommunityIcons name="medical-bag" size={22} color={typeof color === "number" ? theme.tabBarInactive : color ?? undefined} />
            ),
          }}
        />
        <Tabs.Screen
          name="news"
          options={{
            ...webHref("news"),
            title: t("tabs.news", lang),
            tabBarLabel: t("tabs.newsShort", lang),
            tabBarIcon: ({ color }) => <Ionicons name="newspaper-outline" size={22} color={typeof color === "number" ? theme.tabBarInactive : color ?? undefined} />,
          }}
        />
        <Tabs.Screen
          name="chat"
          options={{
            ...webHref("chat"),
            title: t("tabs.chat", lang),
            tabBarLabel: t("tabs.chatShort", lang),
            tabBarIcon: ({ color }) => <Ionicons name="chatbubbles-outline" size={22} color={typeof color === "number" ? theme.tabBarInactive : color ?? undefined} />,
          }}
        />
      </Tabs>
    );
  }

  // Jeder Tab ist ein eigener Ordner mit _layout.tsx (Stack) + index.tsx statt
  // einer flachen Datei: der Routenname bleibt "news"/"loa"/... (der Ordner
  // wirkt wie die Datei), aber der Stack liefert einen kompakten System-Header,
  // dessen Titel und Aktionen beim Scrollen an ihrem Platz bleiben.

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
        // Die Navigation bleibt auch beim Scrollen an derselben Stelle.
        minimizeBehavior="never"
        tintColor={theme.tabBarActive}
        labelStyle={{ color: labelFarbe ?? undefined }}
      >
        <NativeTabs.Trigger name="missions" hidden={!visible.has("missions")}>
          <NativeTabs.Trigger.Label>{t("tabs.missionsShort", lang)}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: "bolt", selected: "bolt.fill" }} drawable="tab_missions" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="reports" hidden={!visible.has("reports")}>
          <NativeTabs.Trigger.Label>{t("tabs.reportsShort", lang)}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: "doc.text", selected: "doc.text.fill" }} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="duty" hidden={!visible.has("duty")}>
          <NativeTabs.Trigger.Label>{t("tabs.dutyShort", lang)}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            sf={{ default: "cross.circle", selected: "cross.circle.fill" }}
            drawable="tab_duty"
          />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="news" hidden={!visible.has("news")}>
          <NativeTabs.Trigger.Label>{t("tabs.newsShort", lang)}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            sf={{ default: "newspaper", selected: "newspaper.fill" }}
            drawable="tab_news"
          />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="chat" hidden={!visible.has("chat")}>
          <NativeTabs.Trigger.Label>{t("tabs.chatShort", lang)}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: "bubble.left.and.bubble.right", selected: "bubble.left.and.bubble.right.fill" }} />
        </NativeTabs.Trigger>
      </NativeTabs>
    </ThemeProvider>
  );
}
