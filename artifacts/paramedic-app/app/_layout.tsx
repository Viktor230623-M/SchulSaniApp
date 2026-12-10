import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from "@expo-google-fonts/inter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { router, Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import * as ScreenCapture from "expo-screen-capture";
import { Directory, File, Paths } from "expo-file-system";
import React, { useEffect, useState } from "react";
import { AppState, Platform, StyleSheet, useColorScheme, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AppGateScreen } from "@/components/AppGateScreen";
import { GlassLoader } from "@/components/GlassLoader";
import { SessionRestoreErrorScreen } from "@/components/SessionRestoreErrorScreen";
import { WebThemeSync } from "@/components/WebThemeSync";
import { useAppGate } from "@/hooks/useAppGate";
import { clearLegacyCrashLog, recordCrash, uploadCrashLog } from "@/services/crashReporter";
import { getTheme, istDunklesThema } from "@/constants/theme";
import ApiService, { setAuthToken } from "@/services/ApiService";
import {
  addNotificationResponseListener,
  listenForTokenRefresh,
  registerForPushNotificationsAsync,
} from "@/services/PushNotificationService";
import { useAppStore } from "@/store/useAppStore";
import { APP_ORIGIN } from "@/constants/routes";

SplashScreen.preventAutoHideAsync();

// Oeffentliche Vorschau: faengt die API-Aufrufe ab, bevor die erste Anfrage
// laeuft. Metro setzt die Variable als Text ein, im normalen Build faellt der
// Block samt Daten aus dem Bundle.
if (process.env["EXPO_PUBLIC_DEMO"] === "1") {
  require("@/services/demo/mockFetch").installiereVorschau();
}

const queryClient = new QueryClient();

function notificationTarget(type: string):
  | "/(tabs)/missions"
  | "/(tabs)/chat"
  | "/(tabs)/news"
  | "/(tabs)/duty/absences"
  | "/(tabs)/news/notifications"
  | null {
  if (type.startsWith("mission_") || type === "high_priority_alert") return "/(tabs)/missions";
  if (type === "news") return "/(tabs)/news";
  if (type === "chat") return "/(tabs)/chat";
  if (type === "loa_update") return "/(tabs)/duty/absences";
  return "/(tabs)/news/notifications";
}

