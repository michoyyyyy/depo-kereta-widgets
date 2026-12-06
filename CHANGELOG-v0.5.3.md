# v0.5.3 — Monochrome Dynamic Liquid Glass and Native Management

- Replaced Android's static translucent navbar fill with a live BlurView/BlurTarget background blur. Added JitPack dependency pin `version-3.2.0`; kept a neutral charcoal overlay and white rim.
- Kept the bottom navigation lens following horizontal drag continuously, with elastic stretch and spring settling.
- Kept iOS native SwiftUI Liquid Glass on iOS 26+, morphing tab lens via GlassEffectContainer/glassEffectID, and native material fallback on iOS 17–25.
- Normalized app UI accents to monochrome black/charcoal/white; removed a leftover lavender-colored timeline timestamp and blue-tinted station search field.
- Retained native Admin, Director, Recruitment applicant/review, station management, update/countdown, system monitoring and Web Push forms connected to the server APIs.
- Bumped Android versionCode to 15 / versionName 0.5.3 and iOS build 15 / marketing version 0.5.3.
- Updated Android build toolchain to AGP 8.9.1 / Gradle 8.11.1 / compile SDK 36 to match the BlurView 3.2.0 library build target.
- Added static checks for real Android blur wiring and dependency repository.

## Verification boundary

Source and automated tests are validated in this package. A final Android Gradle compile and Xcode archive/build must still be run by GitHub Actions; actual visual quality and gesture feel must be confirmed on physical devices.
