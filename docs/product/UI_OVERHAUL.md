# Interface overhaul register

Started 2026-10-18. This is the shared list for redesign, navigation remapping and interaction overhauls. Refer to an item by its permanent ID, for example `UX001`. Add findings here as they arise rather than scattering them across chats.

## Direction

SchulSaniApp should feel calm, familiar and dependable during school first aid work. Use ordinary platform navigation, clear titles, readable grouped content and predictable actions. Motion explains an action or a state change. Scrolling should not make essential controls compete for attention.

Use the Apple design skill for response, restraint, interruptibility and spatial consistency. Keep platform conventions where they help. Translucency and bounce are optional tools, not requirements for an Apple style interface.

The user delegated the first header choice on 2026-10-18: choose the more Apple appropriate option. The chosen direction is a compact native title bar that stays the same size while scrolling, with existing actions and back navigation preserved.

## Register

Priority P1 means the next interface work, P2 means the following pass, P3 means a later investigation. Status describes evidence: identified, proposed, implemented awaiting device review, partially verified, or verified. Do not mark native interaction work verified based only on a web build or a typecheck.

| ID | Priority | Area | Finding and intended outcome | Status |
|---|---|---|---|---|
| UX001 | P1 | Top navigation | Shared native headers enabled collapsing large titles. Replace them with compact, opaque native bars that retain title size and actions while scrolling. Preserve back navigation, themes and automatic content insets. | Partially verified on iOS 27.1; accessibility and appearance review open |
| UX002 | P1 | Bottom navigation | Native tabs minimized on downward scroll while the new top bar stayed still. Set `minimizeBehavior="never"` so both navigation areas remain stable and reachable during scrolling. | Partially verified on iOS 27.1; accessibility and appearance review open |
| UX003 | P1 | Motion consistency | Previously web tab feedback, duty controls and absence segments used independent springs and durations. The affected controls now follow the shared motion policy below. | Implemented; focused tests and normal motion web interaction passed; native review open |
| UX004 | P1 | Reduced motion | MedicalCross previously pulsed without an explicit reduced motion check or cleanup. It now cancels and resets; duty feedback and absence segments retain static state under the live preference. | Implemented; preference and pulse lifecycle tests passed; native runtime review open |
| UX005 | P2 | Tab selection | Reduced motion previously cleared the web selected pill together with decorative lift. A dedicated selected opacity now preserves the final selected state. | Implemented; selected state regression tests passed; live reduced motion browser and native review open |
| UX006 | P2 | Surfaces | Review where GlassSurface is used for content versus navigation. Prefer ordinary grouped rows and solid cards for reading and forms; reserve materials for useful hierarchy. Check both themes and reduced transparency. | Proposed |
| UX007 | P2 | Typography and layout | Native titles and custom web headings follow different typography. Inventory heading, body, caption and spacing roles. Check system typography as an option, long German labels and large text before changing the font. During the 2026-10-19 enlarged text review, duty labels including the status hint, add shift action and join action visibly clipped. Reproduce at a recorded Dynamic Type category before changing layout. | Duty controls now wrap and grow; narrow German and English web checks passed; native Dynamic Type review open |
| UX008 | P2 | Navigation remapping | Reconcile the implemented screen hierarchy against FEATURE_SIMPLIFICATION_MATRIX.md. In particular, duty/index.tsx still contains a duty status toggle although the matrix assigns that live workflow to Einsätze. Confirm whether a duplicate is intentional before moving anything. | Identified |
| UX009 | P2 | Modal and feedback behavior | Inventory dialogs, sheets, date pickers, alerts and haptics. Give equivalent tasks equivalent presentation and dismissal paths. Tie feedback to press, commit, success or failure deliberately. | Proposed |
| UX010 | P2 | Loading and recovery | Review GlassLoader and each screen's loading, empty, error and offline states together. Avoid decorative loops that hide progress or interrupt reading; preserve useful feedback without movement. | Proposed |
| UX011 | P2 | Accessibility and contrast | Verify text and icon contrast for each theme, stable focus, named controls and at least 44 point touch targets. Check VoiceOver and keyboard navigation. Measured green #22C55E against the light header #F7F7F9 is 2.13:1, below the 3:1 icon requirement. It measures 8.28:1 against the dark header. Keep this separate from the passing title text contrast. | Shared upper controls now use solid themed surfaces; both theme contrast tests and web alignment checks passed; full accessibility review open |
| UX012 | P3 | Platform parity | Compare iPhone, iPad, Android, narrow web and desktop for action placement, title hierarchy, safe areas and scroll behavior. Match meaning and behavior while retaining useful platform conventions. | Proposed |
| UX013 | P1 | iOS 27 build compatibility | The current Expo SDK 54 template lacks the UIKit scene lifecycle required for an app built with Xcode 27. Plan an Expo upgrade with scene support before using the iOS 27 SDK for release builds. Until then, compile with Xcode 26 for simulator review. | Identified |

