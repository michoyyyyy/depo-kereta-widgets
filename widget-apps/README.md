# Native widget apps

- `android/`: Android AppWidget, four responsive layouts, 23 persistent gradient themes, local multi-station cache, optional keyguard category.
- `ios/`: SwiftUI companion app, WidgetKit Home Screen and Lock Screen, resilient API decoding, App Group sharing when provisioned, extension-local offline download action.

Read repository `README-ID.md` for deployment, offline behavior, signing constraints, and test instructions.


Source version: **0.4.2**. The API response includes a precomputed train timeline, and iOS chooses the newest already-due snapshot when recovering from a delayed timeline request.
