import type { TextStyle } from "react-native";

/**
 * Die Textstufen von iOS bei der Standard-Textgroesse.
 *
 * Im Code stehen 18 Schriftgroessen; die haeufigste ist 13 (Apples Fussnote),
 * die Lesegroesse 17 kommt genau einmal vor. Das ist die Skala einer Webseite,
 * nicht die einer iOS-App. Die Bildschirme ziehen noch nicht von hier.
 *
 * Kein fontFamily und kein letterSpacing, beides mit Absicht: ohne Angabe
 * zeichnet iOS San Francisco, das ab 20pt selbst auf den enger gesetzten
 * Display-Schnitt wechselt. Die Laufweiten aus Apples Design-Tabelle bilden
 * genau diese Korrektur fuer Figma nach — im Code kaemen sie obendrauf und
 * machten grosse Titel doppelt eng.
 */

export const WEIGHT = {
  regular: "400",
  medium: "500",
  semibold: "600",
  bold: "700",
} as const satisfies Record<string, TextStyle["fontWeight"]>;

type Stufe = { fontSize: number; lineHeight: number; fontWeight: TextStyle["fontWeight"] };

export const TYPE = {
  largeTitle: { fontSize: 34, lineHeight: 41, fontWeight: WEIGHT.bold },
  title1: { fontSize: 28, lineHeight: 34, fontWeight: WEIGHT.bold },
  title2: { fontSize: 22, lineHeight: 28, fontWeight: WEIGHT.bold },
  title3: { fontSize: 20, lineHeight: 25, fontWeight: WEIGHT.semibold },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: WEIGHT.semibold },
  body: { fontSize: 17, lineHeight: 22, fontWeight: WEIGHT.regular },
  callout: { fontSize: 16, lineHeight: 21, fontWeight: WEIGHT.regular },
  subhead: { fontSize: 15, lineHeight: 20, fontWeight: WEIGHT.regular },
  footnote: { fontSize: 13, lineHeight: 18, fontWeight: WEIGHT.regular },
  caption1: { fontSize: 12, lineHeight: 16, fontWeight: WEIGHT.regular },
  caption2: { fontSize: 11, lineHeight: 13, fontWeight: WEIGHT.regular },
} as const satisfies Record<string, Stufe>;

export type TypeStyle = keyof typeof TYPE;

/** Hierarchie traegt in iOS das Gewicht, nicht die Groesse. */
export function betont(stufe: TypeStyle, gewicht: TextStyle["fontWeight"]): Stufe {
  return { ...TYPE[stufe], fontWeight: gewicht };
}
