# Status Plan v0.6.4

## Ringkasan
v0.6.4 adalah rilis penyegaran UI native Android/iOS. Perubahan berfokus pada lapisan presentasi dan gaya, dengan mempertahankan layar, aksi API, alur autentikasi, database, dan fitur yang sudah ada.

## Status implementasi source

| Area | Status source | Catatan |
|---|---|---|
| iOS native UI | Dikerjakan | Sistem glass bersama; iOS 26 Liquid Glass; fallback iOS 17–25 |
| Android native UI | Dikerjakan | Smoky glass adaptif menggunakan BlurView dan surface/translucent gradient native |
| Dashboard | Dipertahankan dan dipoles | Jadwal, countdown, timeline, favorit, entry Recruitment/support tetap ada |
| Stasiun | Dipertahankan dan dipoles | Search, pilih stasiun, favorit tetap ada |
| Admin/Direktur | Dipertahankan dan dipoles | Semua bagian dan fungsi manajemen tetap ada |
| Recruitment | Dipertahankan dan dipoles | Pengaturan, pendaftaran, status dan pengelolaan tetap ada |
| Locotrack | Dipertahankan dan dipoles | Monitoring, akses, refresh dan pengujian tetap ada |
| Pusat Bantuan | Dipertahankan dan dipoles | Form laporan tetap mengirim ke API yang sama |
| Widget Android/iOS | Tidak dihapus | Logic widget dan timeline tidak diubah pada rilis UI ini |
| API/backend/SQL | Tidak dihapus | Tidak ada perubahan kontrak API atau skema database untuk desain |

## Detail desain
- Palet dasar monokrom charcoal, graphite, smoke, dan highlight putih lembut.
- iOS 26+: `glassEffect(.regular)` dan `glassEffect(.regular.interactive())` dengan `GlassEffectContainer` untuk kelompok kontrol yang sesuai.
- iOS 17–25: `.ultraThinMaterial` fallback dan border netral.
- Android: BlurView/BlurTarget untuk navigasi kaca yang memburamkan konten di belakangnya, translucent gradient cards, subtle elevation, dan ambient radial light.
- Desain Android merupakan adaptasi native platform Android, bukan salinan literal komponen iOS.
- Aksi interaktif tetap menggunakan Button/touch controls yang sudah ada.

## Validasi source
- Tes Node.js lama dan tes regresi UI dijalankan melalui `npm run check`.
- Static source validator memeriksa keberadaan fitur lama, glass APIs, fallback, label navigasi dan metadata versi.
- Semua berkas Swift diperiksa dengan `swiftc -frontend -parse` apabila compiler Swift tersedia.
- Seluruh Android XML diperiksa dengan parser XML.

## Belum dapat diklaim selesai tanpa lingkungan eksternal
1. Build Android APK menggunakan Android SDK/Gradle runner.
2. Build iOS app + WidgetKit extension menggunakan Xcode/macOS.
3. Pemeriksaan visual pada iPhone/iPad dan perangkat Android fisik.
4. Pengukuran scroll/animation frame time, memory, serta accessibility dengan VoiceOver/TalkBack.
5. Verifikasi Liquid Glass sebenarnya pada iOS 26; API hanya aktif pada sistem yang mendukungnya.

## Garansi pemeliharaan fitur
Tidak ada file API, model data, tabel SQL, job backend, screen feature, atau widget yang sengaja dihapus. Tes regresi memastikan layar utama dan modul pengelolaan utama masih direferensikan di kedua platform. Tetap lakukan review diff sebelum menimpa repository pengguna.
