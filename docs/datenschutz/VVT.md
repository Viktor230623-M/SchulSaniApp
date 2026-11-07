# Verzeichnis von Verarbeitungstätigkeiten (VVT) — SchulSaniApp

**Freigabestatus 20.10.2026, aktualisiert am 06.11.2026:** Entwurf für den internen Testbetrieb. Laut Betreiber bestehen derzeit keine aktiven Schulen. Vor Aufnahme der ersten Schule sind die Vertragsunterlagen und die V2 Regeln zu Aufbewahrung und Kontolöschung freizugeben. Unbegrenzte Aufbewahrung von Chatdaten ist als Produktrichtung vorgeschlagen. Eine externe datenschutzrechtliche Prüfung und Freigabe stehen aus; dies ist keine rechtliche Freigabe. Bestandsdaten bleiben bis dahin erhalten. Siehe [Releaseentscheidungen](../ops/RELEASE_DECISIONS_2026_10_20.md).

**Stand:** 22.08.2026 · **Verantwortlicher:** Gymnasium Blankenese (Oesterleystraße 27, 22587 Hamburg)
· **Auftragsverarbeiterin:** Kremena Teofilova Todorova, Blankeneser Landstraße 64, 22587 Hamburg
(Weisungsempfänger für den technischen Betrieb: Viktor Gnjatić) · Art. 30 DSGVO

## 1. Zweck des Verzeichnisses

Dieses Verzeichnis dokumentiert alle Verarbeitungstätigkeiten im Zusammenhang
mit der SchulSaniApp. Es ergänzt die [Datenschutz-Folgenabschätzung](DSFA.md),
das [Datenschutzkonzept](../..) und den [Auftragsverarbeitungsvertrag](auftragsverarbeitungsspezifikation.md).
Gepflegt bei jeder wesentlichen Änderung; der letzte Änderungszeitpunkt steht oben.

## 2. Verarbeitungstätigkeiten

| # | Verarbeitung | Zweck | Datenkategorien | Betroffene | Rechtsgrundlage | Empfänger | Speicherdauer / Löschung |
|---|---|---|---|---|---|---|---|
| V1 | Kontoverwaltung (Registrierung, Login, Rollen) | Zugang zum Schulsanitätsdienst | Name, E-Mail, Benutzername, Rollen, Passwort-Hash/Proof, Identitäts-Logs | Schulsanitäter:innen, Lehrkräfte, Schulleitung | Art. 6 Abs. 1 lit. e (Schulauftrag), lit. b (Vertrag) | Server (Netcup, Wien/EU); keine Weitergabe | bis Kontolöschung, kaskadiert |
| V2 | Einsatzdokumentation (Einsatzprotokoll) | Dokumentation von Erste-Hilfe-Leistungen | **Gesundheitsdaten** (Art. 9): Verletzungsart, Maßnahmen, Ort, Zeit; nur als Chiffrat (E2E) | Verletzte Schüler:innen | Art. 6 Abs. 1 lit. e; **Art. 9 Abs. 2 lit. b/h** | Server (nur Chiffrat); Leserechte nur Autor/Responder/Leitung | eingereicht und Entwürfe zu einem Erste-Hilfe-Fall: 5 Jahre nach Erfassungsjahr; Entwürfe ohne Ereignisbezug: 30 Tage |
| V3 | Alarmierung (Push) | Benachrichtigung des Dienstes | Geräte-Token, inhaltsleere Payloads (notificationId, type) | Schulsanitäter:innen | Art. 6 Abs. 1 lit. f | **APNs (Apple, USA)**, **FCM (Google, USA)** — DPF/SCC | Token bis Abmeldung; Logs 12 Monate |
| V4 | Dienstplanung (Schichten, Abwesenheiten, Dienststatus) | Organisation des Dienstes | Name, Schichtzuordnung, Abwesenheitsgründe | Schulsanitäter:innen | Art. 6 Abs. 1 lit. e | Server | Schuljahresende + 24 Monate |
| V5 | Kommunikation (Neuigkeiten, Treffen) | Informationen an den Dienst | Titel, Inhalt, Autor | Schulsanitäter:innen, Lehrkräfte | Art. 6 Abs. 1 lit. e | Server | 12 Monate nach Löschung; Treffen-Anmeldungen bis Ende |
| V6 | Zugriffs-/Rechenschaftslogs | Nachweis DSGVO-Compliance, Missbrauchsprävention | Wer, wann, welche Ressource (inkl. IP) | alle Nutzer | Art. 6 Abs. 1 lit. c | Server | 12 Monate |
| V7 | Crash-Reporting | Fehlererkennung | App-Version, Plattform, Fehlername/-meldung (keine PII) | alle Nutzer | Art. 6 Abs. 1 lit. f | Server (eigener Endpoint, EU) | 90 Tage |
| V8 | Backups | Wiederherstellbarkeit | alle obigen Daten (verschlüsselt, AES256) | alle Betroffenen | Art. 6 Abs. 1 lit. c | Netcup Storage-Box (offsite, EU) | 30 Tage |
| V9 | Export/Auskunft (Art. 15/20) | Betroffenenrechte | angefragte Daten | Antragsteller:in | Art. 6 Abs. 1 lit. c | Antragsteller:in | Export-Bündel 30 Tage, dann gelöscht |

## 3. Technische und organisatorische Maßnahmen (Kurzfassung)

Siehe [Anlage 1 — TOM](anlage-1-tom.md). Kernpunkte:
- **E2E-Verschlüsselung** (libsodium secretbox, DEK pro Schule, KEK auf Gerät):
  Einsatzprotokoll-Inhalte sind serverseitig nie lesbar.
- **Transport:** ausschließlich HTTPS (TLS 1.2+), ATS/Network-Security-Config erzwingt.
- **Zugriffskontrolle:** serverseitige Rollen-/Berechtigungsprüfung (requirePermission,
  canAccessReport, RLS), Sessions als httpOnly-Cookie, 401/403 serverseitig durchgesetzt.
- **Audit-Logs** für Report-Zugriffe und Identitätsänderungen.
- **Löschkonzept automatisiert** (Retention-Job, siehe [Löschkonzept](Löschkonzept.md)).
- Backups GPG-AES256-verschlüsselt, offsite-Kopie (Netcup Storage-Box, EU).

## 4. Drittlandtransfers

| Empfänger | Land | Grundlage |
|---|---|---|
| Apple (APNs) | USA | EU–US Data Privacy Framework (zertifiziert); ergänzend EU-SCCs |
| Google (FCM) | USA | EU–US Data Privacy Framework (zertifiziert); ergänzend EU-SCCs |
| Netcup | Österreich (EU) | kein Drittlandtransfer |

## 5. Verantwortlichkeiten / Kontakt

- **DSB der Schule:** benannt durch das Gymnasium Blankenese (Anfragen über die Schule).
- **Datenschutzbeauftragte/r des Betreibers:** nicht erforderlich (unter 20 Beschäftigte,
  keine besonders risikoreiche Kerntätigkeit — siehe DSFA), dokumentiert im AVV.
- **Meldeweg Datenpanne:** [Pannen-Runbook](Pannen_Runbook.md) (72 h, HmbBfDI).

## 6. Änderungshistorie

| Datum | Änderung |
|---|---|
| 22.08.2026 | Erstfassung im Rahmen der Release-Prüfung (Gauntlet Paket D) |
