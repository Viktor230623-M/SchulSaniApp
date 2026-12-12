import { createHash, randomUUID } from "crypto";
import { Router } from "express";
import type { RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, lt, ne, or } from "drizzle-orm";
import {
  chatGroupKeyWrapsTable,
  chatGroupMembersTable,
  chatGroupsTable,
  chatMessageReadsTable,
  chatMessagesTable,
  db,
  userCryptoKeysTable,
  usersTable,
} from "@workspace/db";
import { z } from "@workspace/api-zod";
import { requireAuth, requirePermission, schoolIdOf, type AuthRequest } from "../middlewares/auth";
import { logChatValidationFailure, validate } from "../middlewares/validate";
import { createNotificationForMultipleUsers } from "../services/notifications";

const router = Router();
const PAGE_SIZE = 50;
const MAX_MEMBERS = 50;
const SEALED_KEY = z.string().min(108).max(512).regex(/^[A-Za-z0-9+/]+={0,2}$/);
// A one character message serializes to a short JSON payload; secretbox adds
// a 24 byte nonce and 16 byte authenticator before base64 encoding.
const CIPHERTEXT = z.string().min(72).max(8192).regex(/^[A-Za-z0-9+/]+={0,2}$/);
const messageLimiter = rateLimit({ windowMs: 60_000, max: 30, standardHeaders: true, legacyHeaders: false });
const mutationLimiter = rateLimit({ windowMs: 60_000, max: 10, standardHeaders: true, legacyHeaders: false });

const wrappedKeysSchema = z.array(z.object({
  userId: z.string().min(1).max(200),
  wrappedKey: SEALED_KEY,
}).strict()).min(1).max(MAX_MEMBERS);

const createGroupSchema = z.object({
  title: z.string().trim().min(1).max(80),
  memberIds: z.array(z.string().min(1).max(200)).max(MAX_MEMBERS).default([]),
  wrappedKeys: wrappedKeysSchema,
}).strict();

const rotateMembersSchema = z.object({
  memberIds: z.array(z.string().min(1).max(200)).min(1).max(MAX_MEMBERS),
  keyVersion: z.number().int().min(1).max(2_147_483_647),
  wrappedKeys: wrappedKeysSchema,
}).strict();

const directChatSchema = z.object({
  recipientId: z.string().min(1).max(200),
  wrappedKeys: z.array(z.object({ userId: z.string().min(1).max(200), wrappedKey: SEALED_KEY }).strict()).length(2),
}).strict();

const readSchema = z.object({ messageIds: z.array(z.string().min(1).max(200)).min(1).max(50) }).strict();
const receiptQuerySchema = z.object({ messageIds: z.string().min(1).max(10_000) }).strict();

const messageSchema = z.object({
  clientMessageId: z.string().uuid().optional(),
  contentEncrypted: CIPHERTEXT,
  keyVersion: z.number().int().min(1).max(2_147_483_647),
}).strict();

const legacyEncryptSchema = z.object({
  contentEncrypted: CIPHERTEXT,
  keyVersion: z.number().int().min(1).max(2_147_483_647),
}).strict();

// Read routes consume only documented query values and ignore unrelated parameters.
const cursorSchema = z.object({ cursor: z.string().max(256).optional() });
const legacyCursorSchema = cursorSchema.strict();
const keyVersionQuerySchema = z.object({ keyVersion: z.coerce.number().int().min(1).max(2_147_483_647).optional() });

// Express 5 exposes req.query as a getter, so query validation must not assign
// the parsed value back onto the request as the shared validator does.
const validateCursorQuery: RequestHandler = (req, res, next) => {
  const parsed = cursorSchema.safeParse(req.query);
  if (!parsed.success) {
    logChatValidationFailure(req, res, parsed.error);
    res.status(400).json({
      error: "Validation failed",
      details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
    });
    return;
  }
  next();
};

const validateLegacyCursorQuery: RequestHandler = (req, res, next) => {
  const parsed = legacyCursorSchema.safeParse(req.query);
  if (!parsed.success) {
    logChatValidationFailure(req, res, parsed.error);
    res.status(400).json({
      error: "Validation failed",
      details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
    });
    return;
  }
  next();
};

const validateKeyVersionQuery: RequestHandler = (req, res, next) => {
  const parsed = keyVersionQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    logChatValidationFailure(req, res, parsed.error);
    res.status(400).json({
      error: "Validation failed",
      details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
    });
    return;
  }
  res.locals.chatKeyVersion = parsed.data.keyVersion;
  next();
};

type Cursor = { createdAt: Date; id: string };

function encodeCursor(row: { createdAt: Date; id: string }): string {
  return Buffer.from(JSON.stringify({ createdAt: row.createdAt.toISOString(), id: row.id })).toString("base64url");
}

function decodeCursor(value: string | undefined): Cursor | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as { createdAt?: unknown; id?: unknown };
    if (typeof parsed.createdAt !== "string" || typeof parsed.id !== "string" || parsed.id.length > 200) return null;
    const createdAt = new Date(parsed.createdAt);
    if (!Number.isFinite(createdAt.getTime())) return null;
    return { createdAt, id: parsed.id };
  } catch {
    return null;
  }
}

function cursorFilter(cursor: Cursor | null) {
  if (!cursor) return undefined;
  return or(
    lt(chatMessagesTable.createdAt, cursor.createdAt),
    and(eq(chatMessagesTable.createdAt, cursor.createdAt), lt(chatMessagesTable.id, cursor.id)),
  );
}

async function isMember(schoolId: string, groupId: string, userId: string): Promise<boolean> {
  const [membership] = await db.select({ id: chatGroupMembersTable.id })
    .from(chatGroupMembersTable)
    .where(and(
      eq(chatGroupMembersTable.schoolId, schoolId),
      eq(chatGroupMembersTable.groupId, groupId),
      eq(chatGroupMembersTable.userId, userId),
    )).limit(1);
  return Boolean(membership);
}

async function getGroup(schoolId: string, groupId: string) {
  const [group] = await db.select().from(chatGroupsTable)
    .where(and(eq(chatGroupsTable.id, groupId), eq(chatGroupsTable.schoolId, schoolId))).limit(1);
  return group ?? null;
}

