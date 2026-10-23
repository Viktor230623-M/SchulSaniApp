import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, View, type GestureResponderEvent } from "react-native";

import { GlassSurface } from "@/components/GlassSurface";
import { getTheme, istDunklesThema } from "@/constants/theme";
import { useAppStore } from "@/store/useAppStore";

interface Props {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  tone?: "default" | "accent" | "danger";
  loading?: boolean;
  onPress: (e: GestureResponderEvent) => void;
  accessibilityLabel: string;
  testID?: string;
  disabled?: boolean;
}

/** Native stack actions use the same glass surface as the iOS tab controls. */
export function HeaderIconButton({ icon, tone = "default", loading = false, onPress, accessibilityLabel, testID, disabled = false }: Props) {
  const theme = getTheme(useAppStore((s) => s.theme));
  const dunkel = istDunklesThema(theme.background);
  const color = tone === "accent" ? theme.action : tone === "danger" ? theme.danger : theme.text;
  const unavailable = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={unavailable}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: unavailable, busy: loading }}
      hitSlop={8}
      style={({ pressed }) => [
        styles.btn,
        Platform.OS !== "ios" && { backgroundColor: theme.card },
        pressed && !unavailable && styles.pressed,
      ]}
    >
      {Platform.OS === "ios" ? (
        <GlassSurface variant="headerButton" theme={theme} dunkel={dunkel} style={styles.surface}>
          {iconContent(icon, loading, color)}
        </GlassSurface>
      ) : (
        <View style={[styles.iconFrame, { opacity: unavailable ? 0.45 : 1 }]} pointerEvents="none">
          {iconContent(icon, loading, color)}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", marginHorizontal: 4, overflow: "hidden" },
  surface: { ...StyleSheet.absoluteFillObject, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  iconFrame: { width: 24, height: 24, alignItems: "center", justifyContent: "center" },
  icon: { includeFontPadding: false, textAlign: "center", lineHeight: 20 },
  pressed: { opacity: 0.75 },
});

function iconContent(icon: Props["icon"], loading: boolean, color: string) {
  return loading ? (
    <ActivityIndicator size="small" color={color} />
  ) : (
    <Ionicons name={icon} size={20} color={color} style={styles.icon} allowFontScaling={false} accessible={false} />
  );
}
