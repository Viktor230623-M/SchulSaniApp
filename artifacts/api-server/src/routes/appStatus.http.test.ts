import { describe, it, expect, vi, afterEach } from "vitest";
import request from "../testing/request";
import express from "express";

// M7 — Force-Update/Kill-Switch: Die Route muss die minimale App-Version und
// den Kill-Switch-Status liefern, gesteuert ueber Env-Variablen (kein Deploy
// noetig, um eine fehlerhafte Version zu stoppen). Oeffentlich — die App muss
// den Status auch vor dem Login pruefen koennen.

vi.mock("../middlewares/auth", () => ({}));

import appStatusRouter from "./appStatus";

const ORIG = { ...process.env };

afterEach(() => {
  process.env = { ...ORIG };
});

function buildApp(): express.Express {
  const app = express();
  app.use(express.json());
  app.use("/api/app/status", appStatusRouter);
  return app;
}

describe("GET /api/app/status", () => {
  it("liefert Defaults, wenn keine Env gesetzt ist", async () => {
    delete process.env.APP_MIN_VERSION_IOS;
    delete process.env.APP_MIN_VERSION_ANDROID;
    delete process.env.APP_KILL_SWITCH;
    const res = await request(buildApp()).get("/api/app/status");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      minVersion: { ios: "0.0.0", android: "0.0.0" },
      killSwitch: false,
      maintenance: false,
    });
  });

  it("liest minVersion und killSwitch aus der Umgebung", async () => {
    process.env.APP_MIN_VERSION_IOS = "2.2.0";
    process.env.APP_MIN_VERSION_ANDROID = "2.1.5";
    process.env.APP_KILL_SWITCH = "1";
    const res = await request(buildApp()).get("/api/app/status");
    expect(res.status).toBe(200);
    expect(res.body.minVersion).toEqual({ ios: "2.2.0", android: "2.1.5" });
    expect(res.body.killSwitch).toBe(true);
    expect(typeof res.body.checkedAt).toBe("string");
  });

  it("hat einen Wartungsmodus-Hinweis optional", async () => {
    process.env.APP_MAINTENANCE = "1";
    const res = await request(buildApp()).get("/api/app/status");
    expect(res.status).toBe(200);
    expect(res.body.maintenance).toBe(true);
  });

  it("antwortet ohne Auth (public) mit 200", async () => {
    const res = await request(buildApp()).get("/api/app/status");
    expect(res.status).toBe(200);
    expect(res.body).not.toHaveProperty("error");
  });
});
