# Löschkonzept — SchulSaniApp (Art. 17, 5 Abs. 1 lit. e DSGVO)

**Freigabestatus 20.10.2026, aktualisiert am 06.11.2026:** Entwurf für den internen Testbetrieb. Laut Betreiber bestehen derzeit keine aktiven Schulen. Vor Aufnahme der ersten Schule sind die Vertragsunterlagen und die V2 Regeln zu Aufbewahrung und Kontolöschung freizugeben. Unbegrenzte Aufbewahrung von Chatdaten ist als Produktrichtung vorgeschlagen. Eine externe datenschutzrechtliche Prüfung und Freigabe stehen aus; dies ist keine rechtliche Freigabe. Bestandsdaten bleiben bis dahin erhalten. Siehe [Releaseentscheidungen](../ops/RELEASE_DECISIONS_2026_10_20.md).

**Stand:** 07.10.2026 (V2, Entscheidung D1) · **Prinzip:** Export → Löschung. Fristen sind im Code als
automatisierter Job umgesetzt (kein manuelles Löschen, keine Textbausteine).

## 1. Fristen pro Datenart (implementiert in `lib/db/src/.../retentionRules.ts`)

| Datenart | Frist | Aktion | Beleg |
|---|---|---|---|
| Einsatzprotokolle (eingereicht) | **5 Jahre** nach Erfassungsjahr | Löschung | `retentionRules.ts:38-53` |
| Einsatzprotokoll-Entwürfe ohne Ereignisbezug | **30 Tage** nach letzter Änderung | Löschung | `retentionRules.ts`, `jobs/retention.ts` |
| Einsatzprotokoll-Entwürfe mit Ereignisbezug (als Erste-Hilfe-Fall markiert oder an einem Einsatz mit diesem Vermerk) | wie eingereichte Protokolle (**5 Jahre** nach Erfassungsjahr) | Löschung | `jobs/retention.ts` (Entwurf V2, Abstimmung mit den Schulen vor Auslieferung) |
| Protokoll verworfener geschützter Entwürfe (wer, wann, Begründung; kein Inhalt) | **12 Monate** | Löschung | `retentionRules.ts` |
| Missions/Einsätze ohne Protokoll | **12 Monate** nach Abschluss | Löschung | `retentionRules.ts`, `jobs/retention.ts` |
| Einsätze mit Vermerk „Erste Hilfe geleistet", Protokoll fehlt noch | wie eingereichte Protokolle (**5 Jahre** nach Erfassungsjahr) | Löschung | `jobs/retention.ts` (Entwurf V2, Abstimmung mit den Schulen vor Auslieferung) |
| Benachrichtigungen | **90 Tage** | Löschung | `retentionRules.ts` |
| Abwesenheitsanträge | Schuljahresende + **24 Monate** | Löschung | `retentionRules.ts:56-58` |
| Aktivitäts-/Einsatzhistorie | **2 Schuljahre** | **Anonymisierung** (Verbindung zur Person entfällt) | `retentionRules.ts` |
| Zugriffsprotokolle (inkl. IP) | **12 Monate** | Löschung | `retentionRules.ts`, `reportAccessLog` |
| Identitäts-/Rollen-Logs | **12 Monate** | Löschung | `retentionRules.ts` |
| Sitzungen | 30 Tage nach Widerruf / Max-Age 30 Tage | Löschung | `routes/auth.ts:132-133` |
| Crash-Reports | **90 Tage** | Löschung | `retentionRules.ts` (crash_reports, Gauntlet A4) |
| Export-Bündel (Art. 15/20) | **30 Tage** | Löschung | `retentionRules.ts` (exports) |
| Backups | **30 Tage** | Löschung (Rotation) | `ops/backup/schulsani-backup.sh` |
| Lokale Entwürfe / Schlüssel | auf dem Gerät, bei Logout gelöscht (die App warnt vor dem Abmelden, wenn ein Bericht noch nicht gespeichert wurde) | Löschung | `incidentDraftStore.ts`, `secureStore.ts`, `app/settings.tsx` |

## 1a. Entwurf oder Dokumentation (Entscheidung D1)

„Entwurf“ beschreibt in der App nur den Bearbeitungsstand, nicht die Aufbewahrung.

- **Wegwerf-Entwurf:** Eingaben ohne bestätigten Erste-Hilfe-Fall — lokal auf dem Gerät oder auf dem Server mit
  `documentation_required = false`. Nur diese fallen unter die 30-Tage-Regel.
- **Dokumentation:** Ein Bericht wird zur Dokumentation, sobald er einen tatsächlich geleisteten Erste-Hilfe-Fall
  betrifft: Einsatz mit Vermerk „Erste Hilfe geleistet“, Bestätigung „Erste Hilfe geleistet“ im Bericht, oder
  Abschluss. Der Server setzt die Markierung nur von „nein“ auf „ja“. Ab dann gilt die Frist eingereichter
  Protokolle, auch solange der Bericht noch nicht abgeschlossen ist. Der Lösch-Job prüft zusätzlich den verknüpften
  Einsatz, sodass eine fehlende Markierung am Bericht allein keinen Löschanspruch nach 30 Tagen auslöst.
