import { AppIcon } from "@/components/AppIcon";
import React from "react";
import { Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { STORE_URLS } from "@/constants/appConfig";
import { t } from "@/constants/i18n";
import { getTheme } from "@/constants/theme";
import { useAppStore } from "@/store/useAppStore";
import type { AppGateState } from "@/hooks/useAppGate";

/**
 * M7 — Blocking-Screen fuer Force-Update / Wartung / Kill-Switch.
 * Wird im Root-Layout statt der Navigation gerendert, solange das Gate nicht
 * "ok" ist. Kein Zugriff auf Funktionen moeglich.
 */
export function AppGateScreen({ gate }: { gate: Extract<AppGateState, { status: "update" | "maintenance" | "blocked" }> }) {
  const lang = useAppStore((s) => s.language);
  const theme = getTheme(useAppStore((s) => s.theme));

  const cfg = {
    update: { icon: "download-outline" as const, sf: "arrow.down.circle" as const, title: t("gate.updateTitle", lang), desc: t("gate.updateDesc", lang) },
    maintenance: { icon: "construct-outline" as const, sf: "wrench.and.screwdriver" as const, title: t("gate.maintenanceTitle", lang), desc: t("gate.maintenanceDesc", lang) },
    blocked: { icon: "lock-closed-outline" as const, sf: "lock" as const, title: t("gate.blockedTitle", lang), desc: t("gate.blockedDesc", lang) },
  }[gate.status];

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppIcon weight="bold" sf={cfg.sf} ion={cfg.icon} size={64} color={theme.tint} />
      <Text style={[styles.title, { color: theme.text }]}>{cfg.title}</Text>
      <Text style={[styles.desc, { color: theme.textSecondary }]}>{cfg.desc}</Text>
      {gate.status === "update" && (
        <Pressable
          onPress={() => {
            const url = Platform.OS === "android" ? STORE_URLS.android : STORE_URLS.ios;
            void Linking.openURL(url);
          }}
          accessibilityRole="button"
          style={[styles.btn, { backgroundColor: theme.tint }]}
        >
          <Text style={styles.btnText}>{t("gate.updateNow", lang)}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 16 },
  title: { fontSize: 22, fontWeight: "700", textAlign: "center" },
  desc: { fontSize: 15, fontWeight: "400", textAlign: "center", lineHeight: 22 },
  btn: { marginTop: 8, paddingHorizontal: 28, paddingVertical: 14, borderRadius: 14 },
  btnText: { color: "#fff", fontSize: 16, fontWeight: "600" },
});
