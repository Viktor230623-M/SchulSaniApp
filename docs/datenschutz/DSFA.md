# Datenschutz-Folgenabschätzung (DSFA) nach Art. 35 DSGVO

**Freigabestatus 20.10.2026, aktualisiert am 06.11.2026:** Entwurf für den internen Testbetrieb. Laut Betreiber bestehen derzeit keine aktiven Schulen. Vor Aufnahme der ersten Schule sind die Vertragsunterlagen und die V2 Regeln zu Aufbewahrung und Kontolöschung freizugeben. Unbegrenzte Aufbewahrung von Chatdaten ist als Produktrichtung vorgeschlagen. Eine externe datenschutzrechtliche Prüfung und Freigabe stehen aus; dies ist keine rechtliche Freigabe. Bestandsdaten bleiben bis dahin erhalten. Siehe [Releaseentscheidungen](../ops/RELEASE_DECISIONS_2026_10_20.md).

**SchulSaniApp — Einsatzdokumentation für Schulsanitätsdienste**

| | |
|---|---|
| **Stand** | 22.08.2026 |
| **Verantwortlicher (Art. 4 Nr. 7)** | Die jeweilige Schule (z. B. Gymnasium Blankenese, vertreten durch die Schulleitung) |
| **Auftragsverarbeiter (Art. 28)** | Betreiber: Kremena Teofilova Todorova; Weisungsempfänger/technischer Betrieb: Viktor Gnjatić (bis zur Gewerbegründung; AVV Ziffer 14 regelt die spätere Übernahme) |
| **Gegenstand** | Bereitstellung und Betrieb der Anwendung SchulSaniApp (Einsatzannahme, Einsatzprotokollierung mit Gesundheitsdaten, Dienstplan, Nachrichten, Push-Benachrichtigungen) |
| **Erstellung** | Aus den vorhandenen Datenschutz-Unterlagen des Betreibers (`docs/datenschutz/`: AVV Modell A/B, Anlage 1 TOM, Anlage 2 Unterauftragsverarbeiter, Anlage 3 Datenkategorien, Auftragsverarbeitungsspezifikation) sowie dem Code (Repo-Stand `df33cdfb`) |
| **Methode** | Vier-Schritte-Ansatz der Art.-29-Datenschutzgruppe (WP 248 rev. 01) bzw. des Europäischen Datenschutzausschusses (EDPB), Leitlinien zu DSFA |
| **Status** | Vorlage für den Verantwortlichen (Schule) — **vor erstem Produktiveinsatz von der Schule zu bestätigen und zu zeichnen** |

---

## Schritt 1 — Beschreibung der Verarbeitung

### 1.1 Verarbeitungsvorgänge

| # | Verarbeitung | Daten | Empfänger | Speicherung |
|---|---|---|---|---|
| V1 | Konten- und Berechtigungsverwaltung (Registrierung, Freischaltung durch Schule, Rollen) | Name, E-Mail, Benutzername, Rolle, Schule, Anmeldeweg | Server (Netcup, Wien/EU) | bis Kontolöschung |
| V2 | Einsatzorganisation und Alarmierung | Einsatz (Titel, Ort, Zeit, Priorität, Status), Geräte-Tokens, Push-Signale (inhaltsleer) | Server; APNs (Apple), FCM (Google) — nur leere Payloads + Token | Einsätze 12 Monate ohne Protokoll; Token bis Abmeldung |
| V3 | **Einsatzprotokollierung (Gesundheitsdaten)** | Patientendaten (Name, Klasse, Alter, Notfallkontakt), Beschwerdebild, Vitalzeichen, Maßnahmen, Behandlungsnotizen, Ergebnis, Nachträge, Zeugen | Server — **nur als Chiffrat (E2E)**; Klartext nur auf Endgeräten berechtigter Nutzer | eingereicht max. 5 Jahre (konfigurierbar, vor Löschung Export an Schule); Entwürfe ohne Ereignisbezug 30 Tage, Entwürfe zu einem Erste-Hilfe-Fall wie eingereichte Protokolle (D1) |
| V4 | Dienstplan, Abwesenheiten, Nachrichten | Schichten, Dienststatus, Abwesenheitsanträge, Nachrichten, Meeting-Anmeldungen | Server | nach Fristen (Anlage 3) |
| V5 | Rechenschafts- und Sicherheitsprotokolle | Zugriffsprotokolle, Rollen-/Profil-/Identitätsänderungen, Sitzungs-Hashes, IP-Adressen | Server | 12 Monate |

