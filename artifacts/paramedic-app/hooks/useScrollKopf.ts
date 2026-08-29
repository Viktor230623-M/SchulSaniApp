import { useRef } from "react";
import {
  Animated,
  Easing,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ViewStyle,
} from "react-native";

import { NAV_BAR_HEIGHT } from "@/constants/tokens";
import { useScreenInsets } from "@/hooks/useScreenInsets";

/** Stil des Kopfbereichs, den die Screens an ScreenHeader durchreichen. */
export type KopfStil = Animated.WithAnimatedObject<ViewStyle>;

/**
 * Kopfbereich beim Scrollen wegbewegen.
 *
 * Der Kopf (Titel + Aktionen) schwebt ueber der Liste; ohne Rueckzug liefe der
 * Inhalt scharf durch die Titel. Deshalb: beim Scrollen nach unten gleitet er
 * weich nach oben aus dem Bild, beim Scrollen nach oben springt er mit einem
 * kurzen Fade zurueck — ein laengerer Rueckweg klebte den Kopf kurz ueber dem
 * Inhalt, der unter ihm durchlaeuft. Am oberen Ende ist er immer da.
 */
export function useScrollKopf() {
  const { top } = useScreenInsets();
  const sichtbar = useRef(new Animated.Value(1)).current;
  const istSichtbar = useRef(true);
  const letzterY = useRef(0);

  const scrollHandler = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    let ziel = istSichtbar.current;
    if (y <= 0) {
      ziel = true;
    } else {
      const delta = y - letzterY.current;
      if (delta > 1) ziel = false;
      else if (delta < -1) ziel = true;
    }
    letzterY.current = y;
    if (ziel !== istSichtbar.current) {
      istSichtbar.current = ziel;
      if (ziel) {
        // Zurueckspringen statt zurueckgleiten: beim Hochscrollen klebt der
        // Kopf sonst kurz ueber dem Inhalt, der unter ihm durchlaeuft. Der
        // kurze Fade nimmt dem Sprung die Haerte.
        Animated.timing(sichtbar, {
          toValue: 1,
          duration: 90,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }).start();
      } else {
        Animated.timing(sichtbar, {
          toValue: 0,
          duration: 220,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }).start();
      }
    }
  };

  const kopfStil: KopfStil = {
    opacity: sichtbar.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }),
    transform: [
      {
        translateY: sichtbar.interpolate({
          inputRange: [0, 1],
          outputRange: [-(top + NAV_BAR_HEIGHT), 0],
        }),
      },
    ],
  };

  return { scrollHandler, kopfStil };
}
