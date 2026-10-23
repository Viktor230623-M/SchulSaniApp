import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { redactCrashText } from "@workspace/domain";

const CRASH_LOG_KEY = "crash-log-v1";
const MAX_ENTRIES = 10;

/**
 * Haelt die letzten Abstuerze lokal fest und meldet sie nach dem naechsten
 * Login anonym an den eigenen Server (POST /api/crash, EU-Server, kein
 * Drittanbieter, kein Drittlandtransfer).
 *
 * Datenschutz: Es werden NUR Fehlermetadaten uebermittelt (App-Version,
 * Plattform, Fehlername, -meldung, Stack, Anzahl). Keine Nutzerdaten, keine
 * Inhalte, keine Gerätekennung, keine E-Mail. Der Server lehnt unbekannte
 * Felder ab (Whitelist). Fehler beim Senden duerfen nie selbst crashen.
 */

export interface CrashEntry {
  at: string;
  name: string;
  message: string;
  stack: string;
}

export async function recordCrash(error: Error, componentStack?: string): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(CRASH_LOG_KEY);
    const entries: CrashEntry[] = raw ? JSON.parse(raw) : [];
    entries.push({
      at: new Date().toISOString(),
      name: redactCrashText(error.name, 200),
      message: redactCrashText(error.message, 2000),
      stack: redactCrashText(componentStack ?? error.stack ?? "", 8000),
    });
    await AsyncStorage.setItem(CRASH_LOG_KEY, JSON.stringify(entries.slice(-MAX_ENTRIES)));
  } catch {
    // absichtlich stumm
  }
}

/** Liest und leert den lokalen Crash-Bestand (fuer den Upload). */
export async function drainCrashLog(): Promise<CrashEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(CRASH_LOG_KEY);
    if (!raw) return [];
    await AsyncStorage.removeItem(CRASH_LOG_KEY);
    return JSON.parse(raw) as CrashEntry[];
  } catch {
    return [];
  }
}

/**
 * Sendet gesammelte Crashs anonym an den eigenen Server. Gibt true zurueck,
 * wenn mindestens einer uebermittelt wurde. Wirft nie.
 */
export async function uploadCrashLog(apiBase: string, token: string): Promise<boolean> {
  const entries = await drainCrashLog();
  if (entries.length === 0) return false;

  const appVersion = Constants.expoConfig?.version ?? "unknown";
  const platform: string =
    Platform.OS === "ios" ? "ios" : Platform.OS === "android" ? "android" : "web";

  let sent = 0;
  for (const entry of entries.slice(0, MAX_ENTRIES)) {
    try {
      const resp = await fetch(`${apiBase}/api/crash`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          appVersion,
          platform,
          count: 1,
          error: {
            name: redactCrashText(entry.name, 200),
            message: redactCrashText(entry.message, 2000),
            stack: redactCrashText(entry.stack, 8000),
          },
        }),
      });
      if (resp.ok) sent += 1;
    } catch {
      // Netzfehler: Eintraege sind bereits aus dem Speicher; ein erneuter
      // Versuch wuerde nur duplizieren — bewusst nicht erneut senden.
    }
  }
  return sent > 0;
}
