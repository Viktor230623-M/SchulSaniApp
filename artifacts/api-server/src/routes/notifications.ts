import { Router } from "express";
import { and, desc, eq } from "drizzle-orm";
import { db, notificationsTable } from "@workspace/db";
import { requireAuth, schoolIdOf, type AuthRequest } from "../middlewares/auth";
import { saveDeviceToken, removeDeviceToken } from "../services/notifications";
import { z } from "@workspace/api-zod";
import { validate } from "../middlewares/validate";
import { PushEndpointError, webSubscriptionProblem } from "../lib/webPush";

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

router.get("/", requireAuth, async (req: AuthRequest, res) => {
  const { userId } = req.user!;
  const schoolId = schoolIdOf(req);
  const canSeeAll = (req.user!.permissions ?? []).includes("notifications.view_all");
  const items = canSeeAll
    ? await db.select().from(notificationsTable).where(eq(notificationsTable.schoolId, schoolId)).orderBy(desc(notificationsTable.createdAt))
    : await db.select().from(notificationsTable).where(and(eq(notificationsTable.userId, userId), eq(notificationsTable.schoolId, schoolId))).orderBy(desc(notificationsTable.createdAt));
  res.json(items);
});

router.post("/read-all", requireAuth, async (req: AuthRequest, res) => {
  const { userId } = req.user!;
  const schoolId = schoolIdOf(req);
  await db.update(notificationsTable).set({ isRead: true }).where(and(eq(notificationsTable.userId, userId), eq(notificationsTable.schoolId, schoolId)));
  res.json({ ok: true });
});

router.post("/register-device", requireAuth, validate({ body: registerDeviceBody }), async (req: AuthRequest, res) => {
  const { userId } = req.user!;
  const { token, platform, deviceId } = req.body as { token: string; platform: "ios" | "android" | "web"; deviceId?: string };
  
  try {
    await saveDeviceToken(userId, schoolIdOf(req), token, platform, deviceId);
    res.json({ ok: true });
  } catch (err) {
    // Die Wiederholung der Pruefung im Dienst greift nur, wenn das Schema oben
    // umgangen wurde; dann ist es ein Eingabefehler, kein Serverfehler.
    if (err instanceof PushEndpointError) {
      res.status(400).json({ error: "Ungueltige Push-Subscription", details: [{ path: "token", message: err.message }] });
      return;
    }
    console.error("Failed to register device token:", err);
    res.status(500).json({ error: "Failed to register device" });
  }
});

router.post("/unregister-device", requireAuth, validate({ body: unregisterDeviceBody }), async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const { token } = req.body as { token: string };
  
  try {
    await removeDeviceToken(token, schoolId, req.user!.userId);
    res.json({ ok: true });
  } catch (err) {
    console.error("Failed to unregister device token:", err);
    res.status(500).json({ error: "Failed to unregister device" });
  }
});

export default router;
