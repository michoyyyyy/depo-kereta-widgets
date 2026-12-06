# Depo Kereta — One App (Android + iOS) · v0.4.2

**Satu aplikasi untuk portal Depo Kereta dan widget native.** Pengguna cukup memasang satu APK Android atau satu IPA iOS. Widget tetap didaftarkan oleh sistem operasi dari paket aplikasi yang sama.

## Isi paket

- `website/` — source website Depo Kereta, API Vercel, service worker, halaman status/monitoring/notifikasi, skrip backup, migrasi SQL, dan test. Folder ini tetap dapat dideploy ke Vercel secara terpisah.
- `widget-apps/android/` — satu aplikasi Android berisi portal WebView, Widget & Offline Center native, serta Android App Widget/Keyguard provider.
- `widget-apps/ios/` — satu aplikasi SwiftUI berisi tab Portal dan Widget & Offline Center, plus WidgetKit Extension di dalam bundle aplikasi yang sama.
- `discord-bot/` — source bot Discord yang tetap dipertahankan terpisah; bot bukan proses yang dijalankan di dalam APK/IPA.
- `scripts/` — konfigurasi endpoint widget, smoke test API, dan validasi native source.
- `.github/workflows/build-one-app.yml` — workflow untuk membangun APK dan IPA unsigned.
- `VALIDATION-v0.4.2.md` — hasil pemeriksaan source dan batas pengujian yang belum dilakukan.

## Alur aplikasi

1. Saat aplikasi dibuka, tab/halaman Portal memuat `https://depo-kereta.vercel.app/`.
2. Pusat Widget & Offline memakai komponen native yang sama seperti versi widget sebelumnya.
3. Widget Android dan WidgetKit iOS tetap native, bukan gambar atau webview di Home Screen.
4. Widget mengambil jadwal dari endpoint publik `https://depo-kereta.vercel.app/api/widget`.
5. Tema, pilihan stasiun, dan cache widget disimpan melalui storage native yang sudah ada.

## Catatan koneksi dan offline

- Portal aplikasi saat ini menggunakan domain produksi Vercel, bukan menyalin seluruh backend ke perangkat. Portal perlu koneksi pada pemuatan awal; cache/service worker website dapat membantu menyediakan halaman yang pernah dikunjungi, tetapi paket ini tidak menjanjikan seluruh fungsi website berjalan 100% offline di WebView.
- Offline multi-stasiun widget bekerja setelah pengguna mengunduh data ketika online. Cache saat ini adalah snapshot kartu Berikutnya/Kedatangan/Keberangkatan per stasiun, bukan seluruh tabel jadwal harian.
- API widget sekarang mengirim urutan hingga 32 perubahan jadwal ke depan (maksimal 24 jam): kedatangan, keberangkatan kereta yang sama, lalu jadwal berikutnya. Widget iOS juga memilih snapshot terakhir yang sudah berlaku ketika timeline diminta ulang, sehingga respons API/CDN yang sedikit tertinggal tidak membuat kartu lama tampil sampai batas berikutnya. Urutan disiapkan di server agar pergantian tahap tidak perlu menunggu permintaan jaringan baru pada detik countdown selesai.
- Android memakai `AlarmManager` untuk membaca urutan lokal dan mengganti kartu pada batas jadwal. Setelah memasang versi ini, buka **Widget & Offline Center** satu kali untuk menyegarkan cache dan, demi ketepatan terbaik, pilih **Aktifkan pergantian jadwal lebih presisi** lalu izinkan **Alarm & pengingat** untuk Depo Kereta. Setelah konfigurasi awal itu, widget tidak perlu dibuka setiap countdown selesai. Tanpa izin ini Android memakai alarm perkiraan; mode Doze/hemat baterai tetap dapat menunda alarm sistem.
- iOS memasukkan beberapa keadaan jadwal berikutnya ke timeline WidgetKit. WidgetKit yang mengatur kapan tampilan ditayangkan dan dapat menunda entri; aplikasi tidak dapat memaksa iOS memperbarui widget tepat pada detik tertentu. Perpindahan berjarak sangat dekat juga tunduk pada kebijakan refresh WidgetKit.
- Ketika perangkat offline, Android/iOS tetap dapat berganti menggunakan entri yang sudah tersimpan. Setelah urutan lokal habis atau jadwal berubah di server, sinkronisasi terbaru memerlukan koneksi internet. Cache offline bukan pengganti seluruh tabel jadwal harian.
- Web Push dari website di dalam WebView tidak dijamin tersedia seperti Safari/Chrome biasa. Push native APNs/FCM dapat ditambahkan sebagai langkah terpisah bila dibutuhkan.
- Lock Screen iOS memakai keluarga aksesori WidgetKit. Kategori Keyguard Android hanya muncul pada perangkat/launcher yang mendukung widget Lock Screen pihak ketiga.

