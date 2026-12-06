# Validasi Depo Kereta One App v0.5.6

## Perbaikan

- Android station picker callback now updates `NativeManagementScreen.this.stationId`, avoiding Java's effectively-final capture restriction on the constructor parameter.
- Station selection still calls `loadStationData()` after updating the active station.
- Android app versionCode/versionName: 18 / 0.5.6.
- iOS app and widget extension build/marketing versions: 18 / 0.5.6.

## Validasi source

- Pending final source checks in this package build.
- Android Gradle build must be confirmed by GitHub Actions.
- iOS build reported successful by the user on the preceding workflow; v0.5.6 only bumps its build metadata and leaves iOS implementation unchanged.
