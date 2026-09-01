# UI_AUDIT.md — paramedic-app

Phase 0 of the Apple-grade UI refactor. UI layer only; no behavior changes.

> **Stand: Phase-0-Snapshot.** Der Umbau hat seither einiges ueberholt (Inter
> raus, SF Symbols statt Ionicons, Karten ohne Rand und Schatten, deckender
> Glas-Fallback). Wo Audit und `WORKBENCH.md` sich widersprechen, gilt die
> Uebergabe. Zwei Zahlen hier sind auch im Moment falsch: Es sind drei
> `GlassSurface`-Stellen, nicht zwei, und `headerShown: false` stand nur auf
> 22 Bildschirmen — `activity-log` und `privacy-request` haben es inzwischen
> nachbekommen.

**Mode: SPEC.** No Xcode is installed on this machine (Command Line Tools 14.3.1 only,
no `simctl`, no simulator, no iOS 26 runtime). Every finding below comes from reading
code, not from looking at pixels. Phases 2 and 3 of the master prompt are gated and
not attempted.

Stack verified from `package.json`: Expo SDK `54.0.37`, React Native `0.81.5`,
expo-router `6.0.24`, React `19.1.0`. `expo-glass-effect@0.1.10` and `expo-symbols@1.0.8`
are already installed.

---

## A. Surface inventory

33 screens, 15 shared components. Ranked by how often a user sees them.

### Tier 1 — every session

| Surface | File | Lines | Purpose |
|---|---|---|---|
| News feed | `app/(tabs)/news.tsx` | 1037 | Announcements, meetings, read-state |
| Duty roster | `app/(tabs)/duty.tsx` | 871 | Shift days, open shifts, emergency call |
| Missions | `app/(tabs)/missions.tsx` | 613 | Incident list, doc entry |
| Absence (LoA) | `app/(tabs)/loa.tsx` | 426 | Leave requests |
| Notifications | `app/notifications.tsx` | 260 | Push history (Glocke in den Tab-Koepfen) |
| Tab chrome | `app/(tabs)/_layout.tsx` | 142 | NativeTabs (iOS/Android) / `GlasTabLeiste` (web) |

### Tier 2 — regular

| Surface | File | Lines |
|---|---|---|
| Settings | `app/settings.tsx` | 1374 |
| Report detail | `app/report/[id].tsx` | 1143 |
| Report list | `app/report/index.tsx` | 289 |
| Login | `app/login.tsx` | 656 |
| Activity log | `app/activity-log.tsx` | 309 |

### Tier 3 — onboarding, one-shot (12 screens)

`start`, `registrieren`, `schul-code`, `schul-id`, `lizenz`, `email-bestaetigen`,
`freischaltung-warten`, `name-bestaetigen`, `passwort-vergessen`,
`passwort-zuruecksetzen`, `passwort-wechseln`, `entsperren`.

### Tier 4 — admin, rare (5 screens)

`admin/roles` (640), `admin/sani-activity` (415), `admin/exports` (332),
`admin/crypto` (287), `privacy-request` (282), `konto-loeschen` (135).

### Shared components

`AppleSurface` (card style fn, 9 consumers), `AuthSurface` (8), `GlassLoader` (9),
`MedicalCross` (10), `GlasTabLeiste` (web tab bar), `ScreenHeader` (5 tabs),
`GlassSurface` (2), `BodyMap`, `ChipTextField`, `DatePickerField`,
`PasswordRequirements`, `ErrorBoundary`, `ErrorFallback`, `AppGateScreen`.

Dead on arrival, 0 consumers each: `WaveBackground`, `KeyboardAwareScrollViewCompat`,
and outside `components/`, `context/AppContext.tsx` and `constants/colors.ts`.

---

## C. The milky bar — diagnosis

Taken out of order because it reframes the rest.

**None of the five candidates in the brief is the cause. The actual cause is that
there is no bar.**

