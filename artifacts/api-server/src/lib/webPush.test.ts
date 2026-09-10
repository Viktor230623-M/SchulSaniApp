import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import https from "node:https";

// Kein echter Versand und keine echte Namensauflaesung: beide Randstellen sind
// gemockt, damit die Pruefungen deterministisch und ohne Netz laufen.
const mocks = vi.hoisted(() => ({
  sendNotification: vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => ({ statusCode: 201 })),
  setVapidDetails: vi.fn(),
  lookup: vi.fn<(...args: unknown[]) => Promise<{ address: string; family: number }[]>>(async () => [
    { address: "142.250.185.10", family: 4 },
  ]),
}));

vi.mock("web-push", () => ({
  default: {
    sendNotification: mocks.sendNotification,
    setVapidDetails: mocks.setVapidDetails,
  },
}));

vi.mock("node:dns/promises", () => ({
  lookup: mocks.lookup,
}));

import {
  PushEndpointError,
  PUSH_REQUEST_TIMEOUT_MS,
  allowedPushEndpointHosts,
  assertSafePushEndpoint,
  guardedPushLookup,
  pushHttpsAgent,
  sendWebPush,
  webSubscriptionProblem,
} from "./webPush";

const PAYLOAD = { title: "Neue Meldung", body: "", url: "/login", notificationId: "n-1" };

function subscription(endpoint: string): string {
  return JSON.stringify({
    endpoint,
    expirationTime: null,
    keys: { p256dh: "BJxc-p256dh-testwert", auth: "auth-testwert" },
  });
}