async function userAndKeyRows(schoolId: string, memberIds: string[]) {
  const ids = [...new Set(memberIds)];
  const rows = await db.select({
    id: usersTable.id,
    schoolId: usersTable.schoolId,
    isApproved: usersTable.isApproved,
    firstName: usersTable.firstName,
    lastName: usersTable.lastName,
    publicKey: userCryptoKeysTable.publicKey,
  }).from(usersTable)
    .leftJoin(userCryptoKeysTable, eq(userCryptoKeysTable.userId, usersTable.id))
    .where(and(eq(usersTable.schoolId, schoolId), inArray(usersTable.id, ids)));
  if (rows.length !== ids.length || rows.some((row) => !row.isApproved || !row.publicKey)) return null;
  return rows;
}

function envelopesMatchMembers(
  memberIds: string[],
  wrappedKeys: Array<{ userId: string; wrappedKey: string }>,
): boolean {
  const recipients = wrappedKeys.map((item) => item.userId);
  return new Set(recipients).size === recipients.length
    && recipients.length === memberIds.length
    && memberIds.every((id) => recipients.includes(id));
}

function memberName(row: { firstName: string | null; lastName: string | null; id: string }): string {
  return `${row.firstName ?? ""} ${row.lastName ?? ""}`.trim() || row.id;
}

async function groupResponse(schoolId: string, groupId: string, currentUserId: string) {
  const group = await getGroup(schoolId, groupId);
  if (!group) return null;
  const members = await db.select({
    userId: chatGroupMembersTable.userId,
    userName: chatGroupMembersTable.userName,
    muted: chatGroupMembersTable.muted,
  }).from(chatGroupMembersTable)
    .where(and(eq(chatGroupMembersTable.schoolId, schoolId), eq(chatGroupMembersTable.groupId, groupId)))
    .orderBy(asc(chatGroupMembersTable.createdAt));
  // The list endpoint exposes only ciphertext for a preview, and only where
  // this member has the matching key envelope. Plaintext stays on device.
  const [latestMessage] = await db.select({
    contentEncrypted: chatMessagesTable.encryptedContent,
    keyVersion: chatMessagesTable.keyVersion,
    authorId: chatMessagesTable.authorId,
    authorName: chatMessagesTable.authorName,
    createdAt: chatMessagesTable.createdAt,
  }).from(chatMessagesTable).innerJoin(chatGroupKeyWrapsTable, and(
    eq(chatGroupKeyWrapsTable.schoolId, chatMessagesTable.schoolId),
    eq(chatGroupKeyWrapsTable.groupId, chatMessagesTable.groupId),
    eq(chatGroupKeyWrapsTable.keyVersion, chatMessagesTable.keyVersion),
    eq(chatGroupKeyWrapsTable.userId, currentUserId),
  )).where(and(
    eq(chatMessagesTable.schoolId, schoolId),
    eq(chatMessagesTable.groupId, groupId),
    eq(chatMessagesTable.status, "visible"),
    isNotNull(chatMessagesTable.encryptedContent),
  )).orderBy(desc(chatMessagesTable.createdAt), desc(chatMessagesTable.id)).limit(1);
  const [unread] = await db.select({ value: count() }).from(chatMessagesTable)
    .innerJoin(chatGroupKeyWrapsTable, and(
      eq(chatGroupKeyWrapsTable.schoolId, chatMessagesTable.schoolId),
      eq(chatGroupKeyWrapsTable.groupId, chatMessagesTable.groupId),
      eq(chatGroupKeyWrapsTable.keyVersion, chatMessagesTable.keyVersion),
      eq(chatGroupKeyWrapsTable.userId, currentUserId),
    )).leftJoin(chatMessageReadsTable, and(
      eq(chatMessageReadsTable.messageId, chatMessagesTable.id),
      eq(chatMessageReadsTable.userId, currentUserId),
    )).where(and(
      eq(chatMessagesTable.schoolId, schoolId),
      eq(chatMessagesTable.groupId, groupId),
      eq(chatMessagesTable.status, "visible"),
      ne(chatMessagesTable.authorId, currentUserId),
      isNotNull(chatMessagesTable.encryptedContent),
      isNull(chatMessageReadsTable.id),
    ));
  const unreadCount = unread?.value ?? 0;
  let title = group.title;
  if (group.conversationType === "direct") {
    const other = members.find((member) => member.userId !== currentUserId);
    if (other) {
      const [person] = await db.select({ firstName: usersTable.firstName, lastName: usersTable.lastName })
        .from(usersTable).where(and(eq(usersTable.id, other.userId), eq(usersTable.schoolId, schoolId))).limit(1);
      title = person ? memberName({ id: other.userId, ...person }) : other.userId;
    }
  }
  return {
    id: group.id,
    schoolId: group.schoolId,
    title,
    conversationType: group.conversationType,
    unreadCount,
    createdBy: group.createdBy,
    createdAt: group.createdAt,
    updatedAt: latestMessage?.createdAt ?? group.updatedAt,
    keyVersion: group.keyVersion,
    memberCount: members.length,
    isMuted: members.some((member) => member.userId === currentUserId && member.muted),
    members,
    lastMessageEncrypted: latestMessage?.contentEncrypted ?? null,
    lastMessageKeyVersion: latestMessage?.keyVersion ?? null,
    lastMessageAuthorName: latestMessage?.authorName ?? null,
    lastMessageAuthorId: latestMessage?.authorId ?? null,
    lastMessageAt: latestMessage?.createdAt?.toISOString() ?? null,
  };
}

function pairDigest(first: string, second: string): string {
  return createHash("sha256").update([first, second].sort().join("\0")).digest("hex");
}

router.get("/contacts", requireAuth, async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const userId = req.user!.userId;
  const rows = await db.select({
    id: usersTable.id,
    firstName: usersTable.firstName,
    lastName: usersTable.lastName,
    hasEncryptionKey: userCryptoKeysTable.userId,
  }).from(usersTable).leftJoin(userCryptoKeysTable, eq(userCryptoKeysTable.userId, usersTable.id))
    .where(and(eq(usersTable.schoolId, schoolId), eq(usersTable.isApproved, true)))
    .orderBy(asc(usersTable.firstName), asc(usersTable.lastName));
  res.json(rows.filter((row) => row.id !== userId).map((row) => ({
    id: row.id,
    name: memberName({ id: row.id, firstName: row.firstName, lastName: row.lastName }),
    hasEncryptionKey: row.hasEncryptionKey !== null,
  })));
});

