import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { ThemeColors } from "@/constants/theme";
import { t } from "@/constants/i18n";
import { useAppStore } from "@/store/useAppStore";

export function RouteHeader({ title, onBack, theme }: { title: string; onBack: () => void; theme: ThemeColors }) {
  const lang = useAppStore((state) => state.language);
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("common.back", lang)}
        onPress={onBack}
        hitSlop={8}
        style={({ pressed }) => [styles.back, { backgroundColor: theme.card, opacity: pressed ? 0.68 : 1 }]}
      >
        <Ionicons name="chevron-back" size={22} color={theme.text} />
      </Pressable>
      <Text accessibilityRole="header" numberOfLines={2} style={[styles.title, { color: theme.text }]}>{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 4 },
  back: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, minWidth: 0, fontSize: 25, lineHeight: 31, fontFamily: "Inter_600SemiBold" },
});
