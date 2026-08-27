/**
 * Gestaltungswerte der Glasflaechen.
 *
 * Nur noch der Radius: Blur, Tint und Randstaerke trugen den Nachbau fuer
 * aelteres iOS, den GlassSurface nicht mehr zeichnet.
 */
export type GlassVariant = "headerButton" | "chip" | "sheet" | "empty";

export interface GlassToken {
  radius: number;
}

export const GLASS: Record<GlassVariant, GlassToken> = {
  headerButton: { radius: 12 },
  chip: { radius: 20 },
  sheet: { radius: 24 },
  empty: { radius: 20 },
};
