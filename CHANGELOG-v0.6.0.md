# Changelog v0.6.0 — Native Operations Expansion

## Native application
- Added native multi-station favorites (maximum six) and quick switching on Android and iOS.
- Added native Help & Support submission for incidents, feedback, maintenance reports, and other issues.
- Added native CSV bulk schedule import for Admin. CSV import is staged through the existing schedule validation/save flow; it does not publish automatically.
- Added native Director support inbox with status filter and triage/resolved/rejected actions.
- Added native Director audit viewer. Admin mutations write role-scoped metadata to the server audit table when the migration is installed.
- Added Global App Appearance: Director saves default start/end background HEX values to Supabase; native apps fetch the shared theme unless the user has a personal override.
- Preserved native four-tab shell, Liquid Glass/Android glass adaptation, widgets, local timeline countdown, and existing schedule/Recruitment/Locotrack/system flows.

## Server and database
- Added `submitSupportReport`, `getSupportReports`, `updateSupportReport`, and `getAuditLogs` API actions.
- Added best-effort audit events for schedule, banner, settings, station, station-account, and Recruitment changes.
- Added input validation, a honeypot field, hashed client-IP metadata, and a best-effort per-instance submission rate limit for public reports.
- Added `website/supabase-operations-center-migration.sql` for `support_reports` and `admin_audit_logs`. Run it once in Supabase before using the new report/audit functions.
- Synced embedded deploy API sources with deployable API files.

## Build metadata
- Android version: 0.6.0 (versionCode 22).
- iOS marketing version: 0.6.0 (build 22).

## Explicitly not included in this release
- Native FCM/APNs push delivery is not configured; existing Web Push remains separate.
- Incident photo/file attachments, internal chat, native station maps, maintenance calendar, and server-synced global personal appearance are not implemented in this release.
- Locotrack remains Firebase polling at its configured interval, not a continuous WebSocket/SSE stream.
- Android/iOS device builds and physical-device animation/performance testing must be confirmed by GitHub Actions and device testing.