### The evidence

`app/_layout.tsx` sets `headerShown: false` on every screen in the stack — 24
declarations, no exceptions. (`activity-log` and `privacy-request` were the
two exceptions at audit time; both got the option in a later commit. Each
already draws its own back button and top padding, so the native header that
defaulted on was duplication.) `app/(tabs)/_layout.tsx` sets `headerShown: false` on the
tabs navigator too, with the comment *"Kein globaler Header: jeder Bildschirm haelt oben
mit useTopPad() selbst Abstand."* There is not one native navigation bar in the app.

What looks like a top bar is `components/ScreenHeader.tsx` — a plain flex row holding a
`<Text>` title and a settings button. And it is mounted **inside the scroll content**:

- `app/(tabs)/news.tsx:570` — inside `ListHeaderComponent`
- `app/(tabs)/missions.tsx:430` — inside `ListHeaderComponent`
- `app/notifications.tsx` — inside `ListHeaderComponent`
- `app/(tabs)/loa.tsx:200` — inside `ListHeaderComponent`
- `app/(tabs)/duty.tsx:464` — first child of the `ScrollView`'s content

`ListHeaderComponent` is the first row of the list. It scrolls away with everything else.

### Why that reads as milk

The only glass in the header is the 44×44 settings button —
`ScreenHeader.tsx:49`, `<GlassSurface variant="headerButton">`. Three things are wrong
with it, in descending order of blame:

1. **Nothing ever passes underneath it.** The button scrolls *with* the list, so the
   pixels behind it are constant: the flat `theme.background` fill from
   `news.tsx:559`. Section 7 of the brief states this exactly — glass over a static
   background is a translucent rectangle by definition. It is the whole cause, and no
   blur tuning touches it.

2. **It is glass on content, not on chrome.** Rubric A #11, and Section 4's "never on
   content itself." A `GlassView` inside a `FlatList` row is not a navigation layer.
   Apple's HIG reserves the material for chrome floating above content.

3. **The pre-iOS-26 fallback is the documented fake.** `GlassSurface.tsx:66-78`: a
   `BlurView` with a white tint layer (`withAlpha("#FFFFFF", 0.10)`) *and* a hairline
   white border stacked on top. That is precisely the "expo-blur with a white overlay"
   pattern the brief names as the fake, plus the hairline border it calls a web tell.

The `expo-glass-effect` integration itself is **correct** — `isLiquidGlassAvailable()`
guard (`GlassSurface.tsx:10`), a real opaque fallback for Android/web, and
`useReduceTransparency()` honored (`GlassSurface.tsx:40`). The API usage is not the
defect. The defect is *where* it is being applied.

### What is genuinely good already

`app/(tabs)/_layout.tsx` is close to right: real `NativeTabs`, SF Symbols with
`default`/`selected` pairs, `minimizeBehavior="onScrollDown"`, `DynamicColorIOS` labels,
and an explicit comment that `backgroundColor`/`blurEffect` are deliberately omitted so
the system draws its own glass. The **bottom** chrome is Apple-grade. The **top** chrome
does not exist.

### The fix (Phase 2 — gated, not attempted)

Replace `ScreenHeader` with the native stack header: `headerLargeTitle: true`,
`headerTransparent: true`, `headerBlurEffect`, and let content scroll beneath it. That
buys the large-title collapse, the scroll edge effect, and real material for free, and
deletes `ScreenHeader` — its gear is one of three `GlassSurface` sites; the news add
button (`news.tsx:599`) and the filter chips (`news.tsx:639`, four instances) are
separate scroll content and survive. It cannot be verified without a simulator, so it
stays out of this run.

---

## B. Slop findings — Rubric A

Severity: **HIGH** = visible on Tier-1 surfaces every session. **MED** = visible but
localized. **LOW** = code-level.

### Rule 10 — webfont type stack and generic icon set · **HIGH**

The single largest tell in the app.

