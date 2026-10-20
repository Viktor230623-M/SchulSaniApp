import { describe, expect, it, beforeAll, afterAll } from "vitest";
import request from "../testing/request";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { sql } from "drizzle-orm";

const hier = dirname(fileURLToPath(import.meta.url));

// Nur gegen eine echte Datenbank aussagekraeftig; ohne Variable uebersprungen.
const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";

// Kontoloeschung ueber die Chat- und Meldungstabellen aus 0032: eigene
// Kommunikation geht mit dem Konto, Meldungen und fremde Inhalte bleiben,
// Verweise auf das Konto werden anonymisiert.
describe.skipIf(!DB_URL)("Kontoloeschung -- Chat und Meldungen", () => {
  let app: import("express").Express;
  let dbMod: typeof import("@workspace/db");
  let db: typeof import("@workspace/db").db;

  const schule = "cd-schule";
  const geht = "cd-geht";
  const bleibt = "cd-bleibt";

  beforeAll(async () => {
    process.env["DATABASE_URL"] = DB_URL;
    process.env["JWT_SECRET"] = "test-secret-12345678901234567890123456789012";
    process.env["ALLOWED_ORIGINS"] = "https://sani.test.local";
    process.env["APP_NAME"] = "SchulSaniTest";
    process.env["AUTH_PROVIDERS_PATH"] = resolve(hier, "fixtures/auth-providers.oidc-only.json");

    dbMod = await import("@workspace/db");
    db = dbMod.db;
    app = (await import("../app")).default;

    await aufraeumen();
    const { seedV2Roles } = await import("../lib/permissionMatrix.fixture");
    await seedV2Roles(dbMod, schule, "cd");
    const jetzt = new Date();
    await db.insert(dbMod.usersTable).values([
      {
        id: geht, schoolId: schule, role: "sanitaeter", username: "cd-geht",
        email: "cd-geht@test.local", isApproved: true, profileConfirmedAt: jetzt,
        firstName: "Greta", lastName: "Geht", createdAt: jetzt, updatedAt: jetzt,
      },
      {
        id: bleibt, schoolId: schule, role: "sanitaeter", username: "cd-bleibt",
        email: "cd-bleibt@test.local", isApproved: true, profileConfirmedAt: jetzt,
        firstName: "Bea", lastName: "Bleibt", createdAt: jetzt, updatedAt: jetzt,
      },
    ]);

    await db.insert(dbMod.chatGroupsTable).values({ id: "cd-gruppe", schoolId: schule, title: "Team", createdBy: geht });
    await db.insert(dbMod.chatGroupMembersTable).values([
      { id: "cd-m-geht", schoolId: schule, groupId: "cd-gruppe", userId: geht, userName: "Greta Geht" },
      { id: "cd-m-bleibt", schoolId: schule, groupId: "cd-gruppe", userId: bleibt, userName: "Bea Bleibt" },
    ]);
    await db.insert(dbMod.chatMessagesTable).values([
      { id: "cd-msg-geht", schoolId: schule, groupId: "cd-gruppe", authorId: geht, authorName: "Greta Geht", content: "eigene" },
      {
        id: "cd-msg-bleibt", schoolId: schule, groupId: "cd-gruppe", authorId: bleibt, authorName: "Bea Bleibt",
        content: "fremde", status: "removed", removedById: geht, removedAt: jetzt,
      },
    ]);
    await db.insert(dbMod.newsRepliesTable).values([
      { id: "cd-reply-geht", schoolId: schule, newsId: "cd-news", authorId: geht, authorName: "Greta Geht", content: "eigene" },
      { id: "cd-reply-bleibt", schoolId: schule, newsId: "cd-news", authorId: bleibt, authorName: "Bea Bleibt", content: "fremde" },
    ]);
    await db.insert(dbMod.userBlocksTable).values([
      { id: "cd-block-1", schoolId: schule, blockerId: geht, blockedId: bleibt },
      { id: "cd-block-2", schoolId: schule, blockerId: bleibt, blockedId: geht },
    ]);
    await db.insert(dbMod.newsReportsTable).values([
      // Offene Meldung des gehenden Kontos: bleibt fuer die Moderation stehen.
      { id: "cd-rep-offen", schoolId: schule, targetType: "chat_message", targetId: "cd-msg-bleibt", reporterId: geht, reason: "r" },
      // Derselbe Inhalt ist schon von einem geloeschten Konto gemeldet: die
      // doppelte Meldung faellt weg, statt die Eindeutigkeit zu verletzen.
      { id: "cd-rep-alt", schoolId: schule, targetType: "news", targetId: "cd-news", reporterId: "geloescht", reason: "r" },
      { id: "cd-rep-doppelt", schoolId: schule, targetType: "news", targetId: "cd-news", reporterId: geht, reason: "r" },
      {
        id: "cd-rep-erledigt", schoolId: schule, targetType: "reply", targetId: "cd-reply-bleibt", reporterId: bleibt,
        reason: "r", status: "resolved", resolvedById: geht, resolvedAction: "none", resolvedAt: jetzt,
      },
    ]);
  });

  afterAll(async () => {
    await aufraeumen();
  });

  async function aufraeumen() {
    for (const tabelle of ["chat_messages", "chat_group_members", "chat_groups", "news_replies", "news_reports", "user_blocks", "role_change_log"]) {
      await db.execute(sql`DELETE FROM ${sql.identifier(tabelle)} WHERE school_id = ${schule}`);
    }
    await db.execute(sql`DELETE FROM sessions WHERE user_id LIKE 'cd-%'`);
    await db.execute(sql`DELETE FROM users WHERE id LIKE 'cd-%'`);
    await db.execute(sql`DELETE FROM roles WHERE school_id = ${schule}`);
  }

  async function ids(tabelle: string): Promise<string[]> {
    const r = await db.execute(sql`SELECT id FROM ${sql.identifier(tabelle)} WHERE school_id = ${schule} ORDER BY id`);
    return (r.rows as { id: string }[]).map((z) => z.id);
  }

  it("entfernt eigene Kommunikation und anonymisiert Verweise", async () => {
    const { signToken } = await import("../middlewares/auth");
    const { createSession } = await import("../lib/sessions");
    const sid = (await createSession(geht)).id;
    const token = signToken({ userId: geht, role: "sanitaeter", passwordVersion: 0, sid });

    const res = await request(app)
      .post("/api/auth/account/delete")
      .set("Authorization", `Bearer ${token}`)
      .send({});
    expect(res.status).toBe(204);

    expect(await ids("chat_messages")).toEqual(["cd-msg-bleibt"]);
    expect(await ids("news_replies")).toEqual(["cd-reply-bleibt"]);
    expect(await ids("chat_group_members")).toEqual(["cd-m-bleibt"]);
    expect(await ids("user_blocks")).toEqual([]);
    expect(await ids("chat_groups")).toEqual(["cd-gruppe"]);
    expect(await ids("news_reports")).toEqual(["cd-rep-alt", "cd-rep-erledigt", "cd-rep-offen"]);

    const verweise = await db.execute(sql`
      SELECT
        (SELECT created_by FROM chat_groups WHERE id = 'cd-gruppe') AS gruppe,
        (SELECT removed_by_id FROM chat_messages WHERE id = 'cd-msg-bleibt') AS entfernt,
        (SELECT reporter_id FROM news_reports WHERE id = 'cd-rep-offen') AS meldender,
        (SELECT resolved_by_id FROM news_reports WHERE id = 'cd-rep-erledigt') AS erledigt
    `);
    expect(verweise.rows[0]).toEqual({ gruppe: "geloescht", entfernt: "geloescht", meldender: "geloescht", erledigt: "geloescht" });
  });
});