## Motion policy

The duty status action, custom web tabs, absence segments and MedicalCross now follow this policy. Other consumers remain subject to the wider interface audit.

* Keep navigation chrome stable during ordinary scrolling. Content follows native scrolling without extra parallax, title morphing or decorative scale.
* Respond on press immediately. Use subtle color or opacity feedback, with a short release of about 100 to 150 ms. Avoid shrinking ordinary controls by 12 percent or making a status toggle bounce twice.
* Use native navigation transitions where possible. The custom tab selection fades and absence segment position changes share a 140 ms timing without overshoot. Reduced motion assigns the final selection immediately.
* Reserve bounce for a direct gesture that carries momentum. New input must be able to redirect an interaction without waiting for an animation to finish.
* Use one shared selection behavior for segmented controls. Persistent selection must remain visible with reduced motion enabled.
* Keep related visual and haptic feedback tied to the same event. A success haptic confirms the successful operation, not merely the beginning of a request.
* Reduced motion replaces travel, pulses and bounce with a static state or brief opacity change. Reduced transparency uses solid surfaces. Neither setting removes state information.
* Introduce shared motion constants only alongside their actual consumers. Keep the existing Reanimated and native navigation libraries; this work needs no new animation package.

## Evidence and implementation map

Paths below are relative to the repository root. The initial findings come from source inspection, not a recorded device session.

| Area | Source |
|---|---|
| Shared native header | `artifacts/paramedic-app/components/nativeTabHeader.ts` |
| Web header and native suppression | `artifacts/paramedic-app/components/ScreenHeader.tsx`, `components/TabScreenHeader.tsx` |
| Native tabs | `artifacts/paramedic-app/app/(tabs)/_layout.tsx` |
| Web tab animation | `artifacts/paramedic-app/components/GlasTabLeiste.tsx` |
| Duty toggle and haptics | `artifacts/paramedic-app/app/(tabs)/duty/index.tsx` |
| Absence segment animation | `artifacts/paramedic-app/app/(tabs)/duty/absences.tsx` |
| Pulse and loading | `artifacts/paramedic-app/components/MedicalCross.tsx`, `components/GlassLoader.tsx` |
| Surface and accessibility preference | `artifacts/paramedic-app/components/GlassSurface.tsx`, `hooks/useReduceTransparency.ts` |
| Insets | `artifacts/paramedic-app/hooks/useScreenInsets.ts` |
| Existing product mapping | [Feature simplification matrix](FEATURE_SIMPLIFICATION_MATRIX.md) |

Some secondary paths in this table share the `artifacts/paramedic-app/` prefix of the first path in their cell.

## Acceptance and review

UX001 verification on 2026-10-18: app TypeScript checking and `git diff --check` passed. Header title contrast against its solid background measures 16.58:1 in the light theme and 18.05:1 in the dark theme. An iOS JavaScript and Hermes bundle was exported using the public example configuration. A native Xcode 26.4.1 simulator build succeeded and launched on iOS 27.1. The subsequent transcript records visual scroll checks on missions and duty, with compact headers and stable bottom tabs. VoiceOver and large text checks remain open.

Simulator setup on 2026-10-18: Siniulator 1.2.1 from the maintainer's GitHub release is installed at `~/Applications/Siniulator.app`; its published SHA256 checksum, code signature and macOS notarization assessment passed. Xcode 27.1 and iOS 27.1 are installed. That runtime currently exposes the iPhone Duo device, which the user accepted in place of an iPhone 18 Pro Max. The iOS 27 SDK requires a scene lifecycle; Expo 54 cannot provide it. Official Apple silicon Xcode 26.4.1 and its matching simulator build platform were installed alongside Xcode 27.1. The current app built with the iOS 26.4 SDK, then installed and launched on the iOS 27.1 Duo. The demo uses synthetic data. The user asked the agent to perform subsequent interface checks.

