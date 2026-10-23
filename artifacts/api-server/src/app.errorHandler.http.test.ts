import { describe, expect, it, vi } from "vitest";
import express from "express";
import request from "./testing/request";

vi.mock("./routes", async () => {
  const expressModule = await import("express");
  const router = expressModule.Router();
  router.get("/users/:email/cause-error/:token", (_req, _res, next) => {
    next(new Error("unique-secret-marker-4f72 SELECT * FROM users"));
  });
  return { default: router };
});

import app from "./app";

describe("global error handler", () => {
  it("logs safe request context without exception messages or stack traces", async () => {
    const write = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const response = await request(app).get("/api/users/person@example.test/cause-error/attacker-token-marker-28bd");

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: "Internal server error" });
    const output = write.mock.calls.map((call) => String(call[0])).join("\n");
    expect(output).not.toContain("unique-secret-marker-4f72");
    expect(output).not.toContain("SELECT * FROM users");
    expect(output).not.toContain("person@example.test");
    expect(output).not.toContain("attacker-token-marker-28bd");
    expect(output).toContain('"method":"GET"');
    expect(output).toContain('"route":"/users/:email/cause-error/:token"');
    expect(output).toContain('"status":500');
    expect(output).toContain('"errorKind":"Error"');
    expect(output).toContain('"requestId":');
    write.mockRestore();
  });
});
