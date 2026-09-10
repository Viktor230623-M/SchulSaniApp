import https from "node:https";
import type { LookupAddress } from "node:dns";
import type { LookupFunction } from "node:net";
import { lookup as dnsLookup } from "node:dns/promises";
import type { IPv4, IPv6 } from "ipaddr.js";
import ipaddr from "ipaddr.js";
import webpush from "web-push";
import { z } from "@workspace/api-zod";

/**
 * Versand von Web-Push-Nachrichten.
 *
 * Anders als bei Expo gibt es keinen zentralen Dienst: Jede Subscription nennt
 * ihren eigenen Endpunkt beim Browserhersteller. Die VAPID-Schluessel weisen den
 * Absender aus, damit der Endpunkt die Nachricht annimmt.
 *
 * Der Endpunkt ist damit eine vom Client gelieferte URL, die der Server selbst
 * aufruft — also ein SSRF-Ziel. Deshalb gilt hier eine doppelte Sperre:
 *
 *  1. Vorpruefung (assertSafePushEndpoint): nur https, nur ein Host aus der
 *     Allowlist, keine Zugangsdaten, kein abweichender Port, und jede per DNS
 *     aufgeloeste Adresse muss global routbar sein.
 *  2. Verbindungspruefung (guardedPushLookup als lookup des https.Agent): die
 *     Adresse, mit der tatsaechlich verbunden wird, wird erneut geprueft. Ohne
 *     diesen zweiten Schritt liesse sich die Vorpruefung per DNS-Rebinding
 *     ueberholen (zuerst eine oeffentliche, beim Verbinden eine interne Adresse).
 */

export interface WebPushPayload {
  title: string;
  body: string;
  url: string;
  notificationId: string;
}

/** Zeitlimit fuer Namensauflaesung und Socket des Push-Versands. */
export const PUSH_REQUEST_TIMEOUT_MS = 5000;

/** Die Push-Dienste von Chrome/Edge, Safari und Firefox. */
const DEFAULT_PUSH_ENDPOINT_HOSTS = [
  "fcm.googleapis.com",
  "aut.push.apple.com",
  "updates.push.services.mozilla.com",
];

/**
 * Ein abgelehnter Endpunkt. Die Meldung nennt nur den Grund, niemals den
 * Endpunkt selbst: sie landet sowohl im Protokoll als auch in der 400-Antwort.
 */
export class PushEndpointError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PushEndpointError";
  }
}

export const webPushSubscriptionSchema = z.object({
  endpoint: z.string().min(1).max(2048),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({
    p256dh: z.string().min(1).max(256),
    auth: z.string().min(1).max(256),
  }),
});

export type WebPushSubscription = z.infer<typeof webPushSubscriptionSchema>;

/** Kleinschreibung, keine Klammern um IPv6, kein abschliessender Wurzelpunkt. */
function normalizeHost(host: string): string {
  let normalized = host.trim().toLowerCase();
  if (normalized.startsWith("[") && normalized.endsWith("]")) {
    normalized = normalized.slice(1, -1);
  }
  if (normalized.endsWith(".")) {
    normalized = normalized.slice(0, -1);
  }
  return normalized;
}

/** Erlaubte Endpunkt-Hosts, konfigurierbar ueber PUSH_ENDPOINT_HOSTS. */
export function allowedPushEndpointHosts(): string[] {
  const raw = process.env["PUSH_ENDPOINT_HOSTS"];
  if (!raw) return [...DEFAULT_PUSH_ENDPOINT_HOSTS];
  const hosts = raw
    .split(",")
    .map((host) => normalizeHost(host))
    .filter((host) => host.length > 0);
  return hosts.length > 0 ? hosts : [...DEFAULT_PUSH_ENDPOINT_HOSTS];
}

/**
 * Statische Pruefung ohne Namensauflaesung: Schema, Zugangsdaten, Port und
 * exakter Host. Exakt heisst exakt — `fcm.googleapis.com.angreifer.test` ist
 * ein fremder Host, kein Unterpfad des erlaubten.
 */
export function assertAllowedPushEndpoint(endpoint: string): URL {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new PushEndpointError("Endpunkt ist keine gueltige URL");
  }
  if (url.protocol !== "https:") {
    throw new PushEndpointError("Endpunkt muss https verwenden");
  }
  if (url.username !== "" || url.password !== "") {
    throw new PushEndpointError("Endpunkt darf keine Zugangsdaten enthalten");
  }
  if (url.port !== "" && url.port !== "443") {
    throw new PushEndpointError("Endpunkt darf keinen abweichenden Port verwenden");
  }
  const host = normalizeHost(url.hostname);
  if (!allowedPushEndpointHosts().includes(host)) {
    throw new PushEndpointError("Endpunkt-Host ist nicht zugelassen");
  }
  return url;
}