The demo bundle loaded and the app process remained running. The unsigned local debug build logged a nonfatal notification registration error about a missing Keychain entitlement. The Mac initially locked, preventing Siniulator screen inspection. After the user unlocked it, the transcript records a successful mission list swipe and duty scrolling in both directions with both bars stable. Absences and notifications retained compact titles, and their back buttons returned to the parent screen. The session reached appearance testing before a usage limit interrupted it; that coverage was not confirmed. After the UX002 edit, app TypeScript checking and `git diff --check` passed.

### Verification continuation, 2026-10-19

Evidence from the previous Codex transcript is distinguished from checks run in this continuation. The transcript is `01a15157-d713-7681-898b-5d5521550944`, titled "Review Claude Code transcripts". Its last completed interaction notes cover missions, duty, absences and notifications. They do not establish complete theme or accessibility coverage.

| Check | Evidence | Result |
|---|---|---|
| Missions scroll with compact header and stable tabs | Previous transcript | Passed for the recorded swipe |
| Duty scroll in both directions | Previous transcript | Both bars remained visible |
| Absences and notifications back navigation | Previous transcript | Returned to the parent screen |
| App TypeScript checking | Fresh continuation run | Passed |
| `git diff --check` | Fresh continuation run | Passed |
| App themes | Fresh iPhone 18 Pro Max, iOS 27.0 review | Missions and settings viewed in light and dark; other screens viewed in dark |
| Reduced motion | Fresh system setting enabled and confirmed | Reports, duty and news tabs opened; absences and notifications opened and returned; mission scrolling passed in both directions |
| Larger text | Fresh system setting and app review | Duty label clipping observed; exact category and full 200 percent coverage remain open |
| VoiceOver | Enabled in simulator and focus observed in missions | Complete navigation and spoken output review remain open; VoiceOver restored to off |
| Automated accessibility scan and keyboard navigation | No completed scan or interaction evidence | Open |
| Other device sizes, iPad and Android | No completed interaction evidence | Open |

The demo Metro server was restarted on localhost port 8081 using synthetic demo mode. Siniulator reported `com.apple.coredevice.feature.remote.hid.digitizer` activation timeout. The Xcode 26 Simulator interface displayed the Duo incorrectly. The matching Xcode 27 DeviceHub interface connected, but the Duo view still clipped the legacy app. The already installed iOS 27.0 iPhone 18 Pro Max was therefore used for the remaining checks. The Duo was shut down before the Pro Max was booted. Only one simulated device runs at a time; Siniulator and the older Simulator interface were closed.

Fresh mission scrolling on the Pro Max reached the final Insektenstich card with both navigation areas fixed and the entire final card above the tabs. Scrolling back restored the first Kreislaufprobleme card with both bars fixed. These swipes ran with Reduce Motion enabled. Reports and news contained too little demo content to establish long list scrolling. The fresh duty check confirmed tab and absences navigation; its complete lower content scroll check remains open. No production data was used or modified.

Slider adjustment through accessibility setters did not reliably update the setting. Direct thumb dragging succeeded, and the text slider was restored to its original 50 percent value with Larger Accessibility Sizes off. This percentage describes the Settings slider position, not a measured font scale. VoiceOver was restored to off. Reduce Motion remains enabled on this disposable simulator for the next verification pass. Later attempts to reopen its Settings row stopped responding through the control tool, so restoration was not confirmed. This is a simulator preference only; the Mac and physical phone settings were not changed.

For UX001, scroll each main tab and the absence and notification subpages in both directions. The title must remain compact, actions stay reachable, the first row is visible, the last row clears navigation, and back navigation still works. Repeat with long German titles, both themes, large text and reduced motion. Check iPhone, iPad and Android; a web export cannot prove native navigation behavior.

For each future item, record the concrete symptom, affected screens, intended behavior, source, acceptance check and verification evidence. Keep the ID when splitting or completing work, and link replacements if the scope changes. Use this register alongside the existing product matrix rather than silently changing its workflow decisions.


### Interface controls implementation, 2026-10-20

Implemented the approved design and plan in `docs/superpowers/specs/2026-10-19-interface-controls-design.md` and `docs/superpowers/plans/2026-10-19-interface-controls.md`. The work remains local and uncommitted on `codex/development-recovery` in the existing development worktree. Earlier navigation and recovery changes are preserved.

