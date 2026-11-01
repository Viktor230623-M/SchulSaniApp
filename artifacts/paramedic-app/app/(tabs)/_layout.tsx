import { DarkTheme, DefaultTheme, ThemeProvider } from "@react-navigation/native";
import { Tabs } from "expo-router";
import { Icon, Label, NativeTabs } from "expo-router/unstable-native-tabs";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import React from "react";
import { Platform } from "react-native";

import { visibleTabs, type TabKey } from "@workspace/domain";

import { GlasTabLeiste } from "@/components/GlasTabLeiste";
import { t } from "@/constants/i18n";
import { getTheme, istDunklesThema } from "@/constants/theme";
import { useAppStore } from "@/store/useAppStore";

export default function TabLayout() {
  const lang = useAppStore((s) => s.language);
  const themeKey = useAppStore((s) => s.theme);
  const theme = getTheme(themeKey);
  const dunkel = istDunklesThema(theme.background);
  const aktiveTabFarbe = theme.tabBarActive;
  const aktiveTabBeschriftung = { color: aktiveTabFarbe };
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
          name="missions"
          options={{
            ...webHref("missions"),
            title: t("tabs.missions", lang),
            tabBarLabel: t("tabs.missionsShort", lang),
            tabBarIcon: ({ color }) => <Ionicons name="flash-outline" size={22} color={color} />,
          }}
        />
        <Tabs.Screen
          name="reports"
          options={{
            ...webHref("reports"),
            title: t("tabs.reports", lang),
            tabBarLabel: t("tabs.reportsShort", lang),
            tabBarIcon: ({ color }) => <Ionicons name="document-text-outline" size={22} color={color} />,
          }}
        />
        <Tabs.Screen
          name="duty"
          options={{
            ...webHref("duty"),
            title: t("tabs.duty", lang),
            tabBarLabel: t("tabs.dutyShort", lang),
            tabBarIcon: ({ color }) => (
              <MaterialCommunityIcons name="medical-bag" size={22} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="news"
          options={{
            ...webHref("news"),
            title: t("tabs.news", lang),
            tabBarLabel: t("tabs.newsShort", lang),
            tabBarIcon: ({ color }) => <Ionicons name="newspaper-outline" size={22} color={color} />,
          }}
        />
        <Tabs.Screen
          name="chat"
          options={{
            title: t("tabs.chat", lang),
            tabBarLabel: t("tabs.chatShort", lang),
            tabBarIcon: ({ color }) => <Ionicons name="chatbubbles-outline" size={22} color={color} />,
          }}
        />
        <Tabs.Screen
          name="manage"
          options={{
            ...webHref("manage"),
            title: t("tabs.manage", lang),
            tabBarLabel: t("tabs.manageShort", lang),
            tabBarIcon: ({ color }) => <Ionicons name="people-outline" size={22} color={color} />,
          }}
        />
      </Tabs>
    );
  }

  // Jeder Tab ist ein eigener Ordner mit _layout.tsx (Stack) + index.tsx statt
  // einer flachen Datei: der Routenname bleibt "news"/"loa"/... (der Ordner
  // wirkt wie die Datei), aber der Stack liefert einen kompakten System-Header,
  // dessen Titel und Aktionen beim Scrollen an ihrem Platz bleiben.

  // iOS 26 draws a system Liquid Glass tab bar whose surface follows system
  // appearance. Keep its active and inactive label colors aligned with the
  // app theme so a light app theme does not inherit pale system tint labels.

  return (
    <ThemeProvider value={dunkel ? DarkTheme : DefaultTheme}>
      <NativeTabs
        // Die Navigation bleibt auch beim Scrollen an derselben Stelle.
        minimizeBehavior="never"
        tintColor={aktiveTabFarbe}
        labelStyle={{
          default: { color: theme.tabBarInactive },
          selected: { color: aktiveTabFarbe },
        }}
      >
        <NativeTabs.Trigger name="missions" hidden={!visible.has("missions")}>
          <Label selectedStyle={aktiveTabBeschriftung}>{t("tabs.missionsShort", lang)}</Label>
          <Icon sf={{ default: "bolt", selected: "bolt.fill" }} drawable="tab_missions" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="reports" hidden={!visible.has("reports")}>
          <Label selectedStyle={aktiveTabBeschriftung}>{t("tabs.reportsShort", lang)}</Label>
          <Icon sf={{ default: "doc.text", selected: "doc.text.fill" }} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="duty" hidden={!visible.has("duty")}>
          <Label selectedStyle={aktiveTabBeschriftung}>{t("tabs.dutyShort", lang)}</Label>
          <Icon
            sf={{ default: "cross.circle", selected: "cross.circle.fill" }}
            drawable="tab_duty"
          />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="news" hidden={!visible.has("news")}>
          <Label selectedStyle={aktiveTabBeschriftung}>{t("tabs.newsShort", lang)}</Label>
          <Icon
            sf={{ default: "newspaper", selected: "newspaper.fill" }}
            drawable="tab_news"
          />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="chat" hidden={!visible.has("chat")}>
          <Label selectedStyle={aktiveTabBeschriftung}>{t("tabs.chatShort", lang)}</Label>
          <Icon sf={{ default: "bubble.left.and.bubble.right", selected: "bubble.left.and.bubble.right.fill" }} />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="manage" hidden={!visible.has("manage")}>
          <Label selectedStyle={aktiveTabBeschriftung}>{t("tabs.manageShort", lang)}</Label>
          <Icon sf={{ default: "person.2", selected: "person.2.fill" }} />
        </NativeTabs.Trigger>
      </NativeTabs>
    </ThemeProvider>
  );
}
