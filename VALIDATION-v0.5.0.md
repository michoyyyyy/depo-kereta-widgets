# Validation report — Depo Kereta One App v0.5.0

## Source-level checks
- [x] Website/API + native integration tests (see CI run; target 65 tests).
- [x] Python native source validator.
- [x] Android XML, manifest, widget resource, and icon structure validation.
- [x] Swift syntax parse for app, shared store, management API, and WidgetKit extension sources.
- [x] iOS App Group entitlement presence and XcodeGen project structure.
- [x] Four native tabs present on Android and iOS.
- [x] No WebView / WKWebView used by the application shell.
- [x] Android native AppWidget provider and boundary alarm receiver remain in the APK source.
- [x] iOS WidgetKit extension remains embedded in the application target.
- [x] iOS 26 Liquid Glass code is availability-gated and has an iOS 17–25 material fallback.
- [x] Countdown card state is re-evaluated every second from the precomputed timeline.

## Platform builds
- [ ] Android Gradle `assembleDebug` build on GitHub Actions.
- [ ] Xcode application + WidgetKit extension build on `macos-26` GitHub Actions runner.
- [ ] Device installation and runtime validation on a physical Android device.
- [ ] Device installation/signing and runtime validation on a physical iPhone.
- [ ] End-to-end widget transition test without reopening the app.

## Known scope boundaries
- Native management screens use API-backed action forms with JSON payloads; not all web management forms have been migrated to dedicated native forms yet.
- The website's background choice is stored in browser `localStorage`; native themes have the matching 23 presets but are stored per device and do not sync from a browser automatically.
- iOS Liquid Glass requires iOS 26+. Older supported iOS releases use native material fallback.
- Android uses native glass-style rendering; it does not use Apple's Liquid Glass API.
