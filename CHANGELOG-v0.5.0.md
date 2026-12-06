# Depo Kereta One App v0.5.0 — Native-first redesign

## Architecture
- Replaced Android's WebView portal shell with a native Java application.
- Replaced iOS's WKWebView portal shell with a native SwiftUI application.
- Preserved one-install packaging: Android AppWidget remains in the APK; WidgetKit Extension remains embedded in the iOS app bundle/IPA.
- Removed the separate Widget & Offline Center/Portal tab from the four-tab app navigation.

## Navigation and appearance
- Added native four-tab navigation: Dashboard, Stasiun, Admin, Direktur.
- iOS 26+ navigation uses SwiftUI Liquid Glass APIs; iOS 17–25 uses native ultra-thin material fallback.
- Android navigation uses a native translucent glass-style capsule with selected-state lens and vector icons.
- Matched native app/widget palette with the website's 23 background presets; theme preference is stored locally in each native platform.

## Native dashboard and schedules
- Added native schedule dashboard, station selection/search, upcoming timeline list, and local cache fallback.
- Countdown refresh reevaluates the full current train snapshot every second so train/status changes when a timeline boundary becomes due.
- Kept Android local boundary-alarm and boot-restore pipeline, surfaced exact-alarm permission from the Dashboard rather than a separate widget center.
- Kept iOS WidgetKit precomputed timeline behavior; WidgetKit refresh scheduling remains system-controlled.

## Management
- Added native Admin and Direktur login views connected directly to the existing server-side management API.
- Session tokens remain in app memory and server authorization remains authoritative.
- Native action selector/JSON payload editor covers the currently exposed API management actions; this release does not yet reproduce every website admin form as a dedicated native form.

## Build
- Updated Android/iOS app version to 0.5.0 (version code/project build 12).
- Updated iOS CI runner to macOS 26 for the iOS 26 SDK/Swift toolchain needed by Liquid Glass APIs.
- Added native architecture checks to the source validator and website integration tests.

## Known limitations
- Android glass styling is native Android rendering inspired by Liquid Glass; it is not Apple's proprietary Liquid Glass API.
- Website background selections are browser-local (`localStorage`) and do not automatically sync to a native install. Native theme choices are stored locally on each device.
- Native Admin/Director screens are not yet full feature/form parity with the website.
- Live schedules and server-side admin actions still require API/Supabase connectivity; only cached data is usable offline.
- Widget refresh timing is controlled by Android power policy/alarms and WidgetKit system scheduling; no app can guarantee identical exact-second refresh behavior on all devices.
- APK/IPA were not built in the authoring environment; run GitHub Actions to produce platform artifacts.
