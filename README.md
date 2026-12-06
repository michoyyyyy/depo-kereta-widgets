# Depo Kereta One App — Native Standalone · v0.6.4

v0.6.4 is a native UI refresh for Android and iOS. iOS 26+ uses SwiftUI Liquid Glass with an iOS 17–25 material fallback. Android keeps a platform-native smoky-glass interpretation built on BlurView. Existing screens, workflows, APIs, widgets, and operational features are retained. Android/iOS version: 0.6.4 build 26.

See `README-ID.md`, `NATIVE-UI-GUIDE-v0.6.4.md`, `CHANGELOG-v0.6.4.md`, and `STATUS-PLAN-v0.6.4.md`.

## iOS build hotfix
The Admin/Director `sectionPicker` now uses `@ViewBuilder` so the iOS 26 Liquid Glass picker and older material fallback are valid conditional SwiftUI content. The native UI regression suite guards this requirement. See `IOS-BUILD-FIX.md`.
