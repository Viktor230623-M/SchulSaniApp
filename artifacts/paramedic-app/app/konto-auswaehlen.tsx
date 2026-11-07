import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { t } from "@/constants/i18n";
import { getTheme } from "@/constants/theme";
import { HOME_ROUTE } from "@/constants/routes";
import ApiService, { getPendingAccountSelection, setPendingAccountSelection } from "@/services/ApiService";
import { useAppStore } from "@/store/useAppStore";

export default function AccountSelectionScreen() {
  const insets = useSafeAreaInsets();
  const lang = useAppStore((state) => state.language);
  const theme = getTheme(useAppStore((state) => state.theme));
  const login = useAppStore((state) => state.login);
  const setToken = useAppStore((state) => state.setToken);
  const [challenge, setChallenge] = useState(getPendingAccountSelection());
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");

  React.useEffect(() => {
    if (challenge || Platform.OS !== "web") return;
    ApiService.loadWebAccountSelection().then(setChallenge).catch((err) => {
      setError(err instanceof Error ? err.message : t("auth.accountSelectionExpired", lang));
    });
  }, [challenge, lang]);

  async function choose(accountId: string) {
    if (busyId || !challenge) return;
    setBusyId(accountId);
    setError("");
    try {
      const restored = await ApiService.completeAccountSelection(accountId);
      setToken(restored.token);
      login(restored.user);
      router.replace(restored.user.mustChangePassword ? "/passwort-wechseln" : restored.user.profileConfirmedAt === null ? "/name-bestaetigen" : HOME_ROUTE);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("auth.loginFailed", lang));
      setBusyId("");
    }
  }

  function cancel() {
    setPendingAccountSelection(null);
    router.replace("/login");
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 20 }]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={[styles.icon, { backgroundColor: theme.tintLight }]}>
          <Ionicons name="person-circle-outline" size={34} color={theme.tint} />
        </View>
        <Text style={[styles.title, { color: theme.text }]}>{t("auth.chooseAccountTitle", lang)}</Text>
        <Text style={[styles.subtitle, { color: theme.textSecondary }]}>{t("auth.chooseAccountDescription", lang)}</Text>

        {!challenge ? (
          <View style={[styles.errorCard, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
            <Text style={[styles.error, { color: theme.danger }]}>{t("auth.accountSelectionExpired", lang)}</Text>
            <Pressable onPress={cancel} accessibilityRole="button" style={[styles.cancelButton, { borderColor: theme.cardBorder }]}>
              <Text style={[styles.cancelText, { color: theme.text }]}>{t("common.back", lang)}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.list}>
            {challenge.accounts.map((account) => (
              <Pressable
                key={account.id}
                onPress={() => void choose(account.id)}
                disabled={Boolean(busyId)}
                accessibilityRole="button"
                accessibilityLabel={`${account.firstName ?? ""} ${account.lastName ?? ""}, ${account.role}`.trim()}
                style={({ pressed }) => [styles.account, { backgroundColor: theme.card, borderColor: theme.cardBorder, opacity: busyId && busyId !== account.id ? 0.55 : pressed ? 0.82 : 1 }]}
              >
                <View style={[styles.avatar, { backgroundColor: theme.tintLight }]}>
                  <Ionicons name="person-outline" size={22} color={theme.tint} />
                </View>
                <View style={styles.accountCopy}>
                  <Text style={[styles.name, { color: theme.text }]}>{[account.firstName, account.lastName].filter(Boolean).join(" ") || t("auth.accountFallback", lang)}</Text>
                  <Text style={[styles.role, { color: theme.textSecondary }]}>{account.role}</Text>
                </View>
                {busyId === account.id ? <ActivityIndicator color={theme.tint} /> : <Ionicons name="chevron-forward" size={20} color={theme.textTertiary} />}
              </Pressable>
            ))}
            {!!error && <Text style={[styles.error, { color: theme.danger }]} accessibilityLiveRegion="polite">{error}</Text>}
          </View>
        )}

        {!!challenge && (
          <Pressable onPress={cancel} disabled={Boolean(busyId)} accessibilityRole="button" style={styles.backButton}>
            <Text style={[styles.cancelText, { color: theme.textSecondary }]}>{t("common.cancel", lang)}</Text>
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flexGrow: 1, alignItems: "center", paddingHorizontal: 24, paddingVertical: 32 },
  icon: { width: 68, height: 68, borderRadius: 22, alignItems: "center", justifyContent: "center", marginBottom: 22 },
  title: { fontSize: 25, lineHeight: 31, fontFamily: "Inter_700Bold", textAlign: "center" },
  subtitle: { marginTop: 8, marginBottom: 26, fontSize: 15, lineHeight: 22, fontFamily: "Inter_400Regular", textAlign: "center", maxWidth: 360 },
  list: { width: "100%", maxWidth: 420, gap: 12 },
  account: { minHeight: 76, borderWidth: 1, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 14 },
  avatar: { width: 46, height: 46, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  accountCopy: { flex: 1, gap: 3 },
  name: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  role: { fontSize: 13, fontFamily: "Inter_400Regular" },
  errorCard: { width: "100%", maxWidth: 420, padding: 18, gap: 16, borderWidth: 1, borderRadius: 18 },
  error: { fontSize: 14, lineHeight: 20, fontFamily: "Inter_500Medium", textAlign: "center" },
  backButton: { marginTop: 24, minHeight: 44, alignItems: "center", justifyContent: "center" },
  cancelButton: { minHeight: 44, alignItems: "center", justifyContent: "center", borderWidth: 1, borderRadius: 12 },
  cancelText: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
});
