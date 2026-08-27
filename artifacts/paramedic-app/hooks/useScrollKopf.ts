import { type ViewStyle } from "react-native";
import {
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { NAV_BAR_HEIGHT } from "@/constants/tokens";
import { useScreenInsets } from "@/hooks/useScreenInsets";

/** Stil des Kopfbereichs, den die Screens an ScreenHeader durchreichen. */
export type KopfStil = ReturnType<typeof useAnimatedStyle<ViewStyle>>;

/**
 * Kopfbereich beim Scrollen wegbewegen.
 *
 * Der Kopf (Titel + Aktionen) schwebt ueber der Liste; ohne Rueckzug liefe der
 * Inhalt scharf durch die Titel. Deshalb: beim Scrollen nach unten gleitet er
 * mit einem Fade nach oben aus dem Bild, beim Scrollen nach oben kommt er
 * zurueck, und am oberen Ende ist er immer da.
 */
export function useScrollKopf() {
  const { top } = useScreenInsets();
  const letzterY = useSharedValue(0);
  const sichtbar = useSharedValue(true);

  const scrollHandler = useAnimatedScrollHandler((e) => {
    const y = e.contentOffset.y;
    if (y <= 0) {
      sichtbar.value = true;
    } else {
      const delta = y - letzterY.value;
      if (delta > 1) sichtbar.value = false;
      else if (delta < -1) sichtbar.value = true;
    }
    letzterY.value = y;
  });

  const kopfStil = useAnimatedStyle<ViewStyle>(() => ({
    opacity: withTiming(sichtbar.value ? 1 : 0, { duration: 180 }),
    transform: [{ translateY: withTiming(sichtbar.value ? 0 : -(top + NAV_BAR_HEIGHT), { duration: 180 }) }],
  }));

  return { scrollHandler, kopfStil };
}
