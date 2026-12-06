# Changelog v0.6.2 — Native Navigation & Recruitment Schema

## Native UI
- Android Admin/Director section navigation is now horizontally scrollable instead of shrinking all eight sections into equal-width tabs.
- iOS Admin/Director section navigation uses a horizontal ScrollView, fixed-size labels, animated selected capsule, and native glass/material appearance.
- Kept the four primary navigation destinations: Dashboard, Stasiun, Admin, Direktur.

## Recruitment and audit
- Added `website/supabase-recruitment-migration.sql` to provision `recruitment_settings`, `recruitment_applications`, and `recruitment_email_logs`.
- Added duplicate protection for normalized email, normalized WhatsApp number, and public status-token hash.
- Enabled RLS and restricted table access to the server-side `service_role` path; no public anon/authenticated policies are added.
- Added audit entries when a Director deletes an application or manually resends a decision email.
- Exported the Recruitment validator through the test-only helper for focused regression tests.

## UI labels
- Replaced remaining visible legacy `ZERO` and Owner wording in Director controls and Locotrack access labels with `Direktur` wording.
- Updated the monitoring page heading to `DIREKTUR & MASTER` and added a regression test.

## CI and website checks
- iOS CI now parses every Swift source file, rather than maintaining a manual partial file list.
- Added regression tests for mobile Welcome scrollability, single-column station cards, countdown visibility, horizontal native section tabs, Recruitment field validation, and Recruitment SQL schema.
- Re-synchronized embedded API code in `website/index.html` after API changes.

## Build metadata
- Android versionName `0.6.2`, versionCode `24`.
- iOS app and WidgetKit extension marketing version `0.6.2`, build `24`; the extension Info.plist now matches the project settings.

## Not included / external verification required
- Supabase SQL migrations must still be executed in the target project.
- Resend/Vercel production email delivery must be tested using the user's verified sender domain and production environment variables.
- Android APK and unsigned iOS IPA still require GitHub Actions with Android SDK / macOS Xcode; local environment validation is not a device build.
- Native push FCM/APNs, cross-device personal favorites/theme sync, and physical-device UX/performance testing remain outside the verified scope of this patch.

