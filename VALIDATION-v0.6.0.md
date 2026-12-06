# Validation — v0.6.0

## Source checks

- Website/API syntax and Node tests: **74 passed, 0 failed** (`npm run check`, after `npm run sync:api`).
- Native source validator: **passed** (`python scripts/validate_widget_source.py`).
- Swift syntax parser: **all App, Shared, and WidgetExtension Swift files parsed successfully** with `swiftc -frontend -parse`.
- Java syntax parser: **all 13 Android Java source files parsed successfully** with the JDK compiler parser (without Android symbol/type resolution).
- Embedded API consistency: **passed** after running `npm run sync:api`.
- Operations Center migration file: present; creates service-role-only `support_reports` and `admin_audit_logs` tables.

## New v0.6.0 scope checked

- Android/iOS favorites and dashboard quick-switch entry points.
- Global App Appearance read/write flow with HEX validation and personal override.
- Android/iOS CSV schedule import entry points and parser.
- Android/iOS native support-report screens.
- Android/iOS Director support inbox and audit viewer.
- Server-side role authorization for support/audit operations.
- Best-effort audit hooks on administrative writes.
- Android versionCode 22 / versionName 0.6.0.
- iOS CURRENT_PROJECT_VERSION 22 / MARKETING_VERSION 0.6.0 for app and extension.

## Not claimed as verified

- No full Android Gradle build was run in this packaging environment because Android SDK/Gradle toolchain is not available here.
- No full Xcode build/signing or IPA installation was run here.
- No physical Android/iPhone UI, blur, animation, battery, alarm, widget-refresh, or offline test was run here.
- Native FCM/APNs, support report attachments, internal chat, native station map, maintenance calendar, and remote cross-device personal-theme synchronization are not configured in this release.

Final platform build status must be taken from GitHub Actions. Run the Supabase migration before exercising new Support Reports/Audit features in production.