router.post("/direct", requireAuth, mutationLimiter, validate({ body: directChatSchema },), async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const actorId = req.user!.userId;
  const { recipientId, wrappedKeys } = req.body as z.infer<typeof directChatSchema>;
  if (recipientId === actorId || !envelopesMatchMembers([actorId, recipientId], wrappedKeys)) {
    res.status(422).json({ error: "A private chat requires exactly two matching key envelopes", code: "CHAT_KEY_ENVELOPES_INCOMPLETE" });
    return;
  }
  const eligible = await userAndKeyRows(schoolId, [actorId, recipientId]);
  if (!eligible) {
    res.status(422).json({ error: "Both people must be approved and have an encryption key", code: "CHAT_MEMBER_KEY_REQUIRED" });
    return;
  }
  const digest = pairDigest(actorId, recipientId);
  const existing = async () => {
    const [row] = await db.select({ id: chatGroupsTable.id }).from(chatGroupsTable)
      .where(and(eq(chatGroupsTable.schoolId, schoolId), eq(chatGroupsTable.directPairKey, digest))).limit(1);
    return row?.id ?? null;
  };
  let conversationId = await existing();
  let created = false;
  if (!conversationId) {
    const candidateId = randomUUID();
    try {
      await db.transaction(async (tx) => {
        await tx.insert(chatGroupsTable).values({
          id: candidateId, schoolId, title: "Private chat", createdBy: actorId,
          conversationType: "direct", directPairKey: digest, keyVersion: 1,
        });
        await tx.insert(chatGroupMembersTable).values(eligible.map((member) => ({
          id: randomUUID(), schoolId, groupId: candidateId, userId: member.id,
          userName: memberName(member),
        })));
        await tx.insert(chatGroupKeyWrapsTable).values(wrappedKeys.map((item) => ({
          schoolId, groupId: candidateId, userId: item.userId, keyVersion: 1, wrappedKey: item.wrappedKey,
        })));
      });
      conversationId = candidateId;
      created = true;
    } catch (error) {
      // A concurrent request for this unordered pair wins at the unique index.
      conversationId = await existing();
      if (!conversationId) throw error;
    }
  }
  const conversation = await groupResponse(schoolId, conversationId, actorId);
  if (!conversation) { res.status(500).json({ error: "Unable to create chat" }); return; }
  res.status(created ? 201 : 200).json({ conversation, created });
});

router.get("/candidates", requireAuth, requirePermission("roster.manage"), async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const rows = await db.select({
    id: usersTable.id,
    firstName: usersTable.firstName,
    lastName: usersTable.lastName,
    hasEncryptionKey: userCryptoKeysTable.userId,
  }).from(usersTable).leftJoin(userCryptoKeysTable, eq(userCryptoKeysTable.userId, usersTable.id))
    .where(and(eq(usersTable.schoolId, schoolId), eq(usersTable.isApproved, true)))
    .orderBy(asc(usersTable.firstName), asc(usersTable.lastName));
  res.json(rows.map((row) => ({
    id: row.id,
    name: memberName({ id: row.id, firstName: row.firstName, lastName: row.lastName }),
    hasEncryptionKey: row.hasEncryptionKey !== null,
  })));
});

router.get("/groups", requireAuth, async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const userId = req.user!.userId;
  const groups = await db.select({ group: chatGroupsTable })
    .from(chatGroupsTable)
    .innerJoin(chatGroupMembersTable, and(
      eq(chatGroupMembersTable.groupId, chatGroupsTable.id),
      eq(chatGroupMembersTable.schoolId, chatGroupsTable.schoolId),
    ))
    .where(and(
      eq(chatGroupsTable.schoolId, schoolId),
      eq(chatGroupMembersTable.userId, userId),
    )).orderBy(asc(chatGroupsTable.createdAt));
  const result = await Promise.all(groups.map(({ group }) => groupResponse(schoolId, group.id, userId)));
  res.json(result.filter((group) => group !== null));
});

router.post("/groups/:groupId/read", requireAuth, mutationLimiter, validate({ body: readSchema }), async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const groupId = req.params.groupId as string;
  const userId = req.user!.userId;
  const messageIds = [...new Set((req.body as z.infer<typeof readSchema>).messageIds)];
  const result = await db.transaction(async (tx) => {
    // Keep this lock order aligned with member mutation: group row first,
    // then membership rows, then message and receipt rows.
    const [group] = await tx.select({ id: chatGroupsTable.id }).from(chatGroupsTable)
      .where(and(eq(chatGroupsTable.id, groupId), eq(chatGroupsTable.schoolId, schoolId)))
      .for("update").limit(1);
    if (!group) return { error: "not_found" as const };
    const [membership] = await tx.select({ id: chatGroupMembersTable.id }).from(chatGroupMembersTable)
      .where(and(
        eq(chatGroupMembersTable.schoolId, schoolId),
        eq(chatGroupMembersTable.groupId, groupId),
        eq(chatGroupMembersTable.userId, userId),
      )).limit(1);
    if (!membership) return { error: "not_member" as const };
    const readable = await tx.select({ id: chatMessagesTable.id }).from(chatMessagesTable)
      .innerJoin(chatGroupKeyWrapsTable, and(
        eq(chatGroupKeyWrapsTable.schoolId, chatMessagesTable.schoolId),
        eq(chatGroupKeyWrapsTable.groupId, chatMessagesTable.groupId),
        eq(chatGroupKeyWrapsTable.keyVersion, chatMessagesTable.keyVersion),
        eq(chatGroupKeyWrapsTable.userId, userId),
      )).where(and(
        eq(chatMessagesTable.schoolId, schoolId), eq(chatMessagesTable.groupId, groupId),
        inArray(chatMessagesTable.id, messageIds), ne(chatMessagesTable.authorId, userId),
        eq(chatMessagesTable.status, "visible"), isNotNull(chatMessagesTable.encryptedContent),
      ));
    if (readable.length !== messageIds.length) return { error: "invalid_messages" as const };
    await tx.insert(chatMessageReadsTable).values(messageIds.map((messageId) => ({
      id: randomUUID(), messageId, userId,
    }))).onConflictDoNothing({ target: [chatMessageReadsTable.messageId, chatMessageReadsTable.userId] });
    return { error: null };
  });
  if (result.error === "not_found" || result.error === "not_member") {
    res.status(404).json({ error: "Chat group not found" });
    return;
  }
  if (result.error === "invalid_messages") {
    res.status(422).json({ error: "Only visible incoming messages with an available key can be acknowledged", code: "CHAT_READ_MESSAGES_INVALID" });
    return;
  }
  res.status(204).end();
});

