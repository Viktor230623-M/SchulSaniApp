import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MedicalCross } from "@/components/MedicalCross";
import { AuthLink } from "@/components/AuthSurface";
import { appleCardStyle } from "@/components/AppleSurface";
import { useTopPad } from "@/hooks/useTopPad";
import { APP_NAME } from "@/constants/appConfig";
import { t } from "@/constants/i18n";
import { getTheme, istDunklesThema, withAlpha } from "@/constants/theme";
import { useAppStore } from "@/store/useAppStore";

/**
 * Wartebildschirm fuer nicht freigeschaltete Konten.
 *
 * Zwei Wege fuehren hierher: Die E-Mail-Bestaetigung (mit Adresse, dort kann
 * die Bestaetigungsmail erneut angefordert werden) und der OIDC-Rueckweg
 * (via=oidc, ohne Adresse — der Anbieter hat die Identitaet bereits
 * bestaetigt, es fehlt nur die Freischaltung durch einen Verwalter).
 *
 * Anders als ein Fehlerbildschirm ist dies ein eigener, ruhiger Zustand:
 * Die App laeuft, das Konto existiert, es braucht nur den Segen der
 * Schulleitung. Kein roter Text, keine Alarm-Symbole.
 */
export default function FreischaltungWartenScreen() {
  const { email: rawEmail, via: rawVia } = useLocalSearchParams<{ email?: string; via?: string }>();
  const lang = useAppStore((s) => s.language);
  const theme = getTheme(useAppStore((s) => s.theme));
  const insets = useSafeAreaInsets();
  const topPad = useTopPad();
  const selectedSchool = useAppStore((s) => s.selectedSchool);
  // Ohne gewaehlte Schule (noch nicht angemeldet) steht der App-Name.
  const displayName = selectedSchool?.name || APP_NAME;

  const viaOidc = rawVia === "oidc";
  const email = typeof rawEmail === "string" ? rawEmail : "";

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingTop: topPad + 40, paddingBottom: insets.bottom + 40 }]}
        showsVerticalScrollIndicator
      >
        {/* Header */}
        <View style={styles.header}>
          <MedicalCross size={64} color={theme.action} animate />
          <Text style={[styles.schoolName, { color: theme.text }]}>{displayName}</Text>
          <Text style={[styles.title, { color: theme.text }]}>
            {viaOidc ? t("auth.approvalPendingHeading", lang) : t("auth.verifyHeading", lang)}
          </Text>
        </View>

        {/* Status-Karte — ruhig, informativ, kein Fehler */}
        <View style={[styles.card, appleCardStyle(theme)]}>
          <View style={[styles.iconRow, { backgroundColor: withAlpha(theme.tint, 0.08) }]}>
            <Ionicons
              name={istDunklesThema(theme.background) ? "moon-outline" : "time-outline"}
              size={48}
              color={theme.action}
            />
          </View>
          <Text style={[styles.heading, { color: theme.text }]}>
            {t("auth.approvalPendingHeading", lang)}
          </Text>
          <Text style={[styles.body, { color: theme.textSecondary }]}>
            {viaOidc
              ? t("auth.approvalPendingViaOidc", lang)
              : t("auth.approvalPendingBody", lang)}
          </Text>

          {!viaOidc && email ? (
            <View style={[styles.hintRow, { backgroundColor: withAlpha(theme.tint, 0.06) }]}>
              <Ionicons name="mail-outline" size={18} color={theme.textTertiary} />
              <Text style={[styles.hintText, { color: theme.textSecondary }]}>
                {t("auth.approvalPendingEmailHint", lang).replace("{email}", email)}
              </Text>
            </View>
          ) : null}

          {viaOidc && (
            <View style={[styles.hintRow, { backgroundColor: withAlpha(theme.tint, 0.06) }]}>
              <Ionicons name="checkmark-circle-outline" size={18} color={theme.action} />
              <Text style={[styles.hintText, { color: theme.textSecondary }]}>
                {t("auth.approvalPendingIdentityVerified", lang)}
              </Text>
            </View>
          )}
        </View>

        {/* Footer */}
        <View style={styles.backLink}>
          <AuthLink label={t("auth.backToLogin", lang)} onPress={() => router.replace("/")} theme={theme} />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  header: { alignItems: "center", gap: 8, marginBottom: 28 },
  schoolName: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
    marginTop: 4,
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
    fontFamily: "Inter_700Bold",
    textAlign: "center",
    maxWidth: 320,
  },
  card: {
    width: "100%",
    maxWidth: 400,
    padding: 28,
    gap: 14,
    alignItems: "center",
  },
  iconRow: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  heading: {
    fontSize: 18,
    lineHeight: 24,
    fontFamily: "Inter_700Bold",
    textAlign: "center",
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
  },
  hintRow: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 13,
    borderRadius: 12,
    marginTop: 4,
  },
  hintText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: "Inter_400Regular",
  },
  backLink: { marginTop: 32 },
});
