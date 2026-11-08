import React from "react";
import { StyleSheet, View } from "react-native";

import { GlassLoader } from "@/components/GlassLoader";

/** The app's medical cross pulse shown while a pull to refresh is running. */
export function RefreshActivity({ visible, color, backgroundColor, dark }: { visible: boolean; color: string; backgroundColor: string; dark: boolean }) {
  if (!visible) return null;
  return (
    <View pointerEvents="none" accessibilityLiveRegion="polite" style={[styles.wrap, { backgroundColor }]}>
      <GlassLoader size={40} color={color} dark={dark} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    zIndex: 10,
    top: 4,
    alignSelf: "center",
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
});
