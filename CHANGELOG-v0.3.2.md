# Depo Kereta Widgets v0.3.2

- Reworked Android Tall layout to use a compact, fixed-height countdown tile rather than a full-height blank panel.
- Tightened Android Square and Rectangle spacing and aligned countdown cards to content height.
- Rebalanced iOS Small, Medium, and Large layouts; Lock Screen text now uses more conservative sizing.
- Removed direction metadata from the rendered widget model; route/relation remains visible.
- Made the iOS station-list parser tolerant of nullable and numeric JSON values and both `shortName`/`short_name` keys.
- Made iOS payload booleans tolerant of boolean, numeric, and string representations.
- Added a single retry for transient iOS network/server errors and localized network diagnostics.
- Treated missing `available` as inferred from train/event presence rather than automatically reporting no schedule.
- Replaced app and launcher branding with the new Depo Kereta locomotive/timetable icon.
- Expanded the Indonesian installation, API configuration, offline, and Lock Screen tutorial.
- Bumped Android `versionCode` to 4 and native app version to `0.3.2`.
