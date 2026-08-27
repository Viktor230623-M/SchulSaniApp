import React from "react";
import { StyleSheet, View, type ColorValue } from "react-native";

/**
 * Der Strich zwischen zwei Zeilen einer Liste.
 *
 * Er beginnt dort, wo der Text beginnt — nicht an der Kante. Ein Strich ueber
 * die volle Breite ist eines der verlaesslichsten Zeichen dafuer, dass eine
 * Liste nachgebaut und nicht vom System ist.
 *
 * Liegt absolut ueber der Zeile statt als deren Rand: einen borderTopWidth
 * kann React Native nicht einruecken, und die Zeile umzubauen haette ihr
 * Layout verschoben.
 */
export function Trenner({
  farbe,
  einzug,
  unten,
}: {
  farbe: ColorValue;
  /** Abstand von links: Breite des fuehrenden Elements plus dessen Abstand zum Text. */
  einzug: number;
  /** Zeichnet an der Unterkante statt an der Oberkante. */
  unten?: boolean;
}) {
  return (
    <View
      pointerEvents="none"
      style={[
        styles.strich,
        { left: einzug, backgroundColor: farbe },
        unten ? { bottom: 0 } : { top: 0 },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  strich: { position: "absolute", right: 0, height: StyleSheet.hairlineWidth },
});
