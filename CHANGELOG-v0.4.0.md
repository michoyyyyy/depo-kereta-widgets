# v0.4.0 — Unified Depo Kereta App

- Android launcher now opens the Depo Kereta website portal in an in-app WebView.
- Existing native theme and offline manager screen is retained as Widget & Offline Center within the same APK.
- iOS app now has Portal and Widget & Offline tabs, with the WidgetKit extension remaining in the same IPA.
- App display name unified as Depo Kereta and the original locomotive photo icon is preserved.
- Widget click-through opens the unified app and forwards the selected station deep-link fragment.
- Android schedules a network-constrained WorkManager refresh just after the selected event target.
- iOS WidgetKit timeline requests a refresh just after the event target. Both systems can defer background work; see README-ID.md.
- Restored website package.json and vercel.json from the embedded deployment sources and regenerated manifest.json from the website manifest builder.
- Preserved website/API and Discord bot source separately; they are not executed inside the mobile application.
