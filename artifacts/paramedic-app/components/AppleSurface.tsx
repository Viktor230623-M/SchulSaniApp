import type { ViewStyle } from "react-native";

import type { ThemeColors } from "@/constants/theme";

export function appleCardStyle(theme: ThemeColors): ViewStyle {
  return {
    backgroundColor: theme.card,
    borderColor: theme.cardBorder,
    borderWidth: 1,
    borderRadius: 16,
  };
}
