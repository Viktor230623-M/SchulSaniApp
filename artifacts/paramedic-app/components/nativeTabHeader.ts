import { Platform } from "react-native";

import { getTheme, istDunklesThema } from "@/constants/theme";
import { useAppStore } from "@/store/useAppStore";

/**
 * Kopfzeilen-Optionen fuer die Stacks unter den Tabs. Web bekommt keinen
 * System-Header (die eigene ScreenHeader-Zeile bleibt dort); iOS/Android
 * bekommen den Large-Title-Header. Blur und Schrift folgen beide dem im
 * Store gewaehlten Thema -- nicht dem Systemschema wie die NativeTabs-Leiste,
 * denn deren Glas zeichnet das System selbst, den Header-Blur waehlen wir hier.
 * Ein Mix (Blur nach Thema, Schrift nach System) ergaebe helle Schrift auf
 * hellem Glas, sobald App- und Systemschema auseinanderlaufen.
 */
// Kein direkter Typ-Import von @react-navigation/native-stack: das Paket
// haengt nur transitiv unter expo-router und ist nicht selbst installiert.
// Die Ruecksicht des Objekts wird an Stack.Screen options={} strukturell
// geprueft, ein Rueckgabetyp hier ist dafuer nicht noetig.
export function useNativeTabHeaderOptions(title: string) {
  const themeKey = useAppStore((s) => s.theme);
  const theme = getTheme(themeKey);
  const dunkel = istDunklesThema(theme.background);

  if (Platform.OS === "web") {
    return { headerShown: false };
  }

  return {
    headerShown: true,
    title,
    headerLargeTitle: true,
    headerLargeTitleShadowVisible: false,
    headerTransparent: Platform.OS === "ios",
    headerBlurEffect: Platform.OS === "ios" ? (dunkel ? ("systemMaterialDark" as const) : ("systemMaterialLight" as const)) : undefined,
    headerStyle: Platform.OS === "android" ? { backgroundColor: theme.background } : undefined,
    headerTintColor: theme.text,
    headerTitleStyle: { color: theme.text },
    headerLargeTitleStyle: { color: theme.text },
  };
}
