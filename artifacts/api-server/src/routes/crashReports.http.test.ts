import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "../testing/request";
import express from "express";

const mocks = vi.hoisted(() => ({
  logCrash: vi.fn<(input: Record<string, unknown>) => Promise<void>>(async () => {}),
  requireAuth: vi.fn((
    req: { headers?: Record<string, string | string[] | undefined> },
    res: { status: (statusCode: number) => { json: (body: unknown) => void } },
    next: () => void,
  ) => {
    if (req.headers?.authorization !== "Bearer test-token") {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    next();
  }),
}));

vi.mock("../lib/crashLog", () => ({ logCrash: mocks.logCrash }));
vi.mock("../middlewares/auth", () => ({
  requireAuth: mocks.requireAuth,
  schoolIdOf: () => "school-1",
}));

import crashRouter from "./crashReports";

function buildApp(): express.Express {
  const app = express();
  app.use(express.json());
  app.use("/api", crashRouter);
  return app;
}

beforeEach(() => vi.clearAllMocks());

describe("POST /api/crash", () => {
  it("akzeptiert einen Crash-Report mit Metadaten und loggt ihn", async () => {
    const app = buildApp();
    const res = await request(app)
      .post("/api/crash")
      .set("Authorization", "Bearer test-token")
      .send({
        appVersion: "2.1.0",
        platform: "ios",
        error: { name: "TypeError", message: "x is not a function", stack: "at App.tsx:12" },
        count: 1,
      });
    expect(res.status).toBe(202);
    expect(mocks.logCrash).toHaveBeenCalledTimes(1);
  });

  it("rejects unrecognized top level fields without persistence", async () => {
    const app = buildApp();
    const res = await request(app)
      .post("/api/crash")
      .set("Authorization", "Bearer test-token")
      .send({
        appVersion: "2.1.0",
        platform: "ios",
        error: { name: "TypeError", message: "x", stack: "at App.tsx:12" },
        email: "max@example.com",
        patientName: "Erika Musterfrau",
      });
    expect(res.status).toBe(400);
    expect(mocks.logCrash).not.toHaveBeenCalled();
  });

  it("redacts sensitive message and stack values before handing them to persistence", async () => {
    const marker = "endpoint-secret-f082";
    const app = buildApp();
    const res = await request(app).post("/api/crash").set("Authorization", "Bearer test-token").send({
      appVersion: "2.1.0",
      platform: "ios",
      error: {
        name: "TypeError",
        message: `Bearer ${marker}; person@example.test; token=${marker}`,
        stack: `at App.tsx:12?password=${marker}`,
      },
    });

    expect(res.status).toBe(202);
    const logged = mocks.logCrash.mock.calls[0]?.[0] as unknown as { error: { name: string; message: string; stack?: string } };
    expect(logged.error.name).toBe("TypeError");
    expect(logged.error.message).toContain("[REDACTED]");
    expect(logged.error.stack).toContain("App.tsx:12");
    expect(JSON.stringify(logged)).not.toContain(marker);
    expect(JSON.stringify(logged)).not.toContain("person@example.test");
  });

  it("rejects malformed nested shapes and overlong fields without persistence", async () => {
    const app = buildApp();
    for (const body of [
      { appVersion: "2.1.0", platform: "ios", error: { name: "TypeError", message: "x", extra: "bad" } },
      { appVersion: "2.1.0", platform: "ios", error: { name: "TypeError", message: "x".repeat(2001) } },
      { appVersion: "2.1.0", platform: "ios", error: [] },
      { appVersion: "2.1.0", platform: "ios", error: { name: "TypeError", message: "x" }, count: "many" },
    ]) {
      const response = await request(app).post("/api/crash").set("Authorization", "Bearer test-token").send(body);
      expect(response.status).toBe(400);
    }
    expect(mocks.logCrash).not.toHaveBeenCalled();
  });

  it("validiert Pflichtfelder (appVersion, platform, error)", async () => {
    const app = buildApp();
    const res = await request(app).post("/api/crash").set("Authorization", "Bearer test-token").send({ count: 1 });
    expect(res.status).toBe(400);
    expect(mocks.logCrash).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated requests without persistence", async () => {
    const app = buildApp();
    const res = await request(app).post("/api/crash").send({
      appVersion: "2.1.0",
      platform: "ios",
      error: { name: "T", message: "m", stack: "s" },
    });
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Unauthorized" });
    expect(mocks.logCrash).not.toHaveBeenCalled();
  });
});