router.get("/groups/:groupId/read-receipts", requireAuth, async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const groupId = req.params.groupId as string;
  const userId = req.user!.userId;
  const parsed = receiptQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    logChatValidationFailure(req, res, parsed.error);
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })) });
    return;
  }
  const messageIds = [...new Set(parsed.data.messageIds.split(",").filter(Boolean))];
  if (messageIds.length === 0 || messageIds.length > 50) {
    res.status(400).json({ error: "At most 50 message identifiers may be requested", code: "CHAT_RECEIPT_QUERY_LIMIT" });
    return;
  }
  if (!(await getGroup(schoolId, groupId)) || !(await isMember(schoolId, groupId, userId))) {
    res.status(404).json({ error: "Chat group not found" });
    return;
  }
  const authored = await db.select({ id: chatMessagesTable.id }).from(chatMessagesTable).where(and(
    eq(chatMessagesTable.schoolId, schoolId), eq(chatMessagesTable.groupId, groupId),
    eq(chatMessagesTable.authorId, userId), eq(chatMessagesTable.status, "visible"),
    inArray(chatMessagesTable.id, messageIds),
  ));
  if (authored.length !== messageIds.length) {
    res.status(403).json({ error: "Read receipts are available only for your own messages", code: "CHAT_RECEIPTS_FORBIDDEN" });
    return;
  }
  const rows = await db.select({
    messageId: chatMessageReadsTable.messageId,
    userId: chatMessageReadsTable.userId,
    readAt: chatMessageReadsTable.readAt,
    name: chatGroupMembersTable.userName,
  }).from(chatMessageReadsTable).innerJoin(chatMessagesTable, eq(chatMessagesTable.id, chatMessageReadsTable.messageId))
    .innerJoin(chatGroupMembersTable, and(
      eq(chatGroupMembersTable.groupId, chatMessagesTable.groupId),
      eq(chatGroupMembersTable.schoolId, chatMessagesTable.schoolId),
      eq(chatGroupMembersTable.userId, chatMessageReadsTable.userId),
    )).where(and(
      eq(chatMessagesTable.schoolId, schoolId), eq(chatMessagesTable.groupId, groupId),
      eq(chatMessagesTable.status, "visible"),
      inArray(chatMessageReadsTable.messageId, messageIds), ne(chatMessageReadsTable.userId, userId),
    ));
  const readersByMessage = new Map<string, Array<{ userId: string; name: string; readAt: string }>>();
  for (const row of rows) {
    const readers = readersByMessage.get(row.messageId) ?? [];
    readers.push({ userId: row.userId, name: row.name ?? row.userId, readAt: row.readAt.toISOString() });
    readersByMessage.set(row.messageId, readers);
  }
  res.json(messageIds.map((messageId) => ({ messageId, readers: readersByMessage.get(messageId) ?? [] })));
});

router.post("/groups", requireAuth, requirePermission("roster.manage"), mutationLimiter,
  validate({ body: createGroupSchema }), async (req: AuthRequest, res) => {
    const schoolId = schoolIdOf(req);
    const actorId = req.user!.userId;
    const body = req.body as z.infer<typeof createGroupSchema>;
    const memberIds = [...new Set([...body.memberIds, actorId])];
    if (memberIds.length > MAX_MEMBERS || !envelopesMatchMembers(memberIds, body.wrappedKeys)) {
      res.status(422).json({ error: "A key envelope is required for every group member", code: "CHAT_KEY_ENVELOPES_INCOMPLETE" });
      return;
    }
    const members = await userAndKeyRows(schoolId, memberIds);
    if (!members) {
      res.status(422).json({ error: "Every group member must be approved and have an encryption key", code: "CHAT_MEMBER_KEY_REQUIRED" });
      return;
    }
    const now = new Date();
    const groupId = randomUUID();
    await db.transaction(async (tx) => {
      await tx.insert(chatGroupsTable).values({
        id: groupId, schoolId, title: body.title, createdBy: actorId,
        keyVersion: 1, createdAt: now, updatedAt: now,
      });
      await tx.insert(chatGroupMembersTable).values(members.map((member) => ({
        id: randomUUID(), schoolId, groupId, userId: member.id,
        userName: memberName(member), createdAt: now,
      })));
      await tx.insert(chatGroupKeyWrapsTable).values(body.wrappedKeys.map((item) => ({
        schoolId, groupId, userId: item.userId, keyVersion: 1, wrappedKey: item.wrappedKey, createdAt: now,
      })));
    });
    res.status(201).json(await groupResponse(schoolId, groupId, actorId));
  });

router.get("/groups/:groupId/key", requireAuth, validateKeyVersionQuery, async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const groupId = req.params.groupId as string;
  const userId = req.user!.userId;
  const group = await getGroup(schoolId, groupId);
  if (!group || !(await isMember(schoolId, groupId, userId))) {
    res.status(404).json({ error: "Chat group not found" });
    return;
  }
  const requestedVersion = (res.locals.chatKeyVersion as number | undefined) ?? group.keyVersion;
  if (requestedVersion < 1 || requestedVersion > group.keyVersion) {
    res.status(409).json({ error: "Chat encryption setup is required", code: "CHAT_KEY_SETUP_REQUIRED" });
    return;
  }
  const [wrap] = await db.select({ wrappedKey: chatGroupKeyWrapsTable.wrappedKey })
    .from(chatGroupKeyWrapsTable)
    .where(and(
      eq(chatGroupKeyWrapsTable.schoolId, schoolId),
      eq(chatGroupKeyWrapsTable.groupId, groupId),
      eq(chatGroupKeyWrapsTable.userId, userId),
      eq(chatGroupKeyWrapsTable.keyVersion, requestedVersion),
    )).limit(1);
  if (!wrap) {
    res.status(409).json({ error: "Chat key is unavailable for this account", code: "CHAT_KEY_UNAVAILABLE" });
    return;
  }
  res.json({ keyVersion: requestedVersion, wrappedKey: wrap.wrappedKey });
});

