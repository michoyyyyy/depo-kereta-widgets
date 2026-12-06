# Depo Kereta Widgets v0.3.4 — iOS SwiftUI Compiler Fix

## Fixed
- Broke the oversized theme-picker SwiftUI builder in `DepoKeretaWidgetApp.swift` into small, independent views (`ThemePickerCard`, `SharedThemeGrid`, `SharedThemeButton`, `PreviewThemeGrid`, and `ThemeSwatch`).
- Split the offline manager into focused views for the header, cache summary, progress, primary action, and offline explanation.
- Replaced the long root `VStack` with a `LazyVStack` composed of independent subviews to reduce SwiftUI result-builder type-check complexity.
- This addresses the Xcode 16.4 error: `the compiler is unable to type-check this expression in reasonable time` at `DepoKeretaWidgetApp.swift:50`.
- Set iOS app and extension marketing version to `0.3.4`, build number `6`.

## Preserved
- Original black-and-white locomotive photo remains the app logo.
- API endpoint configuration, station selection, offline cache, theme choices, widget families, and Android implementation are unchanged.

## Validation
- All iOS Swift files pass Swift parser validation in this environment.
- Widget source/resource validation passes.
- A full Xcode build must still be run on the macOS GitHub Actions runner; this environment does not include Apple's SwiftUI SDK.
