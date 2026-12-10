import { randomUUID } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import request from "../testing/request";
import { seedV2Roles } from "../lib/permissionMatrix.fixture";

const here = dirname(fileURLToPath(import.meta.url));
const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";
const SCHOOL_A = "chat-http-a";
const SCHOOL_B = "chat-http-b";
const users = {
  manager: "chat-http-manager",
  member: "chat-http-member",
  staff: "chat-http-staff",
};
const groupId = "chat-http-group";
const foreignGroupId = "chat-http-foreign-group";

describe.skipIf(!DB_URL)("Encrypted chat HTTP routes", () => {
  let app: import("express").Express;
  let dbMod: typeof import("@workspace/db");
  let db: typeof import("@workspace/db").db;
  let signToken: typeof import("../middlewares/auth").signToken;
  const sessions: Record<string, string> = {};
  let directConversationId: string | null = null;

  const token = (userId: string) => `Bearer ${signToken({
    userId,
    role: userId === users.manager ? "leitung" : "sanitaeter",
    passwordVersion: 0,
    sid: sessions[userId]!,
  })}`;

  function api(userId: string, path: string) {
    return request(app).get(`/api/chat${path}`).set("Authorization", token(userId));
  }

  async function cleanup() {
    await db.execute(sql`DELETE FROM chat_group_key_wraps WHERE group_id = ${groupId}`);
    await db.execute(sql`DELETE FROM chat_group_key_wraps WHERE group_id IN (SELECT id FROM chat_groups WHERE created_by LIKE 'chat-http-%')`);
    await db.execute(sql`DELETE FROM chat_message_reads WHERE message_id LIKE 'chat-http-%'`);
    await db.execute(sql`DELETE FROM chat_messages WHERE group_id = ${groupId}`);
    await db.execute(sql`DELETE FROM chat_messages WHERE group_id IN (SELECT id FROM chat_groups WHERE created_by LIKE 'chat-http-%')`);
    await db.execute(sql`DELETE FROM chat_group_members WHERE group_id = ${groupId}`);
    await db.execute(sql`DELETE FROM chat_group_members WHERE group_id IN (SELECT id FROM chat_groups WHERE created_by LIKE 'chat-http-%')`);
    await db.execute(sql`DELETE FROM chat_groups WHERE created_by LIKE 'chat-http-%' AND conversation_type = 'direct'`);
    await db.execute(sql`DELETE FROM chat_groups WHERE id = ${groupId}`);
    await db.execute(sql`DELETE FROM chat_groups WHERE id = ${foreignGroupId}`);
    await db.execute(sql`DELETE FROM sessions WHERE user_id LIKE 'chat-http-%'`);
    await db.execute(sql`DELETE FROM user_crypto_keys WHERE user_id LIKE 'chat-http-%'`);
    await db.execute(sql`DELETE FROM users WHERE id LIKE 'chat-http-%'`);
    await db.execute(sql`DELETE FROM role_permissions WHERE role_id IN (
      SELECT id FROM roles WHERE school_id IN (${SCHOOL_A}, ${SCHOOL_B})
    )`);
    await db.execute(sql`DELETE FROM roles WHERE school_id IN (${SCHOOL_A}, ${SCHOOL_B})`);
  }

  beforeAll(async () => {
    process.env["DATABASE_URL"] = DB_URL;
    process.env["JWT_SECRET"] = "chat-http-test-secret-12345678901234567890";
    process.env["ALLOWED_ORIGINS"] = "https://sani.test.local";
    process.env["APP_NAME"] = "SchulSaniTest";
    process.env["AUTH_PROVIDERS_PATH"] = resolve(here, "fixtures/auth-providers.oidc-only.json");

    dbMod = await import("@workspace/db");
    db = dbMod.db;
    signToken = (await import("../middlewares/auth")).signToken;
    app = (await import("../app")).default;

    await cleanup();
    await seedV2Roles(dbMod, SCHOOL_A, "chat-http");
    await seedV2Roles(dbMod, SCHOOL_B, "chat-http");
    const now = new Date();
    await db.insert(dbMod.usersTable).values([
      {
        id: users.manager, schoolId: SCHOOL_A, role: "leitung", username: users.manager,
        email: `${users.manager}@test.local`, isApproved: true, profileConfirmedAt: now,
        firstName: "Chat", lastName: "Manager", createdAt: now, updatedAt: now,
      },
      {
        id: users.member, schoolId: SCHOOL_A, role: "sanitaeter", username: users.member,
        email: `${users.member}@test.local`, isApproved: true, profileConfirmedAt: now,
        firstName: "Chat", lastName: "Member", createdAt: now, updatedAt: now,
      },
      {
        id: users.staff, schoolId: SCHOOL_A, role: "sanitaeter", username: users.staff,
        email: `${users.staff}@test.local`, isApproved: true, profileConfirmedAt: now,
        firstName: "Chat", lastName: "Staff", createdAt: now, updatedAt: now,
      },
    ]);
    await db.insert(dbMod.userCryptoKeysTable).values(Object.values(users).map((userId) => ({
      userId, publicKey: `public-${userId}`, encryptedPrivateKey: "encrypted-private-key", saltEnc: "salt",
    })));
    await db.insert(dbMod.chatGroupsTable).values({
      id: groupId, schoolId: SCHOOL_A, title: "Team", createdBy: users.manager, keyVersion: 1,
    });
    await db.insert(dbMod.chatGroupsTable).values({
      id: foreignGroupId, schoolId: SCHOOL_B, title: "Other school", createdBy: "foreign-author", keyVersion: 1,
    });
    await db.insert(dbMod.chatGroupMembersTable).values([
      { id: "chat-http-manager-member", schoolId: SCHOOL_A, groupId, userId: users.manager, userName: "Chat Manager" },
      { id: "chat-http-member-member", schoolId: SCHOOL_A, groupId, userId: users.member, userName: "Chat Member" },
      { id: "chat-http-staff-member", schoolId: SCHOOL_A, groupId, userId: users.staff, userName: "Chat Staff" },
    ]);
    await db.insert(dbMod.chatGroupKeyWrapsTable).values([
      { schoolId: SCHOOL_A, groupId, userId: users.manager, keyVersion: 1, wrappedKey: "opaque-manager-wrap" },
      { schoolId: SCHOOL_A, groupId, userId: users.member, keyVersion: 1, wrappedKey: "opaque-member-wrap" },
      { schoolId: SCHOOL_A, groupId, userId: users.staff, keyVersion: 1, wrappedKey: "opaque-staff-wrap" },
    ]);
    await db.insert(dbMod.chatMessagesTable).values([
      {
        id: "chat-http-legacy-visible", schoolId: SCHOOL_A, groupId, authorId: users.manager,
        authorName: "Chat Manager", content: "legacy visible plaintext", status: "visible",
      },
      {
        id: "chat-http-legacy-removed", schoolId: SCHOOL_A, groupId, authorId: users.manager,
        authorName: "Chat Manager", content: "legacy removed plaintext", status: "removed",
      },
      {
        id: "chat-http-ciphertext", schoolId: SCHOOL_A, groupId, authorId: users.manager,
        authorName: "Chat Manager", encryptedContent: "Y2lwaGVydGV4dA==".padEnd(72, "A"), keyVersion: 1,
      },
    ]);
    const { createSession } = await import("../lib/sessions");
    for (const userId of Object.values(users)) sessions[userId] = (await createSession(userId)).id;
  });

  afterAll(async () => {
    if (db) await cleanup();
  });

  it("requires authentication for legacy message access", async () => {
    const response = await request(app).get(`/api/chat/groups/${groupId}/legacy`);
    expect(response.status).toBe(401);
  });

  it("requires roster management permission for plaintext migration access", async () => {
    const response = await api(users.member, `/groups/${groupId}/legacy`);
    expect(response.status).toBe(403);
  });

  it("loads only the member's conversations with an encrypted preview", async () => {
    const response = await api(users.member, "/groups");
    expect(response.status).toBe(200);
    expect(response.body).toEqual([
      expect.objectContaining({
        id: groupId,
        conversationType: "group",
        unreadCount: 1,
        lastMessageEncrypted: expect.any(String),
        lastMessageKeyVersion: 1,
      }),
    ]);
    expect(JSON.stringify(response.body)).not.toContain("legacy visible plaintext");
  });

  it("returns the member's wrapped key for the requested chat key version", async () => {
    const response = await api(users.member, `/groups/${groupId}/key?keyVersion=1`);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ keyVersion: 1, wrappedKey: "opaque-member-wrap" });
  });

  it("defaults chat key retrieval to the group's current key version", async () => {
    const response = await api(users.member, `/groups/${groupId}/key`);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ keyVersion: 1, wrappedKey: "opaque-member-wrap" });
  });

  it("does not expose a group from another school to a manager", async () => {
    const response = await api(users.manager, `/groups/${foreignGroupId}/legacy`);
    expect(response.status).toBe(404);
  });

  it("returns removed plaintext only through the privileged migration route", async () => {
    const response = await api(users.manager, `/groups/${groupId}/legacy`);
    expect(response.status).toBe(200);
    expect(response.body.messages).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "chat-http-legacy-visible", content: "legacy visible plaintext" }),
      expect.objectContaining({ id: "chat-http-legacy-removed", content: "legacy removed plaintext" }),
    ]));
  });

  it("ignores unrelated query fields for chat reads while retaining strict legacy validation", async () => {
    const legacy = await api(users.manager, `/groups/${groupId}/legacy?unexpected=value`);
    const encrypted = await api(users.member, `/groups/${groupId}/messages?unexpected=value`);
    const key = await api(users.member, `/groups/${groupId}/key?keyVersion=1&unexpected=value`);
    const invalidCursor = await api(users.member, `/groups/${groupId}/messages?cursor=${"x".repeat(257)}&unexpected=value`);
    const invalidKeyVersion = await api(users.member, `/groups/${groupId}/key?keyVersion=invalid&unexpected=value`);
    expect(legacy.status).toBe(400);
    expect(encrypted.status).toBe(200);
    expect(key.status).toBe(200);
    expect(legacy.body.error).toBe("Validation failed");
    expect(encrypted.body.messages).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "chat-http-ciphertext", contentEncrypted: expect.any(String), keyVersion: 1 }),
    ]));
    expect(key.body).toEqual({ keyVersion: 1, wrappedKey: "opaque-member-wrap" });
    expect(invalidCursor.status).toBe(400);
    expect(invalidKeyVersion.status).toBe(400);
  });

  it("serves only encrypted message fields on the regular read route", async () => {
    const response = await api(users.member, `/groups/${groupId}/messages`);
    expect(response.status).toBe(200);
    expect(response.body.messages).toEqual([
      expect.objectContaining({ id: "chat-http-ciphertext", contentEncrypted: expect.any(String), keyVersion: 1 }),
    ]);
    expect(JSON.stringify(response.body)).not.toContain("legacy visible plaintext");
    expect(JSON.stringify(response.body)).not.toContain("legacy removed plaintext");
    expect(response.body.legacyPendingCount).toBe(2);
  });

  it("accepts a standard base64 encrypted message body and persists ciphertext only", async () => {
    const clientMessageId = randomUUID();
    const contentEncrypted = Buffer.alloc(54, 7).toString("base64");
    expect(contentEncrypted).toHaveLength(72);
    const response = await request(app).post(`/api/chat/groups/${groupId}/messages`)
      .set("Authorization", token(users.member))
      .send({ clientMessageId, contentEncrypted, keyVersion: 1 });

    expect(response.status).toBe(201);
    expect(response.body).toEqual(expect.objectContaining({
      id: clientMessageId,
      groupId,
      authorId: users.member,
      contentEncrypted,
      keyVersion: 1,
    }));
    expect(response.body).not.toHaveProperty("content");
    const [stored] = await db.select().from(dbMod.chatMessagesTable).where(sql`id = ${clientMessageId}`);
    expect(stored).toEqual(expect.objectContaining({
      encryptedContent: contentEncrypted,
      content: null,
      keyVersion: 1,
    }));
  });

  it("creates one private encrypted conversation per unordered eligible pair", async () => {
    const wrappedKeys = [users.member, users.staff].map((userId) => ({ userId, wrappedKey: "A".repeat(108) }));
    const first = await request(app).post("/api/chat/direct")
      .set("Authorization", token(users.member)).send({ recipientId: users.staff, wrappedKeys });
    expect(first.status).toBe(201);
    expect(first.body.created).toBe(true);
    expect(first.body.conversation.conversationType).toBe("direct");
    expect(first.body.conversation.memberCount).toBe(2);
    expect(first.body.conversation.title).toBe("Chat Staff");
    directConversationId = first.body.conversation.id;

    const second = await request(app).post("/api/chat/direct")
      .set("Authorization", token(users.staff)).send({
        recipientId: users.member,
        wrappedKeys: [users.member, users.staff].map((userId) => ({ userId, wrappedKey: "B".repeat(108) })),
      });
    expect(second.status).toBe(200);
    expect(second.body.created).toBe(false);
    expect(second.body.conversation.id).toBe(directConversationId);
  });

  it("exposes only same school contacts with minimal encryption eligibility", async () => {
    const response = await api(users.member, "/contacts");
    expect(response.status).toBe(200);
    expect(response.body).toEqual(expect.arrayContaining([
      { id: users.staff, name: "Chat Staff", hasEncryptionKey: true },
    ]));
    expect(response.body).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: users.member })]));
    expect(JSON.stringify(response.body)).not.toContain("publicKey");
  });

  it("records immutable per message read times and reveals them only to the author", async () => {
    const read = await request(app).post(`/api/chat/groups/${groupId}/read`)
      .set("Authorization", token(users.member)).send({ messageIds: ["chat-http-ciphertext"] });
    expect(read.status).toBe(204);
    const first = await api(users.manager, `/groups/${groupId}/read-receipts?messageIds=chat-http-ciphertext`);
    expect(first.status).toBe(200);
    expect(first.body[0].readers).toEqual([
      expect.objectContaining({ userId: users.member, name: "Chat Member", readAt: expect.any(String) }),
    ]);
    const originalReadAt = first.body[0].readers[0].readAt;
    await new Promise((resolve) => setTimeout(resolve, 10));
    await request(app).post(`/api/chat/groups/${groupId}/read`)
      .set("Authorization", token(users.member)).send({ messageIds: ["chat-http-ciphertext"] });
    const second = await api(users.manager, `/groups/${groupId}/read-receipts?messageIds=chat-http-ciphertext`);
    expect(second.body[0].readers[0].readAt).toBe(originalReadAt);
    const forbidden = await api(users.staff, `/groups/${groupId}/read-receipts?messageIds=chat-http-ciphertext`);
    expect(forbidden.status).toBe(403);
  });

  it("blocks adding a new member while removed legacy plaintext remains", async () => {
    const newUserId = "chat-http-new-member";
    const now = new Date();
    await db.insert(dbMod.usersTable).values({
      id: newUserId, schoolId: SCHOOL_A, role: "sanitaeter", username: newUserId,
      email: `${newUserId}@test.local`, isApproved: true, profileConfirmedAt: now,
      firstName: "New", lastName: "Member", createdAt: now, updatedAt: now,
    });
    const memberIds = [...Object.values(users), newUserId];
    await db.insert(dbMod.userCryptoKeysTable).values({
      userId: newUserId, publicKey: "public-key", encryptedPrivateKey: "encrypted-private-key", saltEnc: "salt",
    });
    await db.update(dbMod.chatMessagesTable).set({ content: null })
      .where(sql`id = 'chat-http-legacy-visible'`);

    const wrappedKeys = memberIds.map((userId) => ({ userId, wrappedKey: "A".repeat(108) }));
    const response = await request(app)
      .put(`/api/chat/groups/${groupId}/members`)
      .set("Authorization", token(users.manager))
      .send({ memberIds, keyVersion: 2, wrappedKeys });

    expect(response.status).toBe(409);
    expect(response.body.code).toBe("CHAT_LEGACY_BACKFILL_REQUIRED");
  });

  it("serializes read acknowledgement against member removal", async () => {
    await db.execute(sql`DELETE FROM chat_message_reads WHERE message_id = 'chat-http-ciphertext' AND user_id = ${users.staff}`);
    let signalLocked!: () => void;
    let release!: () => void;
    const locked = new Promise<void>((resolve) => { signalLocked = resolve; });
    const released = new Promise<void>((resolve) => { release = resolve; });
    const removal = db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM chat_groups WHERE id = ${groupId} FOR UPDATE`);
      signalLocked();
      await released;
      await tx.execute(sql`DELETE FROM chat_message_reads WHERE message_id = 'chat-http-ciphertext' AND user_id = ${users.staff}`);
      await tx.execute(sql`DELETE FROM chat_group_members WHERE group_id = ${groupId} AND user_id = ${users.staff}`);
    });
    await locked;
    const acknowledgement = request(app).post(`/api/chat/groups/${groupId}/read`)
      .set("Authorization", token(users.staff)).send({ messageIds: ["chat-http-ciphertext"] });
    await new Promise((resolve) => setTimeout(resolve, 30));
    release();
    await removal;
    const response = await acknowledgement;
    expect(response.status).toBe(404);
    const [receipt] = await db.select().from(dbMod.chatMessageReadsTable).where(sql`message_id = 'chat-http-ciphertext' AND user_id = ${users.staff}`);
    expect(receipt).toBeUndefined();
    await db.insert(dbMod.chatGroupMembersTable).values({
      id: "chat-http-staff-member", schoolId: SCHOOL_A, groupId, userId: users.staff, userName: "Chat Staff",
    });
  });

  it("does not return read receipt details for a message removed after reading", async () => {
    const read = await request(app).post(`/api/chat/groups/${groupId}/read`)
      .set("Authorization", token(users.staff)).send({ messageIds: ["chat-http-ciphertext"] });
    expect(read.status).toBe(204);
    const removed = await request(app).delete("/api/chat/messages/chat-http-ciphertext")
      .set("Authorization", token(users.manager));
    expect(removed.status).toBe(204);
    const receipts = await api(users.manager, `/groups/${groupId}/read-receipts?messageIds=chat-http-ciphertext`);
    expect(receipts.status).toBe(403);
    expect(receipts.body.code).toBe("CHAT_RECEIPTS_FORBIDDEN");
  });
});
