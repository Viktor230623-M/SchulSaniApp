// Inhalt der oeffentlichen Seiten von schulsaniapp.com. Aus dieser einen
// Quelle erzeugt build.mjs die HTML- und die Markdown-Fassung, damit beide
// nicht auseinanderlaufen.
//
// Nur belegte Aussagen: Funktionen aus dem Produkt, Rechtliches nur so, wie es
// in der veroeffentlichten Datenschutzerklaerung und im Impressum steht. Keine
// Preise, kein Hosting-Standort und keine Loeschfristen — die sind in Klaerung
// (siehe docs/product/V2_RELEASE_READINESS.md).
//
// Absaetze und Listenpunkte duerfen Links als [Text](URL) enthalten.

export const ORIGIN = "https://schulsaniapp.com";
export const SITE_NAME = "SchulSaniApp";

export const CONTACT = {
  support: "support@schulsaniapp.com",
  license: "team@schulsaniapp.com",
};

export const NAV = [
  { href: "/", label: "Start" },
  { href: "/about", label: "Über die App" },
  { href: "/contact", label: "Kontakt" },
  { href: "/privacy", label: "Datenschutz" },
];

export const FOOTER_LINKS = [
  { href: "/impressum.html", label: "Impressum" },
  { href: "/privacy", label: "Datenschutz" },
  { href: "/terms", label: "Nutzungsbedingungen" },
  { href: "/accessibility", label: "Barrierefreiheit" },
  { href: "/contact", label: "Kontakt" },
  { href: "/llms.txt", label: "llms.txt" },
  { href: "/sitemap.xml", label: "Sitemap" },
];

const FEATURES = [
  "**Alarmierung:** Lehrkräfte rufen den Schulsanitätsdienst über die App, die Sanitäter:innen im Dienst bekommen eine Push-Benachrichtigung und übernehmen den Einsatz. Wer alarmiert hat, sieht, dass jemand kommt.",
  "**Einsatzprotokolle:** Erste-Hilfe-Einsätze werden direkt am Gerät dokumentiert statt auf Papier — Verlauf, Vitalwerte, Maßnahmen und Ausgang in einem Formular.",
  "**Dienstplan und Abwesenheiten:** Die Leitung plant die Dienste der Woche, Sanitäter:innen sehen ihre Schichten und beantragen Abwesenheiten in derselben App.",
  "**Neuigkeiten:** Ankündigungen und Treffen für das Team an einem Ort, mit Benachrichtigungen.",
  "**Export für die Schule:** Die Schule erhält ihre eingereichten Einsatzprotokolle in einem festgelegten Rhythmus als PDF-Bündel.",
];

const ROLES = [
  "**Lehrkräfte** alarmieren den Sanitätsdienst und lesen Ankündigungen.",
  "**Sanitäter:innen** sind im Dienst erreichbar, übernehmen Einsätze, dokumentieren sie und sehen ihren Dienstplan.",
  "**Die Leitung** des Sanitätsdienstes sieht alle Einsätze und Protokolle, plant Dienste und verwaltet Mitglieder und Rollen.",
];

const PRIVACY_POINTS = [
  "Der Gesundheitsinhalt eines Einsatzprotokolls wird auf dem Gerät verschlüsselt, bevor er den Server erreicht. Der Server speichert nur Chiffrat; entschlüsselt wird ausschließlich auf den Geräten berechtigter Mitglieder der Schule.",
  "Push-Benachrichtigungen enthalten keine Angaben zur Person, nur einen neutralen Hinweis. Den Inhalt lädt die App erst nach dem Öffnen.",
  "Die Schule bleibt datenschutzrechtlich Verantwortliche; der Betrieb erfolgt als Auftragsverarbeitung nach Art. 28 DSGVO mit einem Auftragsverarbeitungsvertrag.",
  "Keine Werbung, keine Analyse- oder Werbe-Tracker.",
  "Jede Schule ist von anderen Schulen getrennt; Zugriffe sind über Rollen und Berechtigungen beschränkt und werden protokolliert.",
];

