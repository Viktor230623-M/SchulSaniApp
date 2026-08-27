/**
 * Gestaltungswerte der Glasflaechen.
 *
 * Radius, Blur und Tint stehen hier statt verstreut in den Bildschirmen —
 * vorher trug jede Stelle ihre eigenen Zahlen, und eine Korrektur war eine
 * Suchaktion.
 */
export type GlassVariant = "headerButton" | "chip" | "sheet" | "empty";

export interface GlassToken {
  radius: number;
  /** Blur-Staerke des expo-blur-Fallbacks auf aelterem iOS. */
  blur: number;
  /** Deckkraft der Tint-Schicht ueber dem Material. */
  tint: number;
  /** Heller Rand, der die Kante gegen den Hintergrund absetzt. */
  rand: number;
}

export const GLASS: Record<GlassVariant, GlassToken> = {
  headerButton: { radius: 12, blur: 24, tint: 0.10, rand: 0.20 },
  chip: { radius: 20, blur: 20, tint: 0.10, rand: 0.16 },
  sheet: { radius: 24, blur: 40, tint: 0.14, rand: 0.22 },
  empty: { radius: 20, blur: 18, tint: 0.06, rand: 0.12 },
};
