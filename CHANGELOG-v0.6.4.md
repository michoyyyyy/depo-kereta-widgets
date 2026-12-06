# Changelog v0.6.4 — Native UI Refresh

## Fokus rilis
Penyegaran visual UI native Android dan iOS menjadi lebih modern, cozy, elegan, dan konsisten dengan identitas monokrom Depo Kereta. Tidak ada modul atau alur fitur yang sengaja dihapus.

## iOS
- Menambahkan `NativeGlassStyle.swift` sebagai sistem permukaan bersama.
- iOS 26+ menggunakan SwiftUI Liquid Glass native (`glassEffect`, interactive glass) dengan availability checks.
- iOS 17–25 memakai fallback `.ultraThinMaterial` dengan lapisan gelap tipis dan border netral.
- Menambahkan ambient light lembut pada latar aplikasi untuk memberi konten yang dapat direfraksi oleh kaca.
- Menyegarkan tombol top bar, kartu jadwal, countdown, transisi timeline, picker stasiun, kartu stasiun, favorit, Recruitment, Pusat Bantuan, pengaturan tampilan, dan panel Admin/Direktur.
- Mempertahankan navigasi empat tab, tab panel manajemen horizontal, semua fitur CRUD, pengelolaan stasiun, Recruitment, Locotrack, laporan, audit, dan System Center.

## Android
- Menyegarkan top bar dengan logo, grouping judul/versi, dan tombol kaca monokrom.
- Menambahkan ambient glow radial netral di belakang konten.
- Menyempurnakan floating navigation glass dengan blur live content, stroke, dan lensa pilihan yang lebih halus.
- Menyegarkan panel Dashboard, Stasiun, Admin/Direktur, Recruitment, Locotrack, dan Pusat Bantuan melalui gradasi translucent, border lebih rapi, dan elevation.
- Mempertahankan pendekatan native Android menggunakan View/BlurView; tidak memaksakan tampilan iOS identik dan tidak mengganti aplikasi menjadi WebView.

## Kompatibilitas
- Target iOS tetap iOS 17. iOS 26 memakai Liquid Glass; versi lebih lama mendapat material fallback.
- Android tetap menggunakan minSdk 26 dan BlurView yang sudah menjadi dependency.
- Versi Android/iOS dinaikkan menjadi `0.6.4`, build `26`.

## Batas validasi
Tes source dan regresi tidak menggantikan build Xcode/Gradle, uji simulator, atau uji perangkat fisik. Build APK/IPA dan inspeksi tampilan pada perangkat perlu dijalankan melalui GitHub Actions dan perangkat sebenarnya.

## iOS build hotfix
- Added `@ViewBuilder` to the Admin/Director section picker so the iOS 26 Liquid Glass view and pre-iOS 26 fallback can coexist as conditional SwiftUI content.
- Added a regression check to the native source validator.
- Fixed Robocopy `/XF` arguments in `APPLY-TO-GITHUB.ps1` to avoid path-qualified wildcard parameter errors.
