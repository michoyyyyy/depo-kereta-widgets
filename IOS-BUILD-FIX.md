# iOS Build Fix — v0.6.4

## Error
Xcode build failed in `widget-apps/ios/App/NativeManagementViews.swift` at `sectionPicker`:

`branches have mismatching types 'some View' ... glassSectionPicker ... fallbackSectionPicker`

## Cause
The computed `sectionPicker` property returned two different concrete SwiftUI view types from an `if #available` conditional without a result builder.

## Fix
Added `@ViewBuilder` to `sectionPicker`. SwiftUI now composes the iOS 26 Liquid Glass branch and the iOS 17–25 material fallback as conditional view content without erasing or changing either implementation.

A static regression assertion was added to `scripts/validate_widget_source.py`.

## Also fixed
`APPLY-TO-GITHUB.ps1` now uses Robocopy `/XF ".env" ".env.*"` without path-qualified file patterns. This avoids the prior `Invalid Parameter` error for `website\\.env.*`; these filename patterns are excluded at all levels of the copied tree.

## Validation scope
The source-level regression suite, resource checks, and Swift parser can be run locally/CI. This patch itself does not claim a successful Xcode build. Re-run the `ios-unsigned-ipa` GitHub Actions job to confirm compilation with the Apple SDK.
