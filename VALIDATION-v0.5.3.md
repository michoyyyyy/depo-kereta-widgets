# Validation v0.5.3

## Passed

- Native source validator: `python scripts/validate_widget_source.py`
- Website/API and native integration tests: `cd website && npm test` — 65 passed, 0 failed.
- Swift syntax parse: all App, Shared, and WidgetExtension Swift sources parsed successfully with `swiftc -frontend -parse`.
- Android XML/manifest/resource validation: passed in the native source validator.
- Android blur dependency pin, JitPack repository, BlurTarget/BlurView wiring, AGP/Gradle/compileSdk compatibility configuration: checked by source validator and integration tests.

## Not run in this environment

- Android Gradle `clean assembleDebug`: not run because this environment has no Gradle executable or Android SDK installed.
- iOS Xcode build/IPA packaging: not run because this environment has no Xcode/macOS toolchain.
- Physical-device appearance, motion, battery/performance and widget-transition tests: still required on real Android and iPhone devices.

The GitHub Actions workflow has been updated to use AGP 8.9.1, Gradle 8.11.1 and Android SDK Platform 36 for the BlurView 3.2.0 dependency. The workflow is the authoritative compilation check for the deliverable package.
