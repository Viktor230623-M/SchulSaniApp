import { describe, expect, it } from "vitest";
import express from "express";
import request from "../testing/request";
import { csrfProtection } from "./csrf";

// vitest.config.ts setzt ALLOWED_ORIGINS auf genau diese Herkunft.
const EIGENE_HERKUNFT = "https://vitest.beispiel.invalid";

function buildApp() {
  const app = express();
  app.use("/api", csrfProtection);
  app.post("/api/auth/:provider/callback", (_req, res) => { res.status(204).end(); });
  app.post("/api/auth/apple/native/complete", (_req, res) => { res.status(204).end(); });
  app.post("/api/users/me", (_req, res) => { res.status(204).end(); });
  return app;
}

describe("csrfProtection", () => {
  it("laesst Apples form_post-Ruecksprung von appleid.apple.com durch", async () => {
    // Apple sendet mit Referrer-Policy "origin" -- der Browser setzt Origin
    // auf Apples Domain, nie auf die Instanz.
    const res = await request(buildApp())
      .post("/api/auth/apple/callback")
      .set("Origin", "https://appleid.apple.com")
      .type("form")
      .send({ state: "s", code: "c" });
    expect(res.status).toBe(204);
  });

  it("blockt fremde Herkunft auf anderen Schreibrouten weiterhin", async () => {
    const app = buildApp();
    for (const path of ["/api/users/me", "/api/auth/apple/native/complete", "/api/auth/apple/callback/extra"]) {
      const res = await request(app).post(path).set("Origin", "https://appleid.apple.com").send({});
      expect(res.status, path).toBe(403);
    }
  });

  it("laesst die eigene Herkunft und Anfragen ohne Origin durch", async () => {
    const app = buildApp();
    expect((await request(app).post("/api/users/me").set("Origin", EIGENE_HERKUNFT).send({})).status).toBe(204);
    expect((await request(app).post("/api/users/me").send({})).status).toBe(204);
  });
});