function lookupOnce(hostname: string, options: { all?: boolean; family?: number }) {
  return new Promise<{ err: unknown; address: unknown; family: unknown }>((resolve) => {
    guardedPushLookup(hostname, options, (err, address, family) => {
      resolve({ err, address, family });
    });
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env["PUSH_ENDPOINT_HOSTS"];
  process.env["VAPID_PUBLIC_KEY"] = "test-public";
  process.env["VAPID_PRIVATE_KEY"] = "test-private";
  process.env["VAPID_SUBJECT"] = "mailto:test@test.local";
  mocks.lookup.mockResolvedValue([{ address: "142.250.185.10", family: 4 }]);
});

afterEach(() => {
  delete process.env["PUSH_ENDPOINT_HOSTS"];
});

describe("allowedPushEndpointHosts", () => {
  it("liefert genau die drei Standard-Hosts", () => {
    expect(allowedPushEndpointHosts()).toEqual([
      "fcm.googleapis.com",
      "aut.push.apple.com",
      "updates.push.services.mozilla.com",
    ]);
  });

  it("nimmt die Liste aus PUSH_ENDPOINT_HOSTS und normalisiert sie", () => {
    process.env["PUSH_ENDPOINT_HOSTS"] = " Internal.Local , fcm.googleapis.com. ,, ";
    expect(allowedPushEndpointHosts()).toEqual(["internal.local", "fcm.googleapis.com"]);
  });
});

describe("assertSafePushEndpoint", () => {
  it("weist eine Loopback-Adresse ab, ohne DNS zu befragen", async () => {
    for (const endpoint of ["https://127.0.0.1:9443/x", "https://127.0.0.1/x", "https://[::1]/x"]) {
      await expect(assertSafePushEndpoint(endpoint)).rejects.toBeInstanceOf(PushEndpointError);
    }
    expect(mocks.lookup).not.toHaveBeenCalled();
  });

  it("weist eine erlaubt gesetzte Loopback-Adresse auch dann ab, wenn sie in der Allowlist steht", async () => {
    // Fehlkonfiguration darf die Bereichspruefung nicht aushebeln.
    process.env["PUSH_ENDPOINT_HOSTS"] = "127.0.0.1,[::1]";
    await expect(assertSafePushEndpoint("https://127.0.0.1/x")).rejects.toBeInstanceOf(PushEndpointError);
    await expect(assertSafePushEndpoint("https://[::1]/x")).rejects.toBeInstanceOf(PushEndpointError);
    expect(mocks.lookup).not.toHaveBeenCalled();
  });

  it("weist http ab", async () => {
    await expect(assertSafePushEndpoint("http://fcm.googleapis.com/fcm/send/abc")).rejects.toBeInstanceOf(
      PushEndpointError,
    );
  });

  it("weist Zugangsdaten in der URL ab", async () => {
    await expect(
      assertSafePushEndpoint("https://opfer:geheim@fcm.googleapis.com/fcm/send/abc"),
    ).rejects.toBeInstanceOf(PushEndpointError);
  });

  it("weist einen abweichenden Port ab", async () => {
    await expect(assertSafePushEndpoint("https://fcm.googleapis.com:8443/fcm/send/abc")).rejects.toBeInstanceOf(
      PushEndpointError,
    );
  });

  it("weist Host-Suffix-Tricks ab", async () => {
    for (const endpoint of [
      "https://fcm.googleapis.com.angreifer.test/x",
      "https://boesefcm.googleapis.com/x",
      "https://angreifer.test/fcm.googleapis.com/x",
    ]) {
      await expect(assertSafePushEndpoint(endpoint)).rejects.toBeInstanceOf(PushEndpointError);
    }
    expect(mocks.lookup).not.toHaveBeenCalled();
  });

  it("weist eine kaputte URL ab", async () => {
    await expect(assertSafePushEndpoint("kein-url-wert")).rejects.toBeInstanceOf(PushEndpointError);
  });

  it("akzeptiert Grossschreibung und den abschliessenden Punkt im Host", async () => {
    await expect(assertSafePushEndpoint("https://FCM.googleapis.com./fcm/send/abc")).resolves.toBeUndefined();
  });

  it("weist einen erlaubten Host ab, der auf eine private Adresse zeigt", async () => {
    process.env["PUSH_ENDPOINT_HOSTS"] = "internal.local";
    mocks.lookup.mockResolvedValue([{ address: "10.1.2.3", family: 4 }]);
    await expect(assertSafePushEndpoint("https://internal.local/x")).rejects.toBeInstanceOf(PushEndpointError);
  });

  it("weist ab, wenn nur eine von mehreren Antworten nicht global ist", async () => {
    mocks.lookup.mockResolvedValue([
      { address: "142.250.185.10", family: 4 },
      { address: "169.254.169.254", family: 4 },
    ]);
    await expect(assertSafePushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).rejects.toBeInstanceOf(
      PushEndpointError,
    );
  });

  it("weist die ganze Bandbreite nicht globaler Adressen ab", async () => {
    for (const address of [
      "127.0.0.1",
      "10.0.0.7",
      "172.16.5.4",
      "192.168.178.20",
      "169.254.169.254",
      "0.0.0.0",
      "224.0.0.1",
      "100.64.0.1",
      "192.0.2.5",
      "255.255.255.255",
      "::1",
      "::",
      "fe80::1",
      "fc00::1",
      "fd12::1",
      "ff02::1",
      "::ffff:10.0.0.7",
    ]) {
      mocks.lookup.mockResolvedValue([{ address, family: address.includes(":") ? 6 : 4 }]);
      await expect(assertSafePushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).rejects.toBeInstanceOf(
        PushEndpointError,
      );
    }
  });

  it("laesst globale Adressen durch", async () => {
    for (const [address, family] of [
      ["142.250.185.10", 4],
      ["2606:4700::1111", 6],
      ["::ffff:8.8.8.8", 6],
    ] as [string, number][]) {
      mocks.lookup.mockResolvedValue([{ address, family }]);
      await expect(assertSafePushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).resolves.toBeUndefined();
    }
  });

  it("weist ab, wenn DNS keine Adresse liefert", async () => {
    mocks.lookup.mockResolvedValue([]);
    await expect(assertSafePushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).rejects.toBeInstanceOf(
      PushEndpointError,
    );
  });

  it("weist ab, wenn DNS scheitert", async () => {
    mocks.lookup.mockRejectedValue(new Error("ENOTFOUND"));
    await expect(assertSafePushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).rejects.toBeInstanceOf(
      PushEndpointError,
    );
  });

  it("faellt nach fuenf Sekunden ohne DNS-Antwort geschlossen aus", async () => {
    vi.useFakeTimers();
    try {
      mocks.lookup.mockImplementation(() => new Promise(() => {}));
      const pending = assertSafePushEndpoint("https://fcm.googleapis.com/fcm/send/abc");
      const erwartung = expect(pending).rejects.toBeInstanceOf(PushEndpointError);
      await vi.advanceTimersByTimeAsync(PUSH_REQUEST_TIMEOUT_MS);
      await erwartung;
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("guardedPushLookup", () => {
  it("weist einen nicht zugelassenen Host ab, selbst wenn dessen DNS eine oeffentliche Adresse liefert", async () => {
    mocks.lookup.mockResolvedValue([{ address: "142.250.185.10", family: 4 }]);
    const { err, address } = await lookupOnce("angreifer.test", { all: true });
    expect(err).toBeInstanceOf(PushEndpointError);
    expect(address).toEqual([]);
    expect(mocks.lookup).not.toHaveBeenCalled();
  });

  it("weist eine private Adresse ab, die erst beim Verbinden auftaucht", async () => {
    mocks.lookup.mockResolvedValue([{ address: "10.0.0.5", family: 4 }]);
    const { err, address } = await lookupOnce("fcm.googleapis.com", { all: true });
    expect(err).toBeInstanceOf(PushEndpointError);
    expect(address).toEqual([]);
  });

  it("gibt globale Adressen als Liste zurueck, wenn all gesetzt ist", async () => {
    mocks.lookup.mockResolvedValue([{ address: "142.250.185.10", family: 4 }]);
    const { err, address } = await lookupOnce("fcm.googleapis.com", { all: true });
    expect(err).toBeNull();
    expect(address).toEqual([{ address: "142.250.185.10", family: 4 }]);
  });

  it("gibt eine einzelne Adresse zurueck, wenn all nicht gesetzt ist", async () => {
    mocks.lookup.mockResolvedValue([{ address: "142.250.185.10", family: 4 }]);
    const { err, address, family } = await lookupOnce("fcm.googleapis.com", {});
    expect(err).toBeNull();
    expect(address).toBe("142.250.185.10");
    expect(family).toBe(4);
  });

  it("beachtet die angeforderte Adressfamilie", async () => {
    mocks.lookup.mockResolvedValue([
      { address: "142.250.185.10", family: 4 },
      { address: "2606:4700::1111", family: 6 },
    ]);
    const { err, address } = await lookupOnce("fcm.googleapis.com", { family: 6 });
    expect(err).toBeNull();
    expect(address).toBe("2606:4700::1111");
  });
});

describe("webSubscriptionProblem", () => {
  it("nimmt eine gueltige Subscription an", () => {
    expect(webSubscriptionProblem(subscription("https://fcm.googleapis.com/fcm/send/abc"))).toBeNull();
  });

  it("weist kaputtes JSON ab", () => {
    expect(webSubscriptionProblem("{kein json")).toBeTruthy();
  });

  it("weist eine Subscription ohne Schluessel ab", () => {
    expect(webSubscriptionProblem(JSON.stringify({ endpoint: "https://fcm.googleapis.com/x" }))).toBeTruthy();
  });

  it("weist http und fremde Hosts ab", () => {
    expect(webSubscriptionProblem(subscription("http://fcm.googleapis.com/x"))).toBeTruthy();
    expect(webSubscriptionProblem(subscription("https://angreifer.test/x"))).toBeTruthy();
    expect(webSubscriptionProblem(subscription("https://127.0.0.1:9443/x"))).toBeTruthy();
  });

  it("prueft ohne DNS, damit das Speichern keine Namensauflaesung braucht", () => {
    expect(webSubscriptionProblem(subscription("https://fcm.googleapis.com/fcm/send/abc"))).toBeNull();
    expect(mocks.lookup).not.toHaveBeenCalled();
  });
});

describe("sendWebPush", () => {
  it("ruft den Adapter bei einer Loopback-Adresse nicht auf", async () => {
    const result = await sendWebPush(subscription("https://127.0.0.1:9443/x"), PAYLOAD);
    expect(result).toBe("error");
    expect(mocks.sendNotification).not.toHaveBeenCalled();
  });

  it("ruft den Adapter nicht auf, wenn ein erlaubter Host auf 10.x zeigt", async () => {
    process.env["PUSH_ENDPOINT_HOSTS"] = "internal.local";
    mocks.lookup.mockResolvedValue([{ address: "10.1.2.3", family: 4 }]);
    const result = await sendWebPush(subscription("https://internal.local/x"), PAYLOAD);
    expect(result).toBe("error");
    expect(mocks.sendNotification).not.toHaveBeenCalled();
  });

  it("ruft den Adapter bei kaputtem JSON nicht auf", async () => {
    const result = await sendWebPush("{kein json", PAYLOAD);
    expect(result).toBe("error");
    expect(mocks.sendNotification).not.toHaveBeenCalled();
  });

  it("reicht einen gueltigen Endpunkt mit Zeitlimit und geschuetztem Agent durch", async () => {
    mocks.lookup.mockResolvedValue([{ address: "142.250.185.10", family: 4 }]);
    const result = await sendWebPush(subscription("https://fcm.googleapis.com/fcm/send/abc"), PAYLOAD);
    expect(result).toBe("ok");
    expect(mocks.sendNotification).toHaveBeenCalledTimes(1);

    const args = mocks.sendNotification.mock.calls[0]!;
    const options = args[2] as { urgency?: string; timeout?: number; agent?: unknown };
    expect(options.timeout).toBe(5000);
    expect(options.urgency).toBe("high");
    expect(options.agent).toBeInstanceOf(https.Agent);
    expect(options.agent).toBe(pushHttpsAgent());
    const agentOptions = (options.agent as { options: { lookup?: unknown } }).options;
    expect(agentOptions.lookup).toBe(guardedPushLookup);
  });

  it("meldet gone bei 404/410 vom Endpunkt", async () => {
    mocks.sendNotification.mockRejectedValueOnce(Object.assign(new Error("gone"), { statusCode: 410 }));
    const result = await sendWebPush(subscription("https://fcm.googleapis.com/fcm/send/abc"), PAYLOAD);
    expect(result).toBe("gone");
  });

  it("schreibt weder Subscription-JSON noch Endpunkt-Details ins Protokoll", async () => {
    const fehler = vi.spyOn(console, "error").mockImplementation(() => {});
    const ausgabe = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await sendWebPush(subscription("https://angreifer.test/fcm/send/GEHEIM-ENDPUNKT?token=abc"), PAYLOAD);
      const zeilen = [...fehler.mock.calls, ...ausgabe.mock.calls].map((call) => call.map(String).join(" ")).join("\n");
      expect(zeilen).not.toContain("GEHEIM-ENDPUNKT");
      expect(zeilen).not.toContain("angreifer.test");
      expect(zeilen).not.toContain("auth-testwert");
      expect(zeilen).not.toContain("p256dh");
    } finally {
      fehler.mockRestore();
      ausgabe.mockRestore();
    }
  });
});
