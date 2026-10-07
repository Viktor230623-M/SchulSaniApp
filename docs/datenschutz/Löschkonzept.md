# Löschkonzept — SchulSaniApp (Art. 17, 5 Abs. 1 lit. e DSGVO)

**Stand:** 22.08.2026 · **Prinzip:** Export → Löschung. Fristen sind im Code als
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
| Lokale Entwürfe / Schlüssel | auf dem Gerät, bei Logout gelöscht | Löschung | `incidentDraftStore.ts`, `secureStore.ts:28-31` |

## 2. Automatisierte Umsetzung

Der Job `jobs/retention.ts` läuft täglich (Scheduler, 24 h) und führt für jede
obige Regel die Löschung/Anonymisierung aus. Protokollierung über
console-Logs („[retention] \<table\>: N gelöscht/anonymisiert").

## 3. Nachweis (Test)

- **`retentionRules.test.ts`** (artifacts/api-server): prüft die Fristen-Berechnung
  je Datenart — Bestandteil der API-Testsuite (245 Tests grün, `pnpm run verify`).
- Der E2E-Lebenszyklus-Test belegt, dass Kontolöschung tatsächlich Daten entfernt
  (Konto gelöscht → zurück auf Login; kaskadierte Löschung eigener Zeilen,
  `routes/auth.ts` `/account/delete`).

## 4. Betroffenenrechte → Löschung

- **In-App-Kontolöschung** (Art. 17): Einstellungen → „Konto löschen" (frische
  Sitzung + Passwort-Probe), kaskadierte Löschung.
- **Web-Löschweg** (Google Data-Deletion): `https://schulsaniapp.com/konto-loeschen.html`.
- **Löschantrag per E-Mail:** support@schulsaniapp.com, Bearbeitung ≤ 30 Tage.
- **Aufbewahrung vs. Löschung:** Schulische Dokumentation (eingereichte Protokolle,
  5 Jahre) bleibt beim Verantwortlichen (Schule) — konsistent mit
  Unfallmeldepflichten; personenbezogene Verknüpfungen werden anonymisiert.

## 5. Offener Punkt

Vor Produktivbetrieb: Einmal das Zusammenwirken (E2E-Kontolöschung + Retention-Job
+ Restore-Test) auf dem Zielserver durchspielen und protokollieren
(siehe `ops/backup/README.md`, M6).
