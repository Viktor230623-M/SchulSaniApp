import type { DutyStatus, IncidentReport, LOARequest, Mission, NewsItem, Shift } from "@/models";
import { useAppStore } from "@/store/useAppStore";

import { toBase64 } from "../crypto/encoding";
import { encryptJson, setCryptoSession } from "../crypto/keyManager";
import { loadSodium } from "../crypto/sodium";

import {
  BENACHRICHTIGUNGEN,
  EINSAETZE,
  ICH,
  NEUIGKEITEN,
  PROTOKOLLE,
  ROLLEN,
  SCHICHTEN,
  TEAM,
} from "./daten";

/**
 * Oeffentliche Vorschau ohne Server: ein Ersatz fuer `fetch`, der die eigenen
 * API-Aufrufe abfaengt und aus festen Daten beantwortet. Geschrieben wird nur in
 * diesen Speicher -- ein Neuladen stellt den Ausgangszustand wieder her.
 *
 * Der Ersatz haengt am globalen `fetch` statt am ApiService, weil die
 * Anmeldestrecke roh `fetch` benutzt und der Rest ueber `apiFetch` laeuft.
 */
const stand = {
  einsaetze: EINSAETZE.map((m) => ({ ...m })),
  schichten: SCHICHTEN.map((s) => ({ ...s, members: [...s.members] })),
  protokolle: PROTOKOLLE.map((r) => ({ ...r })),
  news: NEUIGKEITEN.map((n) => ({ ...n })),
  benachrichtigungen: BENACHRICHTIGUNGEN.map((n) => ({ ...n })),
  loa: [] as LOARequest[],
  dienst: { userId: ICH.id, status: "on_duty", updatedAt: new Date().toISOString() } as DutyStatus,
  chatGroups: [] as DemoChatGroup[],
  chatMessages: [] as DemoChatMessage[],
  chatPublicKeys: [] as { userId: string; publicKey: string }[],
};

type DemoChatGroup = {
  id: string; title: string; createdBy: string; createdAt: string; updatedAt: string;
  keyVersion: number; memberCount: number; isMuted: boolean;
  members: { userId: string; userName: string; muted: boolean }[];
  wrappedKeys: { userId: string; wrappedKey: string }[];
};
type DemoChatMessage = {
  id: string; groupId: string; authorId: string; authorName: string; status: "visible" | "removed";
  createdAt: string; contentEncrypted: string; keyVersion: number;
};

let laufendeNummer = 100;
const naechsteId = (prefix: string) => `${prefix}-${++laufendeNummer}`;
const jetzt = () => new Date().toISOString();

const DEMO_TEXTE_EN: Record<string, string> = {
  "Kreislaufprobleme": "Feeling faint",
  "Schülerin fühlt sich schwindelig, Blutdruck niedrig": "Student feels dizzy and has low blood pressure",
  "Flur, 2. Obergeschoss": "Second floor hallway",
  "Kopfverletzung beim Sport": "Head injury during sports",
  "Sturz beim Völkerball, Verdacht auf leichte Gehirnerschütterung": "Fall during dodgeball, possible mild concussion",
  "Sporthalle": "Gym",
  "Bauchschmerzen im Unterricht": "Stomach ache during class",
  "Schüler klagt über starke Bauchschmerzen seit der zweiten Stunde": "Student reports severe stomach pain since second period",
  "Klassenraum 2B": "Classroom 2B",
  "Nasenbluten": "Nosebleed",
  "Nach Zusammenstoß in der Pause, Blutung steht bereits": "After a collision during break, bleeding has stopped",
  "Schulhof": "School yard",
  "Insektenstich mit Schwellung": "Insect sting with swelling",
  "Wespenstich am Unterarm, keine bekannte Allergie": "Wasp sting on forearm, no known allergy",
  "Pausenhof, Bank an der Turnhalle": "Bench by the gym",
  "Sanitätsdienst": "First aid service",
  "Sanitätsraum": "First aid room",
  "Sporttag, Aufsicht Laufbahn": "Sports day, track supervision",
  "Sportplatz": "Sports field",
  "Marie": "Mia",
  "Fischer": "Fisher",
  "Elias": "Eli",
  "Hoffmann": "Hoffman",
  "Sturz beim Völkerball auf den Hinterkopf. Kurz benommen, ansprechbar, keine Erinnerungslücke.": "Fell backwards during dodgeball. Briefly dazed, responsive, no memory loss.",
  "Hinterkopf": "Back of head",
  "Kühlung, Ruhelagerung, Beobachtung": "Cooling, rest, observation",
  "Zusammenstoß beim Fangenspielen, Blutung nach wenigen Minuten gestillt.": "Collision during tag. Bleeding stopped after a few minutes.",
  "Kopf nach vorn, Nasenflügel komprimiert, Kühlung im Nacken": "Head tilted forward, nostrils compressed, cooling at the neck",
  "Auffrischung Herz-Lungen-Wiederbelebung": "CPR refresher",
  "Nächsten Donnerstag, 14 Uhr, Sanitätsraum": "Next Thursday, 2 pm, first aid room",
  "Wir gehen die Reanimation und den Umgang mit dem AED noch einmal durch. Dauer etwa 90 Minuten, Teilnahme zählt als Dienststunde.": "We will review CPR and how to use the AED. About 90 minutes. Attendance counts as a duty hour.",
  "Neue Sanitätstaschen sind da": "New first aid bags have arrived",
  "Zwei Taschen komplett neu bestückt": "Two bags have been fully restocked",
  "Die alten Taschen sind ausgemustert. Wer eine Tasche mitnimmt, trägt sie bitte wie gewohnt in die Liste ein.": "The old bags have been retired. Please sign out a bag as usual when taking one.",
  "Neuer Einsatz": "New incident",
  "Kreislaufprobleme, Flur 2. Obergeschoss": "Feeling faint, second floor hallway",
};

