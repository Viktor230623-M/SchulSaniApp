import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LEISTE_PLATZ } from "@/components/GlasTabLeiste";
import { NAV_BAR_HEIGHT, SPACE } from "@/constants/tokens";

/**
 * Abstaende zu den Bildschirmraendern.
 *
 * Im Browser mit Adressleiste meldet react-native-safe-area-context oben 0,
 * weil der sichtbare Bereich schon unterhalb der Systemleisten beginnt; dort
 * traegt ein fester Wert den Abstand. Auf dem Startbildschirm laeuft die App
 * ohne Browserleiste, und der Bereich unter der Statusleiste gehoert zur Seite
 * — dann liefert der Inset einen echten Wert, der zu verwenden ist.
 *
 * Links und rechts sind im Hochformat 0 und werden erst im Querformat auf
 * Geraeten mit Notch relevant. Ohne sie laeuft der Inhalt dort unter die
 * abgerundete Ecke.
 */
const WEB_BROWSER_FALLBACK = 67;

/** Seitlicher Grundabstand aller Listen und Kopfzeilen. */
export const SEITENRAND = 16;

export interface ScreenInsets {
  top: number;
  left: number;
  right: number;
  bottom: number;
}

export function useScreenInsets(): ScreenInsets {
  const insets = useSafeAreaInsets();
  const top = Platform.OS !== "web" ? insets.top : insets.top > 0 ? insets.top : WEB_BROWSER_FALLBACK;
  return { top, left: insets.left, right: insets.right, bottom: insets.bottom };
}

/**
 * Das contentContainerStyle-Padding, das alle Tab-Listen teilen. Oben setzt es
 * die Inhalte unter die feste Kopfzeile (ScreenHeader haengt ueber der Liste),
 * damit Inhalt unter dem Glas durchscrollt; die Listen sind deshalb auf
 * `contentInsetAdjustmentBehavior="never"` gestellt, damit das System oben
 * nichts zusaetzlich einrueckt.
 */
export function useListPadding(): {
  paddingTop: number;
  paddingBottom: number;
  paddingLeft: number;
  paddingRight: number;
} {
  const { top, left, right, bottom } = useScreenInsets();
  return {
    paddingTop: top + NAV_BAR_HEIGHT + SPACE.md,
    paddingBottom: bottom + LEISTE_PLATZ,
    paddingLeft: SEITENRAND + left,
    paddingRight: SEITENRAND + right,
  };
}
