# Depo Kereta — One App (Android + iOS)

**Satu aplikasi untuk portal Depo Kereta dan widget native.** Pengguna cukup memasang satu APK Android atau satu IPA iOS. Widget tetap didaftarkan oleh sistem operasi dari paket aplikasi yang sama.

## Isi paket

- `website/` — source website Depo Kereta, API Vercel, service worker, halaman status/monitoring/notifikasi, skrip backup, migrasi SQL, dan test. Folder ini tetap dapat dideploy ke Vercel secara terpisah.
- `widget-apps/android/` — satu aplikasi Android berisi portal WebView, Widget & Offline Center native, serta Android App Widget/Keyguard provider.
- `widget-apps/ios/` — satu aplikasi SwiftUI berisi tab Portal dan Widget & Offline Center, plus WidgetKit Extension di dalam bundle aplikasi yang sama.
- `discord-bot/` — source bot Discord yang tetap dipertahankan terpisah; bot bukan proses yang dijalankan di dalam APK/IPA.
- `scripts/` — konfigurasi endpoint widget, smoke test API, dan validasi native source.
- `.github/workflows/build-one-app.yml` — workflow untuk membangun APK dan IPA unsigned.

## Alur aplikasi

1. Saat aplikasi dibuka, tab/halaman Portal memuat `https://depo-kereta.vercel.app/`.
2. Pusat Widget & Offline memakai komponen native yang sama seperti versi widget sebelumnya.
3. Widget Android dan WidgetKit iOS tetap native, bukan gambar atau webview di Home Screen.
4. Widget mengambil jadwal dari endpoint publik `https://depo-kereta.vercel.app/api/widget`.
5. Tema, pilihan stasiun, dan cache widget disimpan melalui storage native yang sudah ada.

## Catatan koneksi dan offline

- Portal aplikasi saat ini menggunakan domain produksi Vercel, bukan menyalin seluruh backend ke perangkat. Portal perlu koneksi pada pemuatan awal; cache/service worker website dapat membantu menyediakan halaman yang pernah dikunjungi, tetapi paket ini tidak menjanjikan seluruh fungsi website berjalan 100% offline di WebView.
- Offline multi-stasiun widget bekerja setelah pengguna mengunduh data ketika online. Cache saat ini adalah snapshot kartu Berikutnya/Kedatangan/Keberangkatan per stasiun, bukan seluruh tabel jadwal harian.
- Countdown widget sekarang meminta refresh pada batas waktu event. Android memakai WorkManager yang dapat ditunda oleh kebijakan baterai/jaringan. iOS meminta refresh melalui timeline WidgetKit, tetapi sistem dapat menunda pembaruan sesuai anggaran timeline. Kedua platform memerlukan koneksi untuk meminta event terbaru dari API.
- Bila perangkat offline tepat ketika countdown habis, cache snapshot tidak berisi seluruh jadwal untuk menghitung kereta selanjutnya secara lokal. Jadwal berikutnya akan diperbarui saat refresh API kembali dapat dijalankan.
- Web Push dari website di dalam WebView tidak dijamin tersedia seperti Safari/Chrome biasa. Push native APNs/FCM dapat ditambahkan sebagai langkah terpisah bila dibutuhkan.
- Lock Screen iOS memakai keluarga aksesori WidgetKit. Kategori Keyguard Android hanya muncul pada perangkat/launcher yang mendukung widget Lock Screen pihak ketiga.

## Prasyarat build

- Android: JDK 17, Android SDK Platform 35, Build Tools 35.0.0, Gradle 8.9.
- iOS: macOS dengan Xcode 16.4 atau kompatibel, XcodeGen, dan toolchain Swift.
- Vercel: domain produksi tetap mengarah ke project website yang menyediakan `/api/widget`.

## Bangun lewat GitHub Actions

1. Ekstrak ZIP ke folder terpisah. Buka PowerShell dari folder hasil ekstrak, lalu jalankan `powershell -ExecutionPolicy Bypass -File .\APPLY-TO-GITHUB.ps1`. Skrip akan mencari folder hasil `git clone`, meminta konfirmasi `GANTI`, menyinkronkan seluruh source, lalu melakukan commit dan push. Folder `.git` tetap dipertahankan.
2. Alternatifnya, unggah isi ZIP ke repository GitHub secara manual. Pastikan folder tersembunyi `.github` ikut terunggah.
3. Di GitHub → **Settings → Secrets and variables → Actions → Variables**, buat/update variable:
   - `DEPO_WIDGET_API_BASE` = `https://depo-kereta.vercel.app/api/widget`
4. Buka **Actions → Build Depo Kereta One App → Run workflow**.
5. Jika seluruh job lolos, ambil artifacts:
   - `depo-kereta-oneapp-android-apk` — APK debug untuk instalasi/pengujian Android.
   - `depo-kereta-oneapp-ios-unsigned-ipa` — IPA unsigned; harus ditandatangani dengan sertifikat/provisioning profile yang sesuai sebelum dipasang.

GitHub Secrets dan Variables tidak berada di source ZIP sehingga tidak ikut terhapus ketika repository disinkronkan.

## Bangun/deploy website secara terpisah

Website tetap merupakan project Vercel terpisah. Set **Vercel Root Directory** ke `website/`. Pastikan seluruh environment variables Supabase, Admin, Push, Analytics, dan email yang diperlukan tetap diset pada project Vercel. Jangan memasukkan secret server ke build Android/iOS.

Source ZIP yang diberikan tidak menyertakan `package.json`, `vercel.json`, dan `manifest.json` di folder website. Ketiganya telah dipulihkan dari konstanta deployment/manifest yang tertanam pada `website/index.html` dan fungsi `buildManifestJsonContent()`; test deployment website sekarang memeriksa berkas tersebut bersama source lain.

## iOS App Group

Kedua target iOS menggunakan App Group `group.id.depokereta.widget`. Agar pengaturan aplikasi dapat dibagikan langsung dengan Widget Extension, App Group tersebut harus diaktifkan pada App ID dan provisioning profile Apple yang digunakan untuk signing. Tanpa entitlement tersebut, fallback storage lokal/per-widget tetap dipakai sesuai implementasi saat ini.

## Status pengujian paket ini

- Source website/API dan native integration tests: lulus.
- Validasi struktur Android XML, iOS plist/entitlements, aset, workflow, dan widget: lulus.
- Swift source parsing: lulus.
- Xcode build aktual dan Android Gradle build aktual: belum dijalankan pada lingkungan ini; jalankan workflow GitHub Actions untuk validasi toolchain platform penuh.
