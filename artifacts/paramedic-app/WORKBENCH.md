# WORKBENCH.md

Stand des UI-Umbaus. Branch `ui/apple-grade`.

**SPEC-MODUS** — kein Xcode, kein Simulator, keine Screenshots. Nichts davon ist
laufend gesehen worden. Jede Aussage hier ist eine Aussage ueber Code.

## Aktuell

| | |
|---|---|
| Phase | 0, 1 und 4 §2/§3 fertig |
| Runde | — (kein Blindvergleich moeglich) |
| Kritik | ein Durchgang, Spec-Modus, frischer Kontext |
| typecheck | gruen, workspace-weit |

## Verlauf

### Phase 0 — Bestandsaufnahme
`UI_AUDIT.md`. Kernbefund: die milchige Kopfzeile ist keine Kopfzeile.
`headerShown: false` auf allen 30+ Bildschirmen, `ScreenHeader` haengt in
`ListHeaderComponent` und scrollt mit. Hinter dem Glasknopf bewegt sich nie
etwas — das ist der Grund, nicht die Anbindung von expo-glass-effect, die
korrekt abgesichert ist.

### Phase 1 — Grundlage
`constants/tokens/` angelegt: Schriftstufen (iOS-Skala auf Systemschrift),
Abstaende, Radien mit konzentrischer Regel, Federn nach Apples Werten,
haptische Zuordnung, semantische Farben ueber `PlatformColor`.

Inter raus: 317 Verweise in 32 Dateien auf `fontWeight` umgestellt, Paket
entfernt, Splash-Screen haengt nicht mehr am Nachladen von Schriften.

Icons: `components/Symbol.tsx` zeichnet auf iOS SF Symbols, sonst Ionicons.
163 Stellen umgestellt, dazu vier Feather-Icons. Ionicons bleibt nur fuer die
Marken-Logos (Google, Microsoft, Apple) — dafuer gibt es keine SF Symbols.

`expo-linear-gradient` entfernt: der einzige Einsatz war ein aufgemalter
weisser Glanz auf der Web-Tableiste, dessen eigener Kommentar behauptete, er
bleibe ueber echtem Glas aus. Die Bedingung stand nie im Code.

### Phase 4 §3 — toter Code
`WaveBackground`, `AppContext`, `constants/colors`,
`KeyboardAwareScrollViewCompat` — repoweit keine Referenz, auch nicht in Tests.
Dazu 24 ungenutzte Importe und zwei nie aufgerufene Formatierer.

### Phase 4 §2 — Text
Acht leere Bildschirme sagten unter der Ueberschrift nur noch einmal, dass
nichts da ist. Jetzt sagen sie, was als naechstes passiert. Der Rest des
Katalogs ist fachlich und direkt geschrieben; keine SaaS-Floskeln gefunden.

## Kritik — ein Durchgang, Spec-Modus, frischer Kontext

**Urteil: FAIL.** Rubric A faellt an 6 Regeln (5, 8, 9, 11, 12, 13), Rubric B
steht bei 3/10. Der Kern des Vorwurfs ist berechtigt: `constants/tokens/` hat
genau einen Verbraucher (`WEIGHT` in notifications.tsx). Die Werte sind
geschrieben und nicht angeschlossen — die Probleme mit Schriftgroessen,
Abstaenden, Radien und Schatten stehen unveraendert im Code. Ein Tokenmodul mit
einem Verbraucher ist keine Grundlage, sondern ein Vorschlag.

Was die Kritik als sauber durchgelassen hat: Regel 1, 2, 3, 4, 6, 7, 10, 14.
Inter und der aufgemalte Glanz sind vollstaendig weg, keine haengenden Importe,
`tsc` gruen.

Daraufhin behoben:
- Der Splash verschwand seit dem Wegfall der Schriften sofort und liess den
  Ladebildschirm aufblitzen; er haelt jetzt wieder bis zur Sitzungspruefung.
- `Symbol` verdeckte den eingebauten Namen in 28 Modulen — heisst `AppIcon`.
- `rectangle.portrait.and.arrow.right` gibt es erst ab iOS 16, Ziel ist 15.1.
- Der `fallback`-Zweig von `SymbolView` greift auf iOS nie; entfernt und die
  Falle im Kopf der Datei vermerkt.
- Tippfehler "ausloest" im Leerzustand der Einsaetze.
- Die Kommentare in den Tokendateien standen in der Vergangenheit, als waere der
  Umbau durch. `UI_AUDIT.md` §E trennt Phase 1 jetzt in 1a/1b/1c.

Offen aus der Kritik, weil an den Simulator gebunden: das Anschliessen der
Tokens, `weight` an den 165 Icon-Stellen, `appleCardStyle` (Rand *und* Schatten
auf derselben Flaeche), volle Trennstriche statt Texteinzug.

## Blockiert

- **Phase 2** (Chrome, Materialien): braucht einen laufenden iOS-26-Simulator.
  Ohne ihn laesst sich Glas ueber scrollendem Inhalt nicht pruefen.
- **Phase 3** (Gauntlet, Blindvergleich): braucht beide Screenshot-Saetze.

## Offen

- `constants/tokens/` steht, aber die Bildschirme ziehen ihre Werte noch nicht
  daraus. Das Umstellen der 285 rasterfremden Abstaende und 17 Schriftgroessen
  aendert sichtbar Layout und gehoert deshalb hinter einen Simulator.
- `ThemeColors` bleibt hex-basiert. `PlatformColor` liefert ein Objekt, kein
  `string`; `withAlpha()` und Stellen wie `theme.tint + "44"` braechen still.
  Der Umbau haengt an Phase 2.
- 163 Icon-Stellen sind nie gelaufen. `SymbolView` ist eine native View, wo
  vorher ein Schriftzeichen stand — das groesste ungepruefte Risiko dieses Laufs.
