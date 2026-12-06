# Validation Report — Depo Kereta One App v0.6.4

## Scope
This release refreshes the native Android and iOS presentation layer while retaining existing screens, API actions, authentication and role checks, operational modules, widgets, and backend/database contracts. It does not intentionally remove source files or application features.

## Automated results
- `cd website && npm run check`: **88 Node.js tests passed, 0 failed** (includes the iOS `@ViewBuilder` compile-regression guard).
- `scripts/test_configure_widget_api.py`: **2 tests passed, 0 failed**.
- `python3 scripts/validate_widget_source.py`: **passed**.
- `swiftc -frontend -parse` over all iOS Swift source files: **passed**.
- Android/resource XML parsing: **42 files passed**.
- iOS plist/entitlements parsing: **3 files passed**.
- GitHub Actions workflow YAML parsing: **passed**; jobs `android-apk` and `ios-unsigned-ipa` are present.
- Release metadata aligned: Android versionName `0.6.4`, versionCode `26`; iOS marketing version `0.6.4`, build `26` for app and widget extension.

## UI regression coverage
The new UI regression suite checks:
- iOS 26+ uses the SwiftUI Liquid Glass API and pre-iOS 26 uses a material fallback.
- The native four-tab shell and Dashboard/Stations remain present.
- Admin/Director management, Recruitment, Locotrack, and support-report screens remain present.
- Android retains the four-tab native shell, live BlurView navigation, management, Recruitment, Locotrack, and support tools.
- Android and iOS release metadata remain aligned.

## Design implementation
- iOS: shared `NativeGlassStyle.swift`; iOS 26+ uses `.glassEffect(.regular)` and interactive glass where appropriate, with `#available` checks; iOS 17–25 uses `.ultraThinMaterial` fallback.
- Android: native View/BlurView design, grayscale translucent gradients, ambient radial lighting, refined floating navigation and selection lens. This is an Android-native interpretation, not an attempt to reproduce iOS APIs.
- Both: restrained charcoal/graphite/smoke palette, soft highlights, consistent rounded surfaces, and preserved platform-native controls.

## Not verified in this environment
- Android Gradle/APK build: not run because Gradle and Android SDK/`ANDROID_HOME` are unavailable.
- iOS Xcode/IPA build: not run because `xcodebuild` and Apple SDKs are unavailable. Swift parsing is not a full Xcode compile.
- Visual inspection on physical iPhone/iPad/Android devices, performance/frame-time profiling, VoiceOver/TalkBack, and reduce-motion testing: still required.
- Live Supabase/Vercel/Resend deployment and migrations: not changed or verified by this UI-only release.
- iOS IPA signing/provisioning and App Group validation on a signed build: still required.

## Important release note
The source package is ready for repository review and CI execution, but this report does not claim that a signed APK/IPA was generated or that production deployment/device testing has completed.


## iOS compile-log hotfix
- Fixed the Xcode error in `NativeManagementViews.swift` (`sectionPicker` had mismatching `some View` branches) by adding `@ViewBuilder` to the computed property.
- Added a dedicated Node.js regression test confirming the builder annotation and both picker implementations remain present.
- Re-ran the source regression suite and Swift parser. A full Xcode build still must be rerun on the macOS GitHub Actions runner.
