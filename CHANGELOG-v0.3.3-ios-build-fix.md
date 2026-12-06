# Depo Kereta Widgets v0.3.3 — iOS Build Fix

## Fixed
- Declared explicit `CodingKeys` for every custom `init(from:)` decoder in `WidgetSharedStore.swift`.
- Fixed the iOS compiler error `cannot find 'CodingKeys' in scope` that stopped the Widget Extension from compiling.
- Incremented the iOS marketing version to 0.3.3 and build number to 5.

## Unchanged
- Android source and its previously successful build configuration.
- The original black-and-white locomotive photo used as the application logo.
- Widget layouts, station data flow, offline cache logic, and theme options.

## Build
Use the existing `.github/workflows/build-widgets.yml` workflow. No workflow YAML change is required.
