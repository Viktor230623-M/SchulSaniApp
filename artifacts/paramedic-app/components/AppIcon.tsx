import { Ionicons } from "@expo/vector-icons";
import { SymbolView, type SymbolViewProps, type SymbolWeight } from "expo-symbols";
import React from "react";
import { Platform, type ColorValue, type StyleProp, type TextStyle, type ViewStyle } from "react-native";

export type IoniconName = React.ComponentProps<typeof Ionicons>["name"];
export type SymbolName = SymbolViewProps["name"];

interface Props {
  /** Name des SF Symbols. Wird auf iOS gezeichnet. */
  sf: SymbolName;
  /** Ionicon gleicher Bedeutung. Traegt Android und Web. */
  ion: IoniconName;
  size: number;
  color: ColorValue;
  /**
   * Strichstaerke. Muss zum Gewicht des Textes daneben passen, sonst liest das
   * Symbol duenn. Steht bis zum Durchgang ueber die Bildschirme ueberall auf
   * dem Vorgabewert.
   */
  weight?: SymbolWeight;
  style?: StyleProp<ViewStyle>;
  /** Aus, wenn der Text daneben die Bedeutung schon traegt. */
  accessible?: boolean;
}

/**
 * Ein Sinnbild, zwei Quellen.
 *
 * iOS bekommt das SF Symbol. Es ist auf die Systemschrift abgestimmt — gleiche
 * Strichstaerken, gleiche optische Groesse, gleiche Grundlinie — und genau das
 * unterscheidet eine iOS-App von einer, die einen allgemeinen Icon-Font
 * mitliefert. Android und Web behalten das Ionicon; SF Symbols gibt es dort
 * nicht.
 *
 * Die feste Box aus size x size steht mit Absicht da: SymbolView ist eine
 * native View, Ionicons ist ein Schriftzeichen. Ohne gesetzte Groesse nehmen
 * beide unterschiedlich viel Platz, und jede Zeile, in der ein Symbol neben
 * Text sitzt, verschoebe sich beim Wechsel der Plattform.
 *
 * Falle: der fallback-Zweig von SymbolView greift nur, wenn es gar keine
 * native View gibt — auf iOS also nie. Ein Name, den die iOS-Version nicht
 * kennt, bleibt dort einfach leer. Das Ziel ist iOS 15.1, jeder hier
 * eingesetzte Name muss also bis dahin zurueckreichen; der Compiler prueft
 * die Schreibweise, nicht ab wann es das Symbol gibt.
 */
export function AppIcon({ sf, ion, size, color, weight = "regular", style, accessible }: Props) {
  if (Platform.OS === "ios") {
    return (
      <SymbolView
        name={sf}
        size={size}
        tintColor={color}
        weight={weight}
        resizeMode="scaleAspectFit"
        accessible={accessible}
        style={[{ width: size, height: size }, style]}
      />
    );
  }
  // Ionicons zeichnet ein Schriftzeichen und will deshalb TextStyle. Uebergeben
  // werden hier nur Layout-Angaben, die beide Typen teilen.
  return <Ionicons name={ion} size={size} color={color as string} style={style as StyleProp<TextStyle>} accessible={accessible} />;
}
