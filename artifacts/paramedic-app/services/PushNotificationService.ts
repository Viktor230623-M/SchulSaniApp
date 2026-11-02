import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import { Alert, Platform } from "react-native";
import { t } from "@/constants/i18n";
import { useAppStore } from "@/store/useAppStore";
import ApiService from "./ApiService";

// Native Benachrichtigungen laufen ueber die zentralen Konten des Anbieters:
// APNs (iOS) bzw. FCM (Android). Der Client registriert nur noch das native
// Device-Token -- es gibt keinen Expo-Push-Token und keine Abhaengigkeit vom
// Expo-Push-Dienst mehr. Die Payloads sind inhaltsleer; den Inhalt laedt und
// entschluesselt die App selbst nach.

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

let deviceToken: string | null = null;

// Vorab-Nachfrage (HIG: Permission mit Begruendung): Die Sitzung merkt sich
// jede Antwort. "Spaeter" bleibt zusaetzlich ueber Neustarts gespeichert.
let prePromptDecision: boolean | null = null;
let prePromptPromise: Promise<boolean> | null = null;
const PREPROMPT_DEFERRED_STORAGE_KEY = "push-preprompt-deferred";

function prePrompt(): Promise<boolean> {
  if (prePromptDecision !== null) return Promise.resolve(prePromptDecision);
  if (prePromptPromise) return prePromptPromise;
  prePromptPromise = (async () => {
    if ((await AsyncStorage.getItem(PREPROMPT_DEFERRED_STORAGE_KEY)) === "1") {
      prePromptDecision = false;
      return false;
    }

    const lang = useAppStore.getState().language;
    const agreed = await new Promise<boolean>((resolve) => {
      Alert.alert(
        t("notifications.promptTitle", lang),
        t("notifications.promptBody", lang),
        [
          { text: t("notifications.promptLater", lang), style: "cancel", onPress: () => resolve(false) },
          { text: t("notifications.promptAllow", lang), onPress: () => resolve(true) },
        ],
        { cancelable: true, onDismiss: () => resolve(false) },
      );
    });

    prePromptDecision = agreed;
    if (agreed) await AsyncStorage.removeItem(PREPROMPT_DEFERRED_STORAGE_KEY);
    else await AsyncStorage.setItem(PREPROMPT_DEFERRED_STORAGE_KEY, "1");
    return agreed;
  })().finally(() => {
    prePromptPromise = null;
  });
  return prePromptPromise;
}

export async function getNativeNotificationPermissionState(): Promise<"unsupported" | "denied" | "granted" | "default"> {
  if (Platform.OS !== "ios" && Platform.OS !== "android") return "unsupported";
  const permission = await Notifications.getPermissionsAsync();
  if (permission.granted) return "granted";
  return permission.canAskAgain ? "default" : "denied";
}

export async function enableNativePushNotificationsFromSettings(): Promise<string | null> {
  // A direct settings action is explicit intent to reach the OS dialog. Clear
  // the persisted deferral and skip the in app pre-prompt for this action.
  await AsyncStorage.removeItem(PREPROMPT_DEFERRED_STORAGE_KEY);
  prePromptDecision = true;
  return registerForPushNotificationsAsync(true);
}

export async function requestNotificationPermissions(skipPrePrompt = false): Promise<boolean> {
  if (!Device.isDevice) {
    console.log("Push notifications require a physical device");
    return false;
  }

  const existingPermissions = await Notifications.getPermissionsAsync();
  let granted = (existingPermissions as { granted: boolean }).granted;

  if (!granted) {
    if (!existingPermissions.canAskAgain) return false;
    // Explain the purpose before the OS dialog unless the person explicitly
    // started notification setup from Settings.
    if (!skipPrePrompt && !(await prePrompt())) {
      return false;
    }
    const requestedPermissions = await Notifications.requestPermissionsAsync();
    granted = (requestedPermissions as { granted: boolean }).granted;
  }

  if (!granted) {
    console.log("Notification permission not granted");
    return false;
  }

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "Default",
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#FF231F7C",
    });

    await Notifications.setNotificationChannelAsync("high-priority", {
      name: "High Priority",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#FF231F7C",
      sound: "alarm.wav",
    });
  }

  return true;
}

