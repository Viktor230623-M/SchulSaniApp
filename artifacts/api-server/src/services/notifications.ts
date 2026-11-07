import { randomUUID } from "crypto";
import { eq, ne, and, inArray, sql } from "drizzle-orm";
import { db, notificationsTable, deviceTokensTable, usersTable, dutyTable, type Notification, type NewNotification, type DeviceToken } from "@workspace/db";
import { assertStorableWebSubscription, sendWebPush } from "../lib/webPush";
import { sendFcm } from "../lib/push/fcm";
import { sendApns } from "../lib/push/apns";
import { loadRolePermissions } from "../lib/rolePermissions";
import { logError } from "../lib/logger";

export type NotificationType =
  | "mission_assigned"
  | "mission_cancelled"
  | "mission_completed"
  | "mission_created"
  | "status_changed"
  | "news"
  | "loa_update"
  | "reminder"
  | "high_priority_alert"
  | "chat";

/** Maximum active device registrations per user and school. */
export const MAX_DEVICE_TOKENS_PER_USER = 10;

function uid(): string {
  return randomUUID();
}

export async function createNotification(data: {
  schoolId: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  priority?: "normal" | "high";
  relatedId?: string;
}): Promise<Notification> {
  const [recipient] = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(and(eq(usersTable.id, data.userId), eq(usersTable.schoolId, data.schoolId), eq(usersTable.isApproved, true)))
    .limit(1);
  if (!recipient) throw new Error("Notification recipient is outside the school or not approved");

  const notification: NewNotification = {
    id: uid(),
    schoolId: data.schoolId,
    userId: data.userId,
    type: data.type,
    title: data.title,
    body: data.body,
    priority: data.priority ?? "normal",
    relatedId: data.relatedId ?? null,
    isRead: false,
    createdAt: new Date(),
  };

  const [created] = await db.insert(notificationsTable).values(notification).returning();
  
  await sendPushNotification(created);
  
  return created;
}

export async function createNotificationForMultipleUsers(userIds: string[], data: {
  schoolId: string;
  type: NotificationType;
  title: string;
  body: string;
  priority?: "normal" | "high";
  relatedId?: string;
}): Promise<Notification[]> {
  const recipients = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(and(eq(usersTable.schoolId, data.schoolId), eq(usersTable.isApproved, true), inArray(usersTable.id, userIds)));
  const allowedIds = new Set(recipients.map((user) => user.id));
  const notifications: NewNotification[] = userIds.filter((userId) => allowedIds.has(userId)).map((userId) => ({
    id: uid(),
    schoolId: data.schoolId,
    userId,
    type: data.type,
    title: data.title,
    body: data.body,
    priority: data.priority ?? "normal",
    relatedId: data.relatedId ?? null,
    isRead: false,
    createdAt: new Date(),
  }));

  if (notifications.length === 0) return [];

  const created = await db.insert(notificationsTable).values(notifications).returning();

  for (const notification of created) {
    sendPushNotification(notification).catch(console.error);
  }
  
  return created;
}

export async function notifySanitaeters(data: {
  schoolId: string;
  type: NotificationType;
  title: string;
  body: string;
  priority?: "normal" | "high";
  relatedId?: string;
}): Promise<{ notifications: Notification[]; recipientCount: number }> {
  // Empfaengerkreis kommt aus derselben Rechteermittlung wie ueberall sonst
  // (lib/rolePermissions.ts), nicht aus einer zweiten, fest verdrahteten Liste.
  const allUsers = await db
    .select({ id: usersTable.id, role: usersTable.role, isOwner: usersTable.isOwner })
    .from(usersTable)
    .where(eq(usersTable.schoolId, data.schoolId));

  const rolePerms = await loadRolePermissions(data.schoolId);
  const userIds = allUsers
    .filter((u) => u.isOwner || (rolePerms[u.role] ?? []).includes("missions.receive_alerts"))
    .map((u) => u.id);

  if (userIds.length === 0) {
    return { notifications: [], recipientCount: 0 };
  }

  const notifications = await createNotificationForMultipleUsers(userIds, data);
  return { notifications, recipientCount: userIds.length };
}

export async function notifyOnDutyUsers(data: {
  schoolId: string;
  type: NotificationType;
  title: string;
  body: string;
  priority?: "normal" | "high";
  relatedId?: string;
}): Promise<{ notifications: Notification[]; recipientCount: number }> {
  const onDuty = await db
    .select({ id: dutyTable.userId })
    .from(dutyTable)
    .where(and(eq(dutyTable.status, "on_duty"), eq(dutyTable.schoolId, data.schoolId)));

  const userIds = onDuty.map((u) => u.id);

  if (userIds.length === 0) {
    console.log("[push] niemand im Dienst, keine Benachrichtigung verschickt");
    return { notifications: [], recipientCount: 0 };
  }

  const notifications = await createNotificationForMultipleUsers(userIds, data);
  return { notifications, recipientCount: userIds.length };
}

export async function notifyUser(userId: string, data: {
  schoolId: string;
  type: NotificationType;
  title: string;
  body: string;
  priority?: "normal" | "high";
  relatedId?: string;
}): Promise<Notification | null> {
  try {
    const notification = await createNotification({
      userId,
      ...data,
    });
    return notification;
  } catch (err) {
    logError("Failed to notify user", err);
    return null;
  }
}

