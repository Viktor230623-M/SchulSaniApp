import { Ionicons } from "@expo/vector-icons";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import * as Linking from "expo-linking";
import { router, useLocalSearchParams, type Href } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  TextInput,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MedicalCross } from "@/components/MedicalCross";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { useTopPad } from "@/hooks/useTopPad";
import { APP_NAME } from "@/constants/appConfig";
import { t } from "@/constants/i18n";
import { getTheme, istDunklesThema, withAlpha } from "@/constants/theme";
import ApiService, { AuthError, syncCryptoLockState, type AuthProviderInfo, type PublicSchool } from "@/services/ApiService";
import { useAppStore } from "@/store/useAppStore";
import { HOME_ROUTE } from "@/constants/routes";

async function createHandoffVerifier(): Promise<string> {
  const bytes = await Crypto.getRandomBytesAsync(32);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function createHandoffChallenge(verifier: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
    encoding: Crypto.CryptoEncoding.HEX,
  });
}

function providerVisual(provider: AuthProviderInfo): { icon: keyof typeof Ionicons.glyphMap; color: string } {
  switch (provider.key) {
    case "google":
      return { icon: "logo-google", color: "#EA4335" };
    case "microsoft":
      return { icon: "logo-microsoft", color: "#00A4EF" };
    case "apple":
      return { icon: "logo-apple", color: "#000000" };
    default:
      return { icon: "arrow-forward-circle-outline", color: "#6B7280" };
  }
}