// Das Token uebersteht App-Neustarts: Bei einer Abmeldung nach einem Kaltstart
// ist es nicht mehr im Speicher, aber der Server kennt es noch.
const TOKEN_STORAGE_KEY = "push-device-token";

async function rememberToken(token: string | null): Promise<void> {
  if (token) await AsyncStorage.setItem(TOKEN_STORAGE_KEY, token);
  else await AsyncStorage.removeItem(TOKEN_STORAGE_KEY);
}

/**
 * Native Device-Token holen. Auf iOS ist es das APNs-Token, auf Android das
 * FCM-Token aus der Firebase-Konfiguration des Anbieters (google-services.json
 * im nativen Build). `data` kann je nach Plattform/Version ein String oder ein
 * Objekt `{ type, data }` sein -- beide Formen werden normalisiert.
 */
function normalizeToken(data: unknown): string | null {
  if (typeof data === "string" && data.length > 0) return data;
  if (data && typeof data === "object") {
    const inner = (data as { data?: unknown }).data;
    if (typeof inner === "string" && inner.length > 0) return inner;
  }
  return null;
}

function isExpectedPushRegistrationUnavailable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /notifications? (?:are|is) not allowed/i.test(message);
}

export async function registerForPushNotificationsAsync(skipPrePrompt = false): Promise<string | null> {
  try {
    const hasPermission = await requestNotificationPermissions(skipPrePrompt);
    if (!hasPermission) {
      return null;
    }

    const { data } = await Notifications.getDevicePushTokenAsync();
    const token = normalizeToken(data);
    if (!token) {
      console.log("Push notifications: no device token available");
      return null;
    }

    deviceToken = token;
    await rememberToken(token);
    const platform: "ios" | "android" | "web" = Platform.OS === "ios" ? "ios" : "android";

    try {
      await ApiService.registerDeviceToken(token, platform);
    } catch (err) {
      console.error("Failed to register token with backend:", err);
    }

    return token;
  } catch (err) {
    if (!isExpectedPushRegistrationUnavailable(err)) {
      console.error("Failed to register for push notifications:", err);
    }
    return null;
  }
}

export async function unregisterPushNotifications(): Promise<void> {
  // Nach einem Kaltstart steht das Token nur noch im Speicher des Geraets.
  const token = deviceToken ?? (await AsyncStorage.getItem(TOKEN_STORAGE_KEY));
  if (!token) return;
  await ApiService.unregisterDeviceToken(token);
  deviceToken = null;
  await rememberToken(null);
}

/**
 * Registriert das Fortfuehren eines neuen Geraete-Tokens beim Backend. APNs
 * und FCM rotieren Tokens unabhaengig vom App-Start; ohne diese Meldung
 * wuerde Push nach einer Rotation stumm bleiben, bis der Nutzer sich neu
 * anmeldet.
 */
export function listenForTokenRefresh(): Notifications.EventSubscription {
  return Notifications.addPushTokenListener(async ({ data }) => {
    if (Platform.OS !== "ios" && Platform.OS !== "android") return;
    const token = normalizeToken(data);
    if (!token) return;
    const { useAppStore } = await import("@/store/useAppStore");
    if (useAppStore.getState().authStatus !== "authed") return;
    deviceToken = token;
    await rememberToken(token);
    try {
      await ApiService.registerDeviceToken(token, Platform.OS === "ios" ? "ios" : "android");
    } catch (err) {
      console.error("Failed to register refreshed token:", err);
    }
  });
}

export function addNotificationReceivedListener(
  callback: (notification: Notifications.Notification) => void
): Notifications.EventSubscription {
  return Notifications.addNotificationReceivedListener(callback);
}

export function addNotificationResponseListener(
  callback: (response: Notifications.NotificationResponse) => void
): Notifications.EventSubscription {
  return Notifications.addNotificationResponseReceivedListener(callback);
}

export async function getBadgeCount(): Promise<number> {
  return await Notifications.getBadgeCountAsync();
}

export async function setBadgeCount(count: number): Promise<void> {
  await Notifications.setBadgeCountAsync(count);
}

export async function scheduleLocalNotification(
  title: string,
  body: string,
  data?: Record<string, any>
): Promise<string> {
  return await Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      data,
    },
    trigger: null,
  });
}

export async function cancelAllNotifications(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
}

export { Notifications };
