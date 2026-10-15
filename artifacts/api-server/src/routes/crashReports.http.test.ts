import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "../testing/request";
import express from "express";

const mocks = vi.hoisted(() => ({
  logCrash: vi.fn<(input: Record<string, unknown>) => Promise<void>>(async () => {}),
  requireAuth: vi.fn((_req: unknown, _res: unknown, next: () => void) => next()),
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
      .send({
        appVersion: "2.1.0",
        platform: "ios",
        error: { name: "TypeError", message: "x is not a function", stack: "at App.tsx:12" },
        count: 1,
      });
    expect(res.status).toBe(202);
    expect(mocks.logCrash).toHaveBeenCalledTimes(1);
  });

  it("speichert potenziell personenbezogene Felder NICHT (Whitelist-Verwerfen)", async () => {
    // Design: Whitelist statt Blacklist — unbekannte Felder (PII-Versuch)
    // werden verworfen, der Report wird trotzdem angenommen. Das verhindert,
    // dass eine neuere App bei Deploy-Reihenfolge alle Reports verliert, und
    // stellt sicher, dass PII nie in die DB gelangt.
    const app = buildApp();
    const res = await request(app)
      .post("/api/crash")
      .send({
        appVersion: "2.1.0",
        platform: "ios",
        error: { name: "TypeError", message: "x", stack: "at App.tsx:12" },
        email: "max@example.com",
        patientName: "Erika Musterfrau",
      });
    expect(res.status).toBe(202);
    expect(mocks.logCrash).toHaveBeenCalledTimes(1);
    const logged = mocks.logCrash.mock.calls[0]?.[0] as unknown as Record<string, unknown>;
    expect(Object.keys(logged)).not.toContain("email");
    expect(Object.keys(logged)).not.toContain("patientName");
    // Auch im error-Objekt darf kein PII-Schluessel landen
    const err = logged.error as Record<string, unknown>;
    expect(Object.keys(err)).toEqual(["name", "message", "stack"]);
  });

  it("validiert Pflichtfelder (appVersion, platform, error)", async () => {
    const app = buildApp();
    const res = await request(app).post("/api/crash").send({ count: 1 });
    expect(res.status).toBe(400);
    expect(mocks.logCrash).not.toHaveBeenCalled();
  });

  it("verlangt Authentifizierung (requireAuth als Middleware)", async () => {
    const app = buildApp();
    const res = await request(app).post("/api/crash").send({
      appVersion: "2.1.0",
      platform: "ios",
      error: { name: "T", message: "m", stack: "s" },
    });
    expect(res.status).toBe(202);
    expect(mocks.requireAuth).toHaveBeenCalled();
  });
});
