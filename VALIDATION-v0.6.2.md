# Validation — v0.6.2

## Source and automated tests
- Website/API Node.js tests: **80/80 passed** (`cd website && npm run check`).
- Native source/resource validator: passed (`python scripts/validate_widget_source.py`).
- Swift syntax parse: all iOS `.swift` files parsed using `swiftc -frontend -parse`.
- Embedded API files in `website/index.html`: synchronized from current `website/api/` sources and covered by regression test.
- Recruitment SQL schema: covered by a source-level regression test; not applied to the live Supabase project.
- Android/iOS section navigation: source-level regression test confirms horizontal scrolling instead of fixed-width eight-tab layout.
- Public Director labels: regression test confirms legacy `ZERO`, `Kunci Zero`, `Simpan Password Zero`, and Owner-only Locotrack wording are absent from visible UI, including the standalone monitoring page.
- Mobile journey status: regression test checks the live `Datang` → `Berangkat` transition and removes obsolete static `Berhenti HH:MM / HH:MM` copy.
- iOS WidgetKit `Info.plist`: parsed and checked for version/build parity (`0.6.2` / `24`).

## Build and device checks not run
- Android APK: no Android SDK or Gradle executable is installed in this environment.
- iOS IPA/Xcode build: `xcodebuild` and Apple SDK are unavailable in this environment.
- Physical Android/iPhone/tablet widget and performance tests: not run.
- Live Supabase, Resend, and Vercel production checks: not run; no production credentials were provided or used.

## Deployment gates
1. Run `website/supabase-recruitment-migration.sql` in the target Supabase SQL Editor.
2. Ensure `website/supabase-operations-center-migration.sql` and other required project migrations are already applied.
3. Set `RESEND_API_KEY`, `RECRUITMENT_FROM_EMAIL`, and `PUBLIC_APP_URL` in Vercel Production; verify the sender domain in Resend.
4. Trigger `.github/workflows/build-one-app.yml` after the source is pushed; download and install the generated Android APK and unsigned iOS IPA, then test on physical devices.
5. Confirm the production API URL is available publicly and run the included widget API smoke test.
