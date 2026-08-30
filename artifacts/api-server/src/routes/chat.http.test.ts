import { describe, expect, it, vi, beforeEach } from "vitest";
import request from "supertest";
import express from "express";

const store = vi.hoisted(() => ({
  groups: [] as Record<string, unknown>[],
  groupMembers: [] as Record<string, unknown>[],
  chatMessages: [] as Record<string, unknown>[],
  reports: [] as Record<string, unknown>[],
  blocks: [] as Record<string, unknown>[],
  users: [] as Record<string, unknown>[],
}));

const auth = vi.hoisted(() => ({
  user: {
    userId: "u-reporter",
    role: "sanitaeter",
    permissions: [] as string[],
    schoolId: "school-1",
  } as Record<string, unknown>,
}));

vi.mock("@workspace/db", async () => {
  const { pgTable, text, timestamp } = await import("drizzle-orm/pg-core");

  const chatGroupsTable = pgTable("chat_groups", {
    id: text("id"),
    schoolId: text("school_id"),
    title: text("title"),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at"),
    updatedAt: timestamp("updated_at"),
  });
  const chatGroupMembersTable = pgTable("chat_group_members", {
    id: text("id"),
    schoolId: text("school_id"),
    groupId: text("group_id"),
    userId: text("user_id"),
    userName: text("user_name"),
    muted: text("muted"),
    createdAt: timestamp("created_at"),
  });
  const chatMessagesTable = pgTable("chat_messages", {
    id: text("id"),
    schoolId: text("school_id"),
    groupId: text("group_id"),
    authorId: text("author_id"),
    authorName: text("author_name"),
    content: text("content"),
    status: text("status"),
    removedById: text("removed_by_id"),
    removedAt: timestamp("removed_at"),
    createdAt: timestamp("created_at"),
  });
  const newsReportsTable = pgTable("news_reports", {
    id: text("id"),
    schoolId: text("school_id"),
    targetType: text("target_type"),
    targetId: text("target_id"),
    reporterId: text("reporter_id"),
    reason: text("reason"),
    status: text("status"),
    resolvedById: text("resolved_by_id"),
    resolvedAction: text("resolved_action"),
    createdAt: timestamp("created_at"),
    resolvedAt: timestamp("resolved_at"),
  });
  const userBlocksTable = pgTable("user_blocks", {
    id: text("id"),
    schoolId: text("school_id"),
    blockerId: text("blocker_id"),
    blockedId: text("blocked_id"),
    createdAt: timestamp("created_at"),
  });
  const usersTable = pgTable("users", {
    id: text("id"),
    schoolId: text("school_id"),
    firstName: text("first_name"),
    lastName: text("last_name"),
    isApproved: text("is_approved"),
  });

  const camel = (s: string) =>
    s.replace(/_([a-z])/g, (_m, c: string) => c.toUpperCase());

  function extractConds(cond: any): Array<{ column: string; value: unknown }> {
    const out: Array<{ column: string; value: unknown }> = [];
    let pending: { column: string; values: unknown[] } | null = null;
    const flush = () => {
      if (pending) {
        out.push({ column: pending.column, value: pending.values });
        pending = null;
      }
    };
    const walk = (x: any) => {
      if (x == null) return;
      if (x.constructor?.name === "Param") {
        if (pending) pending.values.push(x.value);
        return;
      }
      if (x.constructor?.name === "StringChunk") return;
      if (typeof x?.name === "string" && x?.table) {
        flush();
        pending = { column: x.name, values: [] };
        return;
      }
      if (Array.isArray(x.queryChunks)) {
        x.queryChunks.forEach(walk);
        return;
      }
      if (Array.isArray(x)) {
        x.forEach(walk);
        return;
      }
    };
    walk(cond);
    flush();
    return out;
  }

  function matchRows(
    rows: Record<string, unknown>[],
    cond: any,
  ): Record<string, unknown>[] {
    if (!cond) return rows;
    const conds = extractConds(cond);
    return rows.filter((row) =>
      conds.every(({ column, value }) =>
        (value as unknown[]).includes(row[camel(column)]),
      ),
    );
  }

  function tableName(
    t: unknown,
  ):
    | "groups"
    | "groupMembers"
    | "chatMessages"
    | "reports"
    | "blocks"
    | "users" {
    if (t === chatGroupsTable) return "groups";
    if (t === chatGroupMembersTable) return "groupMembers";
    if (t === chatMessagesTable) return "chatMessages";
    if (t === newsReportsTable) return "reports";
    if (t === userBlocksTable) return "blocks";
    return "users";
  }

  function orderDirection(o: unknown): "asc" | "desc" {
    if (o) {
      const seen = new Set<object>();
      const s = JSON.stringify(o, (_k, v) => {
        if (v && typeof v === "object") {
          if (seen.has(v)) return "[circ]";
          seen.add(v);
        }
        return v;
      });
      if (/desc/i.test(s)) return "desc";
    }
    return "asc";
  }

  function selectChain(initialSelector?: Record<string, unknown>): any {
    let source: unknown;
    let cond: any;
    let sorted = false;
    let limitN: number | null = null;
    let selector: Record<string, unknown> | null = initialSelector ?? null;
    const chain: any = {
      from(t: unknown) {
        source = t;
        return chain;
      },
      select(sel: Record<string, unknown> | undefined) {
        selector = sel ?? null;
        return chain;
      },
      leftJoin() {
        return chain;
      },
      innerJoin() {
        return chain;
      },
      where(c: any) {
        cond = c;
        return chain;
      },
      orderBy(o: unknown) {
        sorted = true;
        dir = orderDirection(o);
        return chain;
      },
      limit(n: number) {
        limitN = n;
        return chain;
      },
      then(
        resolve: (rows: Record<string, unknown>[]) => unknown,
        reject?: (r: unknown) => unknown,
      ) {
        return Promise.resolve(materialize()).then(resolve, reject);
      },
    };
    let dir: "asc" | "desc" = "desc";
    function materialize(): Record<string, unknown>[] {
      let rows = matchRows(
        store[tableName(source) as keyof typeof store],
        cond || undefined,
      );
      if (sorted) {
        const zeit = (r: Record<string, unknown>) =>
          (r.createdAt as Date | undefined)?.getTime() ?? 0;
        rows = [...rows].sort((a, b) =>
          dir === "asc" ? zeit(a) - zeit(b) : zeit(b) - zeit(a),
        );
      }
      if (limitN != null) rows = rows.slice(0, limitN);
      if (!selector || rows.length === 0) return rows;
      const sel = selector;
      return rows.map((row) => {
        const out: Record<string, unknown> = {};
        for (const [k, col] of Object.entries(sel)) {
          const name = camel((col as any)?.name ?? "");
          out[k] = (row as Record<string, unknown>)[name] ?? null;
        }
        return out;
      });
    }
    return chain;
  }

  function makeDb(): Record<string, unknown> {
    return {
      select: (selector?: Record<string, unknown>) => selectChain(selector),
      insert: (t: unknown) => ({
        values(rows: Record<string, unknown> | Record<string, unknown>[]) {
          const bucket = store[tableName(t) as keyof typeof store] as Record<
            string,
            unknown
          >[];
          const list = Array.isArray(rows) ? rows : [rows];
          const inserted: Record<string, unknown>[] = [];
          let executed = false;
          const execute = (conflictCols: string[] = []) => {
            if (executed) return inserted;
            executed = true;
            const result: Record<string, unknown>[] = [];
            for (const row of list) {
              const conflict =
                conflictCols.length > 0 &&
                bucket.some((r) => conflictCols.every((c) => r[c] === row[c]));
              if (conflict) continue;
              bucket.push(row);
              result.push(row);
            }
            return result;
          };
          const builder = {
            onConflictDoNothing(opts: { target?: unknown[] } | undefined) {
              const cols = (opts?.target ?? []).map((c: any) => camel(c.name));
              const result = execute(cols);
              return { returning: () => Promise.resolve(result) };
            },
            returning: () => {
              const result = execute();
              return Promise.resolve(result);
            },
            then(
              onfulfilled?: (v: unknown) => unknown,
              onrejected?: (e: unknown) => unknown,
            ) {
              const result = execute();
              return Promise.resolve(result).then(onfulfilled, onrejected);
            },
          };
          return builder;
        },
      }),
      update: (t: unknown) => ({
        set(values: Record<string, unknown>) {
          return {
            where: (cond: any) => {
              const rows = matchRows(
                store[tableName(t) as keyof typeof store],
                cond,
              );
              for (const r of rows) Object.assign(r, values);
              return {
                then(
                  resolve: (rows: Record<string, unknown>[]) => unknown,
                  reject?: (e: unknown) => unknown,
                ) {
                  return Promise.resolve(rows).then(resolve, reject);
                },
                returning: () => Promise.resolve(rows),
              };
            },
          };
        },
      }),
      delete: (t: unknown) => ({
        where(cond: any) {
          const bucket = store[tableName(t) as keyof typeof store] as Record<
            string,
            unknown
          >[];
          const rows = matchRows(bucket, cond);
          for (const r of rows) {
            const idx = bucket.indexOf(r);
            if (idx >= 0) bucket.splice(idx, 1);
          }
          return {
            returning: () => Promise.resolve(rows),
            then(
              onfulfilled?: (v: unknown) => unknown,
              onrejected?: (e: unknown) => unknown,
            ) {
              return Promise.resolve(rows).then(onfulfilled, onrejected);
            },
          };
        },
      }),
      transaction: (fn: (tx: unknown) => unknown) => fn(makeDb()),
    };
  }

  return {
    db: makeDb(),
    chatGroupsTable,
    chatGroupMembersTable,
    chatMessagesTable,
    newsReportsTable,
    userBlocksTable,
    usersTable,
  };
});

