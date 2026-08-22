import { db } from "@workspace/db";
import { crashReportsTable } from "@workspace/db";

/**
 * Persistiert einen anonymen Crash-Report. Bewusst KEINE personenbezogenen
 * Daten: nur App-Version, Plattform, Fehlername/-meldung, Stack (begrenzt),
 * Anzahl und Zeitpunkt. Stack-Traces koennen Pfade/Funktionsnamen enthalten,
 * aber keine Nutzer- oder Gesundheitsdaten — die App sendet nie Inhalte.
 * Aufbewahrung: 90 Tage (Loeschkonzept), siehe retentionRules.ts.
 */
export interface CrashReportInput {
  appVersion: string;
  platform: "ios" | "android" | "web" | "unknown";
  error: { name: string; message: string; stack?: string };
  count: number;
}

export async function logCrash(input: CrashReportInput): Promise<void> {
  await db.insert(crashReportsTable).values({
    id: crypto.randomUUID(),
    appVersion: input.appVersion,
    platform: input.platform,
    errorName: input.error.name.slice(0, 200),
    errorMessage: input.error.message.slice(0, 2000),
    errorStack: (input.error.stack ?? "").slice(0, 8000),
    count: input.count,
    createdAt: new Date(),
  });
}
