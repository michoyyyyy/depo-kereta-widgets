# Changelog v0.6.3

## Native API host consistency
- Unified the API host used by Android widgets, Android Admin/Director screens, iOS widgets, and iOS Admin/Director screens.
- `scripts/configure_widget_api.py` now configures all four native API entry points from `DEPO_WIDGET_API_BASE`.
- Added `--check` mode to verify that no native client remains pointed at an old domain.
- Added unit tests for custom HTTPS domains and rejection of invalid/non-HTTPS URLs.
- The release workflow runs the host consistency check after configuration.

## Release metadata
- Android versionName: `0.6.3`; versionCode: `25`.
- iOS marketing version: `0.6.3`; build: `25`.
- Updated visible native app version text and CI smoke-test User-Agent.

## Remaining external gates
- Supabase migrations, Resend/Vercel secrets, production endpoint accessibility, GitHub runner builds, iOS signing, and physical-device verification still require access to the owner's services and devices.
- Cross-device personal favorites and personal theme sync remain blocked by the absence of a regular end-user identity/authentication model.
- Hardens the PowerShell sync helper so nested `website/.vercel`, root/nested `node_modules`, and `.env` / `.env.*` local files are preserved during mirror copy.
