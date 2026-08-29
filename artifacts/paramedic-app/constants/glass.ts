/**
 * Gestaltungswerte der Glasflaechen.
 *
 * Nur noch der Radius: Blur, Tint und Randstaerke trugen den Nachbau fuer
 * aelteres iOS, den GlassSurface nicht mehr zeichnet.
 */
export type GlassVariant =
  | "headerButton"
  | "chip"
  | "sheet"
  | "empty"
  | "segment"
  | "barGroup"
  | "card";

export interface GlassToken {
  radius: number;
}

export const GLASS: Record<GlassVariant, GlassToken> = {
  headerButton: { radius: 14 },
  chip: { radius: 20 },
  sheet: { radius: 24 },
  empty: { radius: 20 },
  segment: { radius: 12 },
  barGroup: { radius: 22 },
  card: { radius: 20 },
};
