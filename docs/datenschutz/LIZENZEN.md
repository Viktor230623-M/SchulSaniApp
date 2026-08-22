# LIZENZEN — Asset- und Lizenz-Audit SchulSaniApp

**Stand:** 22.08.2026 · Ziel: jede Grafik, Font, Icon, Sound und jeder Inhalt mit
Quelle und Lizenz belegt. Ein Eintrag ohne Lizenznachweis ist ein Blocker.

## 1. Grafiken / Bilder

| Asset | Datei | Quelle | Lizenz | Status |
|---|---|---|---|---|
| App-Icon (grün/weiß, **kein Rotes Kreuz**) | `assets/images/icon.png` | selbsterstellt (Betreiber) | Eigentum Betreiber | ✅ |
| Splash-Icon | `assets/images/splash-icon.png` | selbsterstellt (Betreiber) | Eigentum Betreiber | ✅ |
| Landing-Page OG-Bild | `landing-site/og-image.png` | selbsterstellt | Eigentum Betreiber | ✅ |

## 2. Fonts

| Font | Paket | Lizenz |
|---|---|---|
| Inter (400/500/600/700) | `@expo-google-fonts/inter` | **SIL Open Font License 1.1** (OFL) — Weitergabe erlaubt, Namensschutz |

## 3. Icons

| Icon-Set | Paket | Lizenz |
|---|---|---|
| Feather | `@expo/vector-icons` (feather) | MIT |
| Ionicons | `@expo/vector-icons` (ionicons) | MIT |
| MaterialCommunityIcons | `@expo/vector-icons` (mdc) | Apache-2.0 |

## 4. Sounds

| Asset | Datei | Quelle | Lizenz | Status |
|---|---|---|---|---|
| Alarmton | `assets/sounds/alarm.wav` (16 bit, mono, 22 kHz, selbsterzeugt) | selbsterstellt (Rechteck-/Klingelton-Sequenz, kein Sample aus fremdem Werk) | Eigentum Betreiber | ✅ — vor Release einmal auditiv prüfen |

## 5. Inhalte

| Inhalt | Quelle | Lizenz/Status |
|---|---|---|
| Maßnahmen-Checkliste (Wundreinigung, Pflaster, Stabile Seitenlage, AED, …) | Eigene Formulierungen als **Dokumentations-Kategorien** (was wurde getan), keine Anleitungen | Eigentum Betreiber; fachlich abgestimmt mit Betreuungslehrkraft/DSB |
| UI-Texte (i18n DE/EN) | selbsterstellt | Eigentum Betreiber |
| Rechtstexte (Impressum, DS, AVV) | selbsterstellt nach FHH-Muster | Eigentum Betreiber |
| Demo-Daten (`services/demo/daten.ts`) | fiktive Namen | — |

## 6. Bibliotheken (Produktion, Kurzliste)

Die Abhängigkeiten laufen über pnpm; Lizenz- und CVE-Status wird durch
`pnpm run verify` (check_audit) und die Lockfile geprüft. Kernstücke:
libsodium (ISC), drizzle-orm (Apache-2.0), express (MIT), zod (MIT),
expo/react-native (MIT), react (MIT). **Keine Copyleft-Kollisionen** erwartet;
ein automatischer Lizenz-Scan (z. B. license-checker) ist als offener Punkt
notiert (siehe UNGEPRUEFT.md).

## 7. Verbote / geprüfte Ausschlüsse

- **Kein Rotes Kreuz** in Icon/Splash/Bildern (gesetzlich geschützt) — per
  Pixelscan im Gauntlet Teil 1 verifiziert (Icon ist grün/weiß).
- **Keine DRK/JRK/Malteser/Johanniter-Logos** ohne schriftliche Erlaubnis.
- **Kein Material aus DRK-Broschüren, Lehrbüchern oder Bildersuche** übernommen.

## 8. Offene Punkte

1. `alarm.wav`: auditive Endprüfung vor Release (Quelle ist selbsterzeugt,
   aber der Ton sollte einmal gehört und dokumentiert werden).
2. Automatischer Lizenz-Scan (license-checker o. ä.) im Verify-Harness ergänzen
   (Paket C1, offener Punkt → UNGEPRUEFT.md).
