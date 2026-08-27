import type { ViewStyle } from "react-native";

import type { ThemeColors } from "@/constants/theme";

/**
 * Die Flaeche, auf der ein Block Inhalt steht.
 *
 * Weder Rand noch Schatten: beides zusammen auf derselben Flaeche ist das
 * sicherste Zeichen dafuer, dass eine Karte aus dem Web stammt. Apples
 * gruppierte Listen setzen sich allein durch den Farbwert vom Hintergrund ab,
 * und die Themen halten diesen Abstand — im hellen Thema #FFFFFF auf #F7F7F9,
 * im dunklen #1B1B1F auf #111113.
 */
export function appleCardStyle(theme: ThemeColors): ViewStyle {
  return {
    backgroundColor: theme.card,
    borderRadius: 20,
  };
}
