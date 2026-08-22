import Constants from "expo-constants";
import { useEffect, useState } from "react";
import { Platform } from "react-native";

import ApiService, { type AppStatus } from "@/services/ApiService";

/**
 * M7 — Startup-Gate (Force-Update / Kill-Switch / Wartung).
 *
 * Prueft beim Start den oeffentlichen App-Status-Endpoint:
 * - killSwitch  → App gesperrt (Blocking-Screen, kein Zugriff)
 * - maintenance → Wartungshinweis (Blocking-Screen)
 * - minVersion  > installierte Version → Update-Hinweis (Blocking-Screen)
 *
 * Fail-open: Ist der Endpoint nicht erreichbar (Server down, Funkloch),
 * startet die App normal. Ein Serverausfall darf die App nicht sperren —
 * im Ernstfall ist die App trotzdem benutzbar (Offline-Protokolle).
 */
export type AppGateState =
  | { status: "ok" }
  | { status: "update"; minVersion: string }
  | { status: "maintenance" }
  | { status: "blocked" };

function parseVersion(v: string): number[] {
  return v.split(".").map((n) => parseInt(n, 10) || 0);
}

function isOlder(installed: string, required: string): boolean {
  const a = parseVersion(installed);
  const b = parseVersion(required);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x < y;
  }
  return false;
}

export function useAppGate(): { gate: AppGateState; checked: boolean } {
  const [gate, setGate] = useState<AppGateState>({ status: "ok" });
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const status: AppStatus = await ApiService.getAppStatus();
        if (cancelled) return;
        if (status.killSwitch) {
          setGate({ status: "blocked" });
        } else if (status.maintenance) {
          setGate({ status: "maintenance" });
        } else {
          const installed = Constants.expoConfig?.version ?? "0.0.0";
          const required = Platform.OS === "android" ? status.minVersion.android : status.minVersion.ios;
          if (required && isOlder(installed, required)) {
            setGate({ status: "update", minVersion: required });
          } else {
            setGate({ status: "ok" });
          }
        }
      } catch {
        // Fail-open: Status nicht abrufbar → App normal starten.
        if (!cancelled) setGate({ status: "ok" });
      } finally {
        if (!cancelled) setChecked(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return { gate, checked };
}