export const PAGES = [
  {
    slug: "index",
    path: "/",
    title: "SchulSaniApp — Einsatzverwaltung für den Schulsanitätsdienst",
    description:
      "SchulSaniApp organisiert den Schulsanitätsdienst: Alarmierung per Push, digitale Einsatzprotokolle mit Ende-zu-Ende-Verschlüsselung, Dienstplan und Abwesenheiten in einer App.",
    h1: "SchulSaniApp: die App für den Schulsanitätsdienst",
    lead: [
      "SchulSaniApp ist eine Web-App für Schulsanitätsdienste an weiterführenden Schulen. Sie verbindet Alarmierung, Einsatzdokumentation und Dienstplanung, damit Hilfe im Schulalltag schneller ankommt und Erste-Hilfe-Einsätze ordentlich dokumentiert sind.",
    ],
    actions: [
      { href: "/login", label: "Anmelden" },
      { href: "/contact", label: "Für Ihre Schule anfragen" },
    ],
    sections: [
      {
        h2: "Welches Problem die App löst",
        body: [
          "In vielen Schulen wird der Sanitätsdienst per Durchsage oder über Umwege gerufen, und Einsätze landen auf Papierbögen, die verloren gehen oder unleserlich sind. Gesundheitsdaten von Schülerinnen und Schülern gehören aber weder in offene Chats noch in ungesicherte Ordner.",
          "SchulSaniApp gibt dem Sanitätsdienst einen festen Ablauf: alarmieren, übernehmen, helfen, dokumentieren — mit einer Verschlüsselung, die den Inhalt der Protokolle auch vor dem Betrieb der App schützt.",
        ],
      },
      { h2: "Funktionen", list: FEATURES },
      {
        h2: "Für wen SchulSaniApp gedacht ist",
        body: [
          "Für Schulsanitätsdienste an weiterführenden Schulen und die Lehrkräfte, die sie betreuen. Jede Person sieht nur, was sie für ihre Aufgabe braucht:",
        ],
        list: ROLES,
      },
      {
        h2: "Datenschutz und Sicherheit",
        body: [
          "Einsatzprotokolle enthalten Gesundheitsdaten Minderjähriger. Der Schutz dieser Daten ist deshalb Teil der Architektur und keine Zusatzfunktion:",
        ],
        list: PRIVACY_POINTS,
        after: [
          "Alle Einzelheiten stehen in der [Datenschutzerklärung](/privacy).",
        ],
      },
      {
        h2: "So startet Ihre Schule",
        steps: [
          "Schreiben Sie an [team@schulsaniapp.com](mailto:team@schulsaniapp.com) — mit Name der Schule und einer Ansprechperson für den Sanitätsdienst.",
          "Wir klären den Einsatz an Ihrer Schule und den Auftragsverarbeitungsvertrag.",
          "Ihre Schule erhält einen Zugang; die Mitglieder des Sanitätsdienstes melden sich unter [schulsaniapp.com/login](/login) an.",
        ],
        after: [
          "Ohne Konto ausprobieren: Unter [demo.schulsaniapp.com](https://demo.schulsaniapp.com/) läuft eine Demo mit Beispieldaten.",
        ],
      },
      {
        h2: "Technik in Kürze",
        body: [
          "SchulSaniApp läuft im Browser und lässt sich auf Smartphone, Tablet und Computer als Web-App auf den Startbildschirm legen. Die Anmeldung erfolgt per E-Mail und Passwort oder, wenn die Schule es nutzt, über ein bestehendes Konto. Die Oberfläche ist auf Deutsch und Englisch verfügbar.",
        ],
      },
      {
        h2: "Kontakt",
        body: [
          "Fragen zur App und Unterstützung: [support@schulsaniapp.com](mailto:support@schulsaniapp.com). Anfragen von Schulen: [team@schulsaniapp.com](mailto:team@schulsaniapp.com). Weitere Wege auf der [Kontaktseite](/contact).",
        ],
      },
    ],
  },
  {
    slug: "about",
    path: "/about",
    title: "Über SchulSaniApp",
    description:
      "Was SchulSaniApp ist, für wen sie gebaut ist und nach welchen Grundsätzen sie entwickelt wird.",
    h1: "Über SchulSaniApp",
    lead: [
      "SchulSaniApp ist eine Anwendung für den Schulsanitätsdienst: Sie hilft Schulen, Erste Hilfe im Schulalltag zu organisieren — von der Alarmierung über die Versorgung bis zur Dokumentation.",
    ],
    sections: [
      {
        h2: "Warum es die App gibt",
        body: [
          "Schulsanitätsdienste werden überwiegend von Schülerinnen und Schülern getragen und von Lehrkräften betreut. Sie müssen im Ernstfall schnell erreichbar sein und gleichzeitig mit sensiblen Gesundheitsdaten verantwortungsvoll umgehen. Papierprotokolle, Durchsagen und private Messenger leisten beides nur schlecht.",
          "SchulSaniApp bündelt die wiederkehrenden Aufgaben eines Sanitätsdienstes in einer App, die ohne lange Einarbeitung verständlich sein soll.",
        ],
      },
      {
        h2: "Für wen die App gebaut ist",
        body: [
          "Für weiterführende Schulen mit einem Schulsanitätsdienst. Die Schule nutzt die App für ihren eigenen Dienst; Daten verschiedener Schulen sind voneinander getrennt.",
        ],
        list: ROLES,
      },
      {
        h2: "Grundsätze",
        list: [
          "**Einfach im Ernstfall:** Der Weg vom Alarm zum Einsatz hat so wenige Schritte wie möglich.",
          "**Datensparsam:** Erfasst wird, was Einsatz und Dokumentation brauchen — nicht mehr.",
          "**Verschlüsselung als Grundlage:** Gesundheitsinhalte von Einsatzprotokollen werden auf dem Gerät verschlüsselt; der Server kann sie nicht lesen.",
          "**Die Schule bleibt verantwortlich:** Die Schule ist Verantwortliche im Sinne der DSGVO, der Betrieb erfolgt als Auftragsverarbeitung.",
          "**Keine Werbung, kein Tracking.**",
        ],
      },
      {
        h2: "Wer hinter SchulSaniApp steht",
        body: [
          "Diensteanbieterin und technischer Betrieb sind im [Impressum](/impressum.html) genannt. Wie Daten verarbeitet werden, beschreibt die [Datenschutzerklärung](/privacy).",
        ],
      },
      {
        h2: "Mehr erfahren",
        list: [
          "[Funktionen im Überblick](/)",
          "[Demo mit Beispieldaten](https://demo.schulsaniapp.com/)",
          "[Kontakt aufnehmen](/contact)",
        ],
      },
    ],
  },
  {
    slug: "contact",
    path: "/contact",
    title: "Kontakt — SchulSaniApp",
    description:
      "So erreichen Sie das Team hinter SchulSaniApp: Support, Anfragen von Schulen und Datenschutz.",
    h1: "Kontakt",
    lead: [
      "Sie erreichen das Team hinter SchulSaniApp per E-Mail. Damit Ihre Nachricht schnell bei der richtigen Stelle ankommt, wählen Sie bitte die passende Adresse.",
    ],
    sections: [
      {
        h2: "Support für Nutzerinnen und Nutzer",
        body: [
          "Fragen zur Anmeldung, Fehler in der App oder Probleme mit Benachrichtigungen: [support@schulsaniapp.com](mailto:support@schulsaniapp.com).",
          "Bitte nennen Sie Ihre Schule und beschreiben Sie, was Sie getan haben und was passiert ist. Schicken Sie keine Gesundheitsdaten oder Inhalte aus Einsatzprotokollen per E-Mail.",
        ],
      },
      {
        h2: "Anfragen von Schulen",
        body: [
          "Ihre Schule möchte SchulSaniApp für den Sanitätsdienst nutzen? Schreiben Sie an [team@schulsaniapp.com](mailto:team@schulsaniapp.com) mit dem Namen der Schule und einer Ansprechperson. Wir melden uns, um den Einsatz und den Auftragsverarbeitungsvertrag zu besprechen.",
        ],
      },
      {
        h2: "Datenschutz",
        body: [
          "Für Anfragen zu Ihren Rechten nach der DSGVO nutzen Sie bitte den Weg, der in der [Datenschutzerklärung](/privacy) genannt ist. Weil die jeweilige Schule Verantwortliche ist, leiten wir Anfragen zu Einsatzdaten an die Schule weiter oder unterstützen sie bei der Bearbeitung.",
        ],
      },
      {
        h2: "Anbieterkennzeichnung",
        body: [
          "Die vollständigen Angaben zur Diensteanbieterin stehen im [Impressum](/impressum.html).",
        ],
      },
    ],
  },
  {
    slug: "404",
    path: null,
    title: "Seite nicht gefunden — SchulSaniApp",
    description: "Diese Seite gibt es auf schulsaniapp.com nicht.",
    h1: "Seite nicht gefunden",
    lead: [
      "Unter dieser Adresse gibt es keine Seite. Vielleicht wurde sie verschoben, oder der Link enthält einen Tippfehler.",
    ],
    sections: [
      {
        h2: "Weiter geht es hier",
        list: [
          "[Startseite](/)",
          "[Über SchulSaniApp](/about)",
          "[Kontakt](/contact)",
          "[Datenschutz](/privacy)",
          "[Anmeldung zur App](/login)",
          "[Sitemap](/sitemap.xml)",
          "[llms.txt](/llms.txt) — Überblick für Programme und KI-Assistenten",
        ],
      },
    ],
  },
];

