import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";

import type { ThemeColors } from "@/constants/theme";

export function InlineRefreshButton({
  onPress,
  refreshing,
  label,
  theme,
}: {
  onPress: () => void;
  refreshing: boolean;
  label: string;
  theme: ThemeColors;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: refreshing, busy: refreshing }}
      disabled={refreshing}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { opacity: refreshing ? 0.7 : pressed ? 0.75 : 1 }]}
    >
      {refreshing
        ? <ActivityIndicator size="small" color={theme.action} />
        : <Ionicons name="refresh" size={16} color={theme.action} accessible={false} />}
      <Text style={[styles.label, { color: theme.action }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 44, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 4 },
  label: { fontSize: 14, fontWeight: "600" },
});
