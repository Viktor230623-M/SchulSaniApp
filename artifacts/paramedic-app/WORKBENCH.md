# WORKBENCH.md — Uebergabe

UI-Umbau der paramedic-app, Branch `ui/apple-grade`, 13 Commits auf `main`.

**Alles hier ist im Spec-Modus entstanden: kein Xcode, kein Simulator, kein
einziger Screenshot.** `tsc` ist workspace-weit gruen, mehr ist nicht belegt.
Kein Punkt unter "Zu pruefen" gilt als fertig, bevor jemand ihn gesehen hat.

---

## Fertig

| | |
|---|---|
| Bestandsaufnahme | `UI_AUDIT.md` |
| Schrift | Inter raus, 317 Verweise auf `fontWeight` umgestellt, Paket entfernt |
| Symbole | `components/AppIcon.tsx`, 164 Stellen, davon 118 mit abgeleitetem Gewicht |
| Karten | `appleCardStyle` ohne Rand und Schatten |
| Trennstriche | `components/Trenner.tsx`, vier Zeilentypen eingerueckt |
| Glas | Nachbau vor iOS 26 durch deckende Systemfarbe ersetzt |
| Verlauf | `expo-linear-gradient` entfernt, aufgemalter Glanz weg |
| Toter Code | 4 Dateien, 24 Importe, 2 Formatierer |
| Text | 8 Leerzustaende sagen, was als naechstes passiert |
| Tokens | `constants/tokens/` steht — **wird noch kaum benutzt**, siehe unten |

---

## Zu pruefen — was auf dem Geraet zu sehen sein muss

### 1. Grundlinie der Symbole neben Text · das groesste Risiko

164 Stellen zeichnen jetzt `SymbolView` (native View) statt eines
Schriftzeichens. `AppIcon` gibt ihnen eine feste Box aus `size x size`, was die
Breite haelt — die vertikale Grundlinie in einer Flex-Zeile aber nicht.

Anzusehen, jeweils Symbol neben Beschriftung in einer Zeile:
- `app/settings.tsx` — `identityRow` (36er Kreis), `userRow` (36er Avatar),
  `activityRow` (28er Kachel, Symbol 14pt)
- `components/PasswordRequirements.tsx` — Haken 15pt neben 13pt-Text, acht Zeilen
  untereinander; hier faellt ein Versatz von einem Punkt sofort auf
- `components/AuthSurface.tsx:91` — 19pt-Symbol als Prefix im Eingabefeld,
  auf allen Anmeldebildschirmen
- `app/(tabs)/news.tsx:136` — Kategorie-Chip, Symbol 12pt, das kleinste im Bau
- `app/(tabs)/duty.tsx` — `statusCard`, Symbol 20pt neben 15pt-Text

### 2. Strichstaerke der Symbole

118 Stellen haben ein Gewicht aus dem Text daneben bekommen (600/700 → semibold/
bold). Zu pruefen ist die Gegenrichtung: **liest ein 12–14pt-Symbol in `bold`
klobig?** Besonders `settings.tsx` `activityRow` (14pt bold) und
`news.tsx` Chips.

Elf Stellen haben kein Textgeschwister und stehen weiter auf `regular` —
ansehen und von Hand setzen:
`settings.tsx:595`, `settings.tsx:599`, `news.tsx:606`, `notifications.tsx:78`,
`_layout.tsx:47/55/64/73/82` (Web-Tableiste), `admin/exports.tsx:183`,
`ErrorFallback.tsx:142`.

### 3. Karten ohne Rand und Schatten

`appleCardStyle` traegt nur noch Fuellung und Radius. Ob sich die Karte noch
vom Hintergrund absetzt, entscheidet allein der Farbabstand des Themas. Die
beiden engsten Paare zuerst ansehen:
- `crimson` — Karte `#121317` auf `#08090B`
- `midnight` — Karte `#0D1B2D` auf `#07111F`

**Was der deckende Fall zusaetzlich braucht, ist bewusst nicht blind entworfen.**
Reicht der Farbabstand nicht, ist die Antwort keine Rueckkehr zu Rand plus
Schatten, sondern eines von beidem: einen Ton mehr Abstand in `theme.ts`
(`card` heller bzw. dunkler ziehen), oder ein einziger, sehr flacher Schatten
ohne Rand. Das gehoert entschieden, wenn man die Karten sieht.

Unabhaengig davon stehen noch **118 eigene `cardBorder`-Verwendungen** in den
Bildschirmen, die nicht ueber `appleCardStyle` laufen. Die sind nicht angefasst.

### 4. Trennstriche

`components/Trenner.tsx` liegt absolut ueber der Zeile statt als deren Rand,
weil React Native einen `borderTopWidth` nicht einruecken kann.

Anzusehen: `app/settings.tsx` (Nutzerliste, Aktivitaetsliste),
`app/activity-log.tsx`, `app/admin/sani-activity.tsx`. Konkret drei Dinge:
- faengt der Strich genau dort an, wo der Text anfaengt
- ist er noch da (ein `overflow: hidden` am Elternteil wuerde ihn kappen)
- steht bei der letzten Zeile keiner mehr

