# Validation — v0.6.3

## Automated checks
- `cd website && npm run check`: includes syntax checking, Node regression tests, and Python unit tests for native API host configuration.
- `python3 scripts/validate_widget_source.py`: validates native project resources and ensures Android/iOS widget and Admin/Director API endpoints share one HTTPS deployment host.
- `python3 scripts/configure_widget_api.py https://<host>/api/widget --check`: verifies all native URLs are aligned.
- `swiftc -frontend -parse` across all iOS Swift sources.
- Android XML, iOS plist/entitlement, and XcodeGen project structure inspection.
- Android versionName/versionCode and iOS marketing/build versions match `0.6.3` / `25`.

## v0.6.3 change
A concrete integration gap was fixed: earlier API configuration updated widget endpoints but left Android `NativeAdminApi` and iOS `NativeManagementAPI` hardcoded. The shared configuration script now updates four native entry points and supports a read-only `--check` mode. Unit tests confirm a custom HTTPS domain is applied to all clients and invalid URL forms are rejected.

## Checks unavailable in this environment
- Android Gradle build / APK: Android SDK and Gradle are unavailable.
- iOS Xcode build / IPA: Xcode and Apple SDKs are unavailable. Swift parsing is not a full Xcode compile.
- Live Supabase migrations, Vercel deploy/health, Resend email, GitHub runner execution, signing and physical device tests: credentials/services/devices are not available here.
- Live API reachability attempt could not resolve the production host because DNS resolution is unavailable from this runtime; no HTTP status was obtained.

## Results from this execution
- Node regression suite: **81 passed, 0 failed**.
- Native API host unit suite: **2 passed, 0 failed**.
- Native source/resource validator: **passed**.
- Swift source parsing: **all Swift source files parsed successfully**.
- Android XML parsing: **42 files passed**.
- iOS plist/entitlements parsing: **3 files passed**.
- GitHub Actions YAML parsed successfully with both `android-apk` and `ios-unsigned-ipa` jobs.
- Native widget and management API host consistency: **passed** for the configured production hostname.

## Toolchain limits
`gradle` and `xcodebuild` are not installed in the execution runtime; `ANDROID_HOME` is absent. Therefore, no APK/IPA artifact was generated in this run.
