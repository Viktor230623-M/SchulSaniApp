function formatName(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
}

function formatFullName(firstName?: string, lastName?: string): string {
  if (!firstName || !lastName) return "—";
  return `${formatName(firstName)} ${formatName(lastName)}`;
}

import { Feather, Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import Constants from "expo-constants";
import { IMPRESSUM_URL, PRIVACY_URL, SCHOOL_NAME } from "@/constants/appConfig";
import { router, useLocalSearchParams } from "expo-router";
import type { Href } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  AppState,
  ActivityIndicator,
  Linking as NativeLinking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTopPad } from "@/hooks/useTopPad";
import { appleCardStyle } from "@/components/AppleSurface";
import { useRoles } from "@/hooks/useRoles";
import { t } from "@/constants/i18n";
import { getTheme, type ThemeColors, istDunklesThema, withAlpha } from "@/constants/theme";
import type { AppLanguage, ThemePreference, User } from "@/models";
import { confirmAction, notify } from "@/lib/dialog";
import ApiService, { type AuthIdentityInfo } from "@/services/ApiService";
import { hasIncidentDraftsForUser } from "@/services/incidentDraftStore";
import { enableWebPush, webPushState } from "@/services/WebPushService";
import {
  enableNativePushNotificationsFromSettings,
  getNativeNotificationPermissionState,
} from "@/services/PushNotificationService";
import { has, useAppStore } from "@/store/useAppStore";
import { HOME_ROUTE } from "@/constants/routes";