**Nicht umgestellt**, weil sich das fuehrende Element nicht aus dem Code lesen
laesst: `settings.tsx` `identityRow` (hat kein `gap`) und `saniActivityRow`,
`privacy-request.tsx` `requestRow`, `admin/roles.tsx` `permRow`. Beim Ansehen
die Breite abmessen, dann `trennerEinzug(breite, abstand)` nachziehen.

### 5. Deckende Flaeche statt Glas vor iOS 26

Auf iOS 26 zeichnet `GlassSurface` echtes Liquid Glass, sonst
`secondarySystemBackground`. Zu pruefen auf einem Geraet **unter** iOS 26 und
auf Android: wirkt der Zahnradknopf in `ScreenHeader` absichtlich oder kaputt?

### 6. Kaltstart

Der Splash haelt jetzt bis `authStatus !== "loading"`. Zu sehen: Splash →
Inhalt, **ohne** dass der `GlassLoader` dazwischen aufblitzt. Beide Wege:
mit gespeicherter Sitzung und ohne.

### 7. Verfuegbarkeit der SF Symbols

Ziel ist iOS 15.1. Der Compiler prueft die Schreibweise, nicht ab welcher
Version es ein Symbol gibt, und `SymbolView` zeigt einen unbekannten Namen als
leere Flaeche — der `fallback`-Zweig greift auf iOS nie. Einmal auf einem
15.x-Geraet durch alle Bildschirme gehen und nach Luecken suchen.

---

## Nicht angefangen

- **Phase 2** — Kopfzeile. `headerShown: false` steht auf allen Bildschirmen
  (24 Stack-Deklarationen, inkl. der frueher vergessenen `activity-log` und
  `privacy-request`); `ScreenHeader` haengt weiter in `ListHeaderComponent`
  (news:565, missions:427, notifications:163, loa:197) bzw. als erstes Kind
  des ScrollView (duty:461) und scrollt mit. Der Weg steht in `UI_AUDIT.md`
  §C: `headerLargeTitle`, `headerTransparent`, `headerBlurEffect`, Inhalt
  darunter durchscrollen lassen. Danach faellt `ScreenHeader` weg — nicht
  aber alle Glasflaechen: `GlassSurface` steht an drei Stellen (Zahnrad in
  ScreenHeader, Plus-Knopf in news, Filter-Chips in news ×4). Nur das
  Zahnrad stirbt mit dem Header; Plus-Knopf und Chips liegen unabhaengig
  davon im Scroll-Inhalt.
- **Phase 3** — Gauntlet mit Blindvergleich. Braucht beide Screenshot-Saetze.
- **Die Tokens anschliessen.** `TYPE`, `SPACE`, `RADIUS`, `innererRadius`, die
  Federn, `haptik` und `semantischeFarben` haben zusammen drei Verbraucher.
  Im Code stehen weiter 18 Schriftgroessen (Lesegroesse 17 genau einmal),
  285 rasterfremde Abstaende, 20 Radien und 88 direkte `Haptics.*`-Aufrufe.
  Das verschiebt Layout und gehoert hinter einen Simulator.
- **Dynamic Type.** Kein `allowFontScaling`, keine Behandlung von `fontScale`,
  62 feste Hoehen um Text herum.
- `GlasTabLeiste` hat einen BlurView-Zweig fuer iOS, rendert aber nur im Web.

---

## HANDOFF — getroffene Entscheidungen

Nicht neu aufrollen ohne neuen Grund. Jede Zeile hat einen.

### `ThemeColors` bleibt hex, `PlatformColor` liegt daneben

Rubric B verlangt semantische Systemfarben. Umgesetzt ist das als **zusaetzliche
Schicht** (`constants/tokens/colors.ts`), nicht als Ersatz. Zwei Gruende:

1. Die App hat acht vom Benutzer waehlbare Themen. `PlatformColor` kennt nur
   Hell und Dunkel — sechs davon lassen sich damit nicht ausdruecken.
2. `PlatformColor` liefert ein undurchsichtiges Objekt, keinen `string`.
   `ThemeColors` ist ueberall als `string` typisiert, `withAlpha()` zerlegt den
   Hex-Wert per Regex, und in `news.tsx` steht `theme.tint + "44"`. Ein
   Austausch braeche beides **still**, ohne Compilerfehler.

Wer das aufloest, faengt bei `withAlpha` und den String-Verkettungen an, nicht
bei den Farben.

### Kein `letterSpacing`, nirgends

Weicht bewusst von "Large Title traegt negative Laufweite" ab. Ohne `fontFamily`
zeichnet iOS San Francisco und wechselt ab 20pt selbst auf den enger gesetzten
Display-Schnitt. Die Laufweiten in Apples Design-Tabelle bilden genau diese
Korrektur fuer Figma nach; im Code kaemen sie obendrauf und machten grosse Titel
doppelt eng. Die Vorgabe beschreibt das Ziel, die Systemschrift erreicht es
allein.