router.post("/groups/:groupId/key", requireAuth, requirePermission("roster.manage"), mutationLimiter,
  validate({ body: z.object({ keyVersion: z.literal(1), wrappedKeys: wrappedKeysSchema }).strict() }),
  async (req: AuthRequest, res) => {
    const schoolId = schoolIdOf(req);
    const groupId = req.params.groupId as string;
    const actorId = req.user!.userId;
    const body = req.body as { keyVersion: 1; wrappedKeys: Array<{ userId: string; wrappedKey: string }> };
    const result = await db.transaction(async (tx) => {
      const [group] = await tx.select().from(chatGroupsTable)
        .where(and(eq(chatGroupsTable.id, groupId), eq(chatGroupsTable.schoolId, schoolId))).for("update").limit(1);
      if (!group) return { error: "not_found" as const };
      const members = await tx.select({ userId: chatGroupMembersTable.userId })
        .from(chatGroupMembersTable)
        .where(and(eq(chatGroupMembersTable.schoolId, schoolId), eq(chatGroupMembersTable.groupId, groupId)));
      const memberIds = members.map((item) => item.userId);
      if (!memberIds.includes(actorId)) return { error: "not_member" as const };
      if (group.keyVersion !== 0) return { error: "conflict" as const };
      if (!envelopesMatchMembers(memberIds, body.wrappedKeys)) return { error: "envelopes" as const };
      const validMembers = await tx.select({ id: usersTable.id, isApproved: usersTable.isApproved, publicKey: userCryptoKeysTable.publicKey })
        .from(usersTable).leftJoin(userCryptoKeysTable, eq(userCryptoKeysTable.userId, usersTable.id))
        .where(and(eq(usersTable.schoolId, schoolId), inArray(usersTable.id, memberIds)));
      if (validMembers.length !== memberIds.length || validMembers.some((item) => !item.isApproved || !item.publicKey)) return { error: "member_key" as const };
      await tx.update(chatGroupsTable).set({ keyVersion: 1, updatedAt: new Date() })
        .where(and(eq(chatGroupsTable.id, groupId), eq(chatGroupsTable.schoolId, schoolId), eq(chatGroupsTable.keyVersion, 0)));
      await tx.insert(chatGroupKeyWrapsTable).values(body.wrappedKeys.map((item) => ({
        schoolId, groupId, userId: item.userId, keyVersion: 1, wrappedKey: item.wrappedKey,
      })));
      return { error: null };
    });
    if (result.error === "not_found") { res.status(404).json({ error: "Chat group not found" }); return; }
    if (result.error === "not_member") { res.status(404).json({ error: "Chat group not found" }); return; }
    if (result.error === "conflict") { res.status(409).json({ error: "Chat encryption is already initialized", code: "CHAT_KEY_ALREADY_INITIALIZED" }); return; }
    if (result.error === "envelopes") { res.status(422).json({ error: "A key envelope is required for every group member", code: "CHAT_KEY_ENVELOPES_INCOMPLETE" }); return; }
    if (result.error === "member_key") { res.status(422).json({ error: "Every group member must have an encryption key", code: "CHAT_MEMBER_KEY_REQUIRED" }); return; }
    res.status(201).json({ keyVersion: 1 });
  });

router.put("/groups/:groupId/members", requireAuth, requirePermission("roster.manage"), mutationLimiter,
  validate({ body: rotateMembersSchema }), async (req: AuthRequest, res) => {
    const schoolId = schoolIdOf(req);
    const groupId = req.params.groupId as string;
    const actorId = req.user!.userId;
    const body = req.body as z.infer<typeof rotateMembersSchema>;
    const memberIds = [...new Set(body.memberIds)];
    if (memberIds.length !== body.memberIds.length || !memberIds.includes(actorId)
      || !envelopesMatchMembers(memberIds, body.wrappedKeys)) {
      res.status(422).json({ error: "Membership and key envelopes do not match", code: "CHAT_KEY_ENVELOPES_INCOMPLETE" });
      return;
    }
    const result = await db.transaction(async (tx) => {
      const [group] = await tx.select().from(chatGroupsTable)
        .where(and(eq(chatGroupsTable.id, groupId), eq(chatGroupsTable.schoolId, schoolId))).for("update").limit(1);
      if (!group) return { error: "not_found" as const };
      if (group.conversationType === "direct") return { error: "direct_immutable" as const };
      const currentMembers = await tx.select({ userId: chatGroupMembersTable.userId })
        .from(chatGroupMembersTable)
        .where(and(eq(chatGroupMembersTable.schoolId, schoolId), eq(chatGroupMembersTable.groupId, groupId)));
      if (!currentMembers.some((member) => member.userId === actorId)) return { error: "not_member" as const };
      if (group.keyVersion < 1 || body.keyVersion !== group.keyVersion + 1) return { error: "version" as const };
      const currentIds = new Set(currentMembers.map((member) => member.userId));
      const addingMembers = memberIds.some((id) => !currentIds.has(id));
      if (addingMembers) {
        const [legacy] = await tx.select({ value: count() }).from(chatMessagesTable).where(and(
          eq(chatMessagesTable.schoolId, schoolId), eq(chatMessagesTable.groupId, groupId),
          isNotNull(chatMessagesTable.content),
        ));
        if ((legacy?.value ?? 0) > 0) return { error: "legacy_pending" as const };
      }
      const members = await tx.select({
        id: usersTable.id, isApproved: usersTable.isApproved,
        firstName: usersTable.firstName, lastName: usersTable.lastName,
        publicKey: userCryptoKeysTable.publicKey,
      }).from(usersTable).leftJoin(userCryptoKeysTable, eq(userCryptoKeysTable.userId, usersTable.id))
        .where(and(eq(usersTable.schoolId, schoolId), inArray(usersTable.id, memberIds)));
      if (members.length !== memberIds.length || members.some((member) => !member.isApproved || !member.publicKey)) return { error: "member_key" as const };
      const finalIds = new Set(memberIds);
      const removedIds = [...currentIds].filter((id) => !finalIds.has(id));
      if (removedIds.length > 0) {
        const groupMessageIds = tx.select({ id: chatMessagesTable.id }).from(chatMessagesTable).where(and(
          eq(chatMessagesTable.schoolId, schoolId), eq(chatMessagesTable.groupId, groupId),
        ));
        await tx.delete(chatMessageReadsTable).where(and(
          inArray(chatMessageReadsTable.userId, removedIds),
          inArray(chatMessageReadsTable.messageId, groupMessageIds),
        ));
        await tx.delete(chatGroupMembersTable).where(and(
          eq(chatGroupMembersTable.schoolId, schoolId),
          eq(chatGroupMembersTable.groupId, groupId),
          inArray(chatGroupMembersTable.userId, removedIds),
        ));
      }
      const additions = members.filter((member) => !currentIds.has(member.id));
      if (additions.length > 0) {
        await tx.insert(chatGroupMembersTable).values(additions.map((member) => ({
          id: randomUUID(), schoolId, groupId, userId: member.id,
          userName: memberName(member), createdAt: new Date(),
        })));
      }
      await tx.insert(chatGroupKeyWrapsTable).values(body.wrappedKeys.map((item) => ({
        schoolId, groupId, userId: item.userId, keyVersion: body.keyVersion, wrappedKey: item.wrappedKey,
      })));
      await tx.update(chatGroupsTable).set({ keyVersion: body.keyVersion, updatedAt: new Date() })
        .where(and(eq(chatGroupsTable.id, groupId), eq(chatGroupsTable.schoolId, schoolId)));
      return { error: null };
    });
    if (result.error === "not_found" || result.error === "not_member") { res.status(404).json({ error: "Chat group not found" }); return; }
    if (result.error === "direct_immutable") { res.status(409).json({ error: "Private chats cannot have members added or removed", code: "CHAT_DIRECT_IMMUTABLE" }); return; }
    if (result.error === "version") { res.status(409).json({ error: "Chat key version is stale", code: "CHAT_KEY_VERSION_CONFLICT" }); return; }
    if (result.error === "legacy_pending") { res.status(409).json({ error: "Encrypt the existing messages before adding new members", code: "CHAT_LEGACY_BACKFILL_REQUIRED" }); return; }
    if (result.error === "member_key") { res.status(422).json({ error: "Every group member must be approved and have an encryption key", code: "CHAT_MEMBER_KEY_REQUIRED" }); return; }
    res.json(await groupResponse(schoolId, groupId, actorId));
  });

