# Validasi Depo Kereta One App v0.5.5

## Perbaikan yang ditargetkan

1. Android `NativeManagementScreen.java`: konflik nama lokal `metrics` pada `renderSystemCenter()` diperbaiki dengan nama berbeda untuk analytics dan metrik Supabase.
2. iOS `NativeManagementViews.swift`: ekspresi `compactMap`/initializer schedule yang sebelumnya membuat Swift compiler kehabisan waktu type-check dipecah menjadi helper bertipe dan array hasil bertipe.

## Tes yang dijalankan

- Website/API test suite (`npm test`): 67/67 lulus.
- Static native source/resource validation (`python scripts/validate_widget_source.py`): lulus.
- Swift source syntax parse (`swiftc -frontend -parse` untuk seluruh source app/widget): lulus.
- Regression checks: nama variabel Java terpisah dan helper konversi schedule Swift: lulus.
- ZIP integrity dan daftar source versi 0.5.5: diperiksa setelah paket dibuat.

## Batas verifikasi

Lingkungan ini bukan runner Android/macOS. Karena itu `gradle clean assembleDebug` dan `xcodebuild` aktual belum dijalankan di sini. Build final hanya dinyatakan berhasil setelah kedua job GitHub Actions berstatus sukses.
