import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { t } from "@/constants/i18n";
import { getTheme } from "@/constants/theme";
import { useAppStore } from "@/store/useAppStore";

/**
 * Ladefehler mit Wiederholen. Ersetzt die Liste, statt einen leeren Zustand
 * zu zeigen: "keine Eintraege" waere bei einem Netzfehler eine falsche Aussage.
 */
export function LoadErrorNotice({ onRetry, message }: { onRetry: () => void; message?: string }) {
  const lang = useAppStore((s) => s.language);
  const theme = getTheme(useAppStore((s) => s.theme));
  return (
    <View style={styles.box} accessibilityRole="alert">
      <Text style={[styles.text, { color: theme.textSecondary }]}>{message ?? t("common.loadFailed", lang)}</Text>
      <Pressable onPress={onRetry} accessibilityRole="button" style={[styles.btn, { borderColor: theme.action }]}>
        <Text style={[styles.btnText, { color: theme.action }]}>{t("common.retry", lang)}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 10, alignItems: "flex-start" },
  text: { fontSize: 14, lineHeight: 20 },
  btn: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, minHeight: 44, justifyContent: "center" },
  btnText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
});
