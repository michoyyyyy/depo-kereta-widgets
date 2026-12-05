# Depo Kereta Widgets v0.3.1

- Remove all displayed direction labels such as “Arah Solo / Timur”; retain route/relation codes only.
- Redesign Android square, rectangle, tall, and compact keyguard layouts to use available space more consistently.
- Redesign iOS Small, Medium, Large and Lock Screen accessory presentations; route only, no direction text.
- Add a real Depo Kereta application logo for Android launcher, Android app header, iOS app header, and iOS AppIcon.
- Improve iOS widget API error diagnostics and add lenient JSON fallback decoding for nullable/number-like fields.
- Retain offline multi-station caches, per-widget theme settings, boot restore, and lock-screen family support.

Android keyguard layouts remain device/launcher dependent; iOS uses official WidgetKit Lock Screen accessory families.