// Strukturierte Daten der Startseite. Kein Organization-Knoten: Anbieterin
// ist eine Privatperson (siehe Impressum), eine Firma gibt es noch nicht.
// Keine offers/aggregateRating — Preise sind nicht veroeffentlicht.
export const STRUCTURED_DATA = [
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${ORIGIN}/#website`,
    url: `${ORIGIN}/`,
    name: SITE_NAME,
    inLanguage: "de",
  },
  {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    "@id": `${ORIGIN}/#app`,
    name: SITE_NAME,
    url: `${ORIGIN}/`,
    description: PAGES[0].description,
    applicationCategory: "EducationalApplication",
    operatingSystem: "Web browser",
    browserRequirements: "JavaScript; Safari 14.1 oder neuer, aktuelle Versionen von Chrome, Firefox oder Edge",
    inLanguage: ["de", "en"],
    isPartOf: { "@id": `${ORIGIN}/#website` },
    audience: { "@type": "Audience", audienceType: "Schulsanitätsdienste an weiterführenden Schulen" },
    featureList: [
      "Alarmierung des Schulsanitätsdienstes per Push-Benachrichtigung",
      "Digitale Einsatzprotokolle mit Ende-zu-Ende-Verschlüsselung",
      "Dienstplan und Abwesenheitsanträge",
      "Neuigkeiten und Treffen für das Team",
      "PDF-Export der Einsatzprotokolle für die Schule",
    ],
  },
];
