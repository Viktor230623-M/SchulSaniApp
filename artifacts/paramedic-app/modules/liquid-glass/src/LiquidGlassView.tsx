import { requireNativeModule, requireNativeViewManager } from "expo-modules-core";
import React from "react";
import { Platform, type StyleProp, type ViewStyle } from "react-native";

export interface LiquidGlassViewProps {
  /** Radius der Glasflaeche, entspricht dem der Pille bzw. des Knopfs. */
  cornerRadius?: number;
  /** Dunkles Material fuer dunkle Themen. */
  dark?: boolean;
  pointerEvents?: "box-none" | "none" | "box-only" | "auto";
  style?: StyleProp<ViewStyle>;
}

// Das Modul steckt nur in einem Dev-Build oder Store-Build. Expo Go und
// auch manche EAS-Configs laden das native Modul nicht. requireNativeViewManager
// wirft hart beim Registrieren — der try/catch auf Dateiebene faengt das
// ab, bevor React ueberhaupt in den Komponentenbaum geht. Ist kein natives
// Glas da, liefert LiquidGlassView immer null.
let NativeView: React.ComponentType<LiquidGlassViewProps> | null = null;
function tryLoadNativeView(): React.ComponentType<LiquidGlassViewProps> | null {
  // Das native Modul gibt es nur auf iOS — auf Web und Android darf nie ein
  // ViewManagerAdapter gemountet werden (der wuerde als roter Kasten
  // "Unimplemented component" rendern).
  if (Platform.OS !== "ios") return null;
  try {
    // requireNativeViewManager allein reicht nicht: In Expo Go und in
    // Builds ohne das Modul gibt es einen generischen Adapter zurueck, der
    // erst beim Mounten als "Unimplemented component: <ViewManagerAdapter_…>"
    // scheitert. requireNativeModule wirft dagegen sofort, wenn das native
    // Modul nicht registriert ist — das ist der eigentliche Capability-Check.
    requireNativeModule("LiquidGlass");
    return requireNativeViewManager("LiquidGlass");
  } catch {
    return null;
  }
}

// Nur EINMAL beim ersten Import versuchen — nicht bei jedem Render.
NativeView = tryLoadNativeView();

/** True, sobald das native Glas tatsaechlich im Client steckt. */
export const nativeGlassAvailable = NativeView !== null;

export function LiquidGlassView(props: LiquidGlassViewProps) {
  if (!NativeView) return null;
  return <NativeView {...props} />;
}
