import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import React from "react";
import {
  Platform,
  StyleSheet,
  View,
  type ColorValue,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { GLASS, type GlassVariant } from "@/constants/glass";
import type { ThemeColors } from "@/constants/theme";
import { semantischeFarben } from "@/constants/tokens";
import { useReduceTransparency } from "@/hooks/useReduceTransparency";

/** True, sobald das System echtes Liquid Glass zeichnen kann (iOS 26+). */
const echtesGlas = Platform.OS === "ios" && isLiquidGlassAvailable();

interface Props {
  variant: GlassVariant;
  /** Zeichnet statt Glas eine deckende Flaeche, z. B. fuer aktive Zustaende. */
  deckend?: boolean;
  theme: ThemeColors;
  dunkel: boolean;
  /** Deckende Ersatzfarbe, wenn kein Glas gezeichnet werden darf. */
  fallbackColor?: ColorValue;
  /** Feiner Rand als sichtbarer Shell — echtes Glas braucht auf hellem
      Hintergrund eine gezeichnete Kante, sonst wirkt die Flaeche ohne Umriss. */
  rand?: boolean;
  /** Getoentes Glas (z. B. Warnflaechen in Gefahrenfarbe). */
  tint?: string;
  style?: StyleProp<ViewStyle>;
  onLayout?: (e: LayoutChangeEvent) => void;
  children?: React.ReactNode;
}

/**
 * Eine Glasflaeche, zwei Stufen.
 *
 * iOS 26 zeichnet echtes Liquid Glass aus dem Inhalt dahinter. Ueberall sonst
 * steht eine deckende Flaeche in der Systemfarbe.
 *
 * Hier lag bis eben ein Nachbau fuer aelteres iOS: eine BlurView mit einer
 * weissen Tint-Schicht und einem hellen Haarrand darueber. Genau diese
 * Kombination laesst eine Flaeche milchig aussehen statt glaesern — echtes
 * Glas holt seine Kante aus der Brechung, nicht aus einem aufgemalten Rand.
 * Eine ehrliche deckende Flaeche ist besser als eine schlechte Nachahmung.
 *
 * Die Flaeche liegt hinter den Kindern, nicht um sie herum: der Aufrufer
 * bestimmt Groesse und Layout, hier kommt nur der Hintergrund dazu.
 */
export function GlassSurface({
  variant,
  theme,
  dunkel,
  deckend: immerDeckend,
  fallbackColor,
  rand,
  tint,
  style,
  onLayout,
  children,
}: Props) {
  const transparenzReduziert = useReduceTransparency();
  const token = GLASS[variant];

  const flaeche = StyleSheet.flatten([
    StyleSheet.absoluteFillObject,
    { borderRadius: token.radius, overflow: "hidden" as const },
    rand ? { borderWidth: 1, borderColor: theme.cardBorder } : null,
  ]);

  if (echtesGlas && !immerDeckend && !transparenzReduziert) {
    return (
      <View style={style} onLayout={onLayout}>
        <GlassView
          glassEffectStyle="regular"
          tintColor={tint}
          colorScheme={dunkel ? "dark" : "light"}
          style={flaeche}
        />
        {children}
      </View>
    );
  }

  return (
    <View style={style} onLayout={onLayout}>
      <View
        style={[
          flaeche,
          {
            backgroundColor:
              fallbackColor ?? semantischeFarben(theme).backgroundSecondary,
          },
        ]}
      />
      {children}
    </View>
  );
}
