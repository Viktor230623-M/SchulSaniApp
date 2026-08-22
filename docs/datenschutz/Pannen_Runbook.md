# Pannen-Runbook — SchulSaniApp (Art. 33/34 DSGVO)

> Einseitig. Bei einer Datenpanne zählt Geschwindigkeit: Diese Seite führt in
> unter 10 Minuten durch die Pflichtschritte. Ausdrucken und griffbereit halten.

## 1. Ersteinschätzung (0–2 h)

| Frage | Ja → |
|---|---|
| Zugriff auf personenbezogene Daten durch Unbefugte (Hack, verlorenes Gerät, Fehlkonfiguration)? | Weiter zu 2 |
| Versehentliche Löschung/Änderung (Backup vorhanden)? | Keine Meldepflicht, aber Wiederherstellung starten + dokumentieren |
| **Gesundheitsdaten betroffen?** (Einsatzprotokolle = Art. 9) | **Immer meldepflichtig**, wenn Risiko nicht ausgeschlossen ist |
| Minderjährige betroffen? | Risiko tendenziell höher → melden |

**Kurzregel:** Ist nicht sicher, dass kein Risiko für die Betroffenen besteht,
ist zu melden. Bei Zweifel: melden.

## 2. Schadensbegrenzung (sofort)

1. Zugriff stoppen: betroffene Konten sperren, fehlerhafte Version stoppen
   (Kill-Switch: `APP_KILL_SWITCH=1` setzen, Server neu starten — siehe M7).
2. Server trennen, wenn ein Angriff läuft (Netcup-Panel).
3. Passwörter/Keys rotieren, falls betroffen.
4. Beweissicherung: Logs, Zugriffszeiten, Zustand sichern (nicht löschen!).

## 3. 72-Stunden-Meldung an die Aufsichtsbehörde

**Aufsichtsbehörde (Hamburg):**
Hamburgischer Beauftragter für Datenschutz und Informationsfreiheit (HmbBfDI)
Ludwig-Erhard-Straße 22, 20459 Hamburg
Tel.: 040 428 54-4040 · E-Mail: mailbox@datenschutz.hamburg.de

**Frist: spätestens 72 Stunden nach Bekanntwerden.** Meldeformular:
https://datenschutz-hamburg.de/meldung-von-datenpannen/

Inhalt der Meldung (Art. 33 Abs. 3):
- Art der Verletzung (was ist passiert, welche Daten, wie viele Betroffene)
- Voraussichtliche Folgen
- Ergriffene/beabsichtigte Maßnahmen
- Ansprechpartner (Betreiberin: Kremena Todorova / Weisungsempfänger: Viktor Gnjatić,
  support@schulsaniapp.com, 0160 96245201)

## 4. Betroffene benachrichtigen (Art. 34)

Nur wenn **hohes Risiko** für die Betroffenen besteht (bei Gesundheitsdaten
Minderjähriger oft gegeben). Inhalt: Art der Verletzung, Folgen, Maßnahmen,
Empfehlungen (z. B. Passwort ändern). Über die Schule (Verantwortliche) an
Eltern/Schüler:innen — die Schule entscheidet gemeinsam mit uns.

## 5. Dokumentation (auch wenn nicht gemeldet)

Immer dokumentieren: Was, wann, wie erkannt, welche Daten, welche Maßnahmen,
warum gemeldet/nicht gemeldet. Aufbewahrung: mind. 3 Jahre (DSFA/VVT-Ablage).

## 6. Nachbereitung

- Ursachenanalyse → technische Fixes (Commit mit Fund-ID, Test zuerst)
- AVV-Tracker prüfen: War ein Dienstleister betroffen? → Subunternehmer-Meldung
  (Apple/Google/Netcup haben eigene Meldeprozesse)
- Runbook aktualisieren, wenn der Ablauf Lücken gezeigt hat
