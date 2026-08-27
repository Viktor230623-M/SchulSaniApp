import type { WithSpringConfig, WithTimingConfig } from "react-native-reanimated";
import { Easing } from "react-native-reanimated";

/**
 * Federn ueberall dort, wo ein Finger im Spiel ist: eine Feder laesst sich
 * mitten im Lauf umlenken, eine Zeitkurve nicht. Werte aus Apples "Designing
 * Fluid Interfaces" — Daempfung als Verhaeltnis, Response als Zeit bis zum
 * Ziel, nicht als Dauer.
 */

export const SPRING_STANDARD: WithSpringConfig = { dampingRatio: 1.0, duration: 400 };

/** Nur wenn die Geste selbst Schwung hatte: Wischen, Werfen, Loslassen. */
export const SPRING_SCHWUNG: WithSpringConfig = { dampingRatio: 0.8, duration: 400 };

export const SPRING_BLATT: WithSpringConfig = { dampingRatio: 0.8, duration: 300 };

export const DAUER = { schnell: 150, normal: 250, langsam: 350 } as const;

/** Zeitkurven nur fuer das, was kein Finger anfasst. Heraus schneller als hinein. */
export const TIMING_EIN: WithTimingConfig = {
  duration: DAUER.normal,
  easing: Easing.out(Easing.cubic),
};

export const TIMING_AUS: WithTimingConfig = {
  duration: DAUER.schnell,
  easing: Easing.in(Easing.cubic),
};
