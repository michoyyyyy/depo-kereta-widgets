# Changelog v0.6.1 — iOS Compile Fix

## iOS
- Fixed Xcode compile error in `NativeSupportReportView.swift`: replaced cross-file call to `nativeFieldStyle()` (declared in a `private extension View` in another file) with the file-local `nativeSupportFieldStyle()` helper.
- Preserved support report input appearance, submission behavior, validation, and API payload.

## Build metadata
- Android versionName: 0.6.1; versionCode: 23.
- iOS MARKETING_VERSION: 0.6.1; CURRENT_PROJECT_VERSION: 23 for app and widget extension.

## Validation
- Added regression test preventing the cross-file private-extension call from returning.
- Full Node tests and native source validation are run for this package.
- Xcode build must still be confirmed by GitHub Actions; this environment does not have the Apple iOS SDK/Xcode.
