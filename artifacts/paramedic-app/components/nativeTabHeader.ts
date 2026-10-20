import { Platform } from "react-native";

import { getTheme } from "@/constants/theme";
import { useAppStore } from "@/store/useAppStore";

/**
 * Kopfzeilen-Optionen fuer die Stacks unter den Tabs. Web bekommt keinen
 * System-Header (die eigene ScreenHeader-Zeile bleibt dort); iOS/Android
 * bekommen einen kompakten System-Header ohne Titelkollaps beim Scrollen.
 * Die deckende Flaeche haelt Titel und Aktionen unabhaengig vom Listeninhalt
 * lesbar und folgt wie die Schrift dem im Store gewaehlten Thema.
 */
// Kein direkter Typ-Import von @react-navigation/native-stack: das Paket
// haengt nur transitiv unter expo-router und ist nicht selbst installiert.
// Die Ruecksicht des Objekts wird an Stack.Screen options={} strukturell
// geprueft, ein Rueckgabetyp hier ist dafuer nicht noetig.
export function useNativeTabHeaderOptions(title: string) {
  const themeKey = useAppStore((s) => s.theme);
  const theme = getTheme(themeKey);

  if (Platform.OS === "web") {
    return { headerShown: false };
  }

  return {
    headerShown: true,
    title,
    headerLargeTitle: false,
    headerTransparent: false,
    headerStyle: { backgroundColor: theme.background },
    headerTintColor: theme.text,
    headerTitleStyle: { color: theme.text },
  };
}
