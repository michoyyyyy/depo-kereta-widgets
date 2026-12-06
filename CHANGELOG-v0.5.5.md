# v0.5.5 — Android and iOS build fixes

- Fixed Android compilation failure in `NativeManagementScreen.renderSystemCenter()` by giving analytics and Supabase metrics distinct local names. No monitoring fields or behavior changed.
- Fixed iOS Swift compiler type-check timeout in `NativeManagementConsoleView.loadStationData()` by extracting schedule dictionary conversion into a typed helper and constructing a typed result array incrementally. Existing field defaults and active-state precedence are preserved.
- Bumped Android versionCode to 17 / versionName 0.5.5.
- Bumped iOS build number to 17 / marketing version 0.5.5 for app and widget extension.
- Added static regression checks for both reported build errors.

## Verification boundary

The package is checked with the website/API suite, native source/resource validator, Swift syntax parser, and targeted regression checks. This environment does not provide Android SDK/Gradle or macOS/Xcode, so a full APK/IPA build is not claimed here. GitHub Actions must confirm both platform builds.
