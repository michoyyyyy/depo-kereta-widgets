# v0.4.2 — iOS Timeline Catch-up and Event Ordering

- iOS WidgetKit now starts a newly requested timeline from the latest snapshot whose `displayAt` has already passed, instead of always rendering the potentially stale root payload first.
- This handles API/CDN responses and WidgetKit timeline requests that arrive after one or more schedule boundaries have elapsed.
- Widget API now compares a dwelling train's departure with all other upcoming events, so it cannot hide an earlier movement from another train.
- Added regression tests for stale iOS timeline recovery and interleaved dwelling/departure events.
- Bumped Android/iOS application version to 0.4.2 (build 11).
- iOS WidgetKit and Android alarm delivery remain subject to operating-system scheduling and power policies; this release improves catch-up behavior but cannot force exact-second rendering on iOS.
