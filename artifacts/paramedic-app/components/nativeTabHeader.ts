import { DynamicColorIOS, Platform } from "react-native";

import { getTheme, istDunklesThema } from "@/constants/theme";
import { useAppStore } from "@/store/useAppStore";

/**
 * Kopfzeilen-Optionen fuer die Stacks unter den Tabs. Web bekommt keinen
 * System-Header (die eigene ScreenHeader-Zeile bleibt dort); iOS/Android
 * bekommen den Large-Title-Header, dessen Farbe wie bei der NativeTabs-Leiste
 * aus Theme-Store und Systemschema kommt (DynamicColorIOS auf iOS, fester
 * Wert auf Android, das kein automatisches Kippen kennt).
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

  const textColor =
    Platform.OS === "ios"
      ? DynamicColorIOS({ dark: "#F9FAFB", light: "#111827" })
      : dunkel
        ? "#F9FAFB"
        : "#111827";

  return {
    headerShown: true,
    title,
    headerLargeTitle: true,
    headerLargeTitleShadowVisible: false,
    headerTransparent: Platform.OS === "ios",
    headerBlurEffect: Platform.OS === "ios" ? (dunkel ? ("systemMaterialDark" as const) : ("systemMaterialLight" as const)) : undefined,
    headerStyle: Platform.OS === "android" ? { backgroundColor: theme.background } : undefined,
    // headerTintColor ist im Typ auf string beschraenkt, DynamicColorIOS
    // liefert aber ein OpaqueColorValue — die Bridge nimmt es trotzdem an,
    // faerbt Titel und Zurueck-Pfeil gleich mit.
    headerTintColor: textColor as unknown as string,
  };
}
