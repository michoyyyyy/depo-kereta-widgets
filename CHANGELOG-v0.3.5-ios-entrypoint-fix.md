# Depo Kereta Widgets v0.3.5 — iOS App Entry Point Fix

## Fixed
- Added the missing `@main` attribute to `DepoKeretaWidgetApp` in `widget-apps/ios/App/DepoKeretaWidgetApp.swift`.
- This supplies the SwiftUI application entry point required by the iOS app executable and fixes the linker error `Undefined symbols for architecture arm64: \"_main\"`.
- Kept the WidgetKit extension's own `@main` declaration in its separate extension target.
- Added a regression check to `scripts/validate_widget_source.py` so the app entry point cannot silently disappear in a later update.
- Bumped iOS app and extension version to `0.3.5`, build number `7`.

## Preserved
- Original black-and-white locomotive photo remains the app logo.
- Android implementation, API configuration, offline cache, station selection, themes, widget layouts, and GitHub Actions workflow are unchanged.

## Validation
- Swift parser validation and project source checks are run against this source package.
- A full Xcode build still must be confirmed by the macOS GitHub Actions runner.