vi.mock("../middlewares/auth", () => ({
  requireAuth: (req: any, _res: unknown, next: () => void) => {
    req.user = auth.user;
    next();
  },
  requirePermission:
    (perm: string) => (req: any, res: any, next: () => void) => {
      if ((req.user?.permissions as string[] | undefined)?.includes(perm))
        next();
      else res.status(403).json({ error: "Forbidden" });
    },
  schoolIdOf: (req: any) => (req.user?.schoolId as string) ?? "school-1",
}));

const notify = vi.hoisted(() => ({
  createNotificationForMultipleUsers: vi.fn(async () => []),
}));
vi.mock("../services/notifications", () => notify);

import chatRouter from "./chat";

function buildApp(): express.Express {
  const app = express();
  app.use(express.json());
  app.use("/api/chat", chatRouter);
  return app;
}

const now = () => new Date();

function seed() {
  store.groups.splice(0);
  store.groupMembers.splice(0);
  store.chatMessages.splice(0);
  store.reports.splice(0);
  store.blocks.splice(0);
  store.users.splice(0);
  store.users.push(
    {
      id: "u-owner",
      schoolId: "school-1",
      firstName: "Otto",
      lastName: "Owner",
      isApproved: true,
    },
    {
      id: "u-reporter",
      schoolId: "school-1",
      firstName: "Rita",
      lastName: "Reporter",
      isApproved: true,
    },
    {
      id: "u-other",
      schoolId: "school-1",
      firstName: "Ole",
      lastName: "Other",
      isApproved: true,
    },
  );
  store.groups.push({
    id: "g1",
    schoolId: "school-1",
    title: "Gruppe 1",
    createdBy: "u-owner",
    createdAt: now(),
    updatedAt: now(),
  });
  store.groupMembers.push(
    {
      id: "m1",
      schoolId: "school-1",
      groupId: "g1",
      userId: "u-owner",
      userName: "Otto Owner",
      createdAt: now(),
    },
    {
      id: "m2",
      schoolId: "school-1",
      groupId: "g1",
      userId: "u-other",
      userName: "Ole Other",
      createdAt: now(),
    },
  );
}

