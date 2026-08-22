import { describe, it, expect, vi, beforeEach } from "vitest";

// Kein echtes Mailsystem nötig: der Monitor soll nur bei DB-Fehler eine Mail
// auslösen und nie selbst werfen (Stabilität des Schedulers).
const mocks = vi.hoisted(() => ({
  sendMail: vi.fn<(input: { to: string; subject: string }) => Promise<void>>(async () => {}),
  log: vi.fn(),
}));

vi.mock("../services/mailer", () => ({ sendMail: mocks.sendMail }));
vi.mock("../lib/logger", () => ({ log: mocks.log }));

import { runHealthMonitor } from "./healthMonitor";

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.ALERT_EMAIL;
});

describe("runHealthMonitor", () => {
  it("sendet eine Alert-Mail, wenn die DB-Abfrage fehlschlaegt", async () => {
    process.env.ALERT_EMAIL = "ops@schulsaniapp.com";
    const checkDb = vi.fn(async () => {
      throw new Error("connection refused");
    });
    await runHealthMonitor(checkDb);
    expect(mocks.sendMail).toHaveBeenCalledTimes(1);
    const arg = mocks.sendMail.mock.calls[0]?.[0] as { to: string; subject: string };
    expect(arg.to).toBe("ops@schulsaniapp.com");
    expect(arg.subject).toContain("SchulSaniApp");
  });

  it("sendet KEINE Mail, wenn die DB erreichbar ist", async () => {
    process.env.ALERT_EMAIL = "ops@schulsaniapp.com";
    const checkDb = vi.fn(async () => true);
    await runHealthMonitor(checkDb);
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });

  it("wirft nie selbst — Fehler im Monitor duerfen den Scheduler nicht killen", async () => {
    process.env.ALERT_EMAIL = "ops@schulsaniapp.com";
    const checkDb = vi.fn(async () => {
      throw new Error("boom");
    });
    await expect(runHealthMonitor(checkDb)).resolves.toBeUndefined();
  });

  it("ist ohne ALERT_EMAIL stumm (kein Crash, keine Mail)", async () => {
    const checkDb = vi.fn(async () => {
      throw new Error("db down");
    });
    await expect(runHealthMonitor(checkDb)).resolves.toBeUndefined();
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });
});