Shared upper icon buttons now render a centered 44 by 44 point opaque themed surface. Neutral icons use primary text, accent icons use semantic action colors and emergency icons retain their measured red. Light action and foreground are `#166534` and `#FFFFFF`; dark values are `#86EFAC` and `#052E16`. The action/card ratios are 7.13:1 and 12.23:1. Filled action text ratios are 7.13:1 and 10.62:1. Contrast tests also cover neutral and emergency header icons. Decorative brand tint remains available.

Duty status labels can wrap and grow. Roster headings and actions, joins and shift rows can reflow. The status button uses ordinary opacity feedback. Web tabs and absence segments use a shared 140 ms timing, retaining selected state when motion is reduced. MedicalCross cancels and resets its pulse when inactive or reduced and cancels on unmount. The shared preference hook follows native and browser changes, ignores results after cleanup and prevents an older initial native result from overriding a newer event. Absence selected text and its surface use the same semantic action pair.

The combined review found that installed Reanimated 4.1.6 caches its startup motion preference. The live hook could therefore allow motion while the library still suppressed it after the setting changed. Normal selection branches and the pulse repeat parent now explicitly use `ReduceMotion.Never` only after the live hook permits motion; reduced branches still assign static state and cancel pulses. The test boundary models cached policy and inheritance. All three affected consumer tests failed before this correction and passed afterward. A focused reviewer experiment with actual installed library source independently confirmed the cached behavior.

| Check | Evidence | Result |
|---|---|---|
| Combined contrast and motion tests | `node --test artifacts/paramedic-app/tests/*.test.mjs` | 11 passed, zero failed |
| App TypeScript | `pnpm --filter @workspace/paramedic-app typecheck` | Passed |
| Whitespace | `git diff --check` | Passed |
| iOS JavaScript and Hermes export | `expo export --platform ios`, synthetic demo configuration | Passed; output in ignored `tmp/interface-controls-ios` |
| Header, layout and integrated motion review | Independent task reviews and combined review after correction | Passed implementation review; final P2 motion policy finding resolved |
| German web duty at 390 by 844 | Light and dark visual inspection | Status, hint and add shift label fit; settings target 44 by 44 |
| Light web mission header | DOM geometry and computed colors | Accent icon 20 by 20, zero horizontal and vertical center offset inside 44 by 44, `#166534` on white |
| Duty status alignment | DOM geometry | Label and hint each have zero horizontal center offset and no horizontal overflow |
| English web duty at 320 by 844 | Visual inspection | Upper row wraps; status, hint and add shift label fit |
| Focused keyboard operation | Enter on duty status and shared settings/back controls; Tab from settings | Status changed off and on in synthetic demo; routes worked; absences received a visible browser focus outline |
| Repeated normal motion web tab selection | Duty, news, duty navigation; computed selected pill | Final selected pill opacity 1, no scale transform |
| Reduced motion, cleanup and interruption | Actual transpiled hook/component effects with controlled platform boundaries | Nine behavior tests cover selected states, rapid tab changes, native snapshot/event races, listener cleanup, pulse reset and absence preference synchronization |
| Native verification of current controls | Device Hub reports Mac locked after initial inspection and app restart | Open; initial simulator pixels showed an older bundle and cannot certify these changes |

The lifecycle tests use installed TypeScript and the Node runner with a small test harness. They execute the actual source effects; they do not run the React scheduler or native Reanimated runtime. Three temporary mutations confirmed that stale snapshot overwrite, updates after cleanup and omission of the absence preference dependency are detected. No testing framework or runtime dependency was added.

The browser reports normal motion and its current control tool offers no reduced motion emulation. The synthetic first aider lacks absence moderation, so the moderator segments were not visible in the browser. Their live preference synchronization is covered by the focused effect tests; interactive moderator review remains open. Demo status was restored to on duty and language to German after checks. No production data was used.

Screenshots are stored in `~/Pictures/Screenshots`: `schulsani-controls-web-dark-2026-10-19.png`, `schulsani-controls-web-light-2026-10-20.png` and `schulsani-controls-final-web-2026-10-20.png`. They establish web appearance only.

Remaining acceptance checks are native light and dark controls, exact Dynamic Type categories including 200 percent coverage, native normal and reduced motion behavior, full VoiceOver and keyboard coverage, an automated accessibility scan, moderator segment interactions, and iPad/Android checks. Only one simulated device runs, the iPhone 18 Pro Max on iOS 27.0. Its earlier Reduce Motion setting remains the recorded baseline; no change was confirmed in this continuation.