function RoleBadgeLarge({ label, bg, text }: { label: string; bg: string; text: string }) {
  return (
    <View style={[styles.roleBadgeLarge, { backgroundColor: bg, borderColor: text + "30" }]}>
      <Text style={[styles.roleBadgeLargeText, { color: text }]}>{label}</Text>
    </View>
  );
}

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const lang = useAppStore((s) => s.language);
  const themeKey = useAppStore((s) => s.theme);
  const theme = getTheme(themeKey);
  const user = useAppStore((s) => s.user);
  const setDefaultTheme = useAppStore((s) => s.setDefaultTheme);
  const themePreference = useAppStore((s) => s.themePreference);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const logout = useAppStore((s) => s.logout);
  const roles = useRoles();
  const linkParams = useLocalSearchParams<{ link?: string; section?: string }>();


  const [pushState, setPushState] = useState<
    "unsupported" | "needs-install" | "denied" | "granted" | "default"
  >("unsupported");
  const [pushActionBusy, setPushActionBusy] = useState(false);
  const [identities, setIdentities] = useState<AuthIdentityInfo[]>([]);
  const [providers, setProviders] = useState<Awaited<ReturnType<typeof ApiService.getAuthProviders>>["providers"]>([]);
  const [loadingIdentities, setLoadingIdentities] = useState(false);
  const [linkingProvider, setLinkingProvider] = useState<string | null>(null);
  const [removingIdentity, setRemovingIdentity] = useState<string | null>(null);
  const [identityError, setIdentityError] = useState(false);



  const [showCryptoDetails, setShowCryptoDetails] = useState(false);

  useEffect(() => {
    let active = true;
    const refresh = Platform.OS === "web" ? webPushState : getNativeNotificationPermissionState;
    const updatePushState = () => {
      void refresh().then((state) => {
        if (active) setPushState(state);
      }).catch(() => {
        if (active) setPushState("unsupported");
      });
    };
    updatePushState();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") updatePushState();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  async function loadIdentities() {
    if (!user) return;
    setLoadingIdentities(true);
    setIdentityError(false);
    try {
      setIdentities(await ApiService.getAuthIdentities());
    } catch {
      setIdentityError(true);
    } finally {
      setLoadingIdentities(false);
    }
  }

  useEffect(() => {
    void loadIdentities();
    ApiService.getAuthProviders().then(({ providers }) => setProviders(providers)).catch(() => setProviders([]));
  }, [user?.id]);

  useEffect(() => {
    const result = Array.isArray(linkParams.link) ? linkParams.link[0] : linkParams.link;
    if (result !== "success" && result !== "collision") return;
    notify(
      result === "success" ? t("settings.linkSuccess", lang) : t("settings.linkCollision", lang),
      result === "success" ? undefined : t("settings.linkFailed", lang),
    );
    void loadIdentities();
    router.replace("/settings");
  }, [linkParams.link, lang]);

  async function handleRemoveIdentity(identity: AuthIdentityInfo) {
    const confirmed = await confirmAction({
      title: t("settings.removeIdentityTitle", lang),
      message: t("settings.removeIdentityConfirm", lang).replace("{name}", identity.displayName),
      confirmLabel: t("settings.removeIdentityButton", lang),
      cancelLabel: t("common.cancel", lang),
      destructive: true,
    });
    if (!confirmed) return;
    setRemovingIdentity(identity.id);
    try {
      await ApiService.removeAuthIdentity(identity.id);
      await loadIdentities();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      await notify(t("common.error", lang), err instanceof Error ? err.message : t("settings.removeIdentityFailed", lang));
    } finally {
      setRemovingIdentity(null);
    }
  }

  async function handleLink(providerKey: string) {
    setLinkingProvider(providerKey);
    try {
      const returnUrl = Platform.OS === "web" ? `${window.location.origin}/settings` : Linking.createURL("settings");
      const redirectUrl = await ApiService.startAuthLink(providerKey, returnUrl);
      if (Platform.OS === "web") {
        window.location.href = redirectUrl;
        return;
      }
      const result = await WebBrowser.openAuthSessionAsync(redirectUrl, returnUrl);
      const callback = result.type === "success" ? Linking.parse(result.url) : null;
      const linkResult = typeof callback?.queryParams?.link === "string" ? callback.queryParams.link : null;
      if (linkResult === "success") {
        notify(t("settings.linkSuccess", lang));
        await loadIdentities();
      } else if (linkResult === "collision") {
        notify(t("settings.linkCollision", lang), t("settings.linkFailed", lang));
      } else if (result.type !== "cancel" && result.type !== "dismiss") {
        notify(t("common.error", lang), t("settings.linkFailed", lang));
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : t("settings.linkFailed", lang);
      notify(t("common.error", lang), message);
    } finally {
      setLinkingProvider(null);
    }
  }

  async function handleEnableNotifications() {
    if (pushActionBusy) return;
    setPushActionBusy(true);
    try {
      if (Platform.OS === "web") {
        const result = await enableWebPush();
        setPushState(result === "denied" ? "denied" : result === "granted" ? "granted" : pushState);
        return;
      }
      await enableNativePushNotificationsFromSettings();
      setPushState(await getNativeNotificationPermissionState());
    } catch {
      await notify(t("common.error", lang), t("settings.notificationsEnableError", lang));
    } finally {
      setPushActionBusy(false);
    }
  }

  async function handleOpenNotificationSettings() {
    if (pushActionBusy) return;
    setPushActionBusy(true);
    try {
      await NativeLinking.openSettings();
    } catch {
      await notify(t("common.error", lang), t("settings.notificationsEnableError", lang));
    } finally {
      setPushActionBusy(false);
    }
  }


  async function handleLogout() {
    // Lokale Berichtsentwuerfe sind mit dem KEK verschluesselt und gehen beim
    // Abmelden verloren. Ein Erste-Hilfe-Fall darf nicht unbemerkt seine
    // einzige Dokumentation verlieren (D1), deshalb wird vorher gewarnt.
    const unsaved = user?.id ? await hasIncidentDraftsForUser(user.id).catch(() => false) : false;
    const confirmed = await confirmAction({
      title: t("settings.logout", lang),
      message: t(unsaved ? "settings.logoutUnsavedReports" : "settings.logoutConfirm", lang),
      confirmLabel: t("settings.logout", lang),
      cancelLabel: t("common.cancel", lang),
      destructive: true,
    });
    if (!confirmed) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    // Server-Sitzung widerrufen und Geraet abmelden; danach den lokalen
    // Zustand leeren. Ohne den Server-Teil bliebe das httpOnly-Cookie gueltig
    // und der naechste App-Start stellte die Sitzung still wieder her.
    await ApiService.logout();
    logout();
    // Ueber die Wurzel: index.tsx entscheidet zwischen Start-Screen (keine
    // Schule gewaehlt) und direktem Login (Schule persistiert).
    router.replace("/");
  }

  async function handleDeleteAccount() {
    const confirmed = await confirmAction({
      title: t("settings.deleteAccount", lang),
      message: t("settings.deleteAccountConfirm", lang),
      confirmLabel: t("settings.deleteAccount", lang),
      cancelLabel: t("common.cancel", lang),
      destructive: true,
    });
    if (!confirmed) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    // Lokale Konten bestaetigen ihr Passwort auf einem eigenen Screen; die
    // Loeschung selbst passiert dort. OIDC-/Apple-Konten ohne Passwort loeschen
    // direkt -- fuer sie gilt die frische Sitzung als Nachweis.
    if (user?.hasPassword) {
      router.push("/konto-loeschen" as Href);
      return;
    }
    try {
      await ApiService.deleteAccount("");
      logout();
      router.replace("/");
    } catch (err) {
      notify(t("settings.deleteAccountFailed", lang), err instanceof Error ? err.message : undefined);
    }
  }

  const themes: { key: ThemePreference; label: string; color: string; border: string }[] = [
    { key: "system", label: t("settings.themeSystem", lang), color: "#9CA3AF", border: "#D1D5DB" },
    { key: "light", label: t("settings.themeLight", lang), color: "#F9FAFB", border: "#E5E7EB" },
    { key: "dark", label: t("settings.themeDark", lang), color: "#1A1A1A", border: "#374151" },
  ];

  const langs: { key: AppLanguage; label: string; flag: string }[] = [
    { key: "de", label: "Deutsch", flag: "🇩🇪" },
    { key: "en", label: "English", flag: "🇬🇧" },
  ];

  const topPad = useTopPad();

  // Die Einstellungen sind ein Stack-Screen ohne System-Header, also traegt der
  // Bildschirm seinen Rueckweg selbst. Ueber einen Deep-Link kann er der erste
  // Screen im Stack sein — dann gibt es kein Zurueck, und der Weg fuehrt auf die
  // Startseite statt ins Leere.
  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace(HOME_ROUTE);
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: theme.background }]}
      contentContainerStyle={{
        paddingTop: topPad + 20,
        paddingBottom: insets.bottom + 24,
        paddingHorizontal: 16,
        gap: 20,
        width: "100%",
        maxWidth: 760,
        alignSelf: "center",
      }}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.headerRow}>
        <Pressable
          testID="settings-back"
          onPress={handleBack}
          accessibilityRole="button"
          accessibilityLabel={t("common.back", lang)}
          hitSlop={8}
          style={styles.backBtn}
        >
          <Ionicons name="chevron-back" size={26} color={theme.action} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
        </Pressable>
        <View accessible accessibilityRole="header" accessibilityLabel={t("settings.title", lang)}>
          <Text style={[styles.heading, { color: theme.text }]} accessible={false}>
            {t("settings.title", lang)}
          </Text>
        </View>
      </View>

      <View style={[styles.profileCard, appleCardStyle(theme)]}>
        <View style={[styles.avatarPlaceholder, { backgroundColor: theme.tintLight }]} accessibilityElementsHidden>
          <Text style={[styles.avatarInitials, { color: theme.action }]}>
            {user ? `${formatName(user.firstName)[0]}${formatName(user.lastName)[0]}` : "??"}
          </Text>
        </View>

        <View style={styles.profileInfo}>
          <Text style={[styles.profileName, { color: theme.text }]}>
            {user ? formatFullName(user.firstName, user.lastName) : "—"}
          </Text>
          <Text style={[styles.profileEmail, { color: theme.textSecondary }]}>
            {user?.email}
          </Text>
          <Text style={[styles.rankLabel, { color: theme.textSecondary }]}>
            {t("settings.myRank", lang)}
          </Text>
          {user && (
            <RoleBadgeLarge
              label={roles.displayName(user.role, lang)}
              {...roles.colors(user.role)}
            />
          )}
        </View>
      </View>

      <View style={[styles.section, appleCardStyle(theme)]}>
        <View style={styles.sectionHeaderRow}>
          <View style={styles.adminHeaderLeft}>
            <Ionicons name="key-outline" size={16} color={theme.action} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
            <View accessible accessibilityRole="header" accessibilityLabel={t("settings.signInMethods", lang)}>
              <Text style={[styles.sectionTitle, { color: theme.text }]} accessible={false}>
                {t("settings.signInMethods", lang)}
              </Text>
            </View>
          </View>
        </View>
        <Text style={[styles.signInDescription, { color: theme.textSecondary }]}>
          {t("settings.signInMethodsDesc", lang)}
        </Text>
        {loadingIdentities ? (
          <ActivityIndicator color={theme.action} />
        ) : identityError ? (
          <>
            <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.emptyText, { color: theme.dangerText }]}>
              {t("settings.signInMethodsFailed", lang)}
            </Text>
            <Pressable
              onPress={() => void loadIdentities()}
              accessibilityRole="button"
              accessibilityLabel={t("settings.signInMethodsRetry", lang)}
              style={({ pressed }) => [styles.identityRetry, { borderColor: theme.action, opacity: pressed ? 0.7 : 1 }]}
            >
              <Text style={[styles.identityRetryText, { color: theme.action }]}>{t("settings.signInMethodsRetry", lang)}</Text>
            </Pressable>
          </>
        ) : identities.length === 0 ? (
          <View style={[styles.signInEmptyRow, { backgroundColor: theme.backgroundTertiary }]}>
            <Ionicons name="information-circle-outline" size={18} color={theme.textSecondary} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
            <Text style={[styles.signInEmptyText, { color: theme.textSecondary }]}>
              {t("settings.signInMethodsEmpty", lang)}
            </Text>
          </View>
        ) : (
          identities.map((identity) => (
            <View
              key={identity.id}
              style={[styles.identityRow, { borderTopColor: theme.cardBorder }]}
              accessible
              accessibilityLabel={`${identity.displayName}, ${t("settings.linkedOn", lang).replace("{date}", new Date(identity.createdAt).toLocaleDateString(lang === "de" ? "de-DE" : "en-US"))}`}
            >
              <View style={[styles.identityIcon, { backgroundColor: theme.tintLight }]}>
                <Ionicons
                  name="globe-outline"
                  size={18}
                  color={theme.action}
                  accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
              </View>
              <View style={styles.identityInfo}>
                <Text style={[styles.userName, { color: theme.text }]}>{identity.displayName}</Text>
                <Text style={[styles.userEmail, { color: theme.textSecondary }]}>
                  {t("settings.linkedOn", lang).replace("{date}", new Date(identity.createdAt).toLocaleDateString(lang === "de" ? "de-DE" : "en-US"))}
                </Text>
              </View>
              {identities.length > 1 ? (
                <Pressable
                  onPress={() => void handleRemoveIdentity(identity)}
                  disabled={removingIdentity === identity.id}
                  accessibilityRole="button"
                  accessibilityLabel={t("settings.removeIdentity", lang)}
                  hitSlop={8}
                  style={({ pressed }) => [
                    styles.removeIdentityBtn,
                    { opacity: pressed || removingIdentity === identity.id ? 0.5 : 1 },
                  ]}
                >
                  {removingIdentity === identity.id ? (
                    <ActivityIndicator size="small" color={theme.danger} />
                  ) : (
                    <Ionicons name="trash-outline" size={18} color={theme.danger} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                  )}
                </Pressable>
              ) : (
                <Ionicons name="checkmark-circle" size={20} color={theme.success} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
              )}
            </View>
          ))
        )}
        {providers.filter((provider) => provider.type === "oidc-redirect" && !identities.some((identity) => identity.providerKey === provider.key)).map((provider) => {
          const visual = provider.key === "google"
            ? { icon: "logo-google" as const, color: "#EA4335" }
            : provider.key === "microsoft"
              ? { icon: "logo-microsoft" as const, color: "#00A4EF" }
              : provider.key === "apple"
                ? { icon: "logo-apple" as const, color: theme.text }
                : { icon: "add-circle-outline" as const, color: theme.action };
          const busy = linkingProvider === provider.key;
          return (
            <Pressable
              key={provider.key}
              onPress={() => void handleLink(provider.key)}
              disabled={linkingProvider !== null}
              accessibilityRole="button"
              accessibilityLabel={`${t("settings.addSignInMethod", lang)}: ${provider.displayName}`}
              style={({ pressed }) => [styles.linkProviderRow, { borderColor: theme.cardBorder, backgroundColor: theme.backgroundTertiary, opacity: pressed && !busy ? 0.9 : 1 }]}
            >
              <Ionicons name={visual.icon} size={18} color={visual.color} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
              <Text style={[styles.userName, { color: theme.text, flex: 1 }]}>{provider.displayName}</Text>
              {busy ? <ActivityIndicator size="small" color={theme.action} /> : <Text style={[styles.linkProviderText, { color: theme.action }]}>{t("settings.linkSignInMethod", lang)}</Text>}
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.section, appleCardStyle(theme)]}>
        <View accessible accessibilityRole="header" accessibilityLabel={t("settings.language", lang)}>
          <Text style={[styles.sectionTitle, { color: theme.textSecondary }]} accessible={false}>
            {t("settings.language", lang)}
          </Text>
        </View>
        <View style={styles.langRow} accessibilityRole="radiogroup">
          {langs.map((l) => (
            <Pressable
              key={l.key}
              accessibilityRole="radio"
              accessibilityLabel={`${l.flag} ${l.label}`}
              accessibilityState={{ checked: lang === l.key }}
              onPress={() => {
                setLanguage(l.key);
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              }}
              style={[
                styles.langBtn,
                { backgroundColor: lang === l.key ? theme.actionFill : theme.backgroundTertiary },
              ]}
            >
              <Text style={styles.langFlag}>{l.flag}</Text>
              <Text style={[styles.langLabel, { color: lang === l.key ? theme.onAction : theme.textSecondary }]}>
                {l.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={[styles.section, appleCardStyle(theme)]}>
        <View accessible accessibilityRole="header" accessibilityLabel={t("settings.theme", lang)}>
          <Text style={[styles.sectionTitle, { color: theme.textSecondary }]} accessible={false}>
            {t("settings.theme", lang)}
          </Text>
        </View>
        <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
        {themes.map((th) => (
          <Pressable
            key={th.key}
            accessibilityRole="radio"
            accessibilityLabel={th.label}
            accessibilityState={{ checked: themePreference === th.key }}
            onPress={() => {
              setDefaultTheme(th.key);
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            }}
            style={[
              styles.themeBtn,
              {
                borderColor: themePreference === th.key ? theme.action : theme.cardBorder,
                backgroundColor: themePreference === th.key ? theme.tintLight : "transparent",
                borderWidth: themePreference === th.key ? 2 : 1,
              },
            ]}
          >
            <View style={[styles.themePreview, { backgroundColor: th.color, borderColor: th.border }]} />
            <Text style={[styles.themeLabel, { color: theme.text }]}>{th.label}</Text>
            {themePreference === th.key && (
              <Ionicons name="checkmark-circle" size={18} color={theme.action} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
            )}
          </Pressable>
        ))}
        </View>
      </View>

      {pushState !== "unsupported" && (
        <View style={[styles.section, appleCardStyle(theme)]}>
          <View accessible accessibilityRole="header" accessibilityLabel={t("settings.notifications", lang)}>
            <Text style={[styles.sectionTitle, { color: theme.textSecondary }]} accessible={false}>
              {t("settings.notifications", lang)}
            </Text>
          </View>
          {pushState === "needs-install" && (
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              {t("settings.notificationsNeedsInstall", lang)}
            </Text>
          )}
          {pushState === "denied" && (
            <>
              <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                {Platform.OS === "web"
                  ? t("settings.notificationsDenied", lang)
                  : t("settings.notificationsDeniedNative", lang)}
              </Text>
              {Platform.OS !== "web" && (
                <Pressable
                  onPress={handleOpenNotificationSettings}
                  disabled={pushActionBusy}
                  accessibilityRole="button"
                  accessibilityLabel={t("settings.notificationsOpenSettings", lang)}
                  accessibilityState={{ disabled: pushActionBusy, busy: pushActionBusy }}
                  style={({ pressed }) => [styles.approveBtn, { backgroundColor: theme.actionFill, opacity: pressed || pushActionBusy ? 0.7 : 1 }]}
                >
                  <Text style={[styles.approveBtnText, { color: theme.onAction }]}>{t("settings.notificationsOpenSettings", lang)}</Text>
                </Pressable>
              )}
            </>
          )}
          {pushState === "granted" && (
            <>
              <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                {t("settings.notificationsActive", lang)}
              </Text>
              <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                {t("settings.notificationsFocusHint", lang)}
              </Text>
            </>
          )}
          {pushState === "default" && (
            <Pressable
              onPress={handleEnableNotifications}
              disabled={pushActionBusy}
              accessibilityRole="button"
              accessibilityLabel={t("settings.notificationsEnable", lang)}
              accessibilityState={{ disabled: pushActionBusy, busy: pushActionBusy }}
              style={({ pressed }) => [
                styles.approveBtn,
                { backgroundColor: theme.actionFill, opacity: pressed || pushActionBusy ? 0.7 : 1 },
              ]}
            >
              {pushActionBusy ? (
                <ActivityIndicator color={theme.onAction} />
              ) : (
                <>
                  <Ionicons name="notifications-outline" size={16} color={theme.onAction} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                  <Text style={[styles.approveBtnText, { color: theme.onAction }]}>{t("settings.notificationsEnable", lang)}</Text>
                </>
              )}
            </Pressable>
          )}
        </View>
      )}

      <Pressable
        onPress={handleLogout}
        accessibilityRole="button"
        accessibilityLabel={t("settings.logout", lang)}
        style={({ pressed }) => [
          styles.logoutBtn,
          { backgroundColor: withAlpha(theme.danger, 0.12), opacity: pressed ? 0.8 : 1 },
        ]}
      >
        <Ionicons name="log-out-outline" size={20} color={theme.dangerText} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
        <Text style={[styles.logoutText, { color: theme.dangerText }]}>{t("settings.logout", lang)}</Text>
      </Pressable>

      <Pressable
        onPress={handleDeleteAccount}
        accessibilityRole="button"
        accessibilityLabel={t("settings.deleteAccount", lang)}
        style={({ pressed }) => [
          styles.logoutBtn,
          { borderWidth: 1, borderColor: withAlpha(theme.danger, 0.35), opacity: pressed ? 0.8 : 1 },
        ]}
      >
        <Ionicons name="trash-outline" size={20} color={theme.dangerText} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
        <Text style={[styles.logoutText, { color: theme.dangerText }]}>{t("settings.deleteAccount", lang)}</Text>
      </Pressable>

      {/* Datenverschluesselung — verstaendlich fuer alle, Details aufklappbar. */}
      <View style={[styles.privacySection, appleCardStyle(theme)]}>
        <View style={[styles.cryptoStatusRow, { backgroundColor: withAlpha("#16A34A", 0.12) }]}>
          <Ionicons name="shield-checkmark" size={20} color="#16A34A" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
          <Text style={[styles.cryptoStatusText, { color: theme.text }]}>{t("crypto.settingsStatus", lang)}</Text>
        </View>

        <View style={styles.cryptoRow}>
          <Ionicons name="phone-portrait-outline" size={18} color={theme.action} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
          <Text style={[styles.cryptoRowText, { color: theme.textSecondary }]}>{t("crypto.settingsWhat", lang)}</Text>
        </View>
        <View style={styles.cryptoRow}>
          <Ionicons name="lock-closed-outline" size={18} color={theme.action} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
          <Text style={[styles.cryptoRowText, { color: theme.textSecondary }]}>{t("crypto.settingsWhen", lang)}</Text>
        </View>
        <View style={styles.cryptoRow}>
          <Ionicons name="eye-off-outline" size={18} color={theme.action} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
          <Text style={[styles.cryptoRowText, { color: theme.textSecondary }]}>{t("crypto.settingsWho", lang)}</Text>
        </View>

        <Pressable
          onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setShowCryptoDetails((v) => !v); }}
          accessibilityRole="button"
          accessibilityLabel={t("crypto.settingsDetailsTitle", lang)}
          accessibilityState={{ expanded: showCryptoDetails }}
          style={styles.cryptoDetailsToggle}
        >
          <Text style={[styles.cryptoDetailsToggleText, { color: theme.action }]}>{t("crypto.settingsDetailsTitle", lang)}</Text>
          <Ionicons name={showCryptoDetails ? "chevron-up" : "chevron-down"} size={16} color={theme.action} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
        </Pressable>
        {showCryptoDetails && (
          <Text style={[styles.cryptoDetails, { color: theme.textSecondary }]}>{t("crypto.settingsDetails", lang)}</Text>
        )}

      </View>

      <View style={[styles.privacySection, appleCardStyle(theme)]}>
        <View accessible accessibilityRole="header" accessibilityLabel={t("settings.legal", lang)}>
          <Text style={[styles.sectionTitle, { color: theme.textSecondary }]} accessible={false}>
            {t("settings.legal", lang)}
          </Text>
        </View>
        <Pressable
          onPress={() => router.push("/privacy-request")}
          accessibilityRole="button"
          accessibilityLabel={t("settings.privacyRequest", lang)}
          accessibilityHint={t("settings.privacyRequestHint", lang)}
          style={({ pressed }) => [styles.privacyRow, { opacity: pressed ? 0.7 : 1 }]}
        >
          <Ionicons name="person-outline" size={20} color={theme.action} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
          <Text style={[styles.privacyText, { color: theme.action }]}>{t("settings.privacyRequest", lang)}</Text>
          <Ionicons name="chevron-forward" size={16} color={theme.textTertiary} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
        </Pressable>
        <Pressable
          onPress={() => Linking.openURL(PRIVACY_URL)}
          accessibilityRole="link"
          accessibilityLabel={t("settings.privacy", lang)}
          accessibilityHint={t("settings.privacyHint", lang)}
          style={({ pressed }) => [styles.privacyRow, { opacity: pressed ? 0.7 : 1 }]}
        >
          <Ionicons name="shield-checkmark-outline" size={20} color={theme.action} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
          <Text style={[styles.privacyText, { color: theme.action }]}>{t("settings.privacy", lang)}</Text>
          <Ionicons name="open-outline" size={16} color={theme.textTertiary} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
        </Pressable>
        <Pressable
          onPress={() => Linking.openURL(IMPRESSUM_URL)}
          accessibilityRole="link"
          accessibilityLabel={t("settings.impressum", lang)}
          accessibilityHint={t("settings.impressumHint", lang)}
          style={({ pressed }) => [styles.privacyRow, { opacity: pressed ? 0.7 : 1 }]}
        >
          <Ionicons name="document-text-outline" size={20} color={theme.action} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
          <Text style={[styles.privacyText, { color: theme.action }]}>{t("settings.impressum", lang)}</Text>
          <Ionicons name="open-outline" size={16} color={theme.textTertiary} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
        </Pressable>
      </View>

      <Text style={[styles.version, { color: theme.textSecondary }]}>
        {t("settings.version", lang)} {Constants.expoConfig?.version ?? "2.0.0"} · {SCHOOL_NAME}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  // Der Pfeil sitzt optisch am linken Rand: das 44er-Tap-Ziel wird nach links
  // ausgeglichen, damit das Icon mit der Ueberschrift buendig ist.
  backBtn: {
    width: 44,
    height: 44,
    marginLeft: -10,
    alignItems: "center",
    justifyContent: "center",
  },
  heading: { flexShrink: 1, fontSize: 28, fontFamily: "Inter_700Bold" },
  privacySection: { padding: 16, gap: 10 },
  privacyRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  privacyText: { flex: 1, fontSize: 15, fontFamily: "Inter_500Medium" },
  cryptoStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 13,
    borderRadius: 12,
  },
  cryptoStatusText: { flex: 1, fontSize: 14, lineHeight: 20, fontFamily: "Inter_600SemiBold" },
  cryptoRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, paddingVertical: 3 },
  cryptoRowText: { flex: 1, fontSize: 13, lineHeight: 19, fontFamily: "Inter_400Regular" },
  cryptoDetailsToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 44,
    alignSelf: "flex-start",
  },
  cryptoDetailsToggleText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  cryptoDetails: { fontSize: 12, lineHeight: 18, fontFamily: "Inter_400Regular", paddingTop: 2 },
  cryptoManageBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    minHeight: 44,
    marginTop: 4,
  },
  cryptoManageBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  profileCard: { padding: 16, flexDirection: "row", alignItems: "flex-start", gap: 16 },
  avatarPlaceholder: { width: 72, height: 72, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  avatarInitials: { fontSize: 22, fontFamily: "Inter_700Bold" },
  profileInfo: { flex: 1, gap: 4 },
  profileName: { fontSize: 18, fontFamily: "Inter_700Bold" },
  profileEmail: { fontSize: 13, fontFamily: "Inter_400Regular" },
  rankLabel: { fontSize: 11, fontFamily: "Inter_600SemiBold", textTransform: "uppercase", letterSpacing: 0.6, marginTop: 6 },
  roleBadgeLarge: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, borderWidth: 1, alignSelf: "flex-start" },
  roleBadgeLargeText: { fontSize: 14, fontFamily: "Inter_700Bold" },
  section: { padding: 16, gap: 12 },
  sectionHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionTitle: { fontSize: 12, fontFamily: "Inter_600SemiBold", textTransform: "uppercase", letterSpacing: 0.8 },
  rowRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  countBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  countText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  langRow: { flexDirection: "row", gap: 10 },
  langBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 12, borderRadius: 12 },
  langFlag: { fontSize: 20 },
  langLabel: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  themeBtn: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 12 },
  themePreview: { width: 28, height: 28, borderRadius: 8, borderWidth: 1 },
  themeLabel: { flex: 1, fontSize: 15, fontFamily: "Inter_500Medium" },
  adminHeaderLeft: { flexDirection: "row", alignItems: "center", gap: 6 },
  pendingCountBadge: { backgroundColor: "#EF4444", paddingHorizontal: 7, paddingVertical: 2, borderRadius: 10 },
  pendingCountText: { fontSize: 11, fontFamily: "Inter_700Bold", color: "#fff" },
  adminSubHeader: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 12, borderTopWidth: 1 },
  adminSubtitle: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  amberCountBadge: { backgroundColor: withAlpha("#F59E0B", 0.16), paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8 },
  amberCountText: { fontSize: 11, fontFamily: "Inter_700Bold", color: "#D97706" },
  adminLoadingRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 },
  adminLoadingText: { fontSize: 13, fontFamily: "Inter_400Regular" },
  adminEmptyRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  adminEmptyIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: withAlpha("#16A34A", 0.14), alignItems: "center", justifyContent: "center" },
  pendingCard: { borderRadius: 12, borderWidth: 1.5, padding: 12, gap: 10 },
  pendingStatusPill: { backgroundColor: withAlpha("#F59E0B", 0.16), paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, borderWidth: 1, borderColor: withAlpha("#F59E0B", 0.3) },
  pendingStatusText: { fontSize: 10, fontFamily: "Inter_600SemiBold" },
  adminCard: { borderRadius: 12, borderWidth: 1, padding: 12, gap: 10 },
  adminCardHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  correctBox: { gap: 12, marginTop: 6, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  correctField: { gap: 5 },
  correctLabel: { fontSize: 11, fontFamily: "Inter_600SemiBold", textTransform: "uppercase", letterSpacing: 0.5 },
  correctLabelRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  correctInput: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, fontFamily: "Inter_400Regular" },
  verifiedPill: { flexDirection: "row", alignItems: "center", gap: 3 },
  verifiedText: { fontSize: 11, fontFamily: "Inter_500Medium" },
  correctHint: { fontSize: 11, fontFamily: "Inter_400Regular" },
  editActions: { flexDirection: "row", gap: 10, justifyContent: "flex-end" },
  secondaryBtn: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9 },
  secondaryBtnText: { fontSize: 13, fontFamily: "Inter_500Medium" },
  primaryBtn: { borderRadius: 10, paddingHorizontal: 16, paddingVertical: 9, minWidth: 90, alignItems: "center" },
  primaryBtnText: { color: "#fff", fontSize: 13, fontFamily: "Inter_600SemiBold" },
  rolePicker: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  roleChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1 },
  roleChipText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  approveBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 11, borderRadius: 10 },
  approveBtnText: { fontSize: 14, fontFamily: "Inter_600SemiBold", color: "#fff" },
  deleteBtn: { width: 36, height: 36, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  selfTag: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  selfTagText: { fontSize: 11, fontFamily: "Inter_500Medium" },
  userRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 12, borderTopWidth: 1 },
  userAvatar: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  userAvatarText: { fontSize: 13, fontFamily: "Inter_700Bold" },
  userInfo: { flex: 1 },
  userName: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  userEmail: { fontSize: 11, fontFamily: "Inter_400Regular" },
  smallRoleBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  smallRoleText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  logoutBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingVertical: 16, borderRadius: 14 },
  logoutText: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  version: { textAlign: "center", fontSize: 12, fontFamily: "Inter_400Regular" },
  emptyText: { fontSize: 13, fontFamily: "Inter_400Regular", textAlign: "center", paddingVertical: 8 },
  activityRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 12, borderTopWidth: 1 },
  activityIcon: { width: 28, height: 28, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  activityInfo: { flex: 1 },
  identityRow: { flexDirection: "row", alignItems: "center", paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
  identityIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  removeIdentityBtn: { width: 34, height: 34, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  identityInfo: { flex: 1, marginLeft: 10 },
  signInDescription: { fontSize: 13, lineHeight: 19, fontFamily: "Inter_400Regular" },
  signInEmptyRow: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12 },
  signInEmptyText: { flex: 1, fontSize: 13, lineHeight: 19, fontFamily: "Inter_500Medium" },
  identityRetry: { alignSelf: "center", borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9 },
  identityRetryText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  linkProviderRow: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1 },
  linkProviderText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  activityTitle: { fontSize: 14, fontFamily: "Inter_500Medium" },
  activityDate: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 2 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  statusText: { fontSize: 10, fontFamily: "Inter_600SemiBold" },
  saniActivityRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 12, borderTopWidth: 1 },
  saniAvatar: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  saniAvatarText: { fontSize: 13, fontFamily: "Inter_700Bold" },
  saniInfo: { flex: 1 },
  saniName: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  saniMission: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 2 },
  saniTime: { fontSize: 12, fontFamily: "Inter_500Medium" },
});