async function sendPushNotification(notification: Notification): Promise<void> {
  try {
    const tokens = await db
      .select()
      .from(deviceTokensTable)
      .where(and(eq(deviceTokensTable.userId, notification.userId), eq(deviceTokensTable.schoolId, notification.schoolId ?? "")));

    if (tokens.length === 0) {
      return;
    }

    // Web-Subscriptions sind JSON-Objekte mit eigenem Endpunkt. Web-Push
    // (VAPID) bleibt bestehen, ebenfalls mit inhaltsleerem Signal.
    const webTokens = tokens.filter((t) => t.platform === "web");
    const nativeTokens = tokens.filter((t) => t.platform !== "web");

    for (const row of webTokens) {
      const result = await sendWebPush(row.token, {
        title: "Neue Meldung",
        body: "",
        url: "/login",
        notificationId: notification.id,
      });
      if (result === "gone") {
        await db.delete(deviceTokensTable).where(eq(deviceTokensTable.id, row.id));
      }
    }

    if (nativeTokens.length === 0) return;

    // Native Geraete gehen ueber die zentralen FCM-/APNs-Konten des Anbieters.
    // Payloads sind inhaltsleer (kein Personenbezug): nur technische
    // Bezeichner, die App laedt und entschluesselt die Details selbst.
    const data: Record<string, string> = {
      notificationId: notification.id,
      type: notification.type,
      ...(notification.relatedId ? { relatedId: notification.relatedId } : {}),
    };
    const priority = notification.priority === "high" ? "high" : "normal";
    const sound = notification.priority === "high" ? "alarm.wav" : "default";

    for (const row of nativeTokens) {
      let result: "ok" | "gone" | "error";
      if (row.platform === "ios") {
        result = await sendApns(row.token, { title: "Neue Meldung", data, priority, sound });
      } else {
        result = await sendFcm(row.token, { title: "Neue Meldung", data, priority, sound });
      }
      if (result === "gone") {
        await db.delete(deviceTokensTable).where(eq(deviceTokensTable.id, row.id));
      }
    }
  } catch (err) {
    logError("Failed to send push notification", err);
  }
}



export class DeviceTokenLimitError extends Error {
  constructor() {
    super("Device registration limit reached");
    this.name = "DeviceTokenLimitError";
  }
}

export class DeviceTokenOwnershipError extends Error {
  constructor() {
    super("Device token already belongs to another user");
    this.name = "DeviceTokenOwnershipError";
  }
}

export async function saveDeviceToken(userId: string, schoolId: string, token: string, platform: "ios" | "android" | "web", deviceId?: string): Promise<void> {
  if (typeof token !== "string" || token.length === 0 || token.length > 4096) {
    throw new Error("Invalid token");
  }
  if (deviceId !== undefined && (typeof deviceId !== "string" || deviceId.length > 256)) {
    throw new Error("Invalid deviceId");
  }
  // Zweite Sperre neben dem Zod-Schema der Route: Aufrufer ohne HTTP-Weg
  // (Jobs, Skripte, kuenftige Routen) koennen die Pruefung nicht auslassen.
  if (platform === "web") {
    assertStorableWebSubscription(token);
  }
  await db.transaction(async (tx) => {
    // Lock user and token scopes in the same order to make the cap and token
    // ownership checks safe when registrations arrive concurrently.
    const lockKeys = [
      `device-user:${schoolId}:${userId}`,
      `device-token:${schoolId}:${token}`,
    ].sort();
    for (const lockKey of lockKeys) {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);
    }

    const otherOwner = await tx
      .select({ id: deviceTokensTable.id })
      .from(deviceTokensTable)
      .where(and(
        eq(deviceTokensTable.token, token),
        eq(deviceTokensTable.schoolId, schoolId),
        ne(deviceTokensTable.userId, userId),
      ))
      .limit(1);
    if (otherOwner.length > 0) throw new DeviceTokenOwnershipError();

    const existing = await tx
      .select({ id: deviceTokensTable.id })
      .from(deviceTokensTable)
      .where(and(eq(deviceTokensTable.token, token), eq(deviceTokensTable.userId, userId), eq(deviceTokensTable.schoolId, schoolId)))
      .limit(1);

    const existingToken = existing[0];
    if (existingToken) {
      await tx
        .update(deviceTokensTable)
        .set({ updatedAt: new Date(), platform, deviceId: deviceId ?? null })
        .where(and(eq(deviceTokensTable.id, existingToken.id), eq(deviceTokensTable.userId, userId), eq(deviceTokensTable.schoolId, schoolId)));
      return;
    }

    const [registrationCount] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(deviceTokensTable)
      .where(and(eq(deviceTokensTable.userId, userId), eq(deviceTokensTable.schoolId, schoolId)));
    if ((registrationCount?.count ?? 0) >= MAX_DEVICE_TOKENS_PER_USER) {
      throw new DeviceTokenLimitError();
    }

    await tx.insert(deviceTokensTable).values({
      id: uid(),
      schoolId,
      userId,
      token,
      platform,
      deviceId: deviceId ?? null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });
}

export async function removeDeviceToken(token: string, schoolId: string, userId: string): Promise<boolean> {
  // Nur das eigene Geraet darf abgemeldet werden: ohne userId-Scope koennte
  // ein angemeldeter Nutzer ein fremdes Token loeschen, wenn er es kennt.
  const deleted = await db.delete(deviceTokensTable).where(and(
    eq(deviceTokensTable.token, token),
    eq(deviceTokensTable.schoolId, schoolId),
    eq(deviceTokensTable.userId, userId),
  )).returning({ id: deviceTokensTable.id });
  return deleted.length > 0;
}