- `app/_layout.tsx:1-7` — `@expo-google-fonts/inter`, four weights bundled.
- **316 `Inter_*` references across 32 files.** Every text style in the app names a
  bundled webfont. San Francisco is never used.
- `ScreenHeader.tsx:61` — `fontSize: 28, fontFamily: "Inter_700Bold"`.
- **124 `<Ionicons>` uses across 27 files**, plus 3 `MaterialCommunityIcons`.
  `expo-symbols` is a declared dependency with **0 uses** — installed and never wired up.

### Rule 12 — no hierarchy, wrong type scale · **HIGH**

Font sizes present, by frequency:

```
13pt ×84   12pt ×51   14pt ×65   16pt ×33   11pt ×33   15pt ×31
18pt ×14   28pt ×12    9pt ×2    10pt ×3    17pt ×1   ...17 distinct sizes
```

iOS Body is **17pt**. It appears **once in the entire app**. The dominant size is 13pt —
Apple's *Footnote*. The app is set roughly two steps below the platform's reading size
throughout, which is the web-app scale (13/14/16), not the iOS scale. Hierarchy is
carried by size alone across 17 arbitrary steps rather than by weight across a fixed
scale of 11.

### Rule 13 — spacing off any scale · **HIGH**

Of ~700 padding/margin/gap literals, **285 are off the 4pt grid**:

```
10pt ×79   14pt ×56   6pt ×50   2pt ×34   3pt ×15   9pt ×8   11pt ×8
5pt ×5    13pt ×5    15pt ×5   18pt ×2   22pt ×2   7pt ×6
```

All inline in `StyleSheet.create` blocks, none from a token module.

### Rule 8 — one radius everywhere, off-scale · **MED**

**20 distinct `borderRadius` values.** The long tail is arbitrary: 13, 9, 5, 3, 17, 15,
22, 26, 44. No concentric relationship anywhere — `AppleSurface.tsx:10` hardcodes
`borderRadius: 20` for every card regardless of its padding or its children's radii.

### Rule 9 — shadows on everything · **MED**

27 shadow declarations. `AppleSurface.tsx:11-15` puts
`shadowOpacity 0.14 / shadowRadius 18 / offset y4 / elevation 2` on **every card in the
app** — 9 consumer files — *plus* a 1pt `borderColor` border. Apple's grouped list rows
have neither. A shadow and a border on the same surface is the "web component" read.

### Rule 5 — cards for everything · **MED**

`appleCardStyle()` is applied across 9 files as the default container for any block of
content, not only for independently actionable items. Combined with Rule 9, every block
floats one layer above the page.

### Rule 3 — decorative glow that responds to nothing · **MED**

`GlasTabLeiste.tsx:230-241` — a `LinearGradient` white "specular sheen" over the web tab
bar. Its own comment says *"Ueber dem nativen Glas bleibt er aus — der Glass-Effekt
bringt seinen eigenen Glanz mit"* ("over native glass it stays off"), but the JSX is
wrapped in a bare `{( ... )}` and renders **unconditionally**. The comment describes a
condition that was never written. This is the only use of `expo-linear-gradient` in the
app.

### Rule 11 — glassmorphism on content · **HIGH**

See section C. `ScreenHeader.tsx:49` (gear), `news.tsx:599` (add button) and
`news.tsx:639` (filter chips, four instances) — all three `GlassSurface` sites are
inside scroll content.

### Rule 18 — dead code · **MED**

- `components/WaveBackground.tsx` — 48 lines, **zero consumers**. Includes a
  hand-rolled `adjustColor()` hex-math helper and three decorative SVG wave paths
  (itself Rule 3 material, had it been reachable).
- `context/AppContext.tsx` — 176 lines, zero references anywhere in the repo.
- `constants/colors.ts` — 41 lines, never imported; duplicates `theme.ts`.
- `components/KeyboardAwareScrollViewCompat.tsx` — 29 lines, zero consumers.
- `expo-symbols` — declared, never imported.