router.get("/groups/:groupId/messages", requireAuth, validateCursorQuery, async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const groupId = req.params.groupId as string;
  const userId = req.user!.userId;
  if (!(await getGroup(schoolId, groupId)) || !(await isMember(schoolId, groupId, userId))) {
    res.status(404).json({ error: "Chat group not found" });
    return;
  }
  const group = await getGroup(schoolId, groupId);
  if (!group || group.keyVersion < 1) {
    res.status(409).json({ error: "Chat encryption setup is required", code: "CHAT_KEY_SETUP_REQUIRED" });
    return;
  }
  const [currentWrap] = await db.select({ userId: chatGroupKeyWrapsTable.userId }).from(chatGroupKeyWrapsTable).where(and(
    eq(chatGroupKeyWrapsTable.schoolId, schoolId), eq(chatGroupKeyWrapsTable.groupId, groupId),
    eq(chatGroupKeyWrapsTable.userId, userId), eq(chatGroupKeyWrapsTable.keyVersion, group.keyVersion),
  )).limit(1);
  if (!currentWrap) { res.status(409).json({ error: "Chat key is unavailable for this account", code: "CHAT_KEY_UNAVAILABLE" }); return; }
  const cursor = decodeCursor((req.query as { cursor?: string }).cursor);
  if ((req.query as { cursor?: string }).cursor && !cursor) {
    res.status(400).json({ error: "Invalid cursor", code: "INVALID_CURSOR" });
    return;
  }
  const rows = await db.select({
    id: chatMessagesTable.id,
    groupId: chatMessagesTable.groupId,
    authorId: chatMessagesTable.authorId,
    authorName: chatMessagesTable.authorName,
    contentEncrypted: chatMessagesTable.encryptedContent,
    keyVersion: chatMessagesTable.keyVersion,
    status: chatMessagesTable.status,
    createdAt: chatMessagesTable.createdAt,
  }).from(chatMessagesTable).innerJoin(chatGroupKeyWrapsTable, and(
    eq(chatGroupKeyWrapsTable.schoolId, chatMessagesTable.schoolId),
    eq(chatGroupKeyWrapsTable.groupId, chatMessagesTable.groupId),
    eq(chatGroupKeyWrapsTable.userId, userId),
    eq(chatGroupKeyWrapsTable.keyVersion, chatMessagesTable.keyVersion),
  )).where(and(
    eq(chatMessagesTable.schoolId, schoolId),
    eq(chatMessagesTable.groupId, groupId),
    eq(chatMessagesTable.status, "visible"),
    isNotNull(chatMessagesTable.encryptedContent),
    cursorFilter(cursor),
  )).orderBy(desc(chatMessagesTable.createdAt), desc(chatMessagesTable.id)).limit(PAGE_SIZE + 1);
  const hasMore = rows.length > PAGE_SIZE;
  const page = rows.slice(0, PAGE_SIZE);
  const nextCursor = hasMore ? encodeCursor(page[page.length - 1]!) : null;
  const [legacyCount] = await db.select({ value: count() }).from(chatMessagesTable).where(and(
    eq(chatMessagesTable.schoolId, schoolId), eq(chatMessagesTable.groupId, groupId),
    isNotNull(chatMessagesTable.content),
  ));
  res.json({
    messages: page.reverse(),
    nextCursor,
    legacyPendingCount: legacyCount?.value ?? 0,
  });
});

