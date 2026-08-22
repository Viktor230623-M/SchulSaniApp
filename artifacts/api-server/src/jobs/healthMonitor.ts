import { sendMail } from "../services/mailer";
import { log } from "../lib/logger";

/**
 * Health-Monitor: prüft die Datenbank-Erreichbarkeit und meldet einen Ausfall
 * per E-Mail an den Betreiber (ALERT_EMAIL). Läuft über den eigenen
 * SMTP-Mailserver — kein externer Monitoring-Anbieter, kein Drittlandtransfer.
 *
 * Design:
 * - Wirft NIE: ein Fehler im Monitor selbst darf den Scheduler nicht beenden.
 * - Ohne ALERT_EMAIL ist der Monitor stumm (kein Crash, keine Mail).
 * - Idempotent: jeder Aufruf prüft einmal und meldet genau einmal.
 */

export interface HealthMonitorDeps {
  /** Prüft die DB-Erreichbarkeit; wirft bei Fehler. */
  checkDb: () => Promise<unknown>;
  /** Empfängeradresse für Alerts (überschreibbar für Tests). */
  alertEmail?: string;
}

export async function runHealthMonitor(
  checkDb: () => Promise<unknown>,
  deps: Partial<HealthMonitorDeps> = {},
): Promise<void> {
  const alertEmail = deps.alertEmail ?? process.env["ALERT_EMAIL"]?.trim();
  if (!alertEmail) return;

  try {
    await checkDb();
    log("info", "[health] DB erreichbar");
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    log("error", "[health] DB-Ausfall erkannt", { error: message });
    try {
      await sendMail({
        to: alertEmail,
        subject: "SchulSaniApp: Datenbank-Ausfall (ALERT)",
        text:
          `Die Datenbank der SchulSaniApp ist nicht erreichbar.\n\n` +
          `Fehler: ${message}\n\n` +
          `Zeitpunkt: ${new Date().toISOString()}\n\n` +
          `Bitte sofort pruefen: Server, PostgreSQL, Netzwerk.`,
        html:
          `<p><strong>SchulSaniApp: Datenbank-Ausfall</strong></p>` +
          `<p>Fehler: <code>${escapeHtml(message)}</code></p>` +
          `<p>Zeitpunkt: ${new Date().toISOString()}</p>` +
          `<p>Bitte sofort pruefen: Server, PostgreSQL, Netzwerk.</p>`,
      });
    } catch (mailErr) {
      // Auch das Melden darf nicht crashen; Logger reicht.
      log("error", "[health] Alert-Mail konnte nicht gesendet werden", {
        error: mailErr instanceof Error ? mailErr.message : String(mailErr),
      });
    }
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const CHECK_INTERVAL_MS = 5 * 60 * 1000; // alle 5 Minuten

/** Startet den Monitor beim Boot und danach periodisch. */
export function startHealthMonitor(
  checkDb: () => Promise<unknown>,
): NodeJS.Timeout {
  void runHealthMonitor(checkDb);
  const timer = setInterval(() => void runHealthMonitor(checkDb), CHECK_INTERVAL_MS);
  timer.unref();
  return timer;
}
