import { Platform } from "react-native";

import { getTheme } from "@/constants/theme";
import { useAppStore } from "@/store/useAppStore";

/** Keep tab titles and actions in one fixed native header above the screen content. */
export function useNativeTabHeaderOptions(title: string, compact = false) {
  const themeKey = useAppStore((s) => s.theme);
  const theme = getTheme(themeKey);

  if (Platform.OS === "web") {
    return { headerShown: false };
  }

  return {
    headerShown: true,
    title,
    headerLargeTitle: false,
    headerShadowVisible: false,
    headerTransparent: false,
    headerStyle: { backgroundColor: theme.background },
    headerTintColor: theme.text,
    headerTitleStyle: {
      color: theme.text,
      ...(Platform.OS === "ios" && { fontFamily: "Inter_700Bold", fontSize: compact ? 19 : 24 }),
    },
    headerRightContainerStyle: { paddingRight: compact ? 4 : 8 },
  };
}
