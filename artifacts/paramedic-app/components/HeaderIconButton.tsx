import React from "react";
import { Pressable, StyleSheet, type GestureResponderEvent } from "react-native";

interface Props {
  onPress: (e: GestureResponderEvent) => void;
  accessibilityLabel: string;
  testID?: string;
  disabled?: boolean;
  children: React.ReactNode;
}

/** 44x44-Treffflaeche fuer Knoepfe im nativen Stack-Header (headerRight/headerLeft). */
export function HeaderIconButton({ onPress, accessibilityLabel, testID, disabled, children }: Props) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={8}
      style={styles.btn}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});