### 1.2 Betroffene Personen

- **Minderjährige Schulsanitäter:innen** (Schüler:innen, Klasse 8–12, ca. 13–19 Jahre — überwiegend unter 16)
- **Minderjährige Patient:innen** (Schüler:innen, die versorgt werden — alle Altersstufen der Schule)
- Volljährige Nutzer:innen (Lehrkräfte, Schulleitung, Personal)
- Sonstige Betroffene (Besucher:innen, Notfallkontakte)

### 1.3 Datenumfang und -quellen

Siehe `docs/datenschutz/anlage-3-datenkategorien.md`. Daten werden direkt von den Nutzer:innen eingegeben (Einsatzprotokoll) bzw. im Systembetrieb erzeugt (Protokolle, Einsätze, Benachrichtigungen). **Keine** Daten aus externen Quellen, kein Tracking, keine Werbung, keine Profilbildung.

### 1.4 Aufbewahrungsdauer

Automatisierter Lösch-Job (`artifacts/api-server/src/jobs/retention.ts` mit Fristen in `lib/retentionRules.ts`):
- Eingereichte Protokolle: max. 5 Jahre nach Ende des Erfassungsjahres (Export an Schule vor Löschung; Schule kann kürzere Frist konfigurieren)
- Entwürfe ohne Ereignisbezug: 30 Tage nach letzter Änderung · Entwürfe zu einem Erste-Hilfe-Fall: wie eingereichte Protokolle (D1, Fassung V2 (Entscheidung D1), vor Auslieferung mit den Schulen abzustimmen)
- Einsätze ohne Protokoll: 12 Monate · Einsätze mit Vermerk „Erste Hilfe geleistet“: wie eingereichte Protokolle
- Benachrichtigungen: 90 Tage · Abwesenheiten: Schuljahresende + 24 Monate
- Zugriffs-/Änderungs-/Identitätslogs: 12 Monate · Sitzungen: 30 Tage nach Widerruf · unbestätigte Konten: 30 Tage

### 1.5 Übermittlung in Drittländer

| Empfänger | Daten | Grundlage | Zusatzmaßnahme |
|---|---|---|---|
| Apple (APNs) | Geräte-Token, inhaltsleere Payload | EU-US DPF (zertifiziert), ergänzend SCCs | Payload ohne Personenbezug |
| Google (FCM) | Geräte-Token, inhaltsleere Payload | EU-US DPF (zertifiziert), ergänzend SCCs | Payload ohne Personenbezug |
| Hosting (Netcup, Wien) | alle Daten (Protokolle nur Chiffrat) | **kein Drittlandtransfer** (EU/EWR) | E2E-Verschlüsselung |

### 1.6 Beteiligte Auftragsverarbeiter

| Auftragsverarbeiter | Zweck | Vertrag |
|---|---|---|
| Betreiber (Todorova/Gnjatić) | Betrieb, Hosting, Support | AVV mit Schule (Art. 28) |
| Netcup GmbH (Wien) | Server-/DB-Hosting, Backups | AVV des Anbieters, Standort EU |
| Apple/Google | Push-Zustellung | Plattformbedingungen + DPF |

---

## Schritt 2 — Notwendigkeit und Verhältnismäßigkeit

### 2.1 Zweckbindung (Art. 5 Abs. 1 lit. b)