export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const lang = useAppStore((s) => s.language);
  const theme = getTheme(useAppStore((s) => s.theme));
  const login = useAppStore((s) => s.login);
  const setToken = useAppStore((s) => s.setToken);
  const [schools, setSchools] = useState<PublicSchool[] | null>(null);
  const [schoolsFailed, setSchoolsFailed] = useState(false);
  const [multiTenant, setMultiTenant] = useState(false);
  const selectedSchool = useAppStore((s) => s.selectedSchool);
  const setSelectedSchool = useAppStore((s) => s.setSelectedSchool);
  const [providers, setProviders] = useState<AuthProviderInfo[] | null>(null);
  const [providersFailed, setProvidersFailed] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<AuthProviderInfo | null>(null);
  const [redirecting, setRedirecting] = useState(false);
  const [redirectError, setRedirectError] = useState("");
  // Der OIDC-Rueckweg landet ohne Sitzung wieder hier, wenn die Adresse zu
  // einem anderen Konto gehoert -- der Grund reist als Parameter mit.
  const { fehler, email: fehlerEmail, chooseAccount } = useLocalSearchParams<{ fehler?: string; email?: string; chooseAccount?: string }>();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [resendState, setResendState] = useState<"idle" | "sending" | "sent">("idle");
  const [konfliktEmailState, setKonfliktEmailState] = useState("");

  useEffect(() => {
    if (Platform.OS === "web" && chooseAccount === "1") {
      router.replace("/konto-auswaehlen" as Href);
      return;
    }
    if (fehler === "email-konflikt") setRedirectError(t("auth.emailKonflikt", lang));
    if (fehler === "freischaltung") router.replace("/freischaltung-warten?via=oidc");
    if (fehler === "fehlgeschlagen") setRedirectError(t("auth.loginFailed", lang));
  }, [fehler, lang, chooseAccount]);

  // Die blockierte Adresse aus dem OIDC-Ruecksprung oder dem nativen
  // Apple-Login: Bestaetigungsmail fuer das bestehende, unbestaetigte Konto
  // erneut anfordern.
  const konfliktEmail = (typeof fehlerEmail === "string" ? fehlerEmail.trim() : "") || konfliktEmailState;
  async function resendKonfliktMail() {
    if (!konfliktEmail || resendState === "sending") return;
    setResendState("sending");
    try {
      await ApiService.resendLocalVerification(konfliktEmail, selectedSchoolId);
      setResendState("sent");
      setRedirectError("");
    } catch (err) {
      setRedirectError(err instanceof Error ? err.message : t("auth.verifyFailed", lang));
      setResendState("idle");
    }
  }

  // Im Cloud-Betrieb beginnt die Anmeldung mit der Wahl der Schule; erst
  // danach werden die Anmeldewege geladen. Im Selbsthosting gibt es genau
  // eine Schule (oder gar keine Eintraege) — der Waehler bleibt verborgen.
  useEffect(() => {
    let cancelled = false;
    ApiService.getSchools()
      .then((result) => {
        if (cancelled) return;
        setMultiTenant(result.multiTenant);
        setSchools(result.schools);
        setSchoolsFailed(false);
      })
      .catch(() => {
        if (cancelled) return;
        setSchoolsFailed(true);
        setSchools([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedSchoolId = selectedSchool?.id ?? undefined;

  function loadProviders() {
    ApiService.getAuthProviders(selectedSchoolId)
      .then(({ providers: list }) => {
        if (list.length === 0) throw new Error("Keine Anmeldewege konfiguriert");
        setProviders(list);
        if (list.length === 1) setSelectedProvider(list[0]);
      })
      .catch(() => {
        setProvidersFailed(true);
        setProviders([]);
      });
  }

  // Sobald feststeht, ob ein Schul-Waehler noetig ist, die Anmeldewege laden:
  // Selbsthosting, genau eine Schule oder bereits gewaehlte Schule → direkt
  // weiter. Der Effekt reagiert auch auf die persistierte Auswahl (AsyncStorage
  // hydriert asynchron), damit eine fruehere Wahl den Waehler nicht blockiert.
  const showSchoolPicker = multiTenant && schools !== null && schools.length > 1 && !selectedSchool;
  useEffect(() => {
    if (schools === null) return;
    if (showSchoolPicker) return;
    loadProviders();
    // schools/showSchoolPicker bewusst nicht in den Dependencies: Die
    // Anmeldewege sollen nicht bei jedem Neu-Render neu geladen werden.
  }, [schools !== null, showSchoolPicker, selectedSchoolId]);

  // Genau eine Schule im Cloud-Betrieb: automatisch vorauswaehlen, damit
  // auch dort kein Waehler aufpoppt.
  useEffect(() => {
    if (schools !== null && schools.length === 1 && !selectedSchool) {
      setSelectedSchool({ id: schools[0]!.id, name: schools[0]!.name });
    }
  }, [schools, selectedSchool]);

  function pickSchool(school: PublicSchool) {
    // Der Effekt auf selectedSchoolId laedt die Anmeldewege anschliessend.
    setSelectedSchool({ id: school.id, name: school.name });
    setProviders(null);
    setSelectedProvider(null);
  }

  async function handleAppleNative() {
    if (!selectedProvider || selectedProvider.key !== "apple" || Platform.OS !== "ios") return;
    if (redirecting) return;
    setRedirectError("");
    setRedirecting(true);
    try {
      // Im Simulator und in Expo Go gibt es die Apple-Anmeldung nicht; dann
      // faellt der Login auf den Web-Redirect zurueck statt still zu scheitern.
      if (!(await AppleAuthentication.isAvailableAsync())) {
        setRedirecting(false);
        await handleRedirect(selectedProvider);
        return;
      }
      const nonce = await ApiService.startAppleNative();
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
        nonce,
      });
      if (!credential.identityToken) {
        setRedirectError(t("auth.redirectFailed", lang));
        return;
      }
      const restored = await ApiService.completeAppleNative({
        identityToken: credential.identityToken,
        nonce,
        fullName: credential.fullName
          ? {
              givenName: credential.fullName.givenName ?? undefined,
              familyName: credential.fullName.familyName ?? undefined,
            }
          : undefined,
        email: credential.email ?? undefined,
        schoolId: selectedSchoolId,
      });
      if ("requiresAccountSelection" in restored) {
        router.replace("/konto-auswaehlen" as Href);
        return;
      }
      setToken(restored.token);
      login(restored.user);
      // Apple/OIDC ist ohne Passwort: Die Verschluesselung muss separat
      // entsperrt werden (Entsperr-Code) -- der Zustand entscheidet den Guard.
      await syncCryptoLockState();
      router.replace(restored.user.profileConfirmedAt === null ? "/name-bestaetigen" : HOME_ROUTE);
    } catch (err) {
      if (err && typeof err === "object" && "code" in err && err.code === "ERR_REQUEST_CANCELED") {
        // Nutzer hat den Dialog abgebrochen -- kein Fehler, kein Text.
      } else if (err instanceof AuthError && err.handoff) {
        // Neues Konto auf einer Instanz mit Schul-Zugangscode: der einmalige
        // Handoff fuehrt in den Schul-Code-Screen statt in die App.
        router.replace({ pathname: "/schul-code", params: { handoff: err.handoff } });
      } else if (err instanceof AuthError && err.email) {
        // Die Adresse gehoert zu einem nie bestaetigten Konto: die App
        // zeigt die Meldung und bietet an, die Bestaetigungsmail neu
        // anzufordern.
        setRedirectError(err.message);
        setKonfliktEmailState(err.email);
      } else {
        const msg = err instanceof Error ? err.message : "";
        if (msg.includes("Freischaltung")) {
          router.replace("/freischaltung-warten?via=oidc");
        } else {
          setRedirectError(msg || t("auth.redirectFailed", lang));
        }
      }
    } finally {
      setRedirecting(false);
    }
  }

  async function handleLocalLogin() {
    if (!selectedProvider || selectedProvider.type !== "local") return;
    setRedirectError("");
    setRedirecting(true);
    try {
      const restored = await ApiService.loginLocal(selectedProvider.key, username, password, selectedSchoolId);
      if ("requiresAccountSelection" in restored) {
        router.replace("/konto-auswaehlen" as Href);
        return;
      }
      setToken(restored.token);
      login(restored.user);
      router.replace(restored.user.mustChangePassword ? "/passwort-wechseln" : restored.user.profileConfirmedAt === null ? "/name-bestaetigen" : HOME_ROUTE);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("Freischaltung")) {
        router.replace("/freischaltung-warten?via=oidc");
      } else {
        setRedirectError(msg || t("auth.loginFailed", lang));
      }
    } finally {
      setRedirecting(false);
    }
  }

  async function handleRedirect(provider: AuthProviderInfo) {
    setRedirectError("");
    setRedirecting(true);

    try {
      const returnUrl = Platform.OS === "web" ? undefined : Linking.createURL("login");
      const verifier = Platform.OS === "web" ? undefined : await createHandoffVerifier();
      const challenge = verifier ? await createHandoffChallenge(verifier) : undefined;
      const startUrl = ApiService.getProviderStartUrl(provider.key, returnUrl, challenge, selectedSchoolId);

      if (Platform.OS === "web") {
        window.location.href = startUrl;
        return;
      }

      const result = await WebBrowser.openAuthSessionAsync(startUrl, returnUrl!);
      if (result.type !== "success") {
        setRedirecting(false);
        if (result.type !== "cancel" && result.type !== "dismiss") {
          setRedirectError(t("auth.redirectFailed", lang));
        }
        return;
      }

      const callback = result.url ? Linking.parse(result.url) : null;
      const code = typeof callback?.queryParams?.code === "string" ? callback.queryParams.code : null;
      const joinCodeHandoff = typeof callback?.queryParams?.handoff === "string" ? callback.queryParams.handoff : null;
      setRedirecting(false);
      if (callback?.queryParams?.fehler === "email-konflikt") {
        setRedirectError(t("auth.emailKonflikt", lang));
        const cbEmail = typeof callback.queryParams?.email === "string" ? callback.queryParams.email.trim() : "";
        if (cbEmail) setKonfliktEmailState(cbEmail);
        return;
      }
      if (callback?.queryParams?.fehler === "freischaltung") {
        router.replace("/freischaltung-warten?via=oidc");
        return;
      }
      if (callback?.queryParams?.fehler === "fehlgeschlagen") {
        setRedirectError(t("auth.loginFailed", lang));
        return;
      }
      if (joinCodeHandoff) {
        // Neues Konto auf einer Instanz mit Schul-Zugangscode: die App zeigt
        // den Schul-Code-Screen, der den einmaligen Handoff einloest.
        router.replace({ pathname: "/schul-code", params: { handoff: joinCodeHandoff } });
        return;
      }
      const restored = code && verifier ? await ApiService.exchangeNativeSession(code, verifier) : null;
      if (!restored) {
        setRedirectError(t("auth.redirectFailed", lang));
        return;
      }
      if ("accountSelection" in restored) {
        router.replace("/konto-auswaehlen" as Href);
        return;
      }

      setToken(restored.token);
      login(restored.user);
      await syncCryptoLockState();
      router.replace(restored.user.profileConfirmedAt === null ? "/name-bestaetigen" : HOME_ROUTE);
    } catch {
      setRedirecting(false);
      setRedirectError(t("auth.redirectFailed", lang));
    }
  }

  const topPad = useTopPad();
  const showProviderList = !showSchoolPicker && providers !== null && providers.length > 1 && selectedProvider === null;
  const selectedVisual = selectedProvider ? providerVisual(selectedProvider) : null;
  const isLocal = selectedProvider?.type === "local";
  const istAppleNativ = selectedProvider?.key === "apple" && Platform.OS === "ios";
  const dunkel = istDunklesThema(theme.background);
  // Ohne gewaehlte Schule (Login/Onboarding) steht der App-Name, nie ein
  // hartkodierter Schulname aus der Build-Zeit-Konfiguration.
  const displayName = selectedSchool?.name || APP_NAME;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <KeyboardAwareScrollViewCompat
        contentContainerStyle={[styles.scroll, { paddingTop: topPad + 40, paddingBottom: insets.bottom + 40 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <MedicalCross size={64} color={theme.tint} animate />
          <Text style={[styles.appName, { color: theme.text }]}>{displayName}</Text>
          <Text style={[styles.appSubtitle, { color: theme.textSecondary }]}>
            {t("auth.adminSystem", lang)}
            {selectedProvider ? ` · ${selectedProvider.displayName}` : ""}
          </Text>
        </View>

        {schoolsFailed && (
          <View style={[styles.noticeCard, { backgroundColor: theme.card, borderColor: theme.warning }]}>
            <Ionicons name="warning-outline" size={18} color={theme.warning} />
            <Text style={[styles.noticeText, { color: theme.textSecondary }]}>
              {t("auth.providersLoadFailed", lang)}
            </Text>
          </View>
        )}

        {providersFailed && !showSchoolPicker && (
          <View style={[styles.noticeCard, { backgroundColor: theme.card, borderColor: theme.warning }]}>
            <Ionicons name="warning-outline" size={18} color={theme.warning} />
            <Text style={[styles.noticeText, { color: theme.textSecondary }]}>
              {t("auth.providersLoadFailed", lang)}
            </Text>
          </View>
        )}

        {showSchoolPicker && (
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
            <Text style={[styles.title, { color: theme.text }]}>{t("auth.chooseSchool", lang)}</Text>
            <Text style={[styles.body, { color: theme.textSecondary }]}>{t("auth.chooseSchoolBody", lang)}</Text>
            {schools!.map((school) => (
              <Pressable
                key={school.id}
                accessibilityRole="button"
                accessibilityLabel={school.name}
                onPress={() => pickSchool(school)}
                style={({ pressed }) => [
                  styles.providerRow,
                  { borderColor: theme.inputBorder, backgroundColor: theme.inputBackground, opacity: pressed ? 0.8 : 1 },
                ]}
              >
                <Ionicons name="school-outline" size={20} color={theme.tint} />
                <Text style={[styles.providerText, { color: theme.text }]}>{school.name}</Text>
                <Ionicons name="chevron-forward" size={18} color={theme.textTertiary} />
              </Pressable>
            ))}
          </View>
        )}

        {selectedSchool && multiTenant && !showSchoolPicker && schools !== null && schools.length > 1 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("auth.chooseSchool", lang)}
            onPress={() => {
              setSelectedSchool(null);
              setSelectedProvider(null);
              setProviders(null);
            }}
            style={styles.backRow}
          >
            <Ionicons name="chevron-back" size={18} color={theme.tint} />
            <Text style={[styles.backText, { color: theme.tint }]}>{t("auth.chooseSchool", lang)}</Text>
          </Pressable>
        )}

        {showProviderList && (
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
            <Text style={[styles.title, { color: theme.text }]}>{t("auth.chooseProvider", lang)}</Text>
            {providers.map((provider) => {
              const visual = providerVisual(provider);
              return (
                <Pressable
                  key={provider.key}
                  accessibilityRole="button"
                  accessibilityLabel={provider.displayName}
                  onPress={() => setSelectedProvider(provider)}
                  disabled={redirecting}
                  style={({ pressed }) => [
                    styles.providerRow,
                    { borderColor: theme.inputBorder, backgroundColor: theme.inputBackground, opacity: redirecting ? 0.6 : pressed ? 0.8 : 1 },
                  ]}
                >
                  <Ionicons name={visual.icon} size={20} color={visual.color} />
                  <Text style={[styles.providerText, { color: theme.text }]}>{provider.displayName}</Text>
                  <Ionicons name="chevron-forward" size={18} color={theme.textTertiary} />
                </Pressable>
              );
            })}
          </View>
        )}

        {selectedProvider && (
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
            {providers && providers.length > 1 && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("auth.backToProviders", lang)}
                onPress={() => setSelectedProvider(null)}
                style={styles.backRow}
              >
                <Ionicons name="chevron-back" size={18} color={theme.tint} />
                <Text style={[styles.backText, { color: theme.tint }]}>{t("auth.backToProviders", lang)}</Text>
              </Pressable>
            )}

            <View style={styles.providerHeader}>
              <View style={[styles.providerIcon, { backgroundColor: theme.inputBackground }]}>
                <Ionicons name={selectedVisual!.icon} size={22} color={selectedVisual!.color} />
              </View>
              <View style={styles.providerCopy}>
                <Text style={[styles.title, { color: theme.text }]}>
                  {isLocal ? t("auth.login", lang) : t("auth.providerLogin", lang).replace("{provider}", selectedProvider.displayName)}
                </Text>
                <Text style={[styles.body, { color: theme.textSecondary }]}>
                  {isLocal ? t("auth.providerNote", lang).replace("{provider}", selectedProvider.displayName) : t("auth.providerNote", lang).replace("{provider}", selectedProvider.displayName)}
                </Text>
              </View>
            </View>

            {isLocal && (
              <View style={styles.localFields}>
                <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>{t("auth.username", lang)}</Text>
                <TextInput
                  value={username}
                  onChangeText={setUsername}
                  placeholder={t("auth.username", lang)}
                  placeholderTextColor={theme.textTertiary}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="username"
                  accessibilityLabel={t("auth.username", lang)}
                  style={[styles.localInput, { color: theme.text, borderColor: theme.inputBorder, backgroundColor: theme.inputBackground }]}
                />
                <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>{t("auth.password", lang)}</Text>
                <View style={styles.passwordRow}>
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    placeholder={t("auth.password", lang)}
                    placeholderTextColor={theme.textTertiary}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="password"
                    accessibilityLabel={t("auth.password", lang)}
                    onSubmitEditing={handleLocalLogin}
                    style={[styles.localInput, styles.passwordInput, { color: theme.text, borderColor: theme.inputBorder, backgroundColor: theme.inputBackground }]}
                  />
                  <Pressable accessibilityRole="button" accessibilityLabel={showPassword ? t("auth.hidePassword", lang) : t("auth.showPassword", lang)} onPress={() => setShowPassword((visible) => !visible)} style={styles.passwordToggle}>
                    <Ionicons name={showPassword ? "eye-off-outline" : "eye-outline"} size={20} color={theme.textTertiary} />
                  </Pressable>
                </View>
                <Pressable accessibilityRole="link" onPress={() => router.push("/passwort-vergessen")} style={styles.localLink}>
                  <Text style={[styles.localLinkText, { color: theme.tint }]}>{t("auth.forgotPassword", lang)}</Text>
                </Pressable>
              </View>
            )}

            {!!redirectError && (
              <View style={[styles.errorBox, { backgroundColor: withAlpha(theme.danger, 0.1) }]}>
                <Ionicons name="alert-circle" size={18} color={theme.danger} />
                <Text style={[styles.errorText, { color: theme.danger }]}>{redirectError}</Text>
              </View>
            )}

            {istAppleNativ ? (
              // Apple schreibt vor, dass die Anmeldung mit Apple auf iOS ueber
              // die native Schaltflaeche laeuft, nicht ueber eine eigene.
              <AppleAuthentication.AppleAuthenticationButton
                buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
                buttonStyle={
                  dunkel
                    ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE_OUTLINE
                    : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
                }
                cornerRadius={12}
                onPress={handleAppleNative}
                style={styles.appleButton}
              />
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("auth.providerLogin", lang).replace("{provider}", selectedProvider.displayName)}
                onPress={() => (isLocal ? handleLocalLogin() : handleRedirect(selectedProvider))}
                disabled={redirecting || (isLocal && (!username || !password))}
                style={({ pressed }) => [
                  styles.loginButton,
                  { backgroundColor: theme.tint, opacity: redirecting || (isLocal && (!username || !password)) ? 0.7 : pressed ? 0.9 : 1 },
                ]}
              >
                {redirecting ? (
                  <View style={styles.loadingRow}>
                    <ActivityIndicator color="#fff" size="small" />
                    <Text style={styles.loginButtonText}>{t("auth.redirecting", lang)}</Text>
                  </View>
                ) : (
                  <Text style={styles.loginButtonText}>
                    {isLocal ? t("auth.loginButton", lang) : t("auth.providerLogin", lang).replace("{provider}", selectedProvider.displayName)}
                  </Text>
                )}
              </Pressable>
            )}
            {isLocal && (
              <Pressable accessibilityRole="link" onPress={() => router.push("/registrieren")} style={styles.localLink}>
                <Text style={[styles.localLinkText, { color: theme.text, textDecorationLine: "underline" }]}>{t("auth.register", lang)}</Text>
              </Pressable>
            )}
          </View>
        )}

        <View style={styles.footer}>
          {konfliktEmail && resendState !== "sent" && (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={t("auth.resendVerification", lang)}
              onPress={resendKonfliktMail}
              disabled={resendState === "sending"}
              style={styles.footerLink}
            >
              <Ionicons name="mail-unread-outline" size={17} color={theme.tint} />
              <Text style={[styles.footerLinkText, { color: theme.tint, textDecorationLine: "underline" }]}>
                {resendState === "sending" ? t("auth.redirecting", lang) : t("auth.resendVerification", lang)}
              </Text>
            </Pressable>
          )}
          {konfliktEmail && resendState === "sent" && (
            <Text style={[styles.noticeText, { color: theme.textSecondary, textAlign: "center" }]}>{t("auth.resendSuccess", lang)}</Text>
          )}
          {schools !== null && schools.length > 0 && (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={t("auth.loginWithSchoolId", lang)}
              onPress={() => router.push("/schul-id")}
              style={styles.footerLink}
            >
              <Ionicons name="key-outline" size={17} color={theme.tint} />
              <Text style={[styles.footerLinkText, { color: theme.text, textDecorationLine: "underline" }]}>{t("auth.loginWithSchoolId", lang)}</Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={t("auth.schoolNotIncluded", lang)}
            onPress={() => router.push("/lizenz")}
            style={styles.footerLink}
          >
            <Ionicons name="help-circle-outline" size={17} color={theme.tint} />
            <Text style={[styles.footerLinkText, { color: theme.text, textDecorationLine: "underline" }]}>{t("auth.schoolNotIncluded", lang)}</Text>
          </Pressable>
        </View>
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingHorizontal: 24, alignItems: "center" },
  header: { alignItems: "center", gap: 8, marginBottom: 32 },
  appName: { fontSize: 26, fontFamily: "Inter_700Bold", marginTop: 12 },
  appSubtitle: { fontSize: 13, fontFamily: "Inter_400Regular" },
  card: {
    width: "100%",
    maxWidth: 400,
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    gap: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
    marginBottom: 16,
  },
  noticeCard: {
    width: "100%",
    maxWidth: 400,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 16,
  },
  noticeText: { fontSize: 13, fontFamily: "Inter_400Regular", flex: 1 },
  title: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  body: { fontSize: 13, lineHeight: 19, fontFamily: "Inter_400Regular" },
  providerRow: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  providerText: { flex: 1, fontSize: 15, fontFamily: "Inter_500Medium" },
  backRow: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4 },
  backText: { fontSize: 13, fontFamily: "Inter_500Medium" },
  providerHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  providerIcon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  providerCopy: { flex: 1, gap: 4 },
  errorBox: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12, borderRadius: 10 },
  errorText: { flex: 1, fontSize: 13, lineHeight: 18, fontFamily: "Inter_400Regular" },
  loginButton: { minHeight: 52, paddingHorizontal: 16, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  appleButton: { height: 52, width: "100%" },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  loginButtonText: { fontSize: 16, fontFamily: "Inter_600SemiBold", color: "#fff" },
  localFields: { gap: 10 },
  fieldLabel: { fontSize: 13, fontFamily: "Inter_600SemiBold", marginBottom: -4 },
  localInput: { minHeight: 50, borderWidth: 1, borderRadius: 13, paddingHorizontal: 14, fontSize: 16, fontFamily: "Inter_400Regular" },
  passwordRow: { position: "relative", justifyContent: "center" },
  passwordInput: { paddingRight: 52 },
  passwordToggle: { position: "absolute", right: 4, minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  localLink: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  localLinkText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  footer: { width: "100%", maxWidth: 400, alignItems: "center", gap: 2, marginTop: 8 },
  footerLink: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12 },
  footerLinkText: { fontSize: 13, fontFamily: "Inter_600SemiBold", textAlign: "center" },
});