## Prasyarat build

- Android: JDK 17, Android SDK Platform 35, Build Tools 35.0.0, Gradle 8.9.
- iOS: macOS dengan Xcode 16.4 atau kompatibel, XcodeGen, dan toolchain Swift.
- Vercel: domain produksi tetap mengarah ke project website yang menyediakan `/api/widget`.

## Bangun lewat GitHub Actions

1. Ekstrak ZIP ke folder terpisah. Buka PowerShell dari folder hasil ekstrak, lalu jalankan `powershell -ExecutionPolicy Bypass -File .\APPLY-TO-GITHUB.ps1`. Skrip akan mencari folder hasil `git clone`, meminta konfirmasi `GANTI`, menyinkronkan seluruh source, lalu melakukan commit dan push. Folder `.git` tetap dipertahankan.
2. Alternatifnya, unggah isi ZIP ke repository GitHub secara manual. Pastikan folder tersembunyi `.github` ikut terunggah.
3. Pastikan commit sudah ter-deploy di Vercel dan deployment berstatus **Ready**. Project Vercel harus memakai Root Directory `website/`; bila Vercel tidak terhubung ke repository, deploy folder `website/` secara manual terlebih dahulu.
4. Di GitHub → **Settings → Secrets and variables → Actions → Variables**, buat/update variable:
   - `DEPO_WIDGET_API_BASE` = `https://depo-kereta.vercel.app/api/widget`
5. Buka **Actions → Build Depo Kereta One App → Run workflow**. Smoke test akan menggagalkan build bila endpoint produksi belum mengirim array `timeline`.
6. Jika seluruh job lolos, ambil artifacts:
   - `depo-kereta-oneapp-android-apk` — APK debug untuk instalasi/pengujian Android.
   - `depo-kereta-oneapp-ios-unsigned-ipa` — IPA unsigned; harus ditandatangani dengan sertifikat/provisioning profile yang sesuai sebelum dipasang.

GitHub Secrets dan Variables tidak berada di source ZIP sehingga tidak ikut terhapus ketika repository disinkronkan.

## Bangun/deploy website secara terpisah

Website tetap merupakan project Vercel terpisah. Set **Vercel Root Directory** ke `website/`. Pastikan seluruh environment variables Supabase, Admin, Push, Analytics, dan email yang diperlukan tetap diset pada project Vercel. Jangan memasukkan secret server ke build Android/iOS.

Paket source ini menyertakan `package.json`, `vercel.json`, dan `manifest.json` di folder website. Pertahankan ketiganya saat menyalin source ke repository dan pastikan Root Directory Vercel tetap `website/`.

## iOS App Group

Kedua target iOS menggunakan App Group `group.id.depokereta.widget`. Agar pengaturan aplikasi dapat dibagikan langsung dengan Widget Extension, App Group tersebut harus diaktifkan pada App ID dan provisioning profile Apple yang digunakan untuk signing. Tanpa entitlement tersebut, fallback storage lokal/per-widget tetap dipakai sesuai implementasi saat ini.

## Status pengujian paket ini

- Node.js website/API dan native integration tests: **65/65 lulus**.
- Validasi struktur Android XML, iOS plist/entitlements, aset, workflow, dan widget: lulus.
- Swift source parsing dan Python smoke-test script syntax: lulus.
- Smoke test ke API Vercel produksi belum dapat dijalankan dari lingkungan pengerjaan ini; workflow GitHub Actions akan memeriksa properti `timeline` sebelum build.
- Xcode build aktual dan Android Gradle build aktual belum dijalankan di sini. Jalankan workflow GitHub Actions untuk build kedua platform dan unduh artefaknya.
