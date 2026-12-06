# v0.5.4 — Native Director/Admin Completion and Monochrome Glass

- Expanded the native Director workspace with global banner broadcast/disable, all-station KLB activation/deactivation, and schedule sorting.
- Added safeguards so global timetable operations never send an empty replacement when a station schedule payload is missing; stations with a valid empty schedule list are skipped without writing.
- Added native Locotrack live snapshot panels on Android and iOS, local 5–30 second polling preferences, Director access list management, and Discord Status Live/Event Logger test actions.
- Added Vercel Web Analytics cards to native System views. Vercel credentials remain server-side.
- Added native schedule backup/export and JSON restore/file import flows on Android and iOS, with validation and explicit save before applying.
- Fixed the iOS fallback navigation drag-end duplicate local declaration.
- Kept native SwiftUI Liquid Glass on iOS 26+, neutral material fallback on iOS 17–25, and Android dynamic BlurView capsule with monochrome charcoal/white styling and finger-following lens motion.
- Bumped Android versionCode to 16 / versionName 0.5.4 and iOS build 16 / marketing version 0.5.4.

## Validation

See [VALIDATION-v0.5.4.md](VALIDATION-v0.5.4.md) for executed test results and build limitations.

## Verification boundary

- Website/API and native source integration tests are executed from `website/`.
- Swift source parsing and Xcode project generation/build are executed by the macOS workflow.
- The package-authoring environment does not contain Android SDK/Gradle or Xcode, so no local APK/IPA compilation is claimed. Physical-device testing remains necessary for Liquid Glass feel, exact alarms, Lock Screen widgets, and platform refresh behavior.

## Features still requiring the website/server or separate follow-up

- Director master password remains managed through Vercel Environment Variable `ADMIN_ZERO_PASSWORD`.
- Website publishing via Vercel CLI/GitHub Actions remains a source deployment operation, not a mobile UI action.
- Full multi-station batch source/metadata import and local-browser audit history are not yet native.
- Push delivery in this package is the existing Web Push pipeline; native FCM/APNs needs separate credentials/server integration.
- Locotrack uses bounded Firebase polling, not a continuous native stream.
