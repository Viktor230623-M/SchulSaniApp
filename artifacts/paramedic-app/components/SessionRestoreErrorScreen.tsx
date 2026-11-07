import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { t } from "@/constants/i18n";
import { getTheme } from "@/constants/theme";
import { useAppStore } from "@/store/useAppStore";

export function SessionRestoreErrorScreen({ onRetry }: { onRetry: () => void }) {
  const language = useAppStore((state) => state.language);
  const theme = getTheme(useAppStore((state) => state.theme));

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Ionicons name="cloud-offline-outline" size={54} color={theme.tint} accessible={false} />
      <Text style={[styles.title, { color: theme.text }]}>
        {t("auth.restoreFailedTitle", language)}
      </Text>
      <Text style={[styles.body, { color: theme.textSecondary }]}>
        {t("auth.restoreFailedBody", language)}
      </Text>
      <Pressable
        onPress={onRetry}
        accessibilityRole="button"
        accessibilityLabel={t("common.retry", language)}
        style={({ pressed }) => [styles.button, { backgroundColor: theme.tint, opacity: pressed ? 0.85 : 1 }]}
      >
        <Text style={styles.buttonText}>{t("common.retry", language)}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32, gap: 14 },
  title: { fontSize: 22, fontFamily: "Inter_700Bold", textAlign: "center" },
  body: { fontSize: 15, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 22 },
  button: { marginTop: 8, minHeight: 48, justifyContent: "center", paddingHorizontal: 28, borderRadius: 14 },
  buttonText: { color: "#fff", fontSize: 16, fontFamily: "Inter_600SemiBold" },
});
