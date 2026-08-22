# Art. 28 Abs. 3 DSGVO — Prüftabelle SchulSaniApp-AVV

**Stand:** 22.08.2026 · **Geprüfter Vertrag:** `AVV_SchulSaniApp_Gymnasium_Blankenese.md`
(Modell A — Betreiber hostet) · **Ergebnis:** alle Pflichtinhalte erfüllt ✅

| Art. 28 Abs. 3 lit. | Pflichtinhalt | Klausel im AVV | Erfüllt |
|---|---|---|---|
| Satz 2 lit. a | Gegenstand, Dauer, Art/Zweck, Datenarten, Kategorien betroffener Personen | Ziffer 1 (Gegenstand und Dauer), Ziffer 2 (Art und Zweck, Daten, betroffene Personen) | ✅ |
| lit. a | Weisungsbindung des Auftragnehmers | Ziffer 3 (Rechte/Pflichten + Weisungsbefugnisse des AG), Ziffer 4 (Weisungsberechtigte/Weisungsempfänger) | ✅ |
| lit. b | Vertraulichkeit: zur Verarbeitung befugte Personen | Ziffer 5.1–5.3 (Pflichten des AN, Vertraulichkeit, Verschwiegenheit) | ✅ |
| lit. c | Sicherheitsmaßnahmen (Art. 32) | Ziffer 8 + **Anlage 1 (TOM)** (`docs/datenschutz/anlage-1-tom.md`), konkret: E2E-Verschlüsselung, TLS, Rollenkonzept, Audit-Logs, Backups | ✅ |
| lit. d | Unterauftragsverarbeiter nur mit Genehmigung; Informationspflicht | Ziffer 7 + **Anlage 2** (`docs/datenschutz/anlage-2-unterauftragsverarbeiter.md`): Netcup, Apple APNs, Google FCM; Änderungs-Ankündigung | ✅ |
| lit. e | Unterstützung bei Betroffenenrechten (Art. 15–22) | Ziffer 5.4 (Unterstützung), technisch umgesetzt: Privacy-Requests-Route, Export, Kontolöschung | ✅ |
| lit. f | Unterstützung bei Art. 32–36 (Sicherheit, Meldepflicht, DSFA, Behörden) | Ziffer 6 (Mitteilungspflichten bei Störungen/Pannen), Ziffer 5.5–5.6; Pannen-Runbook (`docs/datenschutz/Pannen_Runbook.md`) | ✅ |
| lit. g | Löschung/Rückgabe nach Vertragsende | Ziffer 9 (Verpflichtungen nach Beendigung) + Export-/Löschfunktion (technisch vorhanden, `routes/exports.ts`, Kontolöschung) | ✅ |
| lit. h | Nachweise, Audits, Inspektionen | Ziffer 5.7 (Nachweise/Auskünfte an AG) | ✅ |
| — | Schriftform / Dokumentation | Unterschriftsblöcke (AG: Schulleiter M. Koops; AN: Kremena T. Todorova) | ✅ |

## Anlagen (Teil des AVV)

| Anlage | Inhalt | Datei |
|---|---|---|
| 1 | TOM nach Art. 32 — konkret implementierte Maßnahmen | `docs/datenschutz/anlage-1-tom.md` |
| 2 | Unterauftragsverarbeiter mit Sitz, Zweck, Drittland-Grundlage | `docs/datenschutz/anlage-2-unterauftragsverarbeiter.md` |
| 3 | Datenkategorien im Detail | `docs/datenschutz/anlage-3-datenkategorien.md` |
| — | Auftragsverarbeitungsspezifikation (Anlage zum AVV) | `docs/datenschutz/auftragsverarbeitungsspezifikation.md` |

## Offene Punkte (keine Art.-28-Lücken, aber Abschluss nötig)

1. **Netcup-DPA abschließen** (Art. 28 zwischen Betreiberin und Netcup) — Abschlussweg:
   Netcup-Kundenportal → DPA (Art. 28) bestätigen. Vor Produktivbetrieb auf dem Netcup-Server.
2. **Apple/Google:** AVV/DPA über deren Entwicklerprogramm-Konditionen (Apple DPA und Google
   DPA gelten mit Konto-Nutzung) — im `AVV_TRACKER.md` abgehakt, Nachweis der
   Konto-Bestätigung vor Release ergänzen.
3. **BSFB-Verfahren:** Rückmeldung der Behörde zum Prüfverfahren steht aus (Paket bleibt
   anpassbar).

## Nachweis

Die Prüfung wurde manuell gegen den Vertragstext und die Anlagen durchgeführt;
die technische Umsetzung der zugesagten Maßnahmen ist durch
`pnpm run verify` + E2E-Suite (18/18) + API-Testsuite (245 Tests) belegt.