beforeEach(() => {
  seed();
  notify.createNotificationForMultipleUsers.mockClear();
  auth.user = {
    userId: "u-reporter",
    role: "sanitaeter",
    permissions: [],
    schoolId: "school-1",
  };
});

describe("GET /api/chat/groups", () => {
  it("listet Gruppen mit Mitgliedszahl und Mitgliedschaft", async () => {
    const app = buildApp();
    const res = await request(app).get("/api/chat/groups");
    expect(res.status).toBe(200);
    expect(res.body[0]).toMatchObject({
      id: "g1",
      title: "Gruppe 1",
      memberCount: 2,
      isMember: false,
    });
  });
});

describe("Gruppen-Verwaltung (roster.manage)", () => {
  it("verlangt roster.manage beim Anlegen (403)", async () => {
    const app = buildApp();
    const res = await request(app)
      .post("/api/chat/groups")
      .send({ title: "Neu" });
    expect(res.status).toBe(403);
  });

  it("legt eine Gruppe mit Mitgliedern an", async () => {
    auth.user = {
      userId: "u-owner",
      role: "admin",
      permissions: ["roster.manage"],
      schoolId: "school-1",
    };
    const app = buildApp();
    const res = await request(app)
      .post("/api/chat/groups")
      .send({
        title: "Dienstgruppe A",
        memberIds: ["u-reporter", "u-other", "unbekannt"],
      });
    expect(res.status).toBe(201);
    expect(store.groups).toHaveLength(2);
    expect(store.groupMembers).toHaveLength(4);
    expect(
      res.body.members.map((m: { userId: string }) => m.userId).sort(),
    ).toEqual(["u-other", "u-reporter"]);
  });

  it("benoetigt einen Titel (400)", async () => {
    auth.user = {
      userId: "u-owner",
      role: "admin",
      permissions: ["roster.manage"],
      schoolId: "school-1",
    };
    const app = buildApp();
    const res = await request(app)
      .post("/api/chat/groups")
      .send({ title: "  " });
    expect(res.status).toBe(400);
  });

  it("fuerfgt ein Mitglied hinzu und entfernt es wieder", async () => {
    auth.user = {
      userId: "u-owner",
      role: "admin",
      permissions: ["roster.manage"],
      schoolId: "school-1",
    };
    const app = buildApp();
    const add = await request(app)
      .post("/api/chat/groups/g1/members")
      .send({ userId: "u-reporter" });
    expect(add.status).toBe(201);
    expect(store.groupMembers).toHaveLength(3);
    const del = await request(app).delete(
      "/api/chat/groups/g1/members/u-reporter",
    );
    expect(del.status).toBe(200);
    expect(store.groupMembers).toHaveLength(2);
  });

  it("loescht eine Gruppe samt Nachrichten", async () => {
    auth.user = {
      userId: "u-owner",
      role: "admin",
      permissions: ["roster.manage"],
      schoolId: "school-1",
    };
    store.chatMessages.push({
      id: "c1",
      schoolId: "school-1",
      groupId: "g1",
      authorId: "u-other",
      authorName: "Ole Other",
      content: "Hi",
      status: "visible",
      removedById: null,
      removedAt: null,
      createdAt: now(),
    });
    const app = buildApp();
    const res = await request(app).delete("/api/chat/groups/g1");
    expect(res.status).toBe(204);
    expect(store.groups).toHaveLength(0);
    expect(store.groupMembers).toHaveLength(0);
    expect(store.chatMessages).toHaveLength(0);
  });
});