### Rule 6, 7, 14 — **not found.** No colored left-border accent bars, no decorative
status dots, no centered mega-padded hero cards.

### Rule 1, 2, 4 — **clean.**

No purple/indigo gradients anywhere. The only gradient is the white sheen above. No
neon-on-dark stacking in the shipping themes. **No emoji used as icons, bullets, or
markers** — a full Unicode sweep of `app/` and `components/` returned nothing.

### Rules 15-17 (copy) — see Phase 4 §2 below.

### Rule 19 — same pattern three ways · **MED**

Three parallel glass implementations coexist: `GlassSurface` (expo-glass-effect +
BlurView fallback), `GlasTabLeiste`'s internal `Glasflaeche` (BlurView + backdrop-filter
+ gradient), and `appleCardStyle` (opaque + border + shadow). Three answers to "what is
a raised surface."

---

## D. Foundation gap

### Exists today

- `constants/theme.ts` — 8 hand-authored palettes (`light`, `dark`, `red`, `teal`,
  `crimson`, `midnight`, `sunset`, `amethyst`), 23 keys each, **every value a hardcoded
  hex**, plus `withAlpha()` and a luminance-based `istDunklesThema()`.
- `constants/colors.ts` — a **second, older** color module. Exports a `light`-only
  default and a 5-key `Colors`. Overlaps `theme.ts` and is a duplicate source of truth.
- `constants/glass.ts` — 4 glass variants with radius/blur/tint/border. The one real
  token module in the codebase.
- `hooks/useScreenInsets.ts` — exports `SEITENRAND = 16` and `useListPadding()`. The
  only spacing constant in the app.

### Missing entirely

| Token family | State |
|---|---|
| Semantic color | **None.** `PlatformColor()` used **0 times**; `DynamicColorIOS` once (`(tabs)/_layout.tsx:99`). No `label`/`secondaryLabel`/`separator`/`systemGroupedBackground`. |
| Type scale | **None.** 17 ad-hoc sizes + a bundled webfont. |
| Spacing scale | **Almost none.** One constant (`SEITENRAND`); 285 off-grid literals. |
| Radii | **None.** 20 ad-hoc values. |
| Elevation | **One** hardcoded shadow spec in `appleCardStyle`. |
| Motion | **None.** No spring config module. `useReducedMotion` used only in `GlasTabLeiste`. |
| Haptics | **Unmapped.** `expo-haptics` called ad hoc at individual call sites. |

### Note on the 8 themes

`theme.ts` is a user-facing theme picker, not a light/dark pair. `PlatformColor` cannot
express six of these palettes — the system semantic colors only track light/dark. The
foundation therefore has to keep the custom palettes and use `PlatformColor` for the
light/dark pair, which is the only place it is semantically correct. This is a real
constraint the brief's Rubric B does not anticipate, and it is flagged rather than
resolved unilaterally.

---

## E. Plan

| Phase | Scope | Status |
|---|---|---|
| 0 | This document | done |
| 1a | Rip out Inter; drop `expo-linear-gradient`; Ionicons → SF Symbols | done |
| 1b | Token module written (color, type, spacing, radii, motion, haptics) | written, **not adopted** |
| 1c | Screens rewired onto the tokens | **GATED — moves layout, needs a simulator** |
| 2 | Chrome and materials — native header, large titles, scroll edge effect | **GATED — no simulator** |
| 3 | Gauntlet per surface, blind A/B | **GATED — no reference screenshots, no simulator** |
| 4 §2 | Copy pass | **runs now** |
| 4 §3 | Dead-code sweep | **runs now** |
| 4 §1, §4, §5, §6 | Cross-screen consistency, a11y, Android, screenshot set | not in scope this run |

Phase 3's surface order, for when it is ungated: news → duty → missions → loa →
notifications → settings → report/[id] → login.
