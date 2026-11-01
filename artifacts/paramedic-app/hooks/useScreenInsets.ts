import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LEISTE_PLATZ } from "@/components/GlasTabLeiste";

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

/** Native tab content starts below the floating tab row at every window size. */
const IOS_TAB_CONTENT_START = 96;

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
 * Das contentContainerStyle-Padding, das alle Tab-Listen teilen. Lag vorher
 * fuenfmal wortgleich im Code, jeweils mit hart gesetzten 16 zur Seite.
 */
export function useListPadding(): {
  paddingTop: number;
  paddingBottom: number;
  paddingLeft: number;
  paddingRight: number;
} {
  const { top, left, right, bottom } = useScreenInsets();
  const topPadding = Platform.OS === "ios"
    ? Math.max(top + 20, IOS_TAB_CONTENT_START)
    : top + 20;
  return {
    paddingTop: topPadding,
    paddingBottom: bottom + LEISTE_PLATZ,
    paddingLeft: SEITENRAND + left,
    paddingRight: SEITENRAND + right,
  };
}

/**
 * Padding der Tab-Listen unter dem System-Header. Auf iOS/Android setzt der
 * System-Header den oberen Abstand ueber den Navigator und die automatische
 * Inhaltsanpassung selbst; ein zusaetzliches paddingTop wuerde den Inhalt
 * doppelt nach unten schieben. Web behaelt den eigenen Kopf und damit den
 * vollen Abstand.
 */
export function useTabListPadding(): ReturnType<typeof useListPadding> {
  const listPadding = useListPadding();
  return Platform.OS === "web" ? listPadding : { ...listPadding, paddingTop: 0 };
}
