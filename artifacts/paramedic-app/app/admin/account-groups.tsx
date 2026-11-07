import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TabScreenHeader } from "@/components/TabScreenHeader";
import { useTabListPadding } from "@/hooks/useScreenInsets";
import { t } from "@/constants/i18n";
import { getTheme, istDunklesThema } from "@/constants/theme";
import ApiService from "@/services/ApiService";
import type { AccountGroupCandidate } from "@/services/ApiService";
import { useAppStore } from "@/store/useAppStore";

export default function AccountGroupsScreen() {
  const insets = useSafeAreaInsets();
  const lang = useAppStore((state) => state.language);
  const theme = getTheme(useAppStore((state) => state.theme));
  const currentUser = useAppStore((state) => state.user);
  const padding = useTabListPadding();
  const [users, setUsers] = useState<AccountGroupCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyUserId, setBusyUserId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setUsers(await ApiService.getAccountGroupCandidates());
    } catch (err) {
      setError(err instanceof Error ? err.message : t("auth.loginFailed", lang));
    } finally {
      setLoading(false);
    }
  }, [lang]);

  useEffect(() => { void load(); }, [load]);

  async function link(user: AccountGroupCandidate) {
    if (busyUserId || !currentUser?.isOwner) return;
    setBusyUserId(user.id);
    setError("");
    setMessage("");
    try {
      await ApiService.linkPersonAccount(user.id);
      setMessage(t("manage.accountGroupLinked", lang));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("manage.accountGroupFailed", lang));
    } finally {
      setBusyUserId("");
    }
  }

  if (!currentUser?.isOwner) return null;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <TabScreenHeader title={t("manage.accountGroups", lang)} theme={theme} lang={lang} dunkel={istDunklesThema(theme.background)} />
      <ScrollView
        contentContainerStyle={{ paddingLeft: padding.paddingLeft, paddingRight: padding.paddingRight, paddingTop: 16, paddingBottom: padding.paddingBottom + insets.bottom + 24, gap: 12 }}
        showsVerticalScrollIndicator={false}
      >
        <Text style={[styles.explainer, { color: theme.textSecondary }]}>{t("manage.accountGroupsExplainer", lang)}</Text>
        {!!message && <Text style={[styles.notice, { color: theme.tint }]} accessibilityLiveRegion="polite">{message}</Text>}
        {!!error && <Text style={[styles.notice, { color: theme.danger }]} accessibilityLiveRegion="polite">{error}</Text>}
        {loading ? <ActivityIndicator color={theme.tint} /> : users.map((user) => (
          <Pressable
            key={user.id}
            onPress={() => void link(user)}
            disabled={Boolean(busyUserId)}
            accessibilityRole="button"
            accessibilityLabel={`${t("manage.linkAccountAccessibility", lang)}: ${user.firstName} ${user.lastName}, ${user.role}`}
            style={({ pressed }) => [styles.userRow, { backgroundColor: theme.card, borderColor: theme.cardBorder, opacity: busyUserId && busyUserId !== user.id ? 0.5 : pressed ? 0.82 : 1 }]}
          >
            <View style={[styles.icon, { backgroundColor: theme.tintLight }]}><Ionicons name="person-outline" size={20} color={theme.tint} /></View>
            <View style={styles.copy}>
              <Text style={[styles.name, { color: theme.text }]}>{`${user.firstName} ${user.lastName}`.trim()}</Text>
              <Text style={[styles.role, { color: theme.textSecondary }]}>{user.role}</Text>
            </View>
            {busyUserId === user.id ? <ActivityIndicator color={theme.tint} /> : <Ionicons name="link-outline" size={19} color={theme.tint} />}
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  explainer: { fontSize: 14, lineHeight: 21, fontFamily: "Inter_400Regular", marginBottom: 8 },
  notice: { fontSize: 14, lineHeight: 20, fontFamily: "Inter_500Medium" },
  userRow: { minHeight: 68, borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 12 },
  icon: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  copy: { flex: 1, gap: 3 },
  name: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  role: { fontSize: 13, fontFamily: "Inter_400Regular" },
});