router.post("/groups/:groupId/messages", requireAuth, messageLimiter, (req, res, next) => {
  if (req.body && typeof req.body === "object" && "content" in req.body && !("contentEncrypted" in req.body)) {
    res.status(426).json({ error: "This client must be updated to send encrypted chat messages", code: "CHAT_ENCRYPTION_REQUIRED" });
    return;
  }
  next();
}, validate({ body: messageSchema }), async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const groupId = req.params.groupId as string;
  const userId = req.user!.userId;
  const body = req.body as z.infer<typeof messageSchema>;
  const result = await db.transaction(async (tx) => {
    const [group] = await tx.select().from(chatGroupsTable)
      .where(and(eq(chatGroupsTable.id, groupId), eq(chatGroupsTable.schoolId, schoolId))).for("update").limit(1);
    if (!group) return { error: "not_found" as const };
    if (group.keyVersion < 1) return { error: "setup" as const };
    if (body.keyVersion !== group.keyVersion) return { error: "version" as const };
    const [member] = await tx.select({ userName: chatGroupMembersTable.userName })
      .from(chatGroupMembersTable).where(and(
        eq(chatGroupMembersTable.schoolId, schoolId),
        eq(chatGroupMembersTable.groupId, groupId),
        eq(chatGroupMembersTable.userId, userId),
      )).limit(1);
    if (!member) return { error: "not_member" as const };
    const [wrap] = await tx.select({ userId: chatGroupKeyWrapsTable.userId })
      .from(chatGroupKeyWrapsTable).where(and(
        eq(chatGroupKeyWrapsTable.schoolId, schoolId),
        eq(chatGroupKeyWrapsTable.groupId, groupId),
        eq(chatGroupKeyWrapsTable.userId, userId),
        eq(chatGroupKeyWrapsTable.keyVersion, group.keyVersion),
      )).limit(1);
    if (!wrap) return { error: "key" as const };
    if (body.clientMessageId) {
      const [existing] = await tx.select({
        id: chatMessagesTable.id,
        groupId: chatMessagesTable.groupId,
        authorId: chatMessagesTable.authorId,
        authorName: chatMessagesTable.authorName,
        status: chatMessagesTable.status,
        createdAt: chatMessagesTable.createdAt,
      }).from(chatMessagesTable).where(and(
        eq(chatMessagesTable.id, body.clientMessageId),
        eq(chatMessagesTable.schoolId, schoolId),
      )).limit(1);
      if (existing) {
        if (existing.groupId !== groupId || existing.authorId !== userId || existing.status !== "visible") {
          return { error: "id_conflict" as const };
        }
        return { error: null, created: existing, members: [] as Array<{ userId: string; muted: boolean }>, duplicate: true };
      }
    }
    const [created] = await tx.insert(chatMessagesTable).values({
      id: body.clientMessageId ?? randomUUID(), schoolId, groupId, authorId: userId,
      authorName: member.userName, content: null,
      encryptedContent: body.contentEncrypted, keyVersion: body.keyVersion,
      createdAt: new Date(),
    }).returning({
      id: chatMessagesTable.id,
      groupId: chatMessagesTable.groupId,
      authorId: chatMessagesTable.authorId,
      authorName: chatMessagesTable.authorName,
      contentEncrypted: chatMessagesTable.encryptedContent,
      keyVersion: chatMessagesTable.keyVersion,
      status: chatMessagesTable.status,
      createdAt: chatMessagesTable.createdAt,
    });
    const members = await tx.select({ userId: chatGroupMembersTable.userId, muted: chatGroupMembersTable.muted })
      .from(chatGroupMembersTable).where(and(
        eq(chatGroupMembersTable.schoolId, schoolId), eq(chatGroupMembersTable.groupId, groupId),
      ));
    return { error: null, created, members, duplicate: false };
  });
  if (result.error === "not_found" || result.error === "not_member") { res.status(404).json({ error: "Chat group not found" }); return; }
  if (result.error === "setup") { res.status(409).json({ error: "Chat encryption setup is required", code: "CHAT_KEY_SETUP_REQUIRED" }); return; }
  if (result.error === "version") { res.status(409).json({ error: "Chat key version is stale", code: "CHAT_KEY_VERSION_CONFLICT" }); return; }
  if (result.error === "key") { res.status(409).json({ error: "Chat key is unavailable for this account", code: "CHAT_KEY_UNAVAILABLE" }); return; }
  if (result.error === "id_conflict") { res.status(409).json({ error: "Message retry identifier conflicts with an existing message", code: "CHAT_MESSAGE_ID_CONFLICT" }); return; }
  if (!result.duplicate) {
    void createNotificationForMultipleUsers(result.members.filter((item) => !item.muted && item.userId !== userId).map((item) => item.userId), {
      schoolId, type: "chat", title: "New chat message", body: "A group has a new encrypted message.", relatedId: groupId,
    }).catch(() => undefined);
  }
  res.status(result.duplicate ? 200 : 201).json(result.created);
});

router.get("/groups/:groupId/legacy", requireAuth, requirePermission("roster.manage"), validateLegacyCursorQuery, async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const groupId = req.params.groupId as string;
  const userId = req.user!.userId;
  const group = await getGroup(schoolId, groupId);
  if (!group || !(await isMember(schoolId, groupId, userId))) {
    res.status(404).json({ error: "Chat group not found" });
    return;
  }
  if (group.keyVersion < 1) { res.status(409).json({ error: "Chat encryption setup is required", code: "CHAT_KEY_SETUP_REQUIRED" }); return; }
  const [wrap] = await db.select({ userId: chatGroupKeyWrapsTable.userId }).from(chatGroupKeyWrapsTable).where(and(
    eq(chatGroupKeyWrapsTable.schoolId, schoolId), eq(chatGroupKeyWrapsTable.groupId, groupId),
    eq(chatGroupKeyWrapsTable.userId, userId), eq(chatGroupKeyWrapsTable.keyVersion, group.keyVersion),
  )).limit(1);
  if (!wrap) { res.status(409).json({ error: "Chat key is unavailable for this account", code: "CHAT_KEY_UNAVAILABLE" }); return; }
  const cursor = decodeCursor((req.query as { cursor?: string }).cursor);
  if ((req.query as { cursor?: string }).cursor && !cursor) {
    res.status(400).json({ error: "Invalid cursor", code: "INVALID_CURSOR" });
    return;
  }
  // Include removed legacy rows for encryption, but never expose them from the normal history route.
  const rows = await db.select({
    id: chatMessagesTable.id,
    authorId: chatMessagesTable.authorId,
    authorName: chatMessagesTable.authorName,
    createdAt: chatMessagesTable.createdAt,
    content: chatMessagesTable.content,
  }).from(chatMessagesTable).where(and(
    eq(chatMessagesTable.schoolId, schoolId),
    eq(chatMessagesTable.groupId, groupId),
    isNotNull(chatMessagesTable.content),
    cursorFilter(cursor),
  )).orderBy(desc(chatMessagesTable.createdAt), desc(chatMessagesTable.id)).limit(PAGE_SIZE + 1);
  const hasMore = rows.length > PAGE_SIZE;
  const page = rows.slice(0, PAGE_SIZE);
  const nextCursor = hasMore ? encodeCursor(page[page.length - 1]!) : null;
  res.json({ messages: page.reverse(), nextCursor });
});