describe("Beitritt und Austritt", () => {
  it("jede:r aus der Schule kann beitreten", async () => {
    const app = buildApp();
    const res = await request(app).post("/api/chat/groups/g1/join");
    expect(res.status).toBe(201);
    expect(store.groupMembers).toHaveLength(3);
  });

  it("kann die Gruppe wieder verlassen", async () => {
    auth.user = {
      userId: "u-other",
      role: "sanitaeter",
      permissions: [],
      schoolId: "school-1",
    };
    const app = buildApp();
    const res = await request(app).post("/api/chat/groups/g1/leave");
    expect(res.status).toBe(200);
    expect(store.groupMembers).toHaveLength(1);
  });

  it("lehnt das Verlassen einer fremden Gruppe ab (404)", async () => {
    const app = buildApp();
    const res = await request(app).post("/api/chat/groups/g1/leave");
    expect(res.status).toBe(404);
  });
});

describe("Nachrichten", () => {
  it("verlangt Mitgliedschaft beim Lesen (403)", async () => {
    const app = buildApp();
    const res = await request(app).get("/api/chat/groups/g1/messages");
    expect(res.status).toBe(403);
  });

  it("liest nur sichtbare Nachrichten eines Mitglieds", async () => {
    store.chatMessages.push(
      {
        id: "c1",
        schoolId: "school-1",
        groupId: "g1",
        authorId: "u-owner",
        authorName: "Otto Owner",
        content: "Erste",
        status: "visible",
        removedById: null,
        removedAt: null,
        createdAt: new Date(1),
      },
      {
        id: "c2",
        schoolId: "school-1",
        groupId: "g1",
        authorId: "u-owner",
        authorName: "Otto Owner",
        content: "Entfernt",
        status: "removed",
        removedById: "u-owner",
        removedAt: now(),
        createdAt: new Date(2),
      },
    );
    auth.user = {
      userId: "u-other",
      role: "sanitaeter",
      permissions: [],
      schoolId: "school-1",
    };
    const app = buildApp();
    const res = await request(app).get("/api/chat/groups/g1/messages");
    expect(res.status).toBe(200);
    expect(res.body.map((m: { content: string }) => m.content)).toEqual([
      "Erste",
    ]);
  });

  it("versteckt Nachrichten blockierter Autoren", async () => {
    store.blocks.push({
      id: "b1",
      schoolId: "school-1",
      blockerId: "u-other",
      blockedId: "u-owner",
      createdAt: now(),
    });
    store.chatMessages.push({
      id: "c1",
      schoolId: "school-1",
      groupId: "g1",
      authorId: "u-owner",
      authorName: "Otto Owner",
      content: "Erste",
      status: "visible",
      removedById: null,
      removedAt: null,
      createdAt: new Date(1),
    });
    auth.user = {
      userId: "u-other",
      role: "sanitaeter",
      permissions: [],
      schoolId: "school-1",
    };
    const app = buildApp();
    const res = await request(app).get("/api/chat/groups/g1/messages");
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(0);
  });

  it("Posten erfordert Mitgliedschaft (403)", async () => {
    const app = buildApp();
    const res = await request(app)
      .post("/api/chat/groups/g1/messages")
      .send({ content: "Hi" });
    expect(res.status).toBe(403);
  });

  it("stummgeschaltete Mitglieder erhalten keinen Push", async () => {
    // m2 (Ole Other) ist stumm; Absender ist Otto Owner — damit ist kein
    // anderes Mitglied mehr Empfaenger.
    store.groupMembers[1].muted = true;
    auth.user = {
      userId: "u-owner",
      role: "admin",
      permissions: ["news.moderate"],
      schoolId: "school-1",
    };
    const app = buildApp();
    const res = await request(app)
      .post("/api/chat/groups/g1/messages")
      .send({ content: "Hi" });
    expect(res.status).toBe(201);
    expect(notify.createNotificationForMultipleUsers).not.toHaveBeenCalled();
  });

  it("POST /chat/groups/:id/mute schaltet die eigene Stummschaltung um", async () => {
    auth.user = {
      userId: "u-other",
      role: "sanitaeter",
      permissions: [],
      schoolId: "school-1",
    };
    const app = buildApp();
    const on = await request(app)
      .post("/api/chat/groups/g1/mute")
      .send({ muted: true });
    expect(on.status).toBe(200);
    expect((store.groupMembers[1] as Record<string, unknown>).muted).toBe(true);
    const off = await request(app)
      .post("/api/chat/groups/g1/mute")
      .send({ muted: false });
    expect(off.status).toBe(200);
    expect((store.groupMembers[1] as Record<string, unknown>).muted).toBe(
      false,
    );
  });

  it("Nicht-Mitglieder koennen nicht stummschalten (404)", async () => {
    const app = buildApp();
    const res = await request(app)
      .post("/api/chat/groups/g1/mute")
      .send({ muted: true });
    expect(res.status).toBe(404);
  });

  it("GET /groups kennzeichnet eigene Stummschaltung", async () => {
    store.groupMembers[1].muted = true;
    auth.user = {
      userId: "u-other",
      role: "sanitaeter",
      permissions: [],
      schoolId: "school-1",
    };
    const app = buildApp();
    const res = await request(app).get("/api/chat/groups");
    expect(res.status).toBe(200);
    expect(res.body[0]).toMatchObject({
      id: "g1",
      isMember: true,
      isMuted: true,
    });
  });

  it("Mitglied schreibt eine Nachricht und andere Mitglieder werden benachrichtigt", async () => {
    auth.user = {
      userId: "u-other",
      role: "sanitaeter",
      permissions: [],
      schoolId: "school-1",
    };
    const app = buildApp();
    const res = await request(app)
      .post("/api/chat/groups/g1/messages")
      .send({ content: "Hi zusammen" });
    expect(res.status).toBe(201);
    expect(store.chatMessages).toHaveLength(1);
    expect(store.chatMessages[0]).toMatchObject({
      groupId: "g1",
      authorId: "u-other",
      content: "Hi zusammen",
      status: "visible",
    });
    expect(notify.createNotificationForMultipleUsers).toHaveBeenCalledWith(
      ["u-owner"],
      expect.objectContaining({ type: "chat", relatedId: "g1" }),
    );
  });

  it("verlangt Inhalt (400)", async () => {
    auth.user = {
      userId: "u-other",
      role: "sanitaeter",
      permissions: [],
      schoolId: "school-1",
    };
    const app = buildApp();
    const res = await request(app)
      .post("/api/chat/groups/g1/messages")
      .send({ content: "" });
    expect(res.status).toBe(400);
  });

  it("Autor entfernt die eigene Nachricht (soft)", async () => {
    auth.user = {
      userId: "u-other",
      role: "sanitaeter",
      permissions: [],
      schoolId: "school-1",
    };
    store.chatMessages.push({
      id: "c1",
      schoolId: "school-1",
      groupId: "g1",
      authorId: "u-other",
      authorName: "Ole Other",
      content: "Hi",
      status: "visible",
      removedById: null,
      removedAt: null,
      createdAt: now(),
    });
    const app = buildApp();
    const res = await request(app).delete("/api/chat/messages/c1");
    expect(res.status).toBe(200);
    expect((store.chatMessages[0] as Record<string, unknown>).status).toBe(
      "removed",
    );
  });

  it("fremde Nachricht loescht nur ein Mod", async () => {
    store.chatMessages.push({
      id: "c1",
      schoolId: "school-1",
      groupId: "g1",
      authorId: "u-owner",
      authorName: "Otto Owner",
      content: "Hi",
      status: "visible",
      removedById: null,
      removedAt: null,
      createdAt: now(),
    });
    const app = buildApp();
    const res = await request(app).delete("/api/chat/messages/c1");
    expect(res.status).toBe(403);

    auth.user = {
      userId: "u-owner",
      role: "admin",
      permissions: ["news.moderate"],
      schoolId: "school-1",
    };
    const app2 = buildApp();
    const res2 = await request(app2).delete("/api/chat/messages/c1");
    expect(res2.status).toBe(200);
    expect((store.chatMessages[0] as Record<string, unknown>).status).toBe(
      "removed",
    );
  });

  it("POST /chat/messages/:id/report legt eine chat_message-Meldung an (nur Mitglied)", async () => {
    auth.user = {
      userId: "u-other",
      role: "sanitaeter",
      permissions: [],
      schoolId: "school-1",
    };
    store.chatMessages.push({
      id: "c1",
      schoolId: "school-1",
      groupId: "g1",
      authorId: "u-owner",
      authorName: "Otto Owner",
      content: "Hi",
      status: "visible",
      removedById: null,
      removedAt: null,
      createdAt: now(),
    });
    const app = buildApp();
    const res = await request(app)
      .post("/api/chat/messages/c1/report")
      .send({ reason: "Unpassend" });
    expect(res.status).toBe(201);
    expect(store.reports).toHaveLength(1);
    expect(store.reports[0]).toMatchObject({
      targetType: "chat_message",
      targetId: "c1",
    });
  });

  it("Nicht-Mitglieder koennen keine Nachrichten melden (403)", async () => {
    store.chatMessages.push({
      id: "c1",
      schoolId: "school-1",
      groupId: "g1",
      authorId: "u-owner",
      authorName: "Otto Owner",
      content: "Hi",
      status: "visible",
      removedById: null,
      removedAt: null,
      createdAt: now(),
    });
    const app = buildApp();
    const res = await request(app)
      .post("/api/chat/messages/c1/report")
      .send({ reason: "x" });
    expect(res.status).toBe(403);
  });

  it("eigene Nachrichten sind nicht meldbar (400)", async () => {
    auth.user = {
      userId: "u-owner",
      role: "admin",
      permissions: ["news.moderate"],
      schoolId: "school-1",
    };
    store.chatMessages.push({
      id: "c1",
      schoolId: "school-1",
      groupId: "g1",
      authorId: "u-owner",
      authorName: "Otto Owner",
      content: "Hi",
      status: "visible",
      removedById: null,
      removedAt: null,
      createdAt: now(),
    });
    const app = buildApp();
    const res = await request(app)
      .post("/api/chat/messages/c1/report")
      .send({ reason: "x" });
    expect(res.status).toBe(400);
  });
});
