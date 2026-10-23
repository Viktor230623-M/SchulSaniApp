import { db } from "@workspace/db";
import { crashReportsTable } from "@workspace/db";
import { redactCrashText } from "@workspace/domain";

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
    errorName: redactCrashText(input.error.name, 200),
    errorMessage: redactCrashText(input.error.message, 2000),
    errorStack: redactCrashText(input.error.stack ?? "", 8000),
    count: input.count,
    createdAt: new Date(),
  });
}
