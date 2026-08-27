# WORKBENCH.md

Live state of the Apple-grade UI refactor. Branch `ui/apple-grade`.

**Mode: SPEC** — no Xcode, no simulator, no screenshots. Nothing in this run has been
seen running. Every claim below is a code-level claim.

## Current

| | |
|---|---|
| Phase | 0 complete → starting 1 |
| Surface | foundation (not a screen) |
| Round | — |
| Last critic verdict | none yet |
| tsc | green (baseline) |

## Log

### Phase 0 — Audit · done
`UI_AUDIT.md` written. Headline finding: the milky bar is not a bar. `headerShown: false`
on all 30+ screens; `ScreenHeader` is mounted inside `ListHeaderComponent` and scrolls
with the content, so nothing ever passes under its glass button. Cause is placement, not
the `expo-glass-effect` integration, which is correctly guarded.

Other HIGH findings: 316 `Inter_*` refs (Rule 10), iOS Body 17pt used exactly once out
of 17 distinct sizes (Rule 12), 285 off-grid spacing literals (Rule 13).

## Blocked

- **Phase 2** (chrome/materials) — needs a booted iOS 26 simulator to verify glass over
  scrolling content. No Xcode installed.
- **Phase 3** (gauntlet) — needs both the Apple reference set and screenshots of our
  build. Neither is obtainable here.

## Next

Phase 1, sequential, single owner: color → type → spacing/radii → motion/haptics →
tokens module.
