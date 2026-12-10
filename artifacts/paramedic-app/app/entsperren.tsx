import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import * as LocalAuthentication from "expo-local-authentication";
import { router } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MedicalCross } from "@/components/MedicalCross";
import { appleCardStyle } from "@/components/AppleSurface";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { useTopPad } from "@/hooks/useTopPad";
import { APP_NAME } from "@/constants/appConfig";
import { t } from "@/constants/i18n";
import { getTheme, istDunklesThema, withAlpha } from "@/constants/theme";
import ApiService, { changeCryptoSecret, ensureCryptoUnlocked, ensureCryptoUnlockedWithBiometrics } from "@/services/ApiService";
import * as secureStore from "@/services/crypto/secureStore";
import * as keyManager from "@/services/crypto/keyManager";
import { toBase64 } from "@/services/crypto/encoding";
import { useAppStore } from "@/store/useAppStore";
import { HOME_ROUTE } from "@/constants/routes";
import { WrongEncryptionSecretError } from "@/services/crypto/rewrapPrivateKey";
import { checkPassword, passwordRuleMessageKey } from "@/constants/passwordPolicy";
import { PasswordRequirements } from "@/components/PasswordRequirements";

/**
 * Entsperrt die Ende-zu-Ende-Verschluesselung dieser Sitzung. Gezeigt wird der
 * Screen immer dann, wenn die Sitzung besteht, der KEK aber noch nicht
 * eingegeben wurde -- also nach einem Reload, fuer OIDC-Konten nach dem
 * Login-Umweg und nach dem Passwort-Wechsel. Ist noch kein Schluesselpaar
 * vorhanden (frisches OIDC-Konto), wird hier erstmals ein Entsperr-Code
 * gesetzt; das Passwort bzw. der Code verlaesst das Geraet nie.
 */
