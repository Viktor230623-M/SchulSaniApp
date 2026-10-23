import { Platform } from "react-native";

import { getTheme, istDunklesThema } from "@/constants/theme";
import { useAppStore } from "@/store/useAppStore";

/** Keep native header actions above the scrolling content with a transparent backdrop. */
export function useNativeTabHeaderOptions(title: string) {
  const themeKey = useAppStore((s) => s.theme);
  const theme = getTheme(themeKey);
  const dunkel = istDunklesThema(theme.background);

  if (Platform.OS === "web") {
    return { headerShown: false };
  }

  return {
    headerShown: true,
    // iOS renders the large, right aligned title inside the scrollable screen header.
    title: Platform.OS === "ios" ? "" : title,
    headerLargeTitle: false,
    headerShadowVisible: false,
    headerTransparent: Platform.OS === "ios",
    headerBlurEffect: Platform.OS === "ios" ? (dunkel ? ("systemMaterialDark" as const) : ("systemMaterialLight" as const)) : undefined,
    headerStyle: Platform.OS === "android" ? { backgroundColor: theme.background } : undefined,
    headerTintColor: theme.text,
    headerTitleStyle: { color: theme.text },
    headerRightContainerStyle: { paddingRight: 8 },
  };
}