function RootLayoutNav() {
  // Signal an das Kompatibilitaets-Script in +html.tsx: React ist erfolgreich
  // gestartet, die Seite ist kein Whitescreen. Das Script zeigt sonst bei
  // einem erfassten Startfehler eine Fehlermeldung statt einer weissen Seite.
  useEffect(() => {
    (window as any).__schulsaniMounted = true;
    try { window.localStorage.removeItem("schulsani.lastError"); } catch { /* Storage may be unavailable. */ }
    void clearLegacyCrashLog();
  }, []);

  const authStatus = useAppStore((s) => s.authStatus);
  const token = useAppStore((s) => s.token);
  const setAuthStatus = useAppStore((s) => s.setAuthStatus);
  const login = useAppStore((s) => s.login);
  const setToken = useAppStore((s) => s.setToken);
  const theme = getTheme(useAppStore((s) => s.theme));
  const [sessionRestoreFailed, setSessionRestoreFailed] = useState(false);
  const [sessionRestoreAttempt, setSessionRestoreAttempt] = useState(0);
  const systemScheme = useColorScheme();
  const applySystemScheme = useAppStore((s) => s.applySystemScheme);
  useEffect(() => { applySystemScheme(systemScheme); }, [systemScheme, applySystemScheme]);
  const user = useAppStore((s) => s.user);
  const cryptoLocked = useAppStore((s) => s.cryptoLocked);
  const profileConfirmedAt = user?.profileConfirmedAt;
  const { gate } = useAppGate();
  const needsProfileConfirmation = authStatus === "authed" && profileConfirmedAt === null;
  const needsPasswordChange = authStatus === "authed" && user?.mustChangePassword === true;

  // Blocks Android screenshots and screen recording while an authenticated
  // session may contain decrypted records. The native API is reference counted.
  useEffect(() => {
    if (Platform.OS === "web" || authStatus !== "authed") return;
    let active = true;
    void ScreenCapture.preventScreenCaptureAsync("authenticated-session").catch(() => {});
    if (Platform.OS === "ios") {
      void ScreenCapture.enableAppSwitcherProtectionAsync(0.8).catch(() => {});
    }
    return () => {
      if (active) void ScreenCapture.allowScreenCaptureAsync("authenticated-session").catch(() => {});
      if (Platform.OS === "ios") void ScreenCapture.disableAppSwitcherProtectionAsync().catch(() => {});
      active = false;
    };
  }, [authStatus]);

  useEffect(() => {
    if (token) setAuthToken(token);
  }, [token]);

  // Einmalig beim Start: Sitzung aus dem httpOnly-Cookie wiederherstellen.
  useEffect(() => {
    let cancelled = false;
    setSessionRestoreFailed(false);
    (async () => {
      try {
        const restored = await ApiService.restoreSession();
        if (cancelled) return;
        if (restored) {
          setToken(restored.token);
          login(restored.user);
          // Anonyme Crash-Metadaten nach Login an den eigenen Server melden
          // (kein Drittanbieter, keine Inhalte). Best-effort, nie blockierend.
          void uploadCrashLog(
            APP_ORIGIN,
            restored.token,
          ).catch(() => {});
        } else {
          setAuthStatus("anon");
        }
      } catch {
        if (!cancelled) setSessionRestoreFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [login, sessionRestoreAttempt, setAuthStatus, setToken]);

  useEffect(() => {
    if (authStatus === "authed") {
      registerForPushNotificationsAsync();
    }
  }, [authStatus]);

  // Tokens werden von APNs/FCM unabhaengig vom App-Start rotiert. Der Listener
  // meldet ein neues Token an den Server, solange eine Sitzung besteht.
  useEffect(() => {
    const subscription = listenForTokenRefresh();
    return () => subscription.remove();
  }, []);

  // Tap auf eine Benachrichtigung fuehrt zum passenden Tab. Ist die App noch
  // gesperrt oder niemand angemeldet, wird das Ziel vorgemerkt und nach der
  // Entsperrung abgerufen.
  useEffect(() => {
    const subscription = addNotificationResponseListener((response) => {
      const data = response.notification.request.content.data ?? {};
      const type = typeof data.type === "string" ? data.type : "";
      const target = notificationTarget(type);
      if (!target) return;
      const state = useAppStore.getState();
      if (state.authStatus === "authed" && !state.cryptoLocked) {
        router.navigate(target);
      } else {
        state.setPendingNotificationRoute(target);
      }
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const pending = useAppStore.getState().pendingNotificationRoute;
    if (authStatus === "authed" && !cryptoLocked && pending) {
      useAppStore.getState().setPendingNotificationRoute(null);
      router.navigate(pending as Parameters<typeof router.navigate>[0]);
    }
  }, [authStatus, cryptoLocked]);

  // M7 — Kill-Switch / Wartung / Force-Update: Solange das Gate nicht "ok" ist,
  // wird KEINE Navigation gerendert. Fail-open: Ist der Status nicht abrufbar,
  // bleibt der Zustand "ok" und die App startet normal.
  if (gate.status !== "ok") {
    return <AppGateScreen gate={gate} />;
  }

  if (authStatus === "loading" && sessionRestoreFailed) {
    return <SessionRestoreErrorScreen onRetry={() => setSessionRestoreAttempt((attempt) => attempt + 1)} />;
  }

  // Solange die Sitzung geprueft wird, weder Anwendung noch Anmeldung zeigen —
  // ein angemeldeter Nutzer soll dabei nicht kurz den Login-Bildschirm sehen.
  // Der Splash-Screen ist zu diesem Zeitpunkt in aller Regel schon ausgeblendet
  // (das haengt in RootLayout allein an fontsLoaded/fontError), hier lag deshalb
  // bisher eine leere Flaeche.
  if (authStatus === "loading") {
    return (
      <View style={[styles.laden, { backgroundColor: theme.background }]}>
        <GlassLoader size={200} color={theme.tint} dark={istDunklesThema(theme.background)} />
      </View>
    );
  }

  // Stack.Protected statt eines Redirect: Routen ausserhalb des aktiven Guards
  // werden gar nicht erst gematcht. Ein <Redirect> als Kind eines <Stack> wird
  // dagegen nie gemountet — genau daran scheiterte der Guard bisher.
  return (
    <Stack
      screenOptions={{
        headerBackTitle: "Zurück",
        // Ohne diese Angabe malt die Navigation ihre eigene Standardfarbe --
        // Weiss, in jedem Thema. Sichtbar wird sie ueberall dort, wo ein
        // Bildschirm nicht selbst deckt, etwa im Sicherheitsabstand unten.
        contentStyle: { backgroundColor: theme.background },
      }}
    >
      <Stack.Protected guard={authStatus === "authed" && !needsPasswordChange && !cryptoLocked && !needsProfileConfirmation}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="chat" options={{ headerShown: false }} />
        <Stack.Screen name="report/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="admin/index" options={{ headerShown: true }} />
        <Stack.Screen name="admin/sani-activity" options={{ headerShown: false }} />
        <Stack.Screen name="admin/roles" options={{ headerShown: false }} />
        <Stack.Screen name="admin/exports" options={{ headerShown: false }} />
        <Stack.Screen name="admin/crypto" options={{ headerShown: false }} />
        <Stack.Screen name="admin/members" options={{ headerShown: false }} />
        <Stack.Screen name="admin/report-settings" options={{ headerShown: false }} />
        <Stack.Screen name="privacy-request" options={{ headerShown: false }} />
        <Stack.Screen name="settings" options={{ headerShown: false }} />
        <Stack.Screen name="konto-loeschen" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={needsPasswordChange}>
        <Stack.Screen name="passwort-wechseln" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={cryptoLocked && !needsPasswordChange}>
        <Stack.Screen name="entsperren" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={needsProfileConfirmation && !needsPasswordChange && !cryptoLocked}>
        <Stack.Screen name="name-bestaetigen" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={authStatus === "anon"}>
        <Stack.Screen name="start" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="registrieren" options={{ headerShown: false }} />
        <Stack.Screen name="email-bestaetigen" options={{ headerShown: false }} />
        <Stack.Screen name="freischaltung-warten" options={{ headerShown: false }} />
        <Stack.Screen name="schul-code" options={{ headerShown: false }} />
        <Stack.Screen name="schul-id" options={{ headerShown: false }} />
        <Stack.Screen name="lizenz" options={{ headerShown: false }} />
        <Stack.Screen name="passwort-vergessen" options={{ headerShown: false }} />
        <Stack.Screen name="passwort-zuruecksetzen" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const theme = getTheme(useAppStore((state) => state.theme));
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  // Faengt den Fall ab, dass das Laden der Schriften weder erfolgreich endet
  // noch mit einem Fehler abbricht (z.B. haengende Anfrage in einem
  // Schulnetz). Ohne dieses Limit bliebe die App dauerhaft weiss: RootLayout
  // gibt null zurueck und der weisse Splash-Screen wird nie ausgeblendet.
  const [fontTimeout, setFontTimeout] = useState(false);
  const [appIsActive, setAppIsActive] = useState(AppState.currentState === "active");

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      setAppIsActive(state === "active");
    });
    try {
      for (const entry of new Directory(Paths.cache).list()) {
        if (
          entry instanceof File &&
          /^(?:Einsatzbericht-[a-f0-9]{8}|SchulSani-Export-[a-f0-9]{8})\.pdf$/i.test(entry.name)
        ) {
          try { entry.delete(); } catch { /* Best effort startup cleanup. */ }
        }
      }
    } catch { /* Cache cleanup must not prevent app startup. */ }
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setFontTimeout(true), 4000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (fontsLoaded || fontError || fontTimeout) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError, fontTimeout]);

  // Erst nach dem Timeout mit System-Schrift rendern; sobald Inter nachgeladen
  // ist, wechselt der Text automatisch (wie font-display: swap).
  if (!fontsLoaded && !fontError && !fontTimeout) return null;

  return (
    <SafeAreaProvider>
      <ErrorBoundary onError={(error) => recordCrash(error)}>
        <QueryClientProvider client={queryClient}>
          <GestureHandlerRootView style={{ flex: 1 }}>
            <KeyboardProvider>
              <WebThemeSync
                backgroundColor={theme.background}
                colorScheme={istDunklesThema(theme.background) ? "dark" : "light"}
              />
              <RootLayoutNav />
              {!appIsActive && (
                <View
                  pointerEvents="none"
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  style={[StyleSheet.absoluteFill, { backgroundColor: theme.background, zIndex: 10000 }]}
                />
              )}
            </KeyboardProvider>
          </GestureHandlerRootView>
        </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  laden: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
