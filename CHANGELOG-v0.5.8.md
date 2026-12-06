# v0.5.8 — Live Liquid Glass blur and native background picker

- iOS root navigation now floats above the moving content area; the iOS 26+ GlassEffect can refract/blur the content behind the bar instead of sitting in a separate bottom row.
- iOS tab dragging uses a simultaneous gesture so finger-driven selection works alongside Button taps; previous iOS versions retain native material fallback.
- Android active navigation capsule is now a `BlurView` connected to the live `BlurTarget`, independently blurring the screen behind the moving lens. The outer bar retains a subtle neutral charcoal material.
- Restored the missing native appearance button in the app header on Android and iOS.
- Android appearance sheet includes Obsidian plus all 23 website gradient presets and editable start/end HEX colors. iOS appearance sheet includes the same presets and native `ColorPicker` controls.
- App background preferences persist locally per device. Widget theme configuration remains separate; website localStorage appearance is not automatically synchronized to native apps.
- Kept glass surfaces monochrome: transparent charcoal/black fill, white/gray rim and highlights, no purple/blue glass tint. Background presets affect the screen background only.
- Bumped Android version to 0.5.8/versionCode 20 and iOS app/widget marketing version to 0.5.8/build 20.
