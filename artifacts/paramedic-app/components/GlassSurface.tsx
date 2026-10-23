import { BlurView } from "expo-blur";
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import React from "react";
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { GLASS, type GlassVariant } from "@/constants/glass";
import { withAlpha, type ThemeColors } from "@/constants/theme";
import { useReduceTransparency } from "@/hooks/useReduceTransparency";

/** True, sobald das System echtes Liquid Glass zeichnen kann (iOS 26+). */
const echtesGlas =
  Platform.OS === "ios" && isGlassEffectAPIAvailable() && isLiquidGlassAvailable();

interface Props {
  variant: GlassVariant;
  /** Zeichnet statt Glas eine deckende Flaeche, z. B. fuer aktive Zustaende. */
  deckend?: boolean;
  theme: ThemeColors;
  dunkel: boolean;
  /** Deckende Ersatzfarbe, wenn kein Glas gezeichnet werden darf. */
  fallbackColor?: string;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

/**
 * Eine Glasflaeche, drei Stufen.
 *
 * iOS 26 zeichnet echtes Liquid Glass aus dem Inhalt dahinter. Auf aelterem
 * iOS gibt es das Material nicht, dort traegt ein Blur die Flaeche. Auf
 * Android, im Web und bei aktivierter Transparenzreduktion bleibt eine
 * deckende Flaeche — halbtransparente Views als Glas-Imitat sehen auf diesen
 * Plattformen falsch aus und kosten beim Scrollen mehr, als sie bringen.
 *
 * Die Flaeche liegt hinter den Kindern, nicht um sie herum: der Aufrufer
 * bestimmt Groesse und Layout, hier kommt nur der Hintergrund dazu.
 */
export function GlassSurface({ variant, theme, dunkel, deckend: immerDeckend, fallbackColor, style, children }: Props) {
  const transparenzReduziert = useReduceTransparency();
  const token = GLASS[variant];
  const deckend = fallbackColor ?? theme.backgroundTertiary;

  const flaeche = StyleSheet.flatten([
    StyleSheet.absoluteFillObject,
    { borderRadius: token.radius, overflow: "hidden" as const },
  ]);

  if (immerDeckend || transparenzReduziert || Platform.OS === "web" || Platform.OS === "android") {
    return (
      <View style={style}>
        <View style={[flaeche, { backgroundColor: deckend }]} />
        {children}
      </View>
    );
  }

  return (
    <View style={style}>
      {echtesGlas ? (
        <GlassView
          glassEffectStyle="regular"
          colorScheme={dunkel ? "dark" : "light"}
          style={flaeche}
        />
      ) : (
        <BlurView intensity={token.blur} tint={dunkel ? "dark" : "light"} style={flaeche}>
          <View
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor: withAlpha(dunkel ? "#FFFFFF" : "#FFFFFF", token.tint),
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: withAlpha("#FFFFFF", token.rand),
                borderRadius: token.radius,
              },
            ]}
          />
        </BlurView>
      )}
      {children}
    </View>
  );
}
