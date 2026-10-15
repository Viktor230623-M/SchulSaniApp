import { describe, expect, it, beforeAll } from "vitest";
import request from "../testing/request";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const hier = dirname(fileURLToPath(import.meta.url));
const DB_URL = process.env["INTEGRATION_DATABASE_URL"] ?? "";

// Audit L1: health.ts holte usersTable per require() -- im ESM-Lauf (tsx,
// vitest) gibt es kein require, die Pruefung landete immer im catch und
// meldete 503, obwohl die Datenbank erreichbar war. Nur das CJS-Bundle in
// Produktion lief zufaellig.
describe.skipIf(!DB_URL)("GET /api/healthz", () => {
  let app: import("express").Express;

  beforeAll(async () => {
    process.env["DATABASE_URL"] = DB_URL;
    process.env["JWT_SECRET"] = "test-secret-12345678901234567890123456789012";
    process.env["ALLOWED_ORIGINS"] = "https://sani.test.local";
    process.env["APP_NAME"] = "SchulSaniTest";
    process.env["AUTH_PROVIDERS_PATH"] = resolve(hier, "fixtures/auth-providers.oidc-only.json");
    app = (await import("../app")).default;
  });

  it("meldet ok, wenn die Datenbank erreichbar ist", async () => {
    const res = await request(app).get("/api/healthz");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });
});