/** Liest eine gespeicherte Subscription und prueft sie statisch. */
export function parseWebPushSubscription(raw: string): WebPushSubscription {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new PushEndpointError("Web-Subscription ist kein gueltiges JSON");
  }
  const parsed = webPushSubscriptionSchema.safeParse(json);
  if (!parsed.success) {
    throw new PushEndpointError("Web-Subscription hat kein gueltiges Format");
  }
  assertAllowedPushEndpoint(parsed.data.endpoint);
  return parsed.data;
}

/**
 * Grund, warum eine Subscription nicht gespeichert werden darf, oder null.
 * Bewusst ohne DNS: das Speichern soll keine Namensauflaesung brauchen, und
 * eine Aufloesung zur Speicherzeit sagt ueber die Versandzeit nichts aus.
 */
export function webSubscriptionProblem(raw: string): string | null {
  try {
    parseWebPushSubscription(raw);
    return null;
  } catch (err) {
    return err instanceof PushEndpointError ? err.message : "Web-Subscription ist ungueltig";
  }
}

/** Wie webSubscriptionProblem, nur als Wurf — fuer Aufrufer ohne Zod-Schema. */
export function assertStorableWebSubscription(raw: string): void {
  parseWebPushSubscription(raw);
}

/**
 * Nur global routbare Unicast-Adressen sind erlaubt. ipaddr.js liefert fuer
 * alles andere einen eigenen Bereichsnamen: loopback, private, linkLocal,
 * uniqueLocal, unspecified, multicast, reserved, broadcast, carrierGradeNat.
 * IPv4-in-IPv6 wird ausgepackt, damit ::ffff:10.0.0.1 nicht durchrutscht.
 */
function assertGlobalUnicast(address: string): void {
  let parsed: IPv4 | IPv6;
  try {
    parsed = ipaddr.parse(address);
  } catch {
    throw new PushEndpointError("Aufgeloeste Adresse ist unlesbar");
  }
  const effective = parsed instanceof ipaddr.IPv6 && parsed.isIPv4MappedAddress() ? parsed.toIPv4Address() : parsed;
  if (effective.range() !== "unicast") {
    throw new PushEndpointError("Endpunkt zeigt auf eine nicht oeffentliche Adresse");
  }
}

