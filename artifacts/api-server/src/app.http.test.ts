import { describe, expect, it, vi, beforeAll } from "vitest";
import request from "./testing/request";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const hier = dirname(fileURLToPath(import.meta.url));

// Der komplette Router-Baum (routes/index.ts) haengt beim Import von "../app"
// mit im Graph, auch wenn ein einzelner Testfall nur eine Route anspricht --
// ohne diese Platzhalter wuerde schon der Modulimport an fehlenden benannten
// Exporten scheitern. Gleiche Auswahl wie in users.approve.test.ts.
vi.mock("@workspace/db", async () => {
  function selectChain(): any {
    const chain: any = {
      from: () => chain,
      where: () => chain,
      limit: () => Promise.resolve([]),
    };
    return chain;
  }

  function createMockTable(name: string) {
    return { [Symbol.toStringTag]: name } as any;
  }

  return {
    db: {
      select: () => selectChain(),
      insert: () => ({ values: () => ({ onConflictDoUpdate: () => Promise.resolve() }) }),
      update: () => ({ set: () => ({ where: () => ({ returning: () => Promise.resolve([]) }) }) }),
      delete: () => ({ where: () => Promise.resolve() }),
    },
    pool: { query: () => Promise.resolve({ rows: [] }) },
    usersTable: createMockTable("users"),
    userIdentitiesTable: createMockTable("user_identities"),
    identityChangeLogTable: createMockTable("identity_change_log"),
    newsTable: createMockTable("news"),
    loaTable: createMockTable("loa"),
    missionsTable: createMockTable("missions"),
    missionActivityLogTable: createMockTable("mission_activity_log"),
    missionDismissalsTable: createMockTable("mission_dismissals"),
    incidentReportsTable: createMockTable("incident_reports"),
    reportAccessLogTable: createMockTable("report_access_log"),
    notificationsTable: createMockTable("notifications"),
    deviceTokensTable: createMockTable("device_tokens"),
    statusTable: createMockTable("status"),
    dutyTable: createMockTable("duty"),
    rolesTable: createMockTable("roles"),
    rolePermissionsTable: createMockTable("role_permissions"),
    sessionsTable: createMockTable("sessions"),
    roleChangeLogTable: createMockTable("role_change_log"),
  };
});

// Der providers-Endpunkt liest die Anmeldewege beim Start. Damit der Test
// deterministisch bleibt, zeigt AUTH_PROVIDERS_PATH auf die Test-Fixture statt
// auf die echte Instanzkonfiguration (dort sind inzwischen weitere Anmeldewege
// aktiviert).
let app: import("express").Express;
beforeAll(async () => {
  process.env["AUTH_PROVIDERS_PATH"] = resolve(hier, "routes/fixtures/auth-providers.oidc-only.json");
  app = (await import("./app")).default;
});

describe("HTTP-Grundgeruest", () => {
  it("GET /api/healthz meldet error, wenn die Datenbank nicht erreichbar ist", async () => {
    // Die gemockte Datenbank antwortet sonst immer; fuer diesen Fall wirft die
    // Abfrage wie bei einer verweigerten Verbindung. (Frueher landete der
    // Handler nur zufaellig im Fehlerzweig: health.ts rief require() auf, das
    // es im ESM-Lauf nicht gibt. Den Erfolgsfall prueft health.http.test.ts
    // gegen eine echte Datenbank.)
    const { db } = await import("@workspace/db");
    vi.spyOn(db, "select").mockImplementationOnce(() => {
      throw new Error("connect ECONNREFUSED");
    });
    const res = await request(app).get("/api/healthz");

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: "error" });
  });

  it("GET /api/auth/providers listet nur den aktivierten Anmeldeweg, ohne Geheimnisse", async () => {
    const res = await request(app).get("/api/auth/providers");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      providers: [{ key: "oidc-beispiel", displayName: "Schul-Login (OIDC)", type: "oidc-redirect" }],
      joinCodeRequired: false,
    });
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBe("DENY");
    expect(res.headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(res.headers["strict-transport-security"]).toContain("includeSubDomains");
    expect(res.headers["cross-origin-opener-policy"]).toBe("same-origin");
    expect(res.headers["cross-origin-resource-policy"]).toBe("same-origin");
  });

  it("verweigert eine geschuetzte Route ohne Token", async () => {
    const res = await request(app).get("/api/users");

    expect(res.status).toBe(401);
  });

  it("lehnt fehlerhaftes JSON im Body ab, ueber den Fehlerhandler aus app.ts", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send("{das ist kein json");

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Invalid JSON in request body" });
  });
});
