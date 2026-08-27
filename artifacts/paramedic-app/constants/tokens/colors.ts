import { Platform, PlatformColor, type ColorValue } from "react-native";

import type { ThemeColors } from "@/constants/theme";

/**
 * Semantische Farbrollen.
 *
 * Auf iOS kommen sie aus dem System (PlatformColor). Das System kippt sie
 * selbst zwischen Hell und Dunkel, hebt sie bei "Kontrast erhoehen" an und
 * trifft dabei genau die Toene, die Apples eigene Apps benutzen. Eine
 * handgepflegte Hex-Liste mit Dunkel-Zuordnung kann das nicht.
 *
 * Auf Android und im Web gibt es diese Rollen nicht; dort tragen die Werte des
 * gewaehlten Themas.
 *
 * ── Warum das eine zusaetzliche Schicht ist und kein Ersatz fuer ThemeColors ──
 *
 * Die App hat acht vom Benutzer waehlbare Themen (light, dark, red, teal,
 * crimson, midnight, sunset, amethyst). PlatformColor kennt nur Hell und
 * Dunkel — sechs dieser Themen lassen sich damit gar nicht ausdruecken.
 *
 * Dazu kommt: ThemeColors ist ueberall als `string` typisiert, und der Code
 * rechnet damit. `withAlpha()` zerlegt den Hex-Wert, und an Stellen wie
 * news.tsx wird `theme.tint + "44"` zusammengeklebt. PlatformColor liefert ein
 * undurchsichtiges Objekt, kein `string`: beides braeche still, ohne dass der
 * Compiler es meldet.
 *
 * Deshalb bleibt ThemeColors, wie es ist, und diese Datei kommt daneben. Wer
 * eine Flaeche in Hell/Dunkel systemtreu haben will, nimmt sie hier — wer
 * gegen die Themenfarben zeichnet, bleibt bei ThemeColors.
 */

export interface SemanticColors {
  label: ColorValue;
  labelSecondary: ColorValue;
  labelTertiary: ColorValue;
  separator: ColorValue;
  background: ColorValue;
  backgroundSecondary: ColorValue;
  groupedBackground: ColorValue;
  groupedBackgroundSecondary: ColorValue;
}

/** True, wenn das System die Farbrollen selbst stellt. */
export const systemFarbenVerfuegbar = Platform.OS === "ios";

export function semantischeFarben(theme: ThemeColors): SemanticColors {
  if (!systemFarbenVerfuegbar) {
    return {
      label: theme.text,
      labelSecondary: theme.textSecondary,
      labelTertiary: theme.textTertiary,
      separator: theme.cardBorder,
      background: theme.background,
      backgroundSecondary: theme.backgroundSecondary,
      groupedBackground: theme.background,
      groupedBackgroundSecondary: theme.card,
    };
  }
  return {
    label: PlatformColor("label"),
    labelSecondary: PlatformColor("secondaryLabel"),
    labelTertiary: PlatformColor("tertiaryLabel"),
    separator: PlatformColor("separator"),
    background: PlatformColor("systemBackground"),
    backgroundSecondary: PlatformColor("secondarySystemBackground"),
    groupedBackground: PlatformColor("systemGroupedBackground"),
    groupedBackgroundSecondary: PlatformColor("secondarySystemGroupedBackground"),
  };
}

/**
 * Ein Trennstrich, wie ihn eine gruppierte Liste zieht: haarfein und erst dort
 * beginnend, wo der Text beginnt — nicht ueber die ganze Breite. Der volle
 * Strich ist eines der verlaesslichsten Zeichen dafuer, dass eine Liste
 * nachgebaut und nicht vom System ist.
 */
export const TRENNER_EINZUG = 16;