Adjacent findings left outside this implementation: the emergency confirmation dialog still uses normal white text on a red surface at 3.76:1, below 4.5:1, and absence segment controls lack explicit accessible selected semantics. Track both in the wider UX011 review.


### Lighter action surfaces, 2026-10-20

The user found the prior preview too dark and requested continuation. Filled light theme controls now use `actionFill: #4ADE80` with `onAction: #052E16`, replacing the earlier dark green fill and white text. The foreground contrast is 8.55:1. Header icons and action text retain `action: #166534`. A one point action colored outline preserves a visible boundary around the lighter fill. Dark filled controls retain `#86EFAC` with `#052E16` foreground.

The fill token is consumed by duty status, add shift and join actions, the report create action and the selected absence segment. Every `onAction` consumer now sits on `actionFill`. Earlier action/onAction pairs and screenshots above describe the previous iteration; this section supersedes the light filled surface decision.

Verification: all 12 contrast and motion tests passed, app typechecking passed and `git diff --check` passed. The added contrast case measures composited text and outline contrast at the actual pressed opacity across card, background and tertiary surfaces. A scoped independent source review passed. Web duty was visually checked at 390 by 844 in both themes; light fill measured `rgb(74, 222, 128)` with no horizontal overflow. Updated screenshot: `~/Pictures/Screenshots/schulsani-lighter-controls-web-2026-10-20.png`. Native and broader accessibility acceptance gates above remain open. Changes remain local and uncommitted.

### Native header alignment, 2026-10-20

A fresh simulator inspection reproduced the upper action circles sitting below the shared capsule. Native LLDB frames showed a 132 by 36 point header container with three 44 by 44 point controls at y = 0. Their centers were four points below the container center. Upgrading screens to 4.21 exposed a separate compatibility failure: Expo Router 6.0.24 still imports `BottomTabs` and `BottomTabsScreen`, which that release removes. The installed navigation contract test failed on 4.21 and passed on 4.19.

The release therefore pins screens 4.19.0, retains its native wrapper fix and backports the two compression resistance settings from upstream change 3548 using a checked pnpm patch. This preserves the intrinsic target size when UIKit lays out the capsule. See `patches/README.md` for provenance and removal criteria. No pixel translation is applied.

The patched native simulator build succeeded with Xcode 26.4.1. Missions, duty and news headers were visually checked in light and dark themes on the single iPhone 18 Pro Max running iOS 27.0. The circles align with the shared capsule. Patched LLDB frames confirm that the four action header is 176 by 44 points at y = -4 inside its 36 point wrapper, which starts at y = 4 inside the 44 point capsule. Its vertical center is therefore 22 points, equal to the capsule center. The prior center was 26 points. These are native Auto Layout results, with zero remaining center offset. Settings opened from both missions and news and returned successfully; switching to duty and news worked. Duty status and add shift labels fit and remain centered in light mode. Only synthetic demo data was used. The app theme was restored to dark and the prior Reduce Motion setting was preserved.

All 13 interface tests, all 7 TestFlight lane tests, frozen installation, workspace typechecking and the dependency audit pass. Full repository verification passed with 532 API tests, 8 migration tests and 35 domain tests before the native only backport; fresh CI will validate the final commit. Web and backend builds succeeded. The independent release and native patch review passed. The simulator's unsigned build reports a notification keychain entitlement warning; it cannot establish real device push behavior.

Native screenshots are in `~/Pictures/Screenshots`: `schulsani-header-alignment-light-2026-10-20.png`, `schulsani-header-alignment-dark-2026-10-20.png` and `schulsani-duty-native-light-2026-10-20.png`. This closes the current native alignment and theme appearance checks. Broader Dynamic Type, VoiceOver, automated accessibility, moderator, iPad and Android checks remain open as recorded above.

## References

* [Apple: Designing Fluid Interfaces](https://developer.apple.com/videos/play/wwdc2018/803/), particularly response, interruption and restraint in spring behavior.
* [Expo: Stack navigation](https://docs.expo.dev/router/advanced/stack/), for native header behavior. Current documentation includes newer APIs; implementation must follow the installed SDK 54 types.
* [Expo: Native tabs](https://docs.expo.dev/versions/latest/sdk/router/native-tabs/), for minimization behavior. The installed Expo Router 6.0.24 types independently confirm support for `never` and `onScrollDown`.
