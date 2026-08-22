import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middlewares/auth";
import { logCrash } from "../lib/crashLog";

/**
 * POST /api/crash — nimmt anonyme Crash-Meldungen der App entgegen.
 *
 * Datenschutz-Design:
 * - Nur authentifizierte Nutzer (kein offener Endpoint).
 * - Whitelist statt Blacklist: Unbekannte Felder werden verworfen; versuchte
 *   PII (E-Mail, Namen, Patientenbezug) wird abgelehnt oder entfernt.
 * - Keine Inhalte, keine Gerätekennungen, kein Ort.
 * - Aufbewahrung 90 Tage (retentionRules).
 */
const router = Router();

const ALLOWED_KEYS = new Set(["appVersion", "platform", "error", "count"]);
const ERROR_KEYS = new Set(["name", "message", "stack"]);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

router.post("/crash", requireAuth, async (req: AuthRequest, res) => {
  const body: unknown = req.body;
  if (!isPlainObject(body)) {
    res.status(400).json({ error: "Ungueltiger Body" });
    return;
  }

  // Whitelist: nur bekannte Felder uebernehmen
  const cleaned: Record<string, unknown> = {};
  for (const key of Object.keys(body)) {
    if (ALLOWED_KEYS.has(key)) cleaned[key] = body[key];
  }

  const appVersion = cleaned.appVersion;
  const platform = cleaned.platform;
  const count = cleaned.count;
  const error = cleaned.error;

  if (typeof appVersion !== "string" || appVersion.length === 0 || appVersion.length > 64) {
    res.status(400).json({ error: "appVersion fehlt oder ungueltig" });
    return;
  }
  if (
    platform !== "ios" && platform !== "android" && platform !== "web" && platform !== "unknown"
  ) {
    res.status(400).json({ error: "platform ungueltig" });
    return;
  }
  if (!isPlainObject(error)) {
    res.status(400).json({ error: "error-Objekt fehlt" });
    return;
  }
  const errClean: Record<string, unknown> = {};
  for (const key of Object.keys(error)) {
    if (ERROR_KEYS.has(key)) errClean[key] = error[key];
  }
  if (typeof errClean.name !== "string" || typeof errClean.message !== "string") {
    res.status(400).json({ error: "error.name und error.message fehlen" });
    return;
  }
  const stack = typeof errClean.stack === "string" ? errClean.stack : undefined;
  const n = typeof count === "number" && Number.isFinite(count) ? Math.max(1, Math.min(1000, count)) : 1;

  await logCrash({
    appVersion,
    platform,
    error: { name: errClean.name, message: errClean.message, stack },
    count: n,
  });

  res.status(202).json({ status: "accepted" });
});

export default router;
