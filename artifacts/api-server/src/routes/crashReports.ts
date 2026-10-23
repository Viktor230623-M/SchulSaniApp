import { Router } from "express";
import { requireAuth, type AuthRequest } from "../middlewares/auth";
import { logCrash } from "../lib/crashLog";
import { redactCrashText } from "@workspace/domain";

/**
 * POST /api/crash — nimmt anonyme Crash-Meldungen der App entgegen.
 *
 * Datenschutz-Design:
 * - Nur authentifizierte Nutzer (kein offener Endpoint).
 * - Ein enges Schema lehnt unbekannte Felder ab und begrenzt alle Textwerte.
 * - Eine gemeinsame Redaktionsregel entfernt gaengige Zugangsdaten und E-Mail-Adressen.
 * - Keine Inhalte, keine Gerätekennungen, kein Ort.
 * - Aufbewahrung 90 Tage (retentionRules).
 */
const router = Router();

const ALLOWED_KEYS = new Set(["appVersion", "platform", "error", "count"]);
const ERROR_KEYS = new Set(["name", "message", "stack"]);

function onlyKeys(value: Record<string, unknown>, allowed: Set<string>): boolean {
  return Object.keys(value).every((key) => allowed.has(key));
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

router.post("/crash", requireAuth, async (req: AuthRequest, res) => {
  const body: unknown = req.body;
  if (!isPlainObject(body)) {
    res.status(400).json({ error: "Ungueltiger Body" });
    return;
  }
  if (!onlyKeys(body, ALLOWED_KEYS)) {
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
  if (count !== undefined && (typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > 1000)) {
    res.status(400).json({ error: "count ungueltig" });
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
  if (!onlyKeys(error, ERROR_KEYS)) {
    res.status(400).json({ error: "error-Objekt ungueltig" });
    return;
  }
  const errClean: Record<string, unknown> = {};
  for (const key of Object.keys(error)) {
    if (ERROR_KEYS.has(key)) errClean[key] = error[key];
  }
  if (
    typeof errClean.name !== "string" || errClean.name.length > 200 ||
    typeof errClean.message !== "string" || errClean.message.length > 2000
  ) {
    res.status(400).json({ error: "error.name und error.message fehlen" });
    return;
  }
  if (errClean.stack !== undefined && (typeof errClean.stack !== "string" || errClean.stack.length > 8000)) {
    res.status(400).json({ error: "error.stack ungueltig" });
    return;
  }
  const stack = typeof errClean.stack === "string" ? redactCrashText(errClean.stack, 8000) : undefined;
  const n = typeof count === "number" ? count : 1;

  await logCrash({
    appVersion,
    platform,
    error: {
      name: redactCrashText(errClean.name, 200),
      message: redactCrashText(errClean.message, 2000),
      stack,
    },
    count: n,
  });

  res.status(202).json({ status: "accepted" });
});

export default router;