Zweck ist ausschließlich die Organisation und Dokumentation des schulischen Schulsanitätsdienstes (Dienstplanung, Einsatzannahme, Einsatzdokumentation, Kommunikation innerhalb der Schule). Keine anderweitige Nutzung, kein Verkauf, keine Werbung, keine Profilbildung.

### 2.2 Datenminimierung (Art. 5 Abs. 1 lit. c)

- **Stärkste Maßnahme:** Einsatzprotokoll-Inhalte (Gesundheitsdaten) werden auf dem Endgerät verschlüsselt; der Server und alle Auftragsverarbeiter können sie **technisch nie im Klartext lesen** (E2E, libsodium secretbox, DEK-Envelope-Verschlüsselung).
- Klarnamen der Patient:innen: erforderlich für die schulische Dokumentation und Weitergabe an die Unfallkasse/Eltern; keine Erhebung von Daten ohne Bezug zum Zweck (z. B. kein Geburtsdatum — nur Alter als Ganzzahl, siehe Auftragsverarbeitungsspezifikation).
- Push-Payloads werden bewusst inhaltsleer gehalten (nur `notificationId`, `type`, `relatedId`), um Drittlandtransfer zu minimieren.

### 2.3 Speicherbegrenzung (Art. 5 Abs. 1 lit. e)

Automatisierter Lösch-Job mit konkreten Fristen pro Datenart (siehe 1.4); vor Löschung eingereichter Protokolle Export an die Schule. Aufbewahrung deckt die dokumentations- und aufsichtsrechtlichen Fristen ab (Unfallkasse: in der Regel mehrere Jahre; Schule legt die konkrete Frist fest — Maximalwert beim Betreiber 5 Jahre).

### 2.4 Rechtsgrundlagen

Konkrete Rechtsgrundlage bestimmt der **Verantwortliche (Schule)**. In Betracht kommen:
- Art. 6 Abs. 1 lit. e DSGVO (Wahrnehmung öffentlicher Aufgaben — schulrechtliche Vorschriften, Erste-Hilfe-/Fürsorgepflicht der Schule)
- Art. 9 Abs. 2 lit. b (Erforderlichkeit für Gesundheitsvorsorge/Behandlung) bzw. lit. h (Gesundheitsversorgung) i. V. m. Landesschulrecht
- ggf. Einwilligung (lit. a / Art. 9 Abs. 2 lit. a) — **für Minderjährige unter 16 in Deutschland: Einwilligung durch Sorgeberechtigte (Art. 8 Abs. 1 DSGVO)**; die Schule stellt sicher, dass eine tragfähige Grundlage dokumentiert ist (Eltern-Einwilligung oder schulrechtliche Erlaubnis)
- Für Push: Art. 6 Abs. 1 lit. f (berechtigtes Interesse der Schule an funktionierender Alarmierung) — inhaltsleere Payloads minimieren den Eingriff

**Abgrenzung:** Die Verarbeitung ist für die Erfüllung der schulischen Aufgabe (Schulsanitätsdienst) erforderlich; eine bloße Einwilligungslösung wäre im Schulkontext nicht die primäre Grundlage, da Machtgefälle und Freiwilligkeit problematisch sind. Die DSFA geht deshalb von der schulrechtlichen Aufgabenerfüllung (lit. e) als primärer Grundlage aus — zu bestätigen durch die Schule.

### 2.5 Verhältnismäßigkeit

- Sanftere Mittel (Papierprotokolle) sind erheblich datenschutzriskanter (unkontrollierte Verteilung von Klarnamen, keine Löschkonzepte, keine Protokollierung); die App ist insoweit eine Verbesserung.
- E2E-Verschlüsselung ist die stärkste technisch verfügbare Schutzmaßnahme für Gesundheitsdaten Minderjähriger.
- Rollenbasierter Zugriff + Zugriffsprotokollierung setzen das Prinzip der Zugriffsminimierung um.

---

## Schritt 3 — Risikobewertung