- Ein versehentlich angelegter geschützter Entwurf kann nur von der Leitung (`reports.read_all`) mit Begründung
  verworfen werden; das Verwerfen wird ohne Inhalt 12 Monate protokolliert.
- Grundlage: DGUV Vorschrift 1 § 24 Abs. 6, DGUV Information 202-059 Kap. 5 und 204-021 — Erste-Hilfe-Leistungen
  sind zu dokumentieren und mindestens 5 Jahre aufzubewahren (Recherche in
  `docs/product/INCIDENT_REPORT_RESEARCH.md` §1.3). Die bestehende Frist (5 Jahre nach Ende des Erfassungsjahres)
  erfüllt dieses Minimum und bleibt unverändert.

## 2. Automatisierte Umsetzung

Der Job `jobs/retention.ts` läuft täglich (Scheduler, 24 h) und führt für jede
obige Regel die Löschung/Anonymisierung aus. Protokollierung über
console-Logs („[retention] \<table\>: N gelöscht/anonymisiert").

## 3. Nachweis (Test)

- **`retentionRules.test.ts`** (artifacts/api-server): prüft die Fristen-Berechnung
  je Datenart — Bestandteil der API-Testsuite (`pnpm run verify`).
- **`jobs/reportRetention.db.test.ts`**, **`jobs/missionJobs.db.test.ts`**: Entwürfe mit Ereignisbezug und Einsätze
  mit Erste-Hilfe-Vermerk überstehen die 30-Tage- bzw. 12-Monats-Regel; Wegwerf-Entwürfe werden gelöscht.
- Der E2E-Lebenszyklus-Test belegt, dass Kontolöschung tatsächlich Daten entfernt
  (Konto gelöscht → zurück auf Login; kaskadierte Löschung eigener Zeilen,
  `routes/auth.ts` `/account/delete`).

## 4. Betroffenenrechte → Löschung

- **In-App-Kontolöschung** (Art. 17): Einstellungen → „Konto löschen" (frische
  Sitzung + Passwort-Probe), kaskadierte Löschung.
- **Web-Löschweg** (Google Data-Deletion): `https://schulsaniapp.com/konto-loeschen.html`.
- **Löschantrag per E-Mail:** support@schulsaniapp.com, Bearbeitung ≤ 30 Tage.
- **Aufbewahrung vs. Löschung:** Schulische Dokumentation (eingereichte Protokolle
  und Entwürfe zu einem Erste-Hilfe-Fall, 5 Jahre) bleibt beim Verantwortlichen
  (Schule). Bei Kontolöschung werden die serverseitigen Verknüpfungen zur Person
  pseudonymisiert („gelöschter Nutzer“). Namen, die im Ende-zu-Ende-verschlüsselten
  Berichtsinhalt stehen (z. B. Ersthelfer:in, Unterschrift), kann der Server nicht
  ändern; sie bleiben Teil der Dokumentation (siehe
  `docs/product/D5_ACCOUNT_DELETION_REVIEW.md`).

## 5. Offene Punkte

**Rechtlich/vertraglich zu prüfen (nicht durch die Implementierung entschieden):**

1. Die Aufteilung der Entwürfe (oben 1a) ändert die Anlage zum AVV. Sie muss den Schulen vor Auslieferung mitgeteilt
   werden (Owner).
2. Anlage 3 und Anlage 1 nennen für eingereichte Protokolle „konfigurierbar je Schule“ und „vor Löschung Export an
   die Schule“. Umgesetzt ist: Die Schule wählt ein Export-Intervall (`jobs/exports.ts`); nach bestätigtem Download
   eines Export-Bündels werden die enthaltenen eingereichten Protokolle auf dem Server gelöscht (`routes/exports.ts`).
   Unabhängig davon löscht der Retention-Job nach 5 Jahren, auch wenn nie exportiert wurde. „Vor Löschung Export“ gilt
   also nur, wenn die Schule exportiert. Die Formulierung sollte das klarstellen.
3. Die Recherche belegt eine Mindestfrist von 5 Jahren. Ob Landesschulrecht oder die Schule selbst eine längere
   Aufbewahrung verlangen, ist nicht geprüft; die automatische Löschung nach Ablauf ist eine vertragliche Zusage und
   sollte juristisch bestätigt werden.

**Betrieb:**

Vor Produktivbetrieb: Einmal das Zusammenwirken (E2E-Kontolöschung + Retention-Job
+ Restore-Test) auf dem Zielserver durchspielen und protokollieren
(siehe `ops/backup/README.md`, M6).