function lokalisiereDemoDaten<T>(wert: T): T {
  if (useAppStore.getState().language !== "en") return wert;
  if (typeof wert === "string") return (DEMO_TEXTE_EN[wert] ?? wert) as T;
  if (Array.isArray(wert)) return wert.map((eintrag) => lokalisiereDemoDaten(eintrag)) as T;
  if (wert && typeof wert === "object") {
    return Object.fromEntries(
      Object.entries(wert).map(([schluessel, inhalt]) => [schluessel, lokalisiereDemoDaten(inhalt)]),
    ) as T;
  }
  return wert;
}

// Demo-Kryptografie: Damit auch neue Protokolle erstellt und eingereicht werden
// koennen, bekommt die Vorschau eine echte Sitzung (Schluesselpaar + DEK). Der
// Schluessel existiert nur im Speicher dieser Seite und wird nie persistiert.
let demoDekWrap: string | null = null;

async function demoCryptoBereitstellen(): Promise<void> {
  try {
    const s = await loadSodium();
    const kp = s.crypto_box_keypair();
    const dek = s.randombytes_buf(32);
    demoDekWrap = toBase64(s.crypto_box_seal(dek, kp.publicKey));
    setCryptoSession({
      kek: s.randombytes_buf(32),
      keypair: kp,
      saltEnc: "demo",
    });

    const publicKeys = new Map<string, string>([[ICH.id, toBase64(kp.publicKey)]]);
    const teamKeypairs = new Map([[ICH.id, kp]]);
    for (const member of TEAM) {
      if (member.id === ICH.id) continue;
      const memberKeypair = s.crypto_box_keypair();
      teamKeypairs.set(member.id, memberKeypair);
      publicKeys.set(member.id, toBase64(memberKeypair.publicKey));
    }
    stand.chatPublicKeys = [...publicKeys].map(([userId, publicKey]) => ({ userId, publicKey }));
    const chatKey = s.randombytes_buf(32);
    const seededMemberIds = new Set(TEAM.slice(0, 3).map((member) => member.id));
    const wrappedKeys = [...teamKeypairs].filter(([userId]) => seededMemberIds.has(userId)).map(([userId, memberKeypair]) => ({
      userId,
      wrappedKey: toBase64(s.crypto_box_seal(chatKey, memberKeypair.publicKey)),
    }));
    const groupId = "demo-chat-duty";
    const createdAt = jetzt();
    stand.chatGroups = [{
      id: groupId, title: "Sanitätsdienst", createdBy: ICH.id, createdAt, updatedAt: createdAt,
      keyVersion: 1, memberCount: 3, isMuted: false,
      members: TEAM.slice(0, 3).map((member) => ({ userId: member.id, userName: `${member.firstName} ${member.lastName}`, muted: false })),
      wrappedKeys,
    }, {
      id: "demo-chat-history", title: "Pausenaufsicht", createdBy: "u-herr-bauer", createdAt, updatedAt: createdAt,
      keyVersion: 0, memberCount: 2, isMuted: false,
      members: TEAM.filter((member) => [ICH.id, "u-herr-bauer"].includes(member.id)).map((member) => ({
        userId: member.id, userName: `${member.firstName} ${member.lastName}`, muted: false,
      })),
      wrappedKeys: [],
    }];
    stand.chatMessages = [{
      id: "demo-chat-message-1", groupId, authorId: "u-jonas", authorName: "Jonas Weber", status: "visible",
      createdAt, contentEncrypted: await encryptJson({ text: "Ich bin gleich beim Sanitätsraum." }, chatKey), keyVersion: 1,
    }];
  } catch {
    // Ohne Krypto bleibt die Vorschau bedienbar; nur Protokoll-Erstellung
    // schlaegt dann mit dem ueblichen Entsperr-Hinweis fehl.
  }
}

