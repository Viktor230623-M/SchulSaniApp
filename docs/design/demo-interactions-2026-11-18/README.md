# SchulSaniApp site interactions

## Brief

Make the section links feel measured when someone taps Features, How it works or Privacy. Give the small screen menu a restrained open and close animation. Add input feedback that feels right with a mouse, Apple Pencil hover, touch or Magic Keyboard, while keeping the existing pages and links.

## Explore

The rendered comparison is [directions.png](directions.png).

| Direction | Treatment | Decision |
| --- | --- | --- |
| A. Native and minimal | Browser default smooth scroll and a simple menu fade | Familiar, but leaves the menu feeling flat and anchor movement too abrupt on long pages. |
| B. Anchored and measured | A distance aware anchor glide, a short menu unfold from its trigger, and precise input feedback | Chosen. It preserves the site language and makes transitions easy to follow without taking control away. |
| C. Full screen takeover | A dark full screen navigation sheet with a more pronounced transition | Rejected. It hides the page and asks too much attention for a simple section jump. |

## System

Keep the existing near black, white and medical green palette, the original logo, system sans typography, rounded links and card surfaces. Interaction color comes from the current pale green and dark green tokens. The menu uses a 7 pixel vertical offset, opacity and a critically settled cubic curve. It opens in about 220 milliseconds and closes in about 185 milliseconds. The dark menu surface is opaque so page copy does not show through it. Section travel uses a smoothstep curve and scales from 520 milliseconds for short jumps up to 1120 milliseconds for long jumps.

The animation uses Disney's staging and slow in, slow out principles: the menu remains visually attached to its trigger, and the selected section lands below the fixed header. The user can interrupt scrolling with touch, pointer, wheel, keyboard navigation, resizing or navigation history. Reduced motion removes the travel and menu movement.

## Changes

Shared interaction assets serve both landing pages and the legal pages. A precise pointer receives hover feedback, including pen hover when the browser reports it. Touch retains pressed feedback. Keyboard users get visible focus, Escape closes the menu and returns focus to its trigger, and hidden menu links are inert until opened.

No new imagery is needed for this interaction task. The existing site imagery and colors remain in use.

## Verification

The builder exercised all five navigation links in German and English, confirmed that each reached and focused its section, and verified Escape closes the menu and returns focus to the menu button. JavaScript syntax passed `node --check`. Static routes and the existing section destinations remain in place.

The rendered design comparison is exploratory, not a capture of the live page. Obscura captures are in `captures/` for the 390, 768, 945 and 1440 pixel views, plus the open mobile menu. The 945 pixel review caught a mismatch between the compact navigation and tablet content breakpoints; both now switch at 960 pixels. Obscura verified the compact menu at 945 pixels with no horizontal overflow.

The fresh critic scored Design 6, Usability 7, Creativity 5 and Content 6, for a weighted 6.0. The initial concerns were the 901 to 960 pixel breakpoint mismatch and limited distinctiveness. The breakpoint is fixed. The interaction itself stays deliberately quiet and does not attempt to add a new visual motif. Physical Apple Pencil hover and Magic Keyboard interaction remain unverified; the implementation responds to browser reported pen hover and keyboard focus.

## Review

| Round | Score | Findings and fixes |
| --- | --- | --- |
| Fresh critic | 6.0 / 10 | Aligned the compact navigation breakpoint with the tablet content layout and recaptured at 945 pixels. |

## Final checklist

- [x] Explore and render three interaction directions, then choose the anchored treatment.
- [x] Preserve the existing palette, type, imagery, logo and page links.
- [x] Keep pointer feedback paired with touch press and keyboard focus.
- [x] Honor reduced motion and allow scroll interruption.
- [x] Capture the current work across phone, tablet and desktop widths.
- [x] Run one fresh critique and fix the largest concrete responsive issue.
- [ ] Verify physical Apple Pencil hover and Magic Keyboard focus on an iPad.
