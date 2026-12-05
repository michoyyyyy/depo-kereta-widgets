# Changelog v0.3.0

- Redesigned Android Square, Rectangle, Tall, and Lock Screen widget layouts.
- Replaced the Android theme dropdown with 23 persistent gradient swatches.
- Added Android boot restore and retained offline station/event snapshots in SharedPreferences.
- Added iOS robust decoding for null/missing API fields and ISO-8601 fractional-second timestamps.
- Reworked iOS Small/Medium/Large layouts to reduce empty space.
- Added iOS Lock Screen accessory rectangular, circular, and inline families.
- Added an interactive iOS widget action to download all stations into the Widget Extension's persistent cache. This is the fallback when App Group sharing is not available to the signing profile.
- Retained App Group sharing when the profile authorizes the shared-container entitlement.
- Added source validators to GitHub Actions.
