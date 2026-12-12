import { Router } from "express";
import rateLimit from "express-rate-limit";
import { and, desc, eq } from "drizzle-orm";
import { db, notificationsTable } from "@workspace/db";
import { requireAuth, schoolIdOf, type AuthRequest } from "../middlewares/auth";
import { DeviceTokenLimitError, DeviceTokenOwnershipError, saveDeviceToken, removeDeviceToken } from "../services/notifications";
import { z } from "@workspace/api-zod";
import { validate } from "../middlewares/validate";
import { PushEndpointError, webSubscriptionProblem } from "../lib/webPush";
import { logError } from "../lib/logger";

const router = Router();

// Bei platform "web" ist token die Subscription des Browsers und enthaelt eine
// vom Client gewaehlte Endpunkt-URL, die der Server spaeter selbst aufruft. Sie
// wird deshalb schon hier gegen Schema und Allowlist geprueft — ungueltige
// Subscriptions werden mit 400 abgewiesen und nie gespeichert. Native Tokens
// (ios/android) gehen unveraendert an die zentralen APNs-/FCM-Konten.
const registerDeviceBody = z
  .object({
    token: z.string().min(1).max(4096),
    platform: z.enum(["ios", "android", "web"]),
    deviceId: z.string().max(512).nullish(),
  })
  .superRefine((value, ctx) => {
    if (value.platform !== "web") return;
    const problem = webSubscriptionProblem(value.token);
    if (problem === null) return;
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["token"], message: problem });
  });

const unregisterDeviceBody = z.object({
  token: z.string().min(1).max(4096),
});

// Allow up to 60 attempts per minute per authenticated account. School NATs
// do not share a quota; storage follows the API's existing per-process model.
const deviceRegistrationLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Zu viele Geraeteregistrierungen. Bitte spaeter erneut versuchen." },
  keyGenerator: (req) => {
    const userId = (req as AuthRequest).user?.userId;
    return userId ? `user:${userId}` : "unauthenticated";
  },
});

router.get("/", requireAuth, async (req: AuthRequest, res) => {
  const { userId } = req.user!;
  const schoolId = schoolIdOf(req);
  const items = await db.select().from(notificationsTable)
    .where(and(eq(notificationsTable.userId, userId), eq(notificationsTable.schoolId, schoolId)))
    .orderBy(desc(notificationsTable.createdAt));
  res.json(items);
});

const notificationParams = z.object({ id: z.string().min(1).max(128) });

router.delete("/:id", requireAuth, validate({ params: notificationParams }), async (req: AuthRequest, res) => {
  await db.delete(notificationsTable).where(and(
    eq(notificationsTable.id, req.params.id as string),
    eq(notificationsTable.userId, req.user!.userId),
    eq(notificationsTable.schoolId, schoolIdOf(req)),
  ));
  res.status(204).end();
});

router.post("/read-all", requireAuth, async (req: AuthRequest, res) => {
  const { userId } = req.user!;
  const schoolId = schoolIdOf(req);
  await db.update(notificationsTable).set({ isRead: true }).where(and(eq(notificationsTable.userId, userId), eq(notificationsTable.schoolId, schoolId)));
  res.json({ ok: true });
});

router.post("/register-device", requireAuth, deviceRegistrationLimiter, validate({ body: registerDeviceBody }), async (req: AuthRequest, res) => {
  const { userId } = req.user!;
  const { token, platform, deviceId } = req.body as { token: string; platform: "ios" | "android" | "web"; deviceId?: string };
  
  try {
    await saveDeviceToken(userId, schoolIdOf(req), token, platform, deviceId);
    res.json({ ok: true });
  } catch (err) {
    if (err instanceof DeviceTokenLimitError) {
      res.status(409).json({ error: "Geraetelimit erreicht" });
      return;
    }
    if (err instanceof DeviceTokenOwnershipError) {
      res.status(409).json({ error: "Geraet ist einem anderen Konto zugeordnet" });
      return;
    }
    // Die Wiederholung der Pruefung im Dienst greift nur, wenn das Schema oben
    // umgangen wurde; dann ist es ein Eingabefehler, kein Serverfehler.
    if (err instanceof PushEndpointError) {
      res.status(400).json({ error: "Ungueltige Push-Subscription", details: [{ path: "token", message: err.message }] });
      return;
    }
    logError("Failed to register device token", err, { requestId: res.locals.requestId });
    res.status(500).json({ error: "Failed to register device" });
  }
});

router.post("/unregister-device", requireAuth, validate({ body: unregisterDeviceBody }), async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const { token } = req.body as { token: string };
  
  try {
    const removed = await removeDeviceToken(token, schoolId, req.user!.userId);
    if (!removed) {
      res.status(404).json({ error: "Geraet nicht gefunden" });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    logError("Failed to unregister device token", err, { requestId: res.locals.requestId });
    res.status(500).json({ error: "Failed to unregister device" });
  }
});

export default router;
