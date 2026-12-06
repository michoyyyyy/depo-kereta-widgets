# Depo Kereta One App — native applications v0.5.0

- `android/`: native Java app shell with Dashboard, Stasiun, Admin, and Direktur tabs; Android AppWidget provider; local timeline cache; exact/approximate boundary alarm; boot restore; and 23 theme presets. No WebView is used for the app's main UI.
- `ios/`: native SwiftUI app shell with the same four tabs; real SwiftUI Liquid Glass navigation on iOS 26+ and native material fallback on iOS 17–25; WidgetKit Home Screen/Lock Screen extension embedded in the app bundle.
- `website/` remains a separately deployed browser management portal and API provider. Native screens communicate with API endpoints directly; the website UI is not embedded in the installed app.

The Home Screen widget is included in the APK/IPA. Users add it from the OS widget gallery; there is no separate in-app Widget & Offline Center navigation tab.

The native Admin/Director screens currently expose supported server operations through a native action selector and JSON payload editor. They do not yet replicate every website management form. Live schedules and management actions require the API; cached schedule snapshots are available offline.

See the repository-level `README-ID.md` for build, API, offline, App Group, and signing details.