### Kein `fontFamily`, nur `fontWeight`

Gleicher Grund. Eine mitgelieferte Schrift wirft die optischen Schnitte weg.
Nebeneffekt: der Splash haengt nicht mehr am Nachladen von Schriften, das
Zeitlimit fuer haengende Schulnetze ist damit hinfaellig.

### Karten ohne Rand **und** ohne Schatten

Beides zusammen auf derselben Flaeche ist das sicherste Zeichen fuer einen
Web-Baustein. Apples gruppierte Listen setzen sich allein ueber den Farbwert
ab. Vorher lagen `shadowOpacity 0.14 / shadowRadius 18` plus 1pt Rand auf jeder
Karte in neun Dateien. Falls der Farbabstand irgendwo nicht traegt: siehe
Punkt 3 oben — **eines** von beidem, nicht wieder beides.

### `TRENNER_EINZUG` ist eine Rechnung geworden, keine Zahl

Ursprünglich eine feste 16. Das war falsch: der Einzug ist die Breite des
fuehrenden Elements plus dessen Abstand zum Text, und die ist je Zeile anders
(36+10, 32+12, 28+10). Deshalb `trennerEinzug(breite, abstand)`.

### Der Strich liegt absolut, nicht als Rand

React Native kann einen `borderTopWidth` nicht einruecken. Die Alternative
waere gewesen, jede Zeile umzubauen — das haette ihr Layout verschoben, blind.

### Deckende Flaeche statt Glas-Nachbau

Vor iOS 26 stand eine `BlurView` mit weisser Tint-Schicht und hellem Haarrand
darueber. Genau diese Kombination sieht milchig aus statt glaesern: echtes Glas
holt seine Kante aus der Brechung, nicht aus einem aufgemalten Rand. Eine
ehrliche deckende Flaeche ist besser als eine schlechte Nachahmung. `blur`,
`tint` und `rand` sind damit aus `constants/glass.ts` gefallen.

### Die Komponente heisst `AppIcon`, nicht `Symbol`

`Symbol` verdeckte den eingebauten JS-Namen in 28 Modulen. Nichts benutzt dort
heute `Symbol.iterator`, es kompilierte — aber es lag als Mine herum.

### `headerShown: false` gilt jetzt auch fuer `activity-log` und `privacy-request`

Beide waren die einzigen Bildschirme ohne Deklaration — native-stack zeigt
dann standardmaessig einen Header. Er stand also ueber einem Bildschirm, der
mit `useTopPad()` selbst Abstand haelt: doppelter Abstand oben, und die
Standardfarbe weiss in jedem Thema. Beide haben einen eigenen Zurueck-Knopf
(`router.back()`), der native Header war nur Duplikat. Seit der Korrektur
stimmt die Aussage „die App hat keine Navigations-Chrome bis auf die
Tab-Leiste" wirklich.

### `calendar.badge.clock` bleibt der LoA-Tab, bewusst ohne Paar

Die anderen vier Tabs wechseln zwischen Outline und Fill. Fuer `calendar`
gibt es aber kein `.fill` — SF Symbols kennt nur `calendar`, `calendar.circle.fill`
und die Badge-Varianten. Ein Paar gaebe es nur mit anderer Glyphe. Apple
laesst Symbole ohne Fill-Variante in der Tab-Leiste unverwechselt und traegt
den aktiven Zustand ueber die Tint-Farbe, wie `magnifyingglass` in den
eigenen Bars. Verfuegbarkeit: `calendar.badge.clock` ist SF Symbols 2.0,
iOS 14 — innerhalb des 15.1-Ziels (nachgeschlagen in
`sf-symbols-typescript`, die Typunion ist versioniert). Die fruehere Zeile
in dieser Uebergabe, alle Tabs traegten ein default/selected-Paar, ist um
diese Ausnahme zu ergaenzen.

### Der Zurueck-Pfeil in `privacy-request` ist kein Textzeichen mehr

Ein `‹` als Back-Glyph ist genau der Web-Baustein-Tell, den der Umbau
entfernt. Der Unicode-Sweep der UI_AUDIT hat typografische Zeichen nicht
erfasst — geprueft wurde auf Emoji, nicht auf „irgendein Sonderzeichen als
Icon". Seit dem Fix zeichnet auch dieser Knopf `AppIcon chevron.left`, wie
in `settings` und `activity-log`.

### `fallback` an `SymbolView` ist entfernt

Der Zweig greift nur, wenn es gar keine native View gibt, auf iOS also nie. Er
stand genau an der Stelle, die er haette schuetzen sollen, und war dort
unerreichbar. Statt dessen die Regel: jeder eingesetzte Name muss bis iOS 15.1
zurueckreichen.

### Ionicons bleibt fuer drei Symbole

Google, Microsoft und Apple als Anmeldewege in `login.tsx` und `settings.tsx`.
SF Symbols enthaelt keine fremden Markenzeichen. Ueberall sonst traegt Ionicons
nur noch Android und Web, innerhalb von `AppIcon`.
