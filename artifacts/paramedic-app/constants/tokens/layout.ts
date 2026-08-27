/**
 * Abstaende und Radien.
 *
 * Im Code stehen rund 700 Zahlen fuer padding/margin/gap, 285 davon neben dem
 * 4er-Raster, dazu 20 verschiedene Eckradien (darunter 13, 9, 5, 3, 17, 26,
 * 44). Die Bildschirme ziehen noch nicht von hier — das Umstellen verschiebt
 * Layout und braucht einen Simulator.
 */

export const SPACE = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const SCREEN_MARGIN = 16;

/** Kleinste Flaeche, die ein Finger sicher trifft. */
export const TAP_TARGET = 44;

/** Hoehe des Kopfbereichs ueber den Tab-Listen: grosser Titel + Aktionen. */
export const NAV_BAR_HEIGHT = 56;

export const RADIUS = {
  sm: 6,
  md: 10,
  lg: 14,
  xl: 20,
  pill: 999,
} as const;

/**
 * Radius eines Kindes, das mit `abstand` im Elternteil sitzt. Zwei gleiche
 * Radien ineinander laufen an den Ecken auseinander; um den Abstand verkleinert
 * sind beide Boegen konzentrisch.
 */
export function innererRadius(aussen: number, abstand: number): number {
  return Math.max(0, aussen - abstand);
}
