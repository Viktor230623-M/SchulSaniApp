# Berichte: Status und Sichtbarkeit

## Problem

The current reports list places two rows of equally styled controls above the content. The first row chooses status. The second chooses ownership and appears only for people with `reports.read_all`. The rows have different option counts, widths, and selected treatments, which makes the page feel uneven. Source: `artifacts/paramedic-app/app/(tabs)/reports/index.tsx`.

## Product direction

Product: School first aid responders document incidents and leadership reviews them.

Character: calm, exact, accountable.

World: a clinical record, with information arranged for scanning rather than decoration.

Moment: the report title, location, and state make each record recognizable at a glance.

Signature: status is a quiet navigation line; the current owner scope is stated in the collection heading.

Concept: Each report should read like a clear record in a dependable register.

This rules out two rows of colored chips and decorative badges for information already stated by the section.

## Directions

See [comparison.html](comparison.html) for three rendered sketches with synthetic content.

1. A: A status line for Offen, Abgeschlossen, Archiv and a Meine Berichte heading menu. Recommended because frequent status switches remain visible while ownership is still legible.
2. B: One menu for the full combination. It is compact but hides frequent status navigation and multiplies choices.
3. C: One long list with status sections and a separate archive route. It removes filtering but may become inefficient for long lists.

## Implementation constraints

Status and ownership remain independent state variables. `reports.read_all` gates Alle and Archiv. The server treats archived records separately from current records. The current loading error must remain distinct from an empty list. Empty text should name both current status and ownership. Support German and English, light and dark, Dynamic Type, VoiceOver, narrow phones, and iPad. This file records design research only; it does not change the app.

The current screen defaults leadership to Alle, because its `mine` state is initialized to false for `reports.read_all`. The sketches use the same default. For responders without that permission, the scope heading would be plain text and Archiv would be absent. The comparison currently demonstrates only German, light theme, and a compact phone. It is not a verified native layout.

## Critique

A fresh UI critic scored A at 7/10, B at 5/10, and C at 6/10. A gives frequent status switches a visible place without a second row of chips. Its main risk is crowding at narrow widths or large text. The sketch was updated after critique with working status selection, menus, archive preview, focus styling, and selected state. Further native evaluation is needed before app implementation.

## Decision and implementation

The user chose direction B with a vertical picker over a blurred page. Luna planned the interaction, then Astra implemented a compact current view trigger and a single vertical picker in the app. Status and ownership remain independent state variables. The picker groups the three status choices above the ownership choices, with Archive and ownership choices shown only to users with `reports.read_all`. This supersedes the earlier recommendation of A. The rendered native layout and screen reader interaction still need device verification.

## Apple references

* [Segmented controls](https://developer.apple.com/design/human-interface-guidelines/segmented-controls)
* [Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars)
* [Menus](https://developer.apple.com/design/human-interface-guidelines/menus)
* [Searching](https://developer.apple.com/design/human-interface-guidelines/searching)
* [Sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars)
