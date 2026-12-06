# Validation — Depo Kereta One App v0.4.2

## Checks run in the build workspace

- `npm run check` in `website/`: passed, 65 tests / 65 passed.
- `python3 scripts/validate_widget_source.py`: passed.
- `python3 -m py_compile scripts/smoke_test_widget_api.py`: passed.
- Swift source parse with `swiftc -frontend -parse`: passed for the App, shared model, and WidgetKit extension sources.
- ZIP integrity: checked after packaging.

## Not run here

- Android Gradle APK build: not run because Android SDK/Gradle are not installed in this workspace.
- Xcode iOS app + WidgetKit extension build: not run because this workspace is not macOS/Xcode.
- Live Vercel widget API smoke test: not run because outbound DNS/network access was unavailable in this workspace. The GitHub Actions workflow now checks the live endpoint and fails early unless it returns the required `timeline` array.
- Physical-device timing validation: not run. Android AlarmManager and iOS WidgetKit delivery remain subject to OS power-management and refresh policies.

## Important deployment order

1. Push this source to the connected GitHub repository.
2. Confirm the Vercel deployment for `website/` reaches Ready and that `/api/widget?station=delanggu&event=next` returns a `timeline` array.
3. Run GitHub Actions workflow **Build Depo Kereta One App**. It builds Android and iOS artifacts after the live API smoke test passes.
4. Install the newly built app and refresh/re-add the widget once. Repeatedly opening the app should not be needed for each schedule transition.
