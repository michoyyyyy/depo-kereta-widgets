# v0.4.1 — Automatic Train Widget Transitions

- Widget API now precomputes up to 32 future schedule states across a 24-hour horizon.
- Stopped trains transition from arrival to departure, then to the next train, using a precomputed timeline.
- Expired final schedule states now transition to a clear “no next train” card rather than leaving a negative countdown visible.
- Android now applies due timeline states from local cache through an AlarmManager receiver, then refreshes the timeline online when connectivity is available.
- Added optional Android `SCHEDULE_EXACT_ALARM` access and an explanation/request button in Widget & Offline Center. Inexact alarm fallback remains available when the permission is not granted.
- Rebuilds and device restarts restore the Android widget schedule automatically.
- iOS WidgetKit now receives multiple future timeline entries instead of only one event followed by a refresh request.
- Added API tests for arrival/departure/next-train timeline generation, event filters, exact-second alignment, and clearing an expired final event.
- Bumped Android/iOS application version to 0.4.1 (build 10).
- WidgetKit and Android power-management policies remain OS-controlled; this release reduces reliance on app-open refresh but cannot guarantee every system-delayed update at the exact second.
