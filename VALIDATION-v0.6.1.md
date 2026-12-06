# Validation — v0.6.1

## Confirmed from the supplied GitHub Actions log
- The only reported iOS compiler error is `nativeFieldStyle is inaccessible due to fileprivate protection level` in `NativeSupportReportView.swift:73`.
- The helper is declared in `private extension View` in `NativeManagementViews.swift`, so it is not visible from the support-report source file.

## Source fix
- `NativeSupportReportView` now calls its own file-local `nativeSupportFieldStyle()` helper.
- No API, payload, form validation, or server behavior was changed.
- Added a regression test that asserts the local helper is used and the inaccessible cross-file call is absent.

## Build metadata
- Android: versionCode 23 / versionName 0.6.1.
- iOS app + extension: build 23 / marketing version 0.6.1.

## Verification status
- Node test suite: 75/75 passed (`npm run check`).
- Native source validator: passed (`python scripts/validate_widget_source.py`).
- Swift syntax parse: all iOS Swift source files parsed successfully (`swiftc -frontend -parse`).
- Full Xcode iOS device build: not run in this environment; must be confirmed by GitHub Actions after uploading v0.6.1.