router.put("/groups/:groupId/messages/:messageId/encrypt-legacy", requireAuth, requirePermission("roster.manage"), mutationLimiter,
  validate({ body: legacyEncryptSchema }), async (req: AuthRequest, res) => {
    const schoolId = schoolIdOf(req);
    const groupId = req.params.groupId as string;
    const messageId = req.params.messageId as string;
    const userId = req.user!.userId;
    const body = req.body as z.infer<typeof legacyEncryptSchema>;
    const result = await db.transaction(async (tx) => {
      const [group] = await tx.select().from(chatGroupsTable)
        .where(and(eq(chatGroupsTable.id, groupId), eq(chatGroupsTable.schoolId, schoolId))).for("update").limit(1);
      if (!group) return { error: "not_found" as const };
      const [member] = await tx.select({ userId: chatGroupMembersTable.userId }).from(chatGroupMembersTable).where(and(
        eq(chatGroupMembersTable.schoolId, schoolId), eq(chatGroupMembersTable.groupId, groupId), eq(chatGroupMembersTable.userId, userId),
      )).limit(1);
      if (!member) return { error: "not_member" as const };
      if (group.keyVersion < 1 || body.keyVersion !== group.keyVersion) return { error: "version" as const };
      const [wrap] = await tx.select({ userId: chatGroupKeyWrapsTable.userId }).from(chatGroupKeyWrapsTable).where(and(
        eq(chatGroupKeyWrapsTable.schoolId, schoolId), eq(chatGroupKeyWrapsTable.groupId, groupId),
        eq(chatGroupKeyWrapsTable.userId, userId), eq(chatGroupKeyWrapsTable.keyVersion, group.keyVersion),
      )).limit(1);
      if (!wrap) return { error: "key" as const };
      const [updated] = await tx.update(chatMessagesTable).set({
        content: null, encryptedContent: body.contentEncrypted, keyVersion: body.keyVersion,
      }).where(and(
        eq(chatMessagesTable.id, messageId),
        eq(chatMessagesTable.schoolId, schoolId),
        eq(chatMessagesTable.groupId, groupId),
        isNotNull(chatMessagesTable.content),
      )).returning({ id: chatMessagesTable.id });
      if (updated) return { error: null };
      const [existing] = await tx.select({ id: chatMessagesTable.id, encryptedContent: chatMessagesTable.encryptedContent })
        .from(chatMessagesTable).where(and(
          eq(chatMessagesTable.id, messageId), eq(chatMessagesTable.schoolId, schoolId), eq(chatMessagesTable.groupId, groupId),
        )).limit(1);
      if (!existing) return { error: "message_not_found" as const };
      if (existing.encryptedContent) return { error: null };
      return { error: "conflict" as const };
    });
    if (result.error === "not_found" || result.error === "not_member") { res.status(404).json({ error: "Chat group not found" }); return; }
    if (result.error === "version") { res.status(409).json({ error: "Chat key version is stale", code: "CHAT_KEY_VERSION_CONFLICT" }); return; }
    if (result.error === "key") { res.status(409).json({ error: "Chat key is unavailable for this account", code: "CHAT_KEY_UNAVAILABLE" }); return; }
    if (result.error === "message_not_found") { res.status(404).json({ error: "Chat message not found" }); return; }
    if (result.error === "conflict") { res.status(409).json({ error: "Legacy message changed during migration", code: "CHAT_LEGACY_CONFLICT" }); return; }
    res.json({ migrated: true });
  });

router.delete("/messages/:messageId", requireAuth, mutationLimiter, async (req: AuthRequest, res) => {
  const schoolId = schoolIdOf(req);
  const messageId = req.params.messageId as string;
  const userId = req.user!.userId;
  const canModerate = (req.user!.permissions ?? []).includes("news.moderate");
  const rows = await db.select({ id: chatMessagesTable.id, groupId: chatMessagesTable.groupId, authorId: chatMessagesTable.authorId })
    .from(chatMessagesTable).where(and(eq(chatMessagesTable.id, messageId), eq(chatMessagesTable.schoolId, schoolId))).limit(1);
  const message = rows[0];
  if (!message || !(await isMember(schoolId, message.groupId, userId))) {
    res.status(404).json({ error: "Chat message not found" });
    return;
  }
  if (message.authorId !== userId && !canModerate) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  await db.update(chatMessagesTable).set({
    content: null, encryptedContent: null, status: "removed", removedById: userId, removedAt: new Date(),
  }).where(and(eq(chatMessagesTable.id, messageId), eq(chatMessagesTable.schoolId, schoolId)));
  res.status(204).end();
});

router.post("/groups/:groupId/mute", requireAuth,
  validate({ body: z.object({ muted: z.boolean() }).strict() }), async (req: AuthRequest, res) => {
    const schoolId = schoolIdOf(req);
    const groupId = req.params.groupId as string;
    const userId = req.user!.userId;
    if (!(await getGroup(schoolId, groupId))) { res.status(404).json({ error: "Chat group not found" }); return; }
    const [updated] = await db.update(chatGroupMembersTable).set({ muted: (req.body as { muted: boolean }).muted })
      .where(and(
        eq(chatGroupMembersTable.schoolId, schoolId),
        eq(chatGroupMembersTable.groupId, groupId),
        eq(chatGroupMembersTable.userId, userId),
      )).returning({ muted: chatGroupMembersTable.muted });
    if (!updated) { res.status(404).json({ error: "Chat group not found" }); return; }
    res.json({ muted: updated.muted });
  });

export default router;