export default function EntsperrenScreen() {
  const insets = useSafeAreaInsets();
  const lang = useAppStore((s) => s.language);
  const theme = getTheme(useAppStore((s) => s.theme));
  const topPad = useTopPad();
  const selectedSchool = useAppStore((s) => s.selectedSchool);
  const user = useAppStore((s) => s.user);
  const userId = useAppStore((s) => s.user?.id);
  const displayName = selectedSchool?.name || APP_NAME;

  const [keyStatus, setKeyStatus] = useState<"loading" | "present" | "legacy" | "absent" | "error">("loading");
  const [keyLookupRetry, setKeyLookupRetry] = useState(0);
  const [secret, setSecret] = useState("");
  const [newSecret, setNewSecret] = useState("");
  const [confirmSecret, setConfirmSecret] = useState("");
  const [changeMode, setChangeMode] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [biometricsAvailable, setBiometricsAvailable] = useState(false);
  const [useBiometrics, setUseBiometrics] = useState(false);
  const [checkingBiometrics, setCheckingBiometrics] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [cooldownLoaded, setCooldownLoaded] = useState(false);
  const unlockInProgress = useRef(false);

  useEffect(() => {
    let cancelled = false;
    if (!userId) { setCooldownSeconds(0); setCooldownLoaded(true); return; }
    setCooldownLoaded(false);
    void secureStore.getUnlockCooldownMs(userId).then((ms) => {
      if (!cancelled) setCooldownSeconds(Math.ceil(ms / 1000));
    }).finally(() => { if (!cancelled) setCooldownLoaded(true); });
    return () => { cancelled = true; };
  }, [userId]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setTimeout(() => {
      setCooldownSeconds((remaining) => {
        const next = Math.max(0, remaining - 1);
        setError(next > 0 ? t("crypto.unlockCooldown", lang).replace("{seconds}", String(next)) : "");
        return next;
      });
    }, 1000);
    return () => clearTimeout(timer);
  }, [cooldownSeconds, lang]);

  useEffect(() => {
    let cancelled = false;
    setKeyStatus("loading");
    ApiService.getMyCryptoKey()
      .then((data) => {
        if (!cancelled) setKeyStatus(data.hasKeypair ? data.cryptoSecretConfigured ? "present" : "legacy" : "absent");
      })
      .catch(() => {
        if (!cancelled) setKeyStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [keyLookupRetry]);

  useEffect(() => {
    if (!userId || Platform.OS === "web" || keyStatus !== "present") return;
    let cancelled = false;
    void (async () => {
      try {
        const [enabled, hasHardware, enrolled] = await Promise.all([
          secureStore.isBiometricUnlockEnabled(userId),
          LocalAuthentication.hasHardwareAsync(),
          LocalAuthentication.isEnrolledAsync(),
        ]);
        if (cancelled) return;
        setBiometricsAvailable(hasHardware && enrolled);
        setUseBiometrics(enabled && hasHardware && enrolled);
        if (enabled && hasHardware && enrolled) {
          setCheckingBiometrics(true);
          try {
            const unlocked = await ensureCryptoUnlockedWithBiometrics(t("crypto.biometricPrompt", lang));
            if (unlocked && !cancelled) {
              await secureStore.clearUnlockFailures(userId);
              router.replace(HOME_ROUTE);
            }
          } catch {
            // A canceled biometric prompt leaves password unlock available.
          } finally {
            if (!cancelled) setCheckingBiometrics(false);
          }
        }
      } catch {
        if (!cancelled) setBiometricsAvailable(false);
      }
    })();
    return () => { cancelled = true; };
  }, [userId, keyStatus, lang]);

  async function handleUnlock() {
    if (unlockInProgress.current || !cooldownLoaded || cooldownSeconds > 0) return;
    if ((keyStatus === "present" || keyStatus === "legacy") && !secret.trim()) return;
    if (keyStatus === "legacy" || keyStatus === "absent" || changeMode) {
      const policy = checkPassword(newSecret, {
        email: user?.email,
        username: user?.iservUsername,
        firstName: user?.firstName,
        lastName: user?.lastName,
      });
      if (!policy.ok) {
        setError(t(passwordRuleMessageKey(policy.firstFailed!), lang));
        return;
      }
      if (newSecret !== confirmSecret) {
        setError(t("crypto.secretMismatch", lang));
        return;
      }
    }
    unlockInProgress.current = true;
    setBusy(true);
    setError("");
    try {
      if (keyStatus === "legacy" || changeMode) await changeCryptoSecret(secret, newSecret);
      else if (keyStatus === "absent") await ensureCryptoUnlocked(newSecret);
      else await ensureCryptoUnlocked(secret);
      if (userId && biometricsAvailable) {
        try {
          if (useBiometrics) {
            const kek = keyManager.getKek();
            if (kek) await secureStore.writeBiometricUnlockKey(userId, toBase64(kek), t("crypto.biometricPrompt", lang));
          } else {
            await secureStore.clearBiometricUnlockKey(userId);
          }
        } catch {
          // The password unlock still succeeds if this device cannot save a biometric key.
        }
      }
      if (userId) await secureStore.clearUnlockFailures(userId);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace(HOME_ROUTE);
    } catch (err) {
      if (err instanceof WrongEncryptionSecretError) {
        const delay = userId ? await secureStore.recordFailedUnlock(userId) : 0;
        const seconds = Math.ceil(delay / 1000);
        setCooldownSeconds(seconds);
        setError(seconds > 0
          ? t("crypto.unlockCooldown", lang).replace("{seconds}", String(seconds))
          : t("crypto.wrongSecret", lang));
      } else {
        setError(t("crypto.unlockFailed", lang));
      }
    } finally {
      setBusy(false);
      unlockInProgress.current = false;
    }
  }

  const dunkel = istDunklesThema(theme.background);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <KeyboardAwareScrollViewCompat
        contentContainerStyle={[styles.scroll, { paddingTop: topPad + 40, paddingBottom: insets.bottom + 40 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        <View style={styles.header}>
          <MedicalCross size={48} color={theme.tint} animate />
          <Text style={[styles.title, { color: theme.text }]}>{displayName}</Text>
        </View>

        {checkingBiometrics && (
          <View style={styles.biometricCheck} accessibilityLiveRegion="polite">
            <ActivityIndicator color={theme.tint} size="small" />
            <Text style={[styles.biometricText, { color: theme.textSecondary }]}>
              {t("crypto.biometricPrompt", lang)}
            </Text>
          </View>
        )}

        <View style={[styles.card, appleCardStyle(theme)]}>
          <View style={styles.iconRow}>
            <View style={[styles.iconBox, { backgroundColor: theme.tintLight }]}>
              <Ionicons name="lock-closed-outline" size={22} color={theme.tint} />
            </View>
            <View style={styles.copy}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>
                {keyStatus === "absent"
                  ? t("crypto.setupTitle", lang)
                  : keyStatus === "legacy"
                    ? t("crypto.migrateTitle", lang)
                  : keyStatus === "present"
                    ? t("crypto.lockedTitle", lang)
                    : keyStatus === "loading"
                      ? t("crypto.keyStatusLoading", lang)
                      : t("common.error", lang)}
              </Text>
              <Text style={[styles.cardBody, { color: theme.textSecondary }]}>
                {keyStatus === "absent"
                  ? t("crypto.setupDesc", lang)
                  : keyStatus === "legacy"
                    ? t("crypto.migrateDesc", lang)
                  : keyStatus === "present"
                    ? t("crypto.lockedDesc", lang)
                    : keyStatus === "loading"
                      ? t("crypto.keyStatusLoading", lang)
                      : t("crypto.keyStatusError", lang)}
              </Text>
            </View>
          </View>

          {keyStatus === "loading" ? (
            <ActivityIndicator color={theme.tint} style={{ marginTop: 8 }} />
          ) : keyStatus === "error" ? (
            <Pressable
              onPress={() => setKeyLookupRetry((attempt) => attempt + 1)}
              style={styles.lookupRetry}
              accessibilityRole="button"
              accessibilityLabel={t("common.retry", lang)}
            >
              <Ionicons name="refresh-outline" size={18} color={theme.tint} />
              <Text style={[styles.lookupRetryText, { color: theme.tint }]}>{t("common.retry", lang)}</Text>
            </Pressable>
          ) : (
          <>
          {biometricsAvailable && keyStatus === "present" && (
            <Pressable
              onPress={() => setUseBiometrics((current) => !current)}
              style={styles.biometricOption}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: useBiometrics }}
              accessibilityLabel={t("crypto.enableBiometric", lang)}
            >
              <Ionicons
                name={useBiometrics ? "checkbox" : "square-outline"}
                size={20}
                color={useBiometrics ? theme.tint : theme.textTertiary}
              />
              <Text style={[styles.biometricText, { color: theme.textSecondary }]}>
                {t("crypto.enableBiometric", lang)}
              </Text>
            </Pressable>
          )}

          {keyStatus !== "absent" && (
            <>
              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
                {keyStatus === "legacy" ? t("crypto.currentSecret", lang) : t("crypto.secret", lang)}
              </Text>
              <View style={[styles.secretRow, { borderColor: theme.inputBorder, backgroundColor: theme.inputBackground }]}>
                <TextInput
                  value={secret}
                  onChangeText={setSecret}
                  placeholder={keyStatus === "legacy" ? t("crypto.currentSecretPlaceholder", lang) : t("crypto.secretPlaceholder", lang)}
                  placeholderTextColor={theme.textTertiary}
                  secureTextEntry={!showSecret}
                  autoCapitalize="none"
                  autoCorrect={false}
                  onSubmitEditing={handleUnlock}
                  style={[styles.secretInput, { color: theme.text }]}
                />
                <Pressable
                  onPress={() => setShowSecret((v) => !v)}
                  hitSlop={8}
                  style={styles.secretToggle}
                >
                  <Ionicons name={showSecret ? "eye-off-outline" : "eye-outline"} size={20} color={theme.textTertiary} />
                </Pressable>
              </View>
            </>
          )}

          {(keyStatus === "absent" || keyStatus === "legacy" || changeMode) && (
            <>
              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>{t("crypto.newSecret", lang)}</Text>
              <TextInput
                value={newSecret}
                onChangeText={setNewSecret}
                placeholder={t("crypto.newSecretPlaceholder", lang)}
                placeholderTextColor={theme.textTertiary}
                secureTextEntry={!showSecret}
                autoCapitalize="none"
                autoCorrect={false}
                style={[styles.secretInput, styles.confirmInput, { color: theme.text, borderColor: theme.inputBorder, backgroundColor: theme.inputBackground }]}
              />
              <PasswordRequirements
                password={newSecret}
                context={{ email: user?.email, username: user?.iservUsername, firstName: user?.firstName, lastName: user?.lastName }}
                theme={theme}
                lang={lang}
              />
              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>{t("crypto.confirmSecret", lang)}</Text>
              <TextInput
                value={confirmSecret}
                onChangeText={setConfirmSecret}
                placeholder={t("crypto.confirmSecretPlaceholder", lang)}
                placeholderTextColor={theme.textTertiary}
                secureTextEntry={!showSecret}
                autoCapitalize="none"
                autoCorrect={false}
                onSubmitEditing={handleUnlock}
                style={[styles.secretInput, styles.confirmInput, { color: theme.text, borderColor: theme.inputBorder, backgroundColor: theme.inputBackground }]}
              />
              <Text style={[styles.warningText, { color: theme.textSecondary }]}>{t("crypto.secretRecoveryWarning", lang)}</Text>
            </>
          )}

          {keyStatus === "present" && !changeMode && (
            <Pressable onPress={() => setChangeMode(true)} accessibilityRole="button" style={styles.changeSecretButton}>
              <Text style={[styles.changeSecretText, { color: theme.tint }]}>{t("crypto.changeSecret", lang)}</Text>
            </Pressable>
          )}
          {keyStatus === "present" && changeMode && (
            <Pressable onPress={() => { setChangeMode(false); setSecret(""); setNewSecret(""); setConfirmSecret(""); setError(""); }} accessibilityRole="button" style={styles.changeSecretButton}>
              <Text style={[styles.changeSecretText, { color: theme.textSecondary }]}>{t("common.cancel", lang)}</Text>
            </Pressable>
          )}

          {!!error && (
            <View style={[styles.errorBox, { backgroundColor: withAlpha(theme.danger, 0.1) }]}>
              <Ionicons name="alert-circle" size={18} color={theme.danger} />
              <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
            </View>
          )}

          <Pressable
            disabled={busy || !cooldownLoaded || cooldownSeconds > 0 || ((keyStatus === "present" || keyStatus === "legacy") && !secret.trim()) || ((keyStatus === "legacy" || keyStatus === "absent" || changeMode) && (!newSecret.trim() || !confirmSecret.trim()))}
            onPress={handleUnlock}
            style={({ pressed }) => [
              styles.unlockBtn,
              { backgroundColor: theme.tint, opacity: busy ? 0.7 : pressed ? 0.9 : 1 },
            ]}
          >
            {busy ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <>
                <Ionicons name="key-outline" size={18} color="#fff" />
                <Text style={styles.unlockBtnText}>
                  {keyStatus === "absent" ? t("crypto.setupButton", lang) : keyStatus === "legacy" ? t("crypto.migrateButton", lang) : changeMode ? t("crypto.migrateButton", lang) : t("crypto.unlockButton", lang)}
                </Text>
              </>
            )}
          </Pressable>
          </>
          )}
        </View>
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingHorizontal: 24, alignItems: "center" },
  header: { width: "100%", maxWidth: 400, alignItems: "flex-start", gap: 10, marginBottom: 24 },
  title: { fontSize: 23, fontFamily: "Inter_600SemiBold" },
  card: {
    width: "100%",
    maxWidth: 400,
    padding: 20,
    gap: 14,
  },
  iconRow: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  iconBox: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  copy: { flex: 1, gap: 4 },
  cardTitle: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  cardBody: { fontSize: 13, lineHeight: 19, fontFamily: "Inter_400Regular" },
  fieldLabel: { fontSize: 13, fontFamily: "Inter_600SemiBold", marginTop: 4 },
  biometricOption: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10 },
  biometricCheck: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, marginBottom: 20 },
  biometricText: { fontSize: 14, fontFamily: "Inter_500Medium" },
  lookupRetry: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  lookupRetryText: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  secretRow: {
    minHeight: 50,
    borderWidth: 1,
    borderRadius: 13,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
  },
  secretInput: { flex: 1, fontSize: 16, fontFamily: "Inter_400Regular" },
  confirmInput: { minHeight: 50, borderWidth: 1, borderRadius: 13, paddingHorizontal: 14 },
  warningText: { fontSize: 12, lineHeight: 18, fontFamily: "Inter_400Regular" },
  changeSecretButton: { minHeight: 44, justifyContent: "center", alignItems: "center" },
  changeSecretText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  secretToggle: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  errorBox: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12, borderRadius: 10 },
  errorText: { flex: 1, fontSize: 13, lineHeight: 18, fontFamily: "Inter_400Regular" },
  unlockBtn: {
    minHeight: 52,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  unlockBtnText: { fontSize: 16, fontFamily: "Inter_600SemiBold", color: "#fff" },
});
