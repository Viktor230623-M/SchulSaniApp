# Demo site screenshot refresh

The screenshots on `demo.schulsaniapp.com` are product assets. They can become inaccurate as soon as a screen layout, label, language translation, navigation pattern, or example record changes. Refresh them as part of the same change whenever a visible screen changes materially.

## Capture set

Capture these four routes in both German and English from the iOS simulator:

| Screen | App route | German file | English file |
| --- | --- | --- | --- |
| Duty status and roster | `paramedic-app:///duty` | `screens/duty.png` | `screens/duty-en.png` |
| Missions | `paramedic-app:///missions` | `screens/missions.png` | `screens/missions-en.png` |
| New report | `paramedic-app:///report/new` | `screens/report-new.png` | `screens/report-new-en.png` |
| Notifications | `paramedic-app:///news/notifications` | `screens/notifications.png` | `screens/notifications-en.png` |

Use synthetic demo data only. Set a clean simulator status bar, capture at the native resolution, and inspect every image at display size. Check that the selected language applies to both the app controls and the example content. If a fixture is hard coded in one language, fix the demo fixture or translation before capturing.

## Update and review

1. Confirm the simulator build includes the current UI and demo fixtures.
2. Set the app language to German and capture the four German files.
3. Set the app language to English and capture the four English files.
4. Replace the corresponding files in `landing-site/screens/` and update references in both `landing-site/index.html` and `landing-site/en/index.html` when a new screen is introduced or removed.
5. Review the images and both rendered pages on desktop and a narrow mobile viewport. Check the feature list, navigation destinations, language links, pilot offer, and contact actions.
6. Repeat this checklist before deployment whenever a screenshot represented on the site changes materially.

Current capture set was refreshed from the iPhone 17 Pro simulator on 2026-11-18. All records shown are synthetic.

## Image delivery

Keep the original simulator captures as PNG in the local `landing-site/screens/` folder for future edits. For the website, export each current screenshot as WebP at quality 92 with `cwebp -q 92 -m 6`. Keep the native capture dimensions so interface text remains crisp. Reference the WebP files in both landing pages, use asynchronous image decoding, lazy load screenshots outside the initial hero view, and eager load only the active first hero image. After any screenshot replacement, regenerate its WebP and deploy both files together with the HTML references.
