# Validasi Depo Kereta One App v0.5.8

## Pemeriksaan yang berhasil

- Website/API automated tests: **68/68 passed** (`cd website && npm test`).
- Native source validator: **passed** (`python scripts/validate_widget_source.py`).
- Swift syntax parser: **passed** for native app sources and widget sources using `swiftc -frontend -parse`.
- Android resource XML: validated by the Python native source validator.
- Regression checks assert the Android active lens is a real `BlurView` connected to `BlurTarget`, both platforms expose a native appearance picker, and iOS navigation overlays live scroll content.
- Android version metadata: versionName 0.5.8 / versionCode 20.
- iOS app and WidgetKit extension: marketing version 0.5.8 / build 20.

## Belum dapat diklaim

- Android Gradle `assembleDebug` has not been executed in this packaging environment because the Android SDK/Gradle build environment is not available here.
- Xcode device build has not been executed in this packaging environment.
- Blur quality and touch-following animation still need visual verification on real Android/iOS devices. Native blur output varies by OS version, device GPU, accessibility settings, and background content.

A successful source/test validation is not a substitute for the Android and iOS GitHub Actions compile jobs or a physical-device interaction test.