/** Bricht die Namensauflaesung nach PUSH_REQUEST_TIMEOUT_MS geschlossen ab. */
async function withDnsDeadline<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new PushEndpointError("Namensauflaesung des Endpunkts ueberschritt das Zeitlimit")),
      PUSH_REQUEST_TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([work, deadline]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * Alle Adressen des Hosts. Sobald eine einzige Antwort nicht global routbar
 * ist, faellt der ganze Host durch — ein Angreifer soll nicht darauf setzen
 * koennen, dass sein interner Eintrag als zweite Antwort mitkommt.
 */
async function resolveGlobalAddresses(hostname: string): Promise<LookupAddress[]> {
  if (ipaddr.isValid(hostname)) {
    assertGlobalUnicast(hostname);
    return [{ address: hostname, family: hostname.includes(":") ? 6 : 4 }];
  }

  let answers: LookupAddress[];
  try {
    answers = await withDnsDeadline(dnsLookup(hostname, { all: true, verbatim: true }));
  } catch (err) {
    if (err instanceof PushEndpointError) throw err;
    throw new PushEndpointError("Endpunkt-Host ist nicht aufloesbar");
  }
  if (answers.length === 0) {
    throw new PushEndpointError("Endpunkt-Host liefert keine Adresse");
  }
  for (const answer of answers) {
    assertGlobalUnicast(answer.address);
  }
  return answers;
}

/** Vorpruefung: statische Regeln plus Namensauflaesung. */
export async function assertSafePushEndpoint(endpoint: string): Promise<void> {
  const url = assertAllowedPushEndpoint(endpoint);
  await resolveGlobalAddresses(normalizeHost(url.hostname));
}

/**
 * lookup-Funktion des Push-Agents. Sie prueft den Host erneut gegen die
 * Allowlist und die Adresse, mit der wirklich verbunden wird, und liefert
 * genau diese zurueck — der Verbindungsaufbau kann also weder eine andere
 * Adresse (DNS-Rebinding) noch einen anderen, oeffentlichen Host (z. B. ueber
 * eine Weiterleitung) nachschieben. Die Allowlist-Pruefung steht bewusst vor
 * jeder Namensauflaesung: ein nicht zugelassener Host bekommt gar keine
 * DNS-Anfrage.
 *
 * Im Fehlerfall geht eine leere Adressliste mit: node prueft zuerst den
 * Fehler, die Liste bleibt also ungelesen, und die Signatur von node bleibt
 * ohne Umtypisierung erfuellt.
 */
export const guardedPushLookup: LookupFunction = (hostname, options, callback) => {
  const host = normalizeHost(hostname);
  if (!allowedPushEndpointHosts().includes(host)) {
    callback(new PushEndpointError("Endpunkt-Host ist nicht zugelassen"), []);
    return;
  }
  void resolveGlobalAddresses(host)
    .then((answers) => {
      const requested = options.family === "IPv4" ? 4 : options.family === "IPv6" ? 6 : options.family;
      const matching =
        requested === 4 || requested === 6 ? answers.filter((answer) => answer.family === requested) : answers;
      const first = matching[0];
      if (!first) {
        callback(new PushEndpointError("Endpunkt-Host liefert keine passende Adresse"), []);
        return;
      }
      if (options.all === true) {
        callback(null, matching);
        return;
      }
      callback(null, first.address, first.family);
    })
    .catch((err: unknown) => {
      callback(err instanceof Error ? err : new PushEndpointError("Endpunkt-Host ist nicht aufloesbar"), []);
    });
};

let agent: https.Agent | undefined;

/** Der Agent des Push-Versands, mit geprueftem lookup und Socket-Zeitlimit. */
export function pushHttpsAgent(): https.Agent {
  if (!agent) {
    agent = new https.Agent({
      keepAlive: true,
      lookup: guardedPushLookup,
      timeout: PUSH_REQUEST_TIMEOUT_MS,
    });
  }
  return agent;
}

let configured = false;

function ensureConfigured(): boolean {
  if (configured) return true;

  const publicKey = process.env["VAPID_PUBLIC_KEY"];
  const privateKey = process.env["VAPID_PRIVATE_KEY"];
  const subject = process.env["VAPID_SUBJECT"];

  if (!publicKey || !privateKey || !subject) {
    console.log("[push] VAPID nicht konfiguriert, Web-Push wird uebersprungen");
    return false;
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  configured = true;
  return true;
}

/** Grund eines Fehlschlags ohne Endpunkt, Subscription oder Schluesselmaterial. */
function reasonOf(err: unknown): string {
  return err instanceof PushEndpointError ? err.message : "unbekannter Fehler";
}

/**
 * Liefert `"gone"`, wenn der Endpunkt die Subscription abgelehnt hat — der
 * Browser hat sie dann verworfen und der Datensatz gehoert geloescht.
 */
export async function sendWebPush(
  subscriptionJson: string,
  payload: WebPushPayload,
): Promise<"ok" | "gone" | "error"> {
  let subscription: WebPushSubscription;
  try {
    subscription = parseWebPushSubscription(subscriptionJson);
    await assertSafePushEndpoint(subscription.endpoint);
  } catch (err) {
    console.error("[push] Web-Push-Endpunkt abgelehnt:", reasonOf(err));
    return "error";
  }

  if (!ensureConfigured()) return "error";

  try {
    // urgency "high" stammt aus RFC 8030 und bittet den Push-Dienst, sofort
    // zuzustellen statt zu buendeln oder auf einen guenstigen Zeitpunkt zu
    // warten. Das durchbricht keinen Fokus/DND — das kann auf iOS nur eine
    // native App mit dem Time-Sensitive-Entitlement.
    await webpush.sendNotification(subscription, JSON.stringify(payload), {
      urgency: "high",
      timeout: PUSH_REQUEST_TIMEOUT_MS,
      agent: pushHttpsAgent(),
    });
    return "ok";
  } catch (err: any) {
    // 404 und 410 bedeuten: diese Subscription existiert nicht mehr.
    if (err?.statusCode === 404 || err?.statusCode === 410) return "gone";
    console.error("[push] Web-Push fehlgeschlagen:", err?.statusCode ?? "Fehler beim Versand");
    return "error";
  }
}
