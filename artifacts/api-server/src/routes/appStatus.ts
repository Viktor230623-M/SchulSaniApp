import { Router } from "express";

/**
 * M7 — Force-Update / Kill-Switch.
 *
 * Oeffentlicher Endpoint, den die App beim Start prueft (auch ohne Login):
 * - minVersion:  niedrigste erlaubte App-Version pro Plattform. Ist die
 *                 installierte Version aelter, zeigt die App einen
 *                 Update-Hinweis statt der Funktionen.
 * - killSwitch:  sperrt die App komplett (z. B. bei einem kritischen Fehler,
 *                 Datenschutzvorfall oder behoerdlicher Anordnung), ohne dass
 *                 ein Deploy noetig ist.
 * - maintenance: optionaler Wartungsmodus-Hinweis.
 *
 * Alles wird ueber Env-Variablen gesteuert — im Notfall reicht ein Neustart
 * des Servers mit gesetzter Variable, kein Code-Deploy.
 */
const router = Router();

router.get("/", (_req, res) => {
  res.json({
    minVersion: {
      ios: process.env.APP_MIN_VERSION_IOS ?? "0.0.0",
      android: process.env.APP_MIN_VERSION_ANDROID ?? "0.0.0",
    },
    killSwitch: process.env.APP_KILL_SWITCH === "1",
    maintenance: process.env.APP_MAINTENANCE === "1",
    checkedAt: new Date().toISOString(),
  });
});

export default router;
