import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { z } from "@workspace/api-zod";
import request from "../testing/request";

const mocks = vi.hoisted(() => ({ log: vi.fn() }));
vi.mock("../lib/logger", () => ({ log: mocks.log }));

import { validate } from "./validate";

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use((_req, res, next) => {
    res.locals.requestId = "request-123";
    next();
  });
  const chat = express.Router();
  chat.post("/groups/:groupId/messages", validate({ body: z.object({
    contentEncrypted: z.string().min(72),
    keyVersion: z.number().int().min(1),
  }).strict() }), (_req, res) => res.json({ ok: true }));
  chat.get("/groups/:groupId/messages", validate({ query: z.object({ cursor: z.string().optional() }).strict() }), (_req, res) => res.json({ ok: true }));
  app.use("/api/chat", chat);
  return app;
}

describe("chat validation diagnostics", () => {
  beforeEach(() => mocks.log.mockReset());

  it("logs only safe route and schema metadata for rejected chat payloads", async () => {
    const secret = "private-value-sentinel";
    const response = await request(createTestApp())
      .post("/api/chat/groups/group-id-secret/messages")
      .send({ contentEncrypted: "too short", keyVersion: "bad", [secret]: "do not log" });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Validation failed");
    expect(mocks.log).toHaveBeenCalledTimes(1);
    const [level, message, metadata] = mocks.log.mock.calls[0] as [string, string, Record<string, unknown>];
    expect(level).toBe("warn");
    expect(message).toBe("chat request validation failed");
    expect(metadata).toMatchObject({
      requestId: "request-123",
      method: "POST",
      route: "/groups/:groupId/messages",
      status: 400,
      issueCount: 3,
      fields: ["contentEncrypted", "keyVersion"],
      issueCodes: ["too_small", "invalid_type", "unrecognized_keys"],
    });
    expect(JSON.stringify(mocks.log.mock.calls)).not.toContain(secret);
    expect(JSON.stringify(mocks.log.mock.calls)).not.toContain("do not log");
    expect(JSON.stringify(mocks.log.mock.calls)).not.toContain("too short");
    expect(JSON.stringify(mocks.log.mock.calls)).not.toContain("group-id-secret");
  });

  it("does not add validation logs for non-chat API requests", async () => {
    const app = express();
    app.use(express.json());
    const users = express.Router();
    users.post("/profile", validate({ body: z.object({ displayName: z.string() }) }), (_req, res) => res.json({ ok: true }));
    app.use("/api/users", users);

    const response = await request(app).post("/api/users/profile").send({ displayName: 4 });
    expect(response.status).toBe(400);
    expect(mocks.log).not.toHaveBeenCalled();
  });

  it("records safe unexpected query names without recording their values", async () => {
    const queryValue = "private-query-value-sentinel";
    const longQueryKey = "a".repeat(48);
    const response = await request(createTestApp())
      .get(`/api/chat/groups/group-id-secret/messages?unexpectedFlag=${queryValue}&extra.flag=punc-value&private%20query=malformed-key&quote%27key=quoted-key&aa.bb.cc=jwt-shaped&secretToken=secret-key&${longQueryKey}=long-key`);

    expect(response.status).toBe(400);
    const logged = JSON.stringify(mocks.log.mock.calls);
    expect(logged).toContain("unexpectedFlag");
    expect(logged).toContain("extra.flag");
    expect(logged).not.toContain(queryValue);
    expect(logged).not.toContain("private query");
    expect(logged).not.toContain("malformed-key");
    expect(logged).not.toContain("quote'key");
    expect(logged).not.toContain("quoted-key");
    expect(logged).not.toContain("aa.bb.cc");
    expect(logged).not.toContain("jwt-shaped");
    expect(logged).not.toContain("secretToken");
    expect(logged).not.toContain("secret-key");
    expect(logged).not.toContain(longQueryKey);
    expect(logged).not.toContain("long-key");
    expect(logged).not.toContain("group-id-secret");
  });
});
