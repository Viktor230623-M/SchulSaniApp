import { describe, expect, it, vi, beforeEach } from "vitest";
import request from "supertest";
import express from "express";

const store = vi.hoisted(() => ({
  news: [] as Record<string, unknown>[],
  reads: [] as Record<string, unknown>[],
  reports: [] as Record<string, unknown>[],
  blocks: [] as Record<string, unknown>[],
  users: [] as Record<string, unknown>[],
  replies: [] as Record<string, unknown>[],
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

  const newsTable = pgTable("news", {
    id: text("id"),
    schoolId: text("school_id"),
    title: text("title"),
    summary: text("summary"),
    content: text("content"),
    category: text("category"),
    status: text("status"),
    publishedAt: timestamp("published_at"),
    author: text("author"),
    authorId: text("author_id"),
    rejectionReason: text("rejection_reason"),
    meetingSignupsJson: text("meeting_signups_json"),
  });
  const newsReadsTable = pgTable("news_reads", {
    id: text("id"),
    schoolId: text("school_id"),
    userId: text("user_id"),
    newsId: text("news_id"),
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
  const newsRepliesTable = pgTable("news_replies", {
    id: text("id"),
    schoolId: text("school_id"),
    newsId: text("news_id"),
    authorId: text("author_id"),
    authorName: text("author_name"),
    content: text("content"),
    status: text("status"),
    removedById: text("removed_by_id"),
    removedAt: timestamp("removed_at"),
    createdAt: timestamp("created_at"),
  });
  const userBlocksTable = pgTable("user_blocks", {
    id: text("id"),
    schoolId: text("school_id"),
    blockerId: text("blocker_id"),
    blockedId: text("blocked_id"),
    createdAt: timestamp("created_at"),
  });
  const chatMessagesTable = pgTable("chat_messages", {
    id: text("id"),
    groupId: text("group_id"),
    content: text("content"),
    authorName: text("author_name"),
    status: text("status"),
    schoolId: text("school_id"),
  });
  const chatGroupsTable = pgTable("chat_groups", {
    id: text("id"),
    title: text("title"),
    schoolId: text("school_id"),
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

  // Konditionen aus dem SQL-AST lesen (nur eq — reicht fuer alle Pfade hier).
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
  ): "news" | "reads" | "reports" | "replies" | "blocks" | "users" {
    if (t === newsTable) return "news";
    if (t === newsReadsTable) return "reads";
    if (t === newsReportsTable) return "reports";
    if (t === newsRepliesTable) return "replies";
    if (t === userBlocksTable) return "blocks";
    return "users";
  }

  function selectChain(initialSelector?: Record<string, unknown>): any {
    let source: unknown;
    const joins: unknown[] = [];
    let cond: any;
    let sorted = false;
    let dir: "asc" | "desc" = "desc";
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
      leftJoin(t: unknown, _on: unknown) {
        joins.push(t);
        return chain;
      },
      innerJoin(t: unknown, _on: unknown) {
        joins.push(t);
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
    function materialize(): Record<string, unknown>[] {
      let rows = matchRows(
        store[tableName(source) as keyof typeof store],
        cond || undefined,
      );
      for (const jt of joins) {
        if (jt === newsTable) {
          rows = rows.map((r) => ({
            ...r,
            __news:
              r.targetType === "news"
                ? (store.news.find((n) => n.id === r.targetId) ?? null)
                : null,
          }));
        } else if (jt === newsRepliesTable) {
          rows = rows.map((r) => ({
            ...r,
            __reply:
              r.targetType === "reply"
                ? (store.replies.find((x) => x.id === r.targetId) ?? null)
                : null,
          }));
        } else if (jt === usersTable) {
          rows = rows.map((r) => ({
            ...r,
            __user:
              store.users.find((u) => u.id === (r.reporterId ?? r.blockedId)) ??
              null,
          }));
        }
      }
      if (sorted) {
        const zeit = (r: Record<string, unknown>) =>
          ((r.createdAt ?? r.publishedAt) as Date | undefined)?.getTime() ?? 0;
        rows = [...rows].sort((a, b) =>
          dir === "asc" ? zeit(a) - zeit(b) : zeit(b) - zeit(a),
        );
      }
      if (limitN != null) rows = rows.slice(0, limitN);
      if (!selector) return rows;
      const sel = selector;
      return rows.map((row) => {
        const out: Record<string, unknown> = {};
        for (const [k, col] of Object.entries(sel)) {
          const name = camel((col as any)?.name ?? "");
          const tbl = (col as any)?.table;
          const holder: Record<string, unknown> | null | undefined =
            tbl === newsTable && joins.includes(newsTable)
              ? (row.__news as Record<string, unknown> | null)
              : tbl === newsRepliesTable && joins.includes(newsRepliesTable)
                ? (row.__reply as Record<string, unknown> | null)
                : tbl === usersTable && joins.includes(usersTable)
                  ? (row.__user as Record<string, unknown> | null)
                  : row;
          out[k] = holder?.[name] ?? null;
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
        values(row: Record<string, unknown>) {
          const bucket = store[tableName(t) as keyof typeof store] as Record<
            string,
            unknown
          >[];
          return {
            onConflictDoNothing(opts: { target?: unknown[] } | undefined) {
              const cols = (opts?.target ?? []).map((c: any) => camel(c.name));
              const conflict = bucket.some((r) =>
                cols.every((c) => r[c] === row[c]),
              );
              if (conflict) return { returning: () => Promise.resolve([]) };
              bucket.push(row);
              return { returning: () => Promise.resolve([row]) };
            },
            returning: () => {
              bucket.push(row);
              return Promise.resolve([row]);
            },
          };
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
          const rows = matchRows(
            store[tableName(t) as keyof typeof store],
            cond,
          );
          const keep = store[tableName(t) as keyof typeof store] as Record<
            string,
            unknown
          >[];
          for (const r of rows) {
            const idx = keep.indexOf(r);
            if (idx >= 0) keep.splice(idx, 1);
          }
          return Promise.resolve();
        },
      }),
      transaction: (fn: (tx: unknown) => unknown) => fn(makeDb()),
    };
  }

  return {
    db: makeDb(),
    newsTable,
    newsReadsTable,
    newsReportsTable,
    newsRepliesTable,
    chatMessagesTable,
    chatGroupsTable,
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

vi.mock("../services/notifications", () => ({
  notifySanitaeters: async () => {},
  notifyUser: async () => {},
}));
vi.mock("../services/translator", () => ({
  translateToLanguages: async () => ({}),
}));

import newsRouter from "./news";
import usersRouter from "./users";

function buildApp(): express.Express {
  const app = express();
  app.use(express.json());
  app.use("/api/news", newsRouter);
  app.use("/api/users", usersRouter);
  return app;
}

const now = () => new Date();

function seed() {
  store.news.splice(0);
  store.reads.splice(0);
  store.reports.splice(0);
  store.blocks.splice(0);
  store.users.splice(0);
  store.replies.splice(0);
  store.users.push(
    {
      id: "u-author",
      schoolId: "school-1",
      firstName: "Anton",
      lastName: "Autor",
      isApproved: true,
    },
    {
      id: "u-mod",
      schoolId: "school-1",
      firstName: "Mona",
      lastName: "Mod",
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
  store.news.push(
    {
      id: "n-good",
      schoolId: "school-1",
      title: "Gut",
      summary: "s",
      content: "c",
      category: "announcement",
      status: "approved",
      publishedAt: now(),
      author: "Anton Autor",
      authorId: "u-author",
      rejectionReason: null,
      meetingSignupsJson: null,
    },
    {
      id: "n-own",
      schoolId: "school-1",
      title: "Eigen",
      summary: "s",
      content: "c",
      category: "announcement",
      status: "approved",
      publishedAt: now(),
      author: "Rita Reporter",
      authorId: "u-reporter",
      rejectionReason: null,
      meetingSignupsJson: null,
    },
    {
      id: "n-pending",
      schoolId: "school-1",
      title: "Wartend",
      summary: "s",
      content: "c",
      category: "announcement",
      status: "pending",
      publishedAt: now(),
      author: "Anton Autor",
      authorId: "u-author",
      rejectionReason: null,
      meetingSignupsJson: null,
    },
  );
}

beforeEach(() => {
  seed();
  auth.user = {
    userId: "u-reporter",
    role: "sanitaeter",
    permissions: [],
    schoolId: "school-1",
  };
});

describe("POST /api/news/:id/report", () => {
  it("nimmt eine Meldung zu einem veroeffentlichten Beitrag an", async () => {
    const app = buildApp();
    const res = await request(app)
      .post("/api/news/n-good/report")
      .send({ reason: "Unpassender Inhalt" });
    expect(res.status).toBe(201);
    expect(store.reports).toHaveLength(1);
    expect(store.reports[0]).toMatchObject({
      targetType: "news",
      targetId: "n-good",
      reporterId: "u-reporter",
      reason: "Unpassender Inhalt",
      status: "open",
    });
  });

  it("lehnt eine zweite Meldung desselben Nutzers ab (409)", async () => {
    const app = buildApp();
    await request(app).post("/api/news/n-good/report").send({ reason: "a" });
    const res = await request(app)
      .post("/api/news/n-good/report")
      .send({ reason: "b" });
    expect(res.status).toBe(409);
    expect(store.reports).toHaveLength(1);
  });

  it("verweigert Meldungen zum eigenen Beitrag (400)", async () => {
    const app = buildApp();
    const res = await request(app)
      .post("/api/news/n-own/report")
      .send({ reason: "x" });
    expect(res.status).toBe(400);
    expect(store.reports).toHaveLength(0);
  });

  it("verweigert Meldungen zu unveroeffentlichten Beitraegen (400)", async () => {
    const app = buildApp();
    const res = await request(app)
      .post("/api/news/n-pending/report")
      .send({ reason: "x" });
    expect(res.status).toBe(400);
    expect(store.reports).toHaveLength(0);
  });

  it("verlangt eine Begruendung (400)", async () => {
    const app = buildApp();
    const res = await request(app).post("/api/news/n-good/report").send({});
    expect(res.status).toBe(400);
  });
});

describe("GET /api/news mit Block-Filter", () => {
  it("versteckt Beitraege blockierter Autoren fuer den Blockierenden", async () => {
    store.blocks.push({
      id: "b1",
      schoolId: "school-1",
      blockerId: "u-reporter",
      blockedId: "u-author",
      createdAt: now(),
    });
    const app = buildApp();
    const res = await request(app).get("/api/news");
    const ids = res.body.map((n: { id: string }) => n.id);
    expect(ids).not.toContain("n-good");
    expect(ids).toContain("n-own");
  });

  it("zeigt blockierte Beitraege anderen Nutzern weiterhin", async () => {
    store.blocks.push({
      id: "b1",
      schoolId: "school-1",
      blockerId: "u-reporter",
      blockedId: "u-author",
      createdAt: now(),
    });
    auth.user = {
      userId: "u-other",
      role: "sanitaeter",
      permissions: [],
      schoolId: "school-1",
    };
    const app = buildApp();
    const res = await request(app).get("/api/news");
    expect(res.body.map((n: { id: string }) => n.id)).toContain("n-good");
  });
});

describe("Antworten auf Beitraege", () => {
  it("POST /news/:id/replies nimmt eine Antwort an", async () => {
    const app = buildApp();
    const res = await request(app)
      .post("/api/news/n-good/replies")
      .send({ content: "Sehr gut!" });
    expect(res.status).toBe(201);
    expect(store.replies).toHaveLength(1);
    expect(store.replies[0]).toMatchObject({
      newsId: "n-good",
      authorId: "u-reporter",
      content: "Sehr gut!",
      status: "visible",
    });
  });

  it("verweigert Antworten auf unveroeffentlichte Beitraege (400)", async () => {
    const app = buildApp();
    const res = await request(app)
      .post("/api/news/n-pending/replies")
      .send({ content: "hi" });
    expect(res.status).toBe(400);
    expect(store.replies).toHaveLength(0);
  });

  it("verlangt Inhalt (400)", async () => {
    const app = buildApp();
    const res = await request(app)
      .post("/api/news/n-good/replies")
      .send({ content: "   " });
    expect(res.status).toBe(400);
  });

  it("GET /news/:id/replies listet Antworten aelteste zuerst", async () => {
    store.replies.push(
      {
        id: "r1",
        schoolId: "school-1",
        newsId: "n-good",
        authorId: "u-other",
        authorName: "Ole Other",
        content: "Erste",
        status: "visible",
        removedById: null,
        removedAt: null,
        createdAt: new Date(1),
      },
      {
        id: "r2",
        schoolId: "school-1",
        newsId: "n-good",
        authorId: "u-reporter",
        authorName: "Rita Reporter",
        content: "Zweite",
        status: "visible",
        removedById: null,
        removedAt: null,
        createdAt: new Date(2),
      },
    );
    const app = buildApp();
    const res = await request(app).get("/api/news/n-good/replies");
    expect(res.status).toBe(200);
    expect(res.body.map((x: { content: string }) => x.content)).toEqual([
      "Erste",
      "Zweite",
    ]);
    expect(res.body[1].isMine).toBe(true);
  });

  it("versteckt Antworten blockierter Autoren", async () => {
    store.blocks.push({
      id: "b1",
      schoolId: "school-1",
      blockerId: "u-reporter",
      blockedId: "u-other",
      createdAt: now(),
    });
    store.replies.push(
      {
        id: "r1",
        schoolId: "school-1",
        newsId: "n-good",
        authorId: "u-other",
        authorName: "Ole Other",
        content: "Erste",
        status: "visible",
        removedById: null,
        removedAt: null,
        createdAt: new Date(1),
      },
      {
        id: "r2",
        schoolId: "school-1",
        newsId: "n-good",
        authorId: "u-reporter",
        authorName: "Rita Reporter",
        content: "Zweite",
        status: "visible",
        removedById: null,
        removedAt: null,
        createdAt: new Date(2),
      },
    );
    const app = buildApp();
    const res = await request(app).get("/api/news/n-good/replies");
    expect(res.body.map((x: { id: string }) => x.id)).toEqual(["r2"]);
  });

  it("Autor entfernt eigene Antwort (soft, status removed)", async () => {
    store.replies.push({
      id: "r1",
      schoolId: "school-1",
      newsId: "n-good",
      authorId: "u-reporter",
      authorName: "Rita Reporter",
      content: "Text",
      status: "visible",
      removedById: null,
      removedAt: null,
      createdAt: now(),
    });
    const app = buildApp();
    const res = await request(app).delete("/api/news/replies/r1");
    expect(res.status).toBe(200);
    expect((store.replies[0] as Record<string, unknown>).status).toBe(
      "removed",
    );
  });

  it("Nur der Autor oder ein Mod entfernen fremde Antworten (403)", async () => {
    store.replies.push({
      id: "r1",
      schoolId: "school-1",
      newsId: "n-good",
      authorId: "u-other",
      authorName: "Ole Other",
      content: "Text",
      status: "visible",
      removedById: null,
      removedAt: null,
      createdAt: now(),
    });
    const app = buildApp();
    const res = await request(app).delete("/api/news/replies/r1");
    expect(res.status).toBe(403);
    expect((store.replies[0] as Record<string, unknown>).status).toBe(
      "visible",
    );
  });

  it("Mod entfernt eine fremde Antwort", async () => {
    store.replies.push({
      id: "r1",
      schoolId: "school-1",
      newsId: "n-good",
      authorId: "u-other",
      authorName: "Ole Other",
      content: "Text",
      status: "visible",
      removedById: null,
      removedAt: null,
      createdAt: now(),
    });
    auth.user = {
      userId: "u-mod",
      role: "admin",
      permissions: ["news.moderate"],
      schoolId: "school-1",
    };
    const app = buildApp();
    const res = await request(app).delete("/api/news/replies/r1");
    expect(res.status).toBe(200);
    expect((store.replies[0] as Record<string, unknown>).status).toBe(
      "removed",
    );
  });

  it("POST /news/replies/:id/report legt eine reply-Meldung an", async () => {
    store.replies.push({
      id: "r1",
      schoolId: "school-1",
      newsId: "n-good",
      authorId: "u-other",
      authorName: "Ole Other",
      content: "Text",
      status: "visible",
      removedById: null,
      removedAt: null,
      createdAt: now(),
    });
    const app = buildApp();
    const res = await request(app)
      .post("/api/news/replies/r1/report")
      .send({ reason: "Unpassend" });
    expect(res.status).toBe(201);
    expect(store.reports).toHaveLength(1);
    expect(store.reports[0]).toMatchObject({
      targetType: "reply",
      targetId: "r1",
    });
  });

  it("lehnt eine zweite Meldung derselben Antwort ab (409)", async () => {
    store.replies.push({
      id: "r1",
      schoolId: "school-1",
      newsId: "n-good",
      authorId: "u-other",
      authorName: "Ole Other",
      content: "Text",
      status: "visible",
      removedById: null,
      removedAt: null,
      createdAt: now(),
    });
    store.reports.push({
      id: "rp1",
      schoolId: "school-1",
      targetType: "reply",
      targetId: "r1",
      reporterId: "u-reporter",
      reason: "x",
      status: "open",
      resolvedById: null,
      resolvedAction: null,
      createdAt: now(),
      resolvedAt: null,
    });
    const app = buildApp();
    const res = await request(app)
      .post("/api/news/replies/r1/report")
      .send({ reason: "y" });
    expect(res.status).toBe(409);
  });

  it("verweigert Meldungen zur eigenen Antwort (400)", async () => {
    store.replies.push({
      id: "r1",
      schoolId: "school-1",
      newsId: "n-good",
      authorId: "u-reporter",
      authorName: "Rita Reporter",
      content: "Text",
      status: "visible",
      removedById: null,
      removedAt: null,
      createdAt: now(),
    });
    const app = buildApp();
    const res = await request(app)
      .post("/api/news/replies/r1/report")
      .send({ reason: "x" });
    expect(res.status).toBe(400);
    expect(store.reports).toHaveLength(0);
  });
});

describe("Report-Queue fuer Mods", () => {
  it("verlangt news.report_view (403 ohne Recht)", async () => {
    const app = buildApp();
    const res = await request(app).get("/api/news/reports");
    expect(res.status).toBe(403);
  });

  it("listet News-Meldungen mit Beitrag und Meldenden", async () => {
    store.reports.push({
      id: "r1",
      schoolId: "school-1",
      targetType: "news",
      targetId: "n-good",
      reporterId: "u-reporter",
      reason: "Unpassend",
      status: "open",
      resolvedById: null,
      resolvedAction: null,
      createdAt: now(),
      resolvedAt: null,
    });
    auth.user = {
      userId: "u-mod",
      role: "admin",
      permissions: ["news.report_view", "news.moderate"],
      schoolId: "school-1",
    };
    const app = buildApp();
    const res = await request(app).get("/api/news/reports");
    expect(res.status).toBe(200);
    expect(res.body[0]).toMatchObject({
      id: "r1",
      targetType: "news",
      newsTitle: "Gut",
      reporter: "Rita Reporter",
      reason: "Unpassend",
      status: "open",
    });
  });

  it("listet Antwort-Meldungen mit Inhalt und Kontext-Titel", async () => {
    store.replies.push({
      id: "reply-1",
      schoolId: "school-1",
      newsId: "n-good",
      authorId: "u-other",
      authorName: "Ole Other",
      content: "Stoerertext",
      status: "visible",
      removedById: null,
      removedAt: null,
      createdAt: now(),
    });
    store.reports.push({
      id: "r2",
      schoolId: "school-1",
      targetType: "reply",
      targetId: "reply-1",
      reporterId: "u-reporter",
      reason: "Unpassend",
      status: "open",
      resolvedById: null,
      resolvedAction: null,
      createdAt: now(),
      resolvedAt: null,
    });
    auth.user = {
      userId: "u-mod",
      role: "admin",
      permissions: ["news.report_view", "news.moderate"],
      schoolId: "school-1",
    };
    const app = buildApp();
    const res = await request(app).get("/api/news/reports");
    expect(res.status).toBe(200);
    expect(res.body[0]).toMatchObject({
      id: "r2",
      targetType: "reply",
      replyContent: "Stoerertext",
      replyAuthor: "Ole Other",
      reporter: "Rita Reporter",
    });
  });

  it("resolve none markiert die Meldung abgearbeitet, Beitrag bleibt", async () => {
    store.reports.push({
      id: "r1",
      schoolId: "school-1",
      targetType: "news",
      targetId: "n-good",
      reporterId: "u-reporter",
      reason: "Unpassend",
      status: "open",
      resolvedById: null,
      resolvedAction: null,
      createdAt: now(),
      resolvedAt: null,
    });
    auth.user = {
      userId: "u-mod",
      role: "admin",
      permissions: ["news.report_view"],
      schoolId: "school-1",
    };
    const app = buildApp();
    const res = await request(app)
      .post("/api/news/reports/r1/resolve")
      .send({ action: "none" });
    expect(res.status).toBe(200);
    expect(store.reports[0]).toMatchObject({
      status: "resolved",
      resolvedAction: "none",
    });
    expect((store.news[0] as Record<string, unknown>).status).toBe("approved");
  });

  it("resolve news_rejected entfernt den Beitrag und hinterlegt die Begruendung", async () => {
    store.reports.push({
      id: "r1",
      schoolId: "school-1",
      targetType: "news",
      targetId: "n-good",
      reporterId: "u-reporter",
      reason: "Unpassend",
      status: "open",
      resolvedById: null,
      resolvedAction: null,
      createdAt: now(),
      resolvedAt: null,
    });
    auth.user = {
      userId: "u-mod",
      role: "admin",
      permissions: ["news.report_view"],
      schoolId: "school-1",
    };
    const app = buildApp();
    const res = await request(app)
      .post("/api/news/reports/r1/resolve")
      .send({ action: "news_rejected" });
    expect(res.status).toBe(200);
    expect((store.news[0] as Record<string, unknown>).status).toBe("rejected");
    expect((store.news[0] as Record<string, unknown>).rejectionReason).toBe(
      "Unpassend",
    );
  });

  it("resolve content_removed entfernt eine Antwort", async () => {
    store.replies.push({
      id: "reply-1",
      schoolId: "school-1",
      newsId: "n-good",
      authorId: "u-other",
      authorName: "Ole Other",
      content: "Stoerertext",
      status: "visible",
      removedById: null,
      removedAt: null,
      createdAt: now(),
    });
    store.reports.push({
      id: "r2",
      schoolId: "school-1",
      targetType: "reply",
      targetId: "reply-1",
      reporterId: "u-reporter",
      reason: "Unpassend",
      status: "open",
      resolvedById: null,
      resolvedAction: null,
      createdAt: now(),
      resolvedAt: null,
    });
    auth.user = {
      userId: "u-mod",
      role: "admin",
      permissions: ["news.report_view"],
      schoolId: "school-1",
    };
    const app = buildApp();
    const res = await request(app)
      .post("/api/news/reports/r2/resolve")
      .send({ action: "content_removed" });
    expect(res.status).toBe(200);
    expect((store.replies[0] as Record<string, unknown>).status).toBe(
      "removed",
    );
  });

  it("lehnt content_removed fuer News-Meldungen ab (400)", async () => {
    store.reports.push({
      id: "r1",
      schoolId: "school-1",
      targetType: "news",
      targetId: "n-good",
      reporterId: "u-reporter",
      reason: "x",
      status: "open",
      resolvedById: null,
      resolvedAction: null,
      createdAt: now(),
      resolvedAt: null,
    });
    auth.user = {
      userId: "u-mod",
      role: "admin",
      permissions: ["news.report_view"],
      schoolId: "school-1",
    };
    const app = buildApp();
    const res = await request(app)
      .post("/api/news/reports/r1/resolve")
      .send({ action: "content_removed" });
    expect(res.status).toBe(400);
  });

  it("lehnt news_rejected fuer Antworten ab (400)", async () => {
    store.reports.push({
      id: "r2",
      schoolId: "school-1",
      targetType: "reply",
      targetId: "reply-1",
      reporterId: "u-reporter",
      reason: "x",
      status: "open",
      resolvedById: null,
      resolvedAction: null,
      createdAt: now(),
      resolvedAt: null,
    });
    auth.user = {
      userId: "u-mod",
      role: "admin",
      permissions: ["news.report_view"],
      schoolId: "school-1",
    };
    const app = buildApp();
    const res = await request(app)
      .post("/api/news/reports/r2/resolve")
      .send({ action: "news_rejected" });
    expect(res.status).toBe(400);
  });

  it("lehnt eine zweite Abarbeitung ab (409)", async () => {
    store.reports.push({
      id: "r1",
      schoolId: "school-1",
      targetType: "news",
      targetId: "n-good",
      reporterId: "u-reporter",
      reason: "x",
      status: "resolved",
      resolvedById: "u-mod",
      resolvedAction: "none",
      createdAt: now(),
      resolvedAt: now(),
    });
    auth.user = {
      userId: "u-mod",
      role: "admin",
      permissions: ["news.report_view"],
      schoolId: "school-1",
    };
    const app = buildApp();
    const res = await request(app)
      .post("/api/news/reports/r1/resolve")
      .send({ action: "none" });
    expect(res.status).toBe(409);
  });
});

describe("Block-Endpunkte", () => {
  it("sperrt einen anderen Nutzer derselben Schule", async () => {
    const app = buildApp();
    const res = await request(app).post("/api/users/u-author/block");
    expect(res.status).toBe(200);
    expect(store.blocks).toHaveLength(1);
    expect(store.blocks[0]).toMatchObject({
      blockerId: "u-reporter",
      blockedId: "u-author",
    });
  });

  it("ist idempotent (zweiter Aufruf ohne Fehler)", async () => {
    const app = buildApp();
    await request(app).post("/api/users/u-author/block");
    const res = await request(app).post("/api/users/u-author/block");
    expect(res.status).toBe(200);
    expect(store.blocks).toHaveLength(1);
  });

  it("verweigert Selbstsperre (400)", async () => {
    const app = buildApp();
    const res = await request(app).post("/api/users/u-reporter/block");
    expect(res.status).toBe(400);
    expect(store.blocks).toHaveLength(0);
  });

  it("hebt die Sperre wieder auf", async () => {
    store.blocks.push({
      id: "b1",
      schoolId: "school-1",
      blockerId: "u-reporter",
      blockedId: "u-author",
      createdAt: now(),
    });
    const app = buildApp();
    const res = await request(app).delete("/api/users/u-author/block");
    expect(res.status).toBe(200);
    expect(store.blocks).toHaveLength(0);
  });

  it("listet eigene Sperren mit Anzeigename", async () => {
    store.blocks.push({
      id: "b1",
      schoolId: "school-1",
      blockerId: "u-reporter",
      blockedId: "u-author",
      createdAt: now(),
    });
    const app = buildApp();
    const res = await request(app).get("/api/users/blocked");
    expect(res.status).toBe(200);
    expect(res.body[0]).toMatchObject({
      userId: "u-author",
      name: "Anton Autor",
    });
  });
});
