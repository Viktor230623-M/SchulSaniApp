# iOS Launch and Accessibility Evidence

Date: 2026-10-24

## Build 13 launch failure

Xcode Organizer showed a launch crash group for SchulSaniApp build 13 on iOS 27.0, build `24A5355q`, on an iPhone 16 Pro Max. The top UIKit symbol was `___UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption_block_invoke`. The archived app has no `UIApplicationSceneManifest`, and its app delegate creates a window directly.

Apple documents that apps built with the iOS 27 SDK must adopt the scene based lifecycle to launch. The project is on Expo SDK 54, whose generated native project does not include scene support. Build 14 is therefore being archived with Xcode 26.4.1 and the iOS 26 SDK. This avoids the iOS 27 SDK launch assertion without a rushed native lifecycle rewrite or Expo major upgrade.

## Device review

No authenticated device accessibility review is recorded yet. Xcode identifies a paired iPhone, but the device connection is currently unavailable, so the crash report could not be pulled from the device and the new build could not be installed for VoiceOver review.

After build 14 appears in the internal TestFlight group, inspect chat, mission, report, settings, and login screens with VoiceOver, larger text, contrast, labels, focus order, and touch targets. Record the installed build and actual device OS before closing this item. Do not mark accessibility testing complete based on simulator or static inspection alone.

The current status is internal testing only. There is no public App Store release.
