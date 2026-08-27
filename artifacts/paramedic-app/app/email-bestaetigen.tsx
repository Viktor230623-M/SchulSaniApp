import { router, useLocalSearchParams } from "expo-router";
import React, { useState } from "react";
import { StyleSheet, Text } from "react-native";
import { AuthButton, AuthField, AuthLink, AuthMessage, AuthShell } from "@/components/AuthSurface";
import { getTheme } from "@/constants/theme";
import { t } from "@/constants/i18n";
import ApiService from "@/services/ApiService";
import { useAppStore } from "@/store/useAppStore";

export default function EmailBestaetigenScreen() {
  const { token: rawToken, email: rawEmail } = useLocalSearchParams<{ token?: string; email?: string }>();
  const token = typeof rawToken === "string" ? rawToken : "";
  const initialEmail = typeof rawEmail === "string" ? rawEmail : "";
  const lang = useAppStore((s) => s.language);
  const theme = getTheme(useAppStore((s) => s.theme));
  const selectedSchool = useAppStore((s) => s.selectedSchool);
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(Boolean(token));
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [approved, setApproved] = useState(false);

  React.useEffect(() => {
    if (!token) return;
    let cancelled = false;
    ApiService.verifyLocalEmail(token).then((response) => {
      if (!cancelled) {
        setMessage(response.message || t("auth.verifySuccess", lang));
        setApproved(response.isApproved);
        setLoading(false);
      }
    }).catch((err) => {
      if (!cancelled) { setError(err instanceof Error ? err.message : t("auth.verifyFailed", lang)); setLoading(false); }
    });
    return () => { cancelled = true; };
  }, [token]);

  // Der 6-stellige Code aus der Mail funktioniert wie ein zweites, kurzes
  // Token: /local/verify nimmt ihn direkt als token entgegen.
  async function verifyCode() {
    const trimmed = code.replace(/\s/g, "");
    if (!/^\d{6}$/.test(trimmed)) { setError(t("auth.verifyCodeInvalid", lang)); return; }
    setLoading(true); setError("");
    try {
      const response = await ApiService.verifyLocalEmail(trimmed);
      setMessage(response.message || t("auth.verifySuccess", lang));
      setApproved(response.isApproved);
      setLoading(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("auth.verifyFailed", lang));
      setLoading(false);
    }
  }

  async function resend() {
    if (!email.trim()) { setError(t("auth.emailRequired", lang)); return; }
    setLoading(true); setError("");
    try { setMessage(await ApiService.resendLocalVerification(email, selectedSchool?.id)); }
    catch (err) { setError(err instanceof Error ? err.message : t("auth.verifyFailed", lang)); }
    finally { setLoading(false); }
  }

  const showCodeEntry = !message && !loading;

  return (
    <AuthShell theme={theme} title={t("auth.verifyHeading", lang)} body={t("auth.verifyBody", lang)}>
      {message ? <AuthMessage text={message} theme={theme} /> : null}
      {error ? <AuthMessage text={error} error theme={theme} /> : null}
      {showCodeEntry && (
        <>
          <AuthField
            label={t("auth.verifyCodeLabel", lang)}
            value={code}
            onChangeText={setCode}
            theme={theme}
            icon="keypad-outline" iconSf="number"
            keyboardType="number-pad"
            maxLength={6}
            autoComplete="one-time-code"
            onSubmitEditing={verifyCode}
          />
          <AuthButton label={t("auth.verifyCodeButton", lang)} loading={loading} disabled={!code} onPress={verifyCode} theme={theme} />
          <Text style={[styles.separator, { color: theme.textTertiary }]}>— {t("auth.verifyOr", lang)} —</Text>
          {!token && (
            <AuthField label={t("auth.email", lang)} value={email} onChangeText={setEmail} theme={theme} icon="mail-outline" iconSf="envelope" keyboardType="email-address" autoComplete="email" onSubmitEditing={resend} />
          )}
          <AuthButton label={t("auth.resendVerification", lang)} loading={loading} disabled={!email} onPress={resend} theme={theme} />
        </>
      )}

      {message && !loading && !error && (
        <AuthLink
          label={approved ? t("auth.backToLogin", lang) : t("auth.waitForApproval", lang)}
          onPress={() => approved ? router.replace("/") : router.replace({ pathname: "/freischaltung-warten", params: { email } })}
          theme={theme}
        />
      )}
      {(!message || error) && <AuthLink label={t("auth.backToLogin", lang)} onPress={() => router.replace("/")} theme={theme} />}
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  separator: { textAlign: "center", fontSize: 13, fontWeight: "500" },
});
