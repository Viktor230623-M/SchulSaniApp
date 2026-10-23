import { Platform } from "react-native";

import { getTheme } from "@/constants/theme";
import { useAppStore } from "@/store/useAppStore";

/** Keep native titles and actions on one row over the app's themed surface. */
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
    headerShadowVisible: false,
    headerTransparent: false,
    headerStyle: { backgroundColor: theme.background },
    headerTintColor: theme.text,
    headerTitleStyle: {
      color: theme.text,
      ...(Platform.OS === "ios" && { fontFamily: "Inter_700Bold", fontSize: 24 }),
    },
    headerRightContainerStyle: { paddingRight: 8 },
  };
}