Bewertungsskala: **niedrig / mittel / hoch**. Wahrscheinlichkeit × Schwere.

| # | Risiko | Quelle | Wahrscheinlichkeit | Schwere | Gesamt | Begründung |
|---|---|---|---|---|---|---|
| R1 | Unbefugter Zugriff auf Gesundheitsdaten (externer Angreifer, DB-Leak) | Server, Transport, Backup | niedrig | hoch | **mittel** | E2E: Angreifer erhält nur Chiffrat ohne DEK; DEKs nur mit privatem Schlüssel der Nutzer öffnbar. Restrisiko: Metadaten (Zeitstempel, Orte, Namen der Nutzer) im Klartext. |
| R2 | Unbefugter Zugriff durch Berechtigte (Lehrkraft/Sani liest fremde Protokolle) | App, API | niedrig | hoch | **mittel** | Rollenmodell + `canAccessReport` serverseitig + Zugriffsprotokollierung; E2E verhindert zusätzlich, dass der Server Klartext ausliefert, den er nicht hat. |
| R3 | Datenverlust (Fehlbedienung, Bug, Serverausfall) | App, Server, Backup | mittel | hoch | **mittel–hoch** | Verschlüsselte Entwürfe auf Gerät (Autosave), tägliche verschlüsselte Backups (30 Tage). **Offen:** Backups liegen auf derselben Platte (B6-Fix geplant: Offsite). |
| R4 | Fehlender Löschung / zu lange Speicherung | Lösch-Job | niedrig | mittel | **niedrig–mittel** | Automatisierter Job mit Fristen; Test in C6/D3 vorgesehen. |
| R5 | Unberechtigte Verarbeitung durch Auftragsverarbeiter | AVV-Einhaltung | niedrig | hoch | **mittel** | AVV Art. 28 vollständig; aber Hosting-Anbieter war bisher Platzhalter — jetzt Netcup/Wien benannt (A3); AVV des Anbieters einzuholen. |
| R6 | Drittlandtransfer (APNs/FCM) | Push | mittel | niedrig | **niedrig** | DPF + SCCs dokumentiert; Payloads inhaltsleer → faktisch kein Personenbezug in der übertragenen Nachricht. |
| R7 | Identitätsdiebstahl/Kontoübernahme | Login | niedrig | mittel | **niedrig** | Argon2id-Proof statt Passwortübertragung, httpOnly-Cookie, Rate-Limiting, keine Passwort-Wiederverwendung erzwingbar, aber schulische Freischaltung als zweite Schranke. |
| R8 | Minderjährigenschutz (unter 16): fehlende/fehlerhafte Einwilligungsgrundlage | Schulorganisation | mittel | hoch | **mittel–hoch** | Keine technische Altersprüfung; Rechtsgrundlage ist Sache der Schule (lit. e / Eltern-Einwilligung). **Maßnahme B1:** Formular + Dokumentation; Schule bestätigt Grundlage. |

**Gesamtbild:** Kein Risiko mit „hoch" ohne wirksame Gegenmaßnahme. Die höchsten Restrisiken (R3, R8) sind durch geplante Maßnahmen (B6 Offsite-Backup, B1 Eltern-Einwilligung) adressierbar und werden vor Produktivbetrieb geschlossen.

---

## Schritt 4 — Maßnahmen zur Risikominimierung

### 4.1 Bereits implementiert (im Code nachgewiesen)

