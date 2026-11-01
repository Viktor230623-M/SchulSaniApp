import React from "react";
import { Pressable, StyleSheet, Text, type LayoutChangeEvent } from "react-native";

import type { ThemeColors } from "@/constants/theme";

interface FilterButtonProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  theme: ThemeColors;
  testID?: string;
  accessibilityRole?: "tab" | "button";
  accessibilityLabel?: string;
  onLayout?: (event: LayoutChangeEvent) => void;
}

/** Consistent, touch sized filter used by list screens. */
export function FilterButton({
  label,
  selected,
  onPress,
  theme,
  testID,
  accessibilityRole = "tab",
  accessibilityLabel,
  onLayout,
}: FilterButtonProps) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      onLayout={onLayout}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: selected ? theme.actionFill : theme.card,
          borderColor: selected ? theme.action : theme.cardBorder,
          opacity: pressed ? 0.82 : 1,
        },
      ]}
    >
      <Text style={[styles.label, { color: selected ? theme.onAction : theme.textSecondary }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
  },
  label: { fontSize: 13, fontFamily: "Inter_500Medium" },
});
