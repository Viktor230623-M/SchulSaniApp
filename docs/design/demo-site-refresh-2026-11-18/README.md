# Demo site refresh

## Brief

Refresh the original German and English demo pages while keeping their sections, feature explanations, logo, contact details, language routes, guide links, app links, privacy links, and footer. Correct stale claims and replace prices with the free, non-binding pilot programme for one to three schools.

## Existing system

The original site supplies the system: system sans serif typography, warm white content sections, near black green tinted hero and privacy bands, bright green action color, rounded cards, and three dimensional device frames. The native app supplies the screenshot content and its green on white interface. Keep the site's logo mark and visual language.

Motion remains controlled by the original carousel. The new screenshot states use a cross fade, with a manual dot button for each screen. Rotation pauses when the browser requests reduced motion and on wide screens where the adjacent device views already show the product. This uses staging, slow in and slow out, and interruptibility without continuous movement on large screens.

## Direction exploration

The rough render `directions.png` compares three treatments for the original hero and product gallery.

| Direction | Treatment | Score | Decision |
| --- | --- | --- | --- |
| A. Original triptych | Three static devices in the hero, then a three device gallery | 4.0 / 5 | Familiar and faithful, but it repeats the same three screens and cannot expose the alerts screen in the main stage. |
| B. Guided carousel | Keep the original three device stage, show four language matched screens in the center with direct dot controls, and display all four in the gallery | 4.6 / 5 | Chosen. It preserves the original composition, adds the missing screen, keeps the movement interruptible, and gives visitors an explicit way to inspect the app. |
| C. Story panel | One large screenshot beside a short explanation, with a new feature selector | 3.8 / 5 | Clear, but it would replace too much of the page the owner asked to retain. |

## Applied changes

The original page structure and outbound destinations remain. The hero and showcase use fresh native simulator captures in both languages. The demo fixture translator now translates JSON response bodies as well as direct objects, preventing English screens from retaining German sample records. Pilot pricing now says zero cost for the first year including setup, no automatic renewal, one to three schools, and future terms discussed in advance. The contact CTA invites schools to request a Google Meet. Claims about current availability, old hosting prices, immediate rollout, and certified privacy compliance were removed or rewritten.

The privacy section now describes the app's on device encryption and says legal and privacy requirements should be reviewed with each school and qualified advisers. It does not claim legal certification.

## Review round

Self review as requested by the owner. The first rendered desktop pass exposed that the inner phone screen collapsed to its content height. The screen now fills the device frame in both languages. The mobile pass exposed a stranded word and inline accent heading; the German heading is shorter and the accent line now starts cleanly on its own line. The pilot offer is centered as one card at every width.

The original logo and navigation are retained. All existing section anchors, legal links, app links, guides, email and telephone links remain. The `/app` CTA now points to `/app/`, which is the working app route. The English page uses English simulator captures and translated example data. Carousel controls have language matched labels, pressed state, and pause while hovered or focused. Reduced motion disables automatic rotation.

Obscura renders were reviewed at 1280 desktop width and 390 mobile width for both languages. The desktop renders are `landing-de-desktop.png` and `landing-en-desktop.png`. The mobile renders are `landing-de-mobile.png` and `landing-en-mobile.png`. `directions.png` records the three rendered directions. The English simulator images were inspected after the demo JSON localization fix and show translated mission text, notification text and interface labels.

The local link dump confirms the original section anchors, app destination, guide destinations, privacy page, phone link and email links. The production host was confirmed through DNS and the `netcup` SSH alias before deployment.