function json(koerper: unknown, status = 200): Response {
  return new Response(JSON.stringify(koerper), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function einsatz(id: string): Mission | undefined {
  return stand.einsaetze.find((m) => m.id === id);
}

function schicht(id: string): Shift | undefined {
  return stand.schichten.find((s) => s.id === id);
}

function antwort(
  pfad: string,
  methode: string,
  koerper: Record<string, unknown>,
  suchparameter = new URLSearchParams(),
  requesterId = ICH.id,
): unknown {
  const teile = pfad.split("/").filter(Boolean);
  const [bereich, zweites, drittes] = teile;

  if (bereich === "auth") {
    if (zweites === "session") {
      return { token: "demo", user: ICH, permissions: ICH.permissions };
    }
    if (zweites === "providers") {
      return { providers: [{ key: "local", displayName: "E-Mail", type: "local" }], joinCodeRequired: false };
    }
    if (zweites === "schools") {
      // Cloud-Betrieb: die Vorschau zeigt nach dem Abmelden den Schul-Waehler
      // und den Schul-ID-Einstieg wie in der echten Multi-Tenant-App.
      return { multiTenant: true, schools: [{ id: "demo", name: "Demo-Schule", joinCodeRequired: false }] };
    }
    if (zweites === "login") {
      return { token: "demo", user: ICH, permissions: ICH.permissions };
    }
    return {};
  }

  if (bereich === "crypto") {
    if (zweites === "keys") return { keys: stand.chatPublicKeys };
    if (zweites === "dek") {
      // Ein DEK-Umschlag fuer die Demo-Sitzung, damit neue Protokolle
      // ver- und entschluesselt werden koennen.
      return { wraps: demoDekWrap ? [{ dekVersion: 1, wrappedDek: demoDekWrap }] : [] };
    }
    if (zweites === "key" && methode === "GET") return { hasKeypair: false };
    return {};
  }

  if (bereich === "chat") {
    if (zweites === "candidates") return TEAM.filter((member) => member.id !== ICH.id).map((member) => ({
      id: member.id, name: `${member.firstName} ${member.lastName}`, hasEncryptionKey: true,
    }));
    if (zweites === "groups" && !drittes) {
      if (methode === "POST") {
        const memberIds = [...new Set([...(Array.isArray(koerper.memberIds) ? koerper.memberIds.map(String) : []), ICH.id])];
        const members = TEAM.filter((member) => memberIds.includes(member.id)).map((member) => ({
          userId: member.id, userName: `${member.firstName} ${member.lastName}`, muted: false,
        }));
        const now = jetzt();
        const wrappedKeys = Array.isArray(koerper.wrappedKeys) ? koerper.wrappedKeys as DemoChatGroup["wrappedKeys"] : [];
        const group: DemoChatGroup = {
          id: naechsteId("chat"), title: String(koerper.title ?? "Neue Gruppe"), createdBy: ICH.id,
          createdAt: now, updatedAt: now, keyVersion: 1, memberCount: members.length,
          isMuted: false, members, wrappedKeys,
        };
        stand.chatGroups.unshift(group);
        return group;
      }
      return stand.chatGroups.map((group) => {
        const latest = stand.chatMessages.filter((message) => message.groupId === group.id).at(-1);
        return {
          id: group.id, title: group.title, createdBy: group.createdBy, createdAt: group.createdAt,
          updatedAt: group.updatedAt, keyVersion: group.keyVersion, memberCount: group.memberCount,
          isMuted: group.isMuted, members: group.members,
          lastMessageEncrypted: latest?.contentEncrypted ?? null,
          lastMessageKeyVersion: latest?.keyVersion ?? null,
          lastMessageAuthorId: latest?.authorId ?? null,
          lastMessageAuthorName: latest?.authorName ?? null,
          lastMessageAt: latest?.createdAt ?? null,
        };
      });
    }
    if (zweites === "groups" && drittes) {
      const group = stand.chatGroups.find((item) => item.id === drittes);
      if (!group) return json({ error: "Chatgruppe nicht gefunden." }, 404);
      const route = teile[3];
      if (route === "key") {
        const keyVersion = Number(suchparameter.get("keyVersion") ?? koerper.keyVersion ?? 0);
        if (methode === "POST") {
          const keyVersionBody = Number(koerper.keyVersion);
          const wraps = Array.isArray(koerper.wrappedKeys) ? koerper.wrappedKeys as DemoChatGroup["wrappedKeys"] : [];
          group.keyVersion = keyVersionBody;
          group.wrappedKeys = wraps;
          group.updatedAt = jetzt();
          return { keyVersion: group.keyVersion };
        }
        if (!group.members.some((member) => member.userId === requesterId)) return json({ error: "Nicht berechtigt." }, 403);
        const wrap = group.wrappedKeys.find((item) => item.userId === requesterId);
        return wrap && keyVersion === group.keyVersion ? { keyVersion, wrappedKey: wrap.wrappedKey } : json({ error: "Chat-Schlüssel ist nicht verfügbar." }, 404);
      }
      if (route === "messages") {
        if (!group.members.some((member) => member.userId === requesterId)) return json({ error: "Nicht berechtigt." }, 403);
        if (methode === "POST") {
          if (Number(koerper.keyVersion) !== group.keyVersion || typeof koerper.contentEncrypted !== "string") {
            return json({ error: "Ungültige verschlüsselte Nachricht." }, 400);
          }
          const message: DemoChatMessage = {
            id: naechsteId("message"), groupId: group.id, authorId: ICH.id,
            authorName: `${ICH.firstName} ${ICH.lastName}`, status: "visible", createdAt: jetzt(),
            contentEncrypted: koerper.contentEncrypted, keyVersion: group.keyVersion,
          };
          stand.chatMessages.push(message);
          group.updatedAt = message.createdAt;
          return message;
        }
        return { messages: stand.chatMessages.filter((message) => message.groupId === group.id), legacyPendingCount: 0, nextCursor: null };
      }
      if (route === "legacy") return { messages: [], nextCursor: null };
      if (route === "mute" && methode === "POST") {
        group.isMuted = koerper.muted === true;
        return { success: true };
      }
      if (route === "members" && methode === "PUT") {
        const memberIds = Array.isArray(koerper.memberIds) ? koerper.memberIds.map(String) : [];
        group.members = TEAM.filter((member) => memberIds.includes(member.id)).map((member) => ({
          userId: member.id, userName: `${member.firstName} ${member.lastName}`, muted: false,
        }));
        group.memberCount = group.members.length;
        group.keyVersion = Number(koerper.keyVersion ?? group.keyVersion);
        group.wrappedKeys = Array.isArray(koerper.wrappedKeys) ? koerper.wrappedKeys as DemoChatGroup["wrappedKeys"] : [];
        return group;
      }
    }
    if (zweites === "messages" && methode === "DELETE") {
      for (const message of stand.chatMessages) if (message.id === drittes) message.status = "removed";
      return { success: true };
    }
    return {};
  }

  if (bereich === "missions") {
    if (!zweites) {
      if (methode === "POST") {
        const neu: Mission = {
          id: naechsteId("m"),
          title: String(koerper.title ?? "Neuer Einsatz"),
          description: String(koerper.description ?? ""),
          location: String(koerper.location ?? ""),
          priority: (koerper.priority as Mission["priority"]) ?? "medium",
          status: "pending",
          requestedAt: jetzt(),
          scheduledFor: jetzt(),
        };
        stand.einsaetze.unshift(neu);
        return neu;
      }
      return stand.einsaetze;
    }
    const m = einsatz(zweites);
    if (!m) return {};
    if (drittes === "accept") {
      m.status = "accepted";
      m.assignedParamedicId = ICH.id;
      m.acceptedAt = jetzt();
    }
    if (drittes === "arrive") m.arrivedAt = m.arrivedAt ?? jetzt();
    if (drittes === "complete") {
      const ersteHilfe = koerper.firstAidGiven === true;
      m.status = "completed";
      m.completedAt = jetzt();
      m.completedBy = ICH.id;
      m.documentationRequired = ersteHilfe;
      m.closeReason = ersteHilfe ? null : (koerper.closeReason as Mission["closeReason"]) ?? null;
      m.reportState = ersteHilfe ? "none" : undefined;
    }
    if (drittes === "reject") m.status = "rejected";
    if (drittes === "dismiss") m.status = "archived";
    return m;
  }

  if (bereich === "roster") {
    if (zweites === "candidates") return TEAM.map(({ id, firstName, lastName }) => ({ id, firstName, lastName }));
    if (!zweites) {
      if (methode === "POST") {
        const neu: Shift = {
          id: naechsteId("s"),
          schoolId: ICH.schoolId,
          title: String(koerper.title ?? "Schicht"),
          location: (koerper.location as string) ?? null,
          startsAt: String(koerper.startsAt ?? jetzt()),
          endsAt: String(koerper.endsAt ?? jetzt()),
          createdAt: jetzt(),
          updatedAt: jetzt(),
          members: [],
        };
        stand.schichten.push(neu);
        return neu;
      }
      return stand.schichten;
    }
    const s = schicht(zweites);
    if (!s) return {};
    if (drittes === "join") {
      if (!s.members.some((m) => m.userId === ICH.id)) {
        s.members.push({ userId: ICH.id, userName: `${ICH.firstName} ${ICH.lastName}` });
      }
    }
    if (drittes === "leave") {
      s.members = s.members.filter((m) => m.userId !== ICH.id);
    }
    if (methode === "DELETE" && !drittes) {
      stand.schichten = stand.schichten.filter((x) => x.id !== s.id);
      return {};
    }
    return s;
  }

  if (bereich === "incident-reports") {
    if (zweites === "responder-candidates") {
      return [ICH, ...TEAM].map((u) => ({ id: u.id, name: `${u.firstName} ${u.lastName}` }));
    }
    if (!zweites) {
      if (methode === "POST") {
        const neu = {
          ...(koerper.metadata as Record<string, unknown>),
          id: naechsteId("r"),
          schoolId: ICH.schoolId,
          authorId: ICH.id,
          status: "draft",
          createdAt: jetzt(),
          updatedAt: jetzt(),
        } as IncidentReport;
        stand.protokolle.unshift(neu);
        return neu;
      }
      return stand.protokolle;
    }
    const r = stand.protokolle.find((x) => x.id === zweites);
    if (!r) return {};
    if (drittes === "submit") {
      r.status = "submitted";
      r.submittedAt = jetzt();
    }
    if (methode === "PUT" || methode === "PATCH") {
      Object.assign(r, koerper.metadata ?? koerper, { updatedAt: jetzt() });
    }
    return r;
  }

  if (bereich === "status") {
    if (zweites === "on-duty") return TEAM.slice(0, 2);
    if (methode === "POST") {
      stand.dienst = {
        userId: ICH.id,
        status: (koerper.status as "on_duty" | "off_duty") ?? "off_duty",
        updatedAt: jetzt(),
      };
    }
    return stand.dienst;
  }

  if (bereich === "news") {
    if (zweites === "read-all") {
      stand.news.forEach((n) => { n.isRead = true; });
      return {};
    }
    if (!zweites) {
      if (methode === "POST") {
        const neu: NewsItem = {
          id: naechsteId("n"),
          title: String(koerper.title ?? ""),
          summary: String(koerper.summary ?? ""),
          content: String(koerper.content ?? ""),
          category: (koerper.category as NewsItem["category"]) ?? "announcement",
          status: "pending",
          publishedAt: jetzt(),
          author: `${ICH.firstName} ${ICH.lastName}`,
          authorId: ICH.id,
          isRead: false,
          translationsJson: null,
        };
        stand.news.unshift(neu);
        return neu;
      }
      return stand.news;
    }
    const n = stand.news.find((x) => x.id === zweites);
    if (!n) return {};
    if (drittes === "approve") n.status = "approved";
    if (drittes === "reject") {
      n.status = "rejected";
      n.rejectionReason = String(koerper.reason ?? "");
    }
    if (drittes === "read") n.isRead = true;
    if (methode === "PATCH") Object.assign(n, koerper);
    if (methode === "DELETE") {
      stand.news = stand.news.filter((x) => x.id !== zweites);
      return {};
    }
    return n;
  }

  if (bereich === "notifications") {
    const inbox = stand.benachrichtigungen.filter((n) => n.userId === requesterId);
    if (methode === "DELETE" && zweites) {
      stand.benachrichtigungen = stand.benachrichtigungen.filter((n) => n.userId !== requesterId || n.id !== zweites);
      return new Response(null, { status: 204 });
    }
    if (methode === "POST" && zweites === "read-all") {
      inbox.forEach((x) => { x.isRead = true; });
      return {};
    }
    return inbox;
  }
  if (bereich === "roles") return zweites === "permissions" ? [] : ROLLEN;
  if (bereich === "users") return zweites === "pending" ? [] : TEAM;

  if (bereich === "loa") {
    if (!zweites) {
      if (methode === "POST") {
        const neu: LOARequest = {
          id: naechsteId("l"),
          userId: String(koerper.userId ?? ICH.id),
          userName: String(koerper.userName ?? `${ICH.firstName} ${ICH.lastName}`),
          fromDate: String(koerper.fromDate ?? jetzt()),
          toDate: String(koerper.toDate ?? jetzt()),
          reason: String(koerper.reason ?? ""),
          status: "pending",
          createdAt: jetzt(),
        };
        stand.loa.unshift(neu);
        return neu;
      }
      return stand.loa;
    }
    const l = stand.loa.find((x) => x.id === zweites);
    if (!l) return {};
    if (drittes === "approve") {
      l.status = "approved";
      l.adminNote = String(koerper.note ?? "");
    }
    if (drittes === "reject") {
      l.status = "rejected";
      l.adminNote = String(koerper.reason ?? "");
    }
    if (drittes === "appeal") {
      l.status = "appealed";
      l.appealNote = String(koerper.appealNote ?? "");
    }
    return l;
  }

  if (bereich === "activity") return [];

  return {};
}

export function installiereVorschau(): void {
  const demoBereit = demoCryptoBereitstellen();

  const echtesFetch = globalThis.fetch.bind(globalThis);

  globalThis.fetch = async (eingabe: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof eingabe === "string" ? eingabe : eingabe instanceof URL ? eingabe.href : eingabe.url;
    const trenner = url.indexOf("/api/");
    if (trenner === -1) return echtesFetch(eingabe as RequestInfo, init);

    const pfad = url.slice(trenner + 4).split("?")[0].replace(/^\/+/, "");
    const suchparameter = new URL(url).searchParams;
    const methode = (init?.method ?? "GET").toUpperCase();
    const requesterId = new Headers(init?.headers).get("x-demo-user-id") ?? ICH.id;
    let koerper: Record<string, unknown> = {};
    if (typeof init?.body === "string") {
      try {
        koerper = JSON.parse(init.body);
      } catch {
        koerper = {};
      }
    }

    if (pfad.startsWith("chat/") || pfad.startsWith("crypto/")) await demoBereit;
    const ergebnis = antwort(pfad, methode, koerper, suchparameter, requesterId);
    if (ergebnis instanceof Response) {
      try {
        const body = await ergebnis.clone().json();
        return new Response(JSON.stringify(lokalisiereDemoDaten(body)), {
          status: ergebnis.status,
          statusText: ergebnis.statusText,
          headers: ergebnis.headers,
        });
      } catch {
        return ergebnis;
      }
    }
    return json(lokalisiereDemoDaten(ergebnis));
  };
}
