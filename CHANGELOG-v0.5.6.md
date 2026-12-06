# v0.5.6 — Android station picker compile fix

- Fixed Android Java compilation error in `NativeManagementScreen.renderSystemCenter` / station picker callback: the callback now assigns `NativeManagementScreen.this.stationId` rather than attempting to reassign the constructor parameter captured by an anonymous inner class.
- Preserved the existing station selection behavior and reloads station data after a different station is selected.
- Bumped Android `versionCode` to 18 and `versionName` to 0.5.6.
- Bumped iOS app and widget extension build number to 18 and marketing version to 0.5.6; iOS source behavior is unchanged from v0.5.5.
- Added a regression validation that rejects the old captured-parameter assignment.