| Maßnahme | Beleg |
|---|---|
| E2E-Verschlüsselung der Protokollinhalte (libsodium secretbox, DEK-Envelope, Argon2id) | `ApiService.ts` (ENCRYPTED_FIELDS), `keyManager`, `docs/datenschutz/anlage-1-tom.md` Ziffer 1.1 |
| Serverseitige Autorisierung (Rollen, `canAccessReport`, schoolId-Scoping) | `incidentReports.ts:25-35`, `middlewares/auth.ts`, RLS `lib/db/rls/` |
| Zugriffsprotokollierung (Rechenschaft) | `lib/reportAccessLog.ts` |
| Automatisierte Löschfristen | `lib/retentionRules.ts`, `jobs/retention.ts` |
| TLS/HTTPS (keine Klartext-Endpunkte), Helmet, CSRF, Rate-Limiting | `app.ts`, `routes/auth.ts` |
| Privater Schlüssel auf dem Server nur verschlüsselt; Geräteschlüssel zur automatischen Entsperrung nur in der gerätegebundenen Keychain oder im Keystore (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`); entschlüsselter privater Schlüssel nur im Sitzungsspeicher | `secureStore.ts`, `keyManager.ts` |
| Inhaltsleere Push-Payloads | `services/notifications.ts`, `anlage-2` |
| Keine Tracking-/Werbe-SDKs | Repo-Audit Station 4/10 |

### 4.2 In dieser Forge-Runde zu schließen

| Maßnahme | Fund | Status |
|---|---|---|
| Eltern-/Sorgeberechtigten-Einwilligung als Vorlage + Dokumentation der Rechtsgrundlage | M1 | Paket B1 |
| Web-Löschseite (Google-Policy) | M2 | Paket B2 |
| Offsite-Backup + automatisierter Restore-Test | M6 | Paket B6 |
| Fehlerzustände statt irreführender Leerlisten im Ernstfall | M3/M4 | Paket B3/B4 |
| Hosting-Anbieter (Netcup/Wien) benannt + Anbieter-AVV | B2 | Paket A3 |
| Force-Update/Kill-Switch | M7 | Paket B7 |

### 4.3 Verbleibende Restrisiken nach Umsetzung

1. **Metadaten im Klartext** (Zeitstempel, Orte, Nutzernamen): akzeptiert — für Betrieb/Rechenschaft erforderlich, kein Gesundheitsbezug.
2. **Klarnamen in Protokollen:** fachlich erforderlich (Unfallkasse, Eltern, Weitergabe); minimiert durch E2E + Rollenzugriff.
3. **Drittland Push:** auf inhaltsleere Payloads reduziert; DPF/SCC dokumentiert.

---

## Ergebnis

Die Verarbeitung von **Gesundheitsdaten (Art. 9) minderjähriger Personen** erfüllt die Kriterien des Art. 35 Abs. 1 und Abs. 3 lit. b DSGVO (Datenkategorie Art. 9 + besonders schutzbedürftige Betroffene). Eine DSFA ist **erforderlich** — dieses Dokument erfüllt sie.

**Bewertung:** Nach Umsetzung der Maßnahmen aus 4.2 sind die Restrisiken als **niedrig bis mittel** einzustufen. Das Restrisiko ist bei Berücksichtigung der E2E-Verschlüsselung, des rollenbasierten Zugriffs, der automatisierten Löschung und der schulrechtlichen Einbindung **vertretbar**.

**Voraussetzung für Produktivbetrieb (Schule):**
- [ ] Schule bestätigt Rechtsgrundlage(n) (Art. 6 lit. e / Art. 9 Abs. 2 lit. b/h, ggf. Eltern-Einwilligung)
- [ ] Maßnahmen aus 4.2 umgesetzt (B1, B2, B6, B3/B4, A3, B7)
- [ ] DSFA von der Schulleitung gezeichnet und beim schulischen DSB hinterlegt
- [ ] Bei wesentlicher Änderung der Verarbeitung: DSFA neu bewerten (Art. 35 Abs. 11)

---
*Vorlage erstellt durch den Auftragsverarbeiter (Betreiber) als Unterstützung für den Verantwortlichen gemäß Art. 28 Abs. 3 lit. f DSGVO. Die endgültige Verantwortung für die DSFA liegt beim Verantwortlichen (Schule). Dieses Dokument ist kein Rechtsrat; die Schule sollte die DSFA vor Zeichnung juristisch prüfen lassen.*
