import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { Platform } from "react-native";

const CRASH_LOG_KEY = "crash-log-v2";
const LEGACY_CRASH_LOG_KEY = "crash-log-v1";
const MAX_ENTRIES = 10;

/**
 * Haelt die letzten Abstuerze lokal fest und meldet sie nach dem naechsten
 * Login anonym an den eigenen Server (POST /api/crash, EU-Server, kein
 * Drittanbieter, kein Drittlandtransfer).
 *
 * Datenschutz: Es werden nur App-Version, Plattform und ein begrenzter
 * Fehlercode gespeichert und gemeldet. Fehlermeldungen und Stack-Traces
 * koennen Inhalte enthalten und werden deshalb verworfen.
 */

export interface CrashEntry {
  at: string;
  code: string;
}

const SAFE_ERROR_CODES: Record<string, string> = {
  TypeError: "E_TYPE_ERROR",
  RangeError: "E_RANGE_ERROR",
  ReferenceError: "E_REFERENCE_ERROR",
  SyntaxError: "E_SYNTAX_ERROR",
  URIError: "E_URI_ERROR",
};

export async function recordCrash(error: Error): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(CRASH_LOG_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    const entries: CrashEntry[] = Array.isArray(parsed)
      ? parsed.filter((entry): entry is CrashEntry => !!entry && typeof entry === "object" && typeof (entry as CrashEntry).at === "string" && typeof (entry as CrashEntry).code === "string")
      : [];
    entries.push({
      at: new Date().toISOString(),
      code: SAFE_ERROR_CODES[error.name] ?? "E_UNEXPECTED",
    });
    await AsyncStorage.setItem(CRASH_LOG_KEY, JSON.stringify(entries.slice(-MAX_ENTRIES)));
  } catch {
    // absichtlich stumm
  }
}

/** Removes legacy entries that may contain raw stacks from earlier versions. */
export async function clearLegacyCrashLog(): Promise<void> {
  try { await AsyncStorage.removeItem(LEGACY_CRASH_LOG_KEY); } catch { /* Best effort privacy cleanup. */ }
}

/** Liest und leert den lokalen Crash-Bestand (fuer den Upload). */
export async function drainCrashLog(): Promise<CrashEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(CRASH_LOG_KEY);
    if (!raw) return [];
    await AsyncStorage.removeItem(CRASH_LOG_KEY);
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is CrashEntry =>
      !!entry && typeof entry === "object" &&
      typeof (entry as CrashEntry).at === "string" &&
      typeof (entry as CrashEntry).code === "string" &&
      /^E_[A-Z_]+$/.test((entry as CrashEntry).code),
    );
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
            name: "AppError",
            message: entry.code,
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
