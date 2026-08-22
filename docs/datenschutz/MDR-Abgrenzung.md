# MDR-Abgrenzung — Warum die SchulSaniApp kein Medizinprodukt ist

**Stand:** 22.08.2026 · **Fazit:** Die App liegt **außerhalb** des
Medizinprodukterechts (MDR 2017/745). Kein Blocker.

## 1. Prüfmaßstab

Medizinprodukt (Art. 2 Abs. 1 MDR): „…Instrument, Apparat, Gerät, Software…
das vom Hersteller zur Anwendung beim Menschen für folgende Zwecke bestimmt
ist: Vorhersage, Prävention, Überwachung, Vorhersage, Prognose, Behandlung
oder Linderung von Krankheiten…" Entscheidend ist die **vom Hersteller
bestimmte Zweckbestimmung** und ob die Software **individuelle, patientenbezogene
Entscheidungen** trifft oder empfiehlt.

## 2. Funktionen und Kategorisierung

| Funktion | Kategorie | Begründung |
|---|---|---|
| Alarmierung des Dienstes (Push) | Organisation | Kein medizinischer Inhalt; inhaltsleere Payloads |
| Einsatzprotokoll (Dokumentation) | Dokumentation | Erfasst, was **bereits** getan wurde; trifft keine Empfehlung |
| Maßnahmen-Checkliste (Pflaster, Stabile Seitenlage, AED, HLW) | **Dokumentations-Kategorien** | Listet Kategorien zur Auswahl dessen, was passiert ist — **keine Anleitung, keine Dosierung, keine Indikationsempfehlung** |
| Dienstplan, Abwesenheiten, News | Organisation | Kein medizinischer Bezug |
| Notruf-Verweis (112) | Information | Standard-Hinweis, keine App-Funktion ersetzt den Notruf |

**Keine** der Funktionen: gibt individuelle Handlungsempfehlungen für einen
konkreten Patienten, stellt Diagnosen, bewertet Symptome, schlägt Therapien
oder Dosierungen vor. Die App **ersetzt keine ärztliche/medizinische
Entscheidung** — sie dokumentiert schulische Erste-Hilfe-Leistungen, die
durch ausgebildete Schulsanitäter:innen erbracht wurden.

## 3. Abgrenzung zu Leitlinien-Empfehlungen

Die App enthält keinen Erste-Hilfe-Lehrinhalt (keine Schritt-für-Schritt-
Anleitungen). Die Maßnahmen-Kategorien entsprechen dem Standard-Kanon
schulischer Ersthelfer-Ausbildung (in Anlehnung an ERC-Empfehlungen), werden
aber **nicht als Anleitung dargestellt** — sie sind Auswahloptionen für die
Dokumentation. Sollte später Lehrinhalt hinzukommen, ist dieser mit Quelle
und Stand zu kennzeichnen (offener Punkt).

## 4. Haftung / Disclaimer

- Der Notruf (112) ist in der App **prominent** und schneller erreichbar als
  jede App-Funktion (E2E-geprüft: Tab „Einsätze" → 112).
- Ein Disclaimer im Impressum und in der Datenschutzerklärung stellt klar,
  dass die App keine medizinische Beratung ersetzt und im Notfall sofort
  112 zu wählen ist.
- **Prozess inhaltlicher Korrekturen:** Maßnahmen-Kategorien sind
  Config-/i18n-basiert — Korrekturen sind ohne App-Update möglich (Server-
  Konfiguration); fachlich verantwortlich: Betreuungslehrkraft der Schule +
  Betreiberin.

## 5. Ergebnis

Die App ist ein **Organisations- und Dokumentationswerkzeug** für den
Schulsanitätsdienst — kein Medizinprodukt i. S. d. MDR. Eine erneute
Abgrenzung ist bei jeder neuen Funktion nötig, die patientenbezogene
Empfehlungen enthält (Stopp-Kriterium: Empfehlungs-/Diagnosefunktion → Blocker).
