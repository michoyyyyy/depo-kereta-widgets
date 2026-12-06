# Depo Kereta One App — Native Standalone · v0.6.4

v0.6.4 menyegarkan UI native Android dan iOS dengan konsep smoky glass monochrome yang cozy dan elegan. iOS 26+ memakai SwiftUI Liquid Glass; iOS 17–25 menggunakan material fallback. Android mempertahankan UI native berbasis View dan BlurView dengan adaptasi kaca yang sesuai platform. Tidak ada fitur aplikasi yang sengaja dihapus. Versi Android/iOS adalah 0.6.4 build 26.

Lihat `NATIVE-UI-GUIDE-v0.6.4.md`, `CHANGELOG-v0.6.4.md`, dan `STATUS-PLAN-v0.6.4.md` untuk rincian desain dan validasi.

Basis v0.6.1 memperluas operasi native Android/iOS: Dashboard multi-stasiun dan favorit, impor jadwal CSV, Pusat Bantuan/laporan insiden, kotak masuk laporan Direktur, dan audit aktivitas server. Aplikasi utama tetap native (tanpa WebView/WKWebView); widget Android dan WidgetKit disertakan dalam paket masing-masing.

## Isi paket

- `widget-apps/android/` — aplikasi Android native, empat tab, Admin/Direktur, Recruitment, Locotrack, Pusat Bantuan, AppWidget, cache/timeline, AlarmManager, background picker, dan import CSV.
- `widget-apps/ios/` — aplikasi SwiftUI native, empat tab, Admin/Direktur, Recruitment, Locotrack, Pusat Bantuan, WidgetKit, App Group, background picker, dan import CSV.
- `website/` — portal browser dan backend API Vercel/Supabase. Tetap menjadi panel manajemen opsional dan backend; bukan halaman utama aplikasi native.
- `discord-bot/` — Discord.js bot yang sudah ada.
- `.github/workflows/build-one-app.yml` — build APK Android dan IPA iOS unsigned.

## Perubahan v0.6.4
- Menambahkan sistem gaya `NativeGlassStyle.swift` untuk Liquid Glass iOS 26+ serta material fallback iOS 17–25.
- Menyegarkan top bar, dashboard, kartu jadwal/countdown, timeline, pencarian dan kartu stasiun, favorit, panel Admin/Direktur, Recruitment, Pusat Bantuan, dan pengaturan tampilan iOS.
- Menyegarkan top bar Android, ambient glow, floating blur navigation, serta surface Dashboard/Stasiun/Admin/Direktur/Recruitment/Locotrack/Pusat Bantuan.
- Mempertahankan semua modul, aksi API, alur data, dan widget yang sudah ada; tidak mengubah skema database.
- Menambah regresi UI yang memeriksa glass/fallback serta keberadaan fitur lama pada kedua platform.
- Menaikkan Android/iOS ke 0.6.4 build 26.

## Perubahan v0.6.3
- Menyatukan host API widget dan API manajemen Android/iOS dari satu konfigurasi `DEPO_WIDGET_API_BASE`.
- Script konfigurasi sekarang memperbarui `WidgetSharedStore.swift`, `NativeManagementAPI.swift`, `build.gradle.kts`, dan `NativeAdminApi.java` sekaligus.
- Menambahkan mode `--check` agar build gagal lebih awal bila salah satu native client masih memakai domain berbeda.
- Memperbaiki `APPLY-TO-GITHUB.ps1` agar ikut mengecualikan `website/.vercel` dan seluruh `.env.*`, tidak hanya folder/berkas di root.
- Menambahkan dua tes unit: penerapan domain HTTPS kustom dan penolakan URL HTTP/path/query yang tidak valid.
- GitHub Actions menjalankan verifikasi host native setelah konfigurasi dan sebelum build.
- Menaikkan versi native menjadi 0.6.3 / build 25.

## Fondasi fitur dari v0.6.2
- Tab delapan bagian pada panel Direktur/Admin Android dan iOS berupa strip horizontal yang dapat digeser.
- Migrasi Recruitment tersedia untuk pengaturan, lamaran, dan riwayat email, dengan RLS dan indeks unik pencegah lamaran ganda.
- Penghapusan lamaran dan pengiriman ulang email keputusan dicatat pada audit log.
- GitHub Actions mem-parsing seluruh berkas Swift sebelum build Xcode.
- Tes regresi untuk tab horizontal, validasi Recruitment, migrasi, label Direktur, status Datang/Berangkat, metadata WidgetKit, dan layout ponsel.

## Fitur dasar v0.6.1

### Dashboard & pengalaman pengguna
- Dashboard jadwal dengan countdown, timeline transisi, status online/cache, pencarian/pemilihan stasiun.
- Favorit hingga enam stasiun dan quick-switch pada Android/iOS.
- Navigasi native empat tab: Dashboard, Stasiun, Admin, Direktur.
- Native background picker tetap tersedia (23 preset dan gradient warna custom). Direktur dapat menyimpan tema global dua warna; Android/iOS menerapkannya jika pengguna tidak memiliki override personal. Pilihan personal tetap tersimpan lokal.
- Tombol Pusat Bantuan untuk laporan insiden, saran, maintenance, dan kategori lain.

### Jadwal & Admin
- Tambah/edit/hapus jadwal, aktif/nonaktif, status layanan, kedatangan/keberangkatan.
- Impor CSV jadwal massal pada native Android/iOS. Format kolom didukung melalui alias header: nomor/no, nama, datang/arrival, berangkat/departure, relasi/relation, status, active. Impor divalidasi dan masuk ke alur staging yang sudah ada; perubahan belum diterbitkan sampai Admin menekan simpan.
- Backup jadwal ke JSON dan restore melalui file picker.
- Pengelolaan banner stasiun dan password Admin stasiun.
- Admin Master dapat membuka monitoring sistem sesuai hak akses.

### Direktur & Recruitment
- Recruitment: buka/tutup pendaftaran, countdown pembukaan, filter lamaran, review, catatan, keputusan, resend email, dan penghapusan sesuai endpoint yang tersedia.
- Pengelolaan stasiun: tambah/edit metadata/hapus sesuai aturan server.
- Informasi update, estimasi selesai, countdown publik, dan waktu pembaruan peta per stasiun.
- Kontrol global: banner semua stasiun, operasi KLB, pengurutan jadwal, Global App Appearance (background standar bersama), dan kontrol sistem yang tersedia.
- Locotrack: ringkasan Firebase, daftar kereta bergerak, pengelolaan akses, tes Status Live/Event Logger.
- Kotak masuk Pusat Bantuan untuk Direktur dan Admin Master: filter status dan tindakan Tinjau/Selesai/Tolak.
- Audit viewer untuk Direktur; server menulis metadata aktor/peran dan tindakan administratif tanpa menyimpan password/token di detail audit.
- Sistem: monitoring API/Supabase/Web Push/email/Discord, analitik Vercel, riwayat dan pengiriman Web Push sesuai konfigurasi.

### Recruitment publik & laporan bantuan
- Form Recruitment native, validasi, kirim ke database, dan pemeriksaan status lamaran.
- Form laporan bantuan native di Android/iOS; laporan disimpan di Supabase setelah migrasi Operations Center dijalankan.
- Form laporan tidak meminta password/token dan memberi peringatan agar pengguna tidak mengirim informasi rahasia.

### Widget, Liquid Glass & countdown
- Android AppWidget tersedia melalui galeri widget; alarm batas jadwal menggunakan AlarmManager dan cache lokal.
- iOS WidgetKit tersedia melalui galeri widget; timeline disiapkan sebelumnya, tetapi refresh widget tetap mengikuti kebijakan iOS.
- iOS 26+: navbar menggunakan Liquid Glass SwiftUI native. iOS 17–25 menggunakan `.ultraThinMaterial` fallback.
- Android memakai BlurView/BlurTarget native untuk kapsul smoky-glass, blur konten belakang, tab aktif gelap, dan gerakan lensa. Efek bergantung kemampuan GPU/OS perangkat.
- Permukaan kaca tetap monokrom/transparan; background picker mengubah gradient layar, bukan memberi tint pada navbar.

## WAJIB: migrasi Supabase Recruitment

Sebelum mengaktifkan pendaftaran Recruitment, jalankan `website/supabase-recruitment-migration.sql` satu kali melalui Supabase SQL Editor. Migrasi membuat `recruitment_settings`, `recruitment_applications`, dan `recruitment_email_logs`, termasuk indeks unik email/nomor WhatsApp untuk mencegah pendaftaran ganda saat request bersamaan. Akses tabel tetap server-side melalui Vercel API; jangan membuka policy anon/authenticated.

Environment Variables Vercel Production yang diperlukan untuk email:

```env
RESEND_API_KEY=re_xxxxxxxxx
RECRUITMENT_FROM_EMAIL=Depo Kereta <recruitment@domainmu.id>
PUBLIC_APP_URL=https://depo-kereta.vercel.app
```

Domain/alamat pengirim wajib terverifikasi pada Resend. API key hanya disimpan di Vercel, bukan di aplikasi native atau browser. Tanpa konfigurasi email, pendaftaran tetap tersimpan tetapi email ditandai gagal dan harus diperiksa dari panel Direktur.

## WAJIB: migrasi Supabase Operations Center

Sebelum memakai Pusat Bantuan dan Audit:

1. Buka Supabase project → SQL Editor → New Query.
2. Buka file `website/supabase-operations-center-migration.sql` dari paket ini.
3. Salin seluruh SQL dan jalankan satu kali.
4. Pastikan dua tabel berikut muncul: `support_reports` dan `admin_audit_logs`.

Kedua tabel tidak diberi akses langsung untuk `anon`/`authenticated`. Akses dilakukan melalui Vercel API dengan server secret setelah validasi role. Jangan menaruh Supabase secret/service-role key di APK/IPA.

Catatan: audit ditulis best-effort agar kegagalan tabel audit tidak menggagalkan simpan jadwal inti. Public report rate limit menggunakan memori instance serverless dan merupakan lapisan best-effort, bukan pengganti rate limiting persisten/WAF.

## Batas yang membutuhkan integrasi lanjutan

- Native FCM/APNs belum dikonfigurasi; Web Push yang ada tetap terpisah dan tidak otomatis menjadi push native.
- Lampiran foto/file untuk laporan, chat internal, peta stasiun native, kalender perawatan, dan sinkronisasi override personal lintas perangkat belum termasuk v0.6.4.
- Locotrack masih polling Firebase sesuai interval, bukan stream WebSocket/SSE kontinu.
- Tema global native disimpan di app_settings Supabase dan diambil perangkat saat aplikasi dibuka bila tidak ada override personal. Override personal tetap lokal per perangkat. Tema widget memiliki preferensi tersendiri; pilihan background lama di localStorage website tidak otomatis dipindahkan ke tema global native.
- Pengubahan password utama Direktur tetap melalui Vercel Environment Variable `ADMIN_ZERO_PASSWORD`.
- Beberapa alat lama yang hanya hidup sebagai browser-local data tidak otomatis dimigrasikan menjadi data server.

## Konfigurasi build

GitHub Actions Variable:

- `DEPO_WIDGET_API_BASE` = `https://depo-kereta.vercel.app/api/widget`

API Production harus dapat diakses aplikasi/widget tanpa prompt Vercel Deployment Protection. Jangan memasukkan Supabase secret/service-role key, Vercel token, VAPID private key, atau password ke APK/IPA.

## Pembaruan repository

1. Ekstrak ZIP v0.6.4 di folder terpisah.
2. Jalankan `powershell -ExecutionPolicy Bypass -File .\APPLY-TO-GITHUB.ps1`.
3. Periksa SOURCE dan REPO. Script mencerminkan source paket ke repository; `.git`, `.vercel` (root dan `website/`), `node_modules`, serta `.env` dan `.env.*` dikecualikan. Cadangkan modifikasi lokal sebelum mengetik `GANTI`.
4. Pastikan GitHub Variable `DEPO_WIDGET_API_BASE` tersedia.
5. Jalankan GitHub → Actions → **Build Depo Kereta One App** → Run workflow.
6. Unduh artifact `depo-kereta-oneapp-android-apk` dan `depo-kereta-oneapp-ios-unsigned-ipa`.

## Instalasi

- Android: ekstrak artifact dan instal `app-debug.apk`. Izinkan Alarms & reminders untuk alarm presisi bila perangkat mendukung.
- iOS: workflow menghasilkan IPA unsigned. Instalasi memerlukan signing certificate dan provisioning profile yang cocok; App Group `group.id.depokereta.widget` harus didaftarkan pada app dan widget extension.

## Validasi yang telah dilakukan pada source

- `cd website; npm run check` — syntax-check API/website dan seluruh tes Node.
- `python scripts/validate_widget_source.py` — validasi struktur, widget, navigasi, operasi native, dan konfigurasi build.
- `swiftc -frontend -parse` untuk semua file Swift aplikasi/shared/widget — validasi sintaks Swift.
- Build Gradle/Xcode dan pengujian visual/performa pada perangkat fisik tetap harus dikonfirmasi melalui GitHub Actions dan perangkat target. Jangan menganggap source lulus static check sebagai bukti APK/IPA sudah berhasil dikompilasi.


## Riwayat perbaikan build v0.6.1

- Memperbaiki kegagalan kompilasi iOS pada `NativeSupportReportView.swift`: form Pusat Bantuan kini menggunakan helper `nativeSupportFieldStyle()` yang didefinisikan di file yang sama.
- Tidak mengubah alur submit laporan, validasi, API, tema, widget, maupun navigasi.
- Menambahkan tes regresi agar file Swift tidak memanggil extension helper yang hanya memiliki akses `private` dari file lain.
- Android versionCode 23 / versionName 0.6.1; iOS build 23 / marketing version 0.6.1 (rilis dasar).

## Perbaikan build iOS v0.6.4
- Menambahkan `@ViewBuilder` pada pemilih bagian Admin/Direktur agar cabang Liquid Glass iOS 26 dan fallback material dapat dikompilasi bersama.
- Menambahkan tes regresi untuk mencegah error `branches have mismatching types some View` kembali muncul.
- Memperbaiki argumen Robocopy `/XF` pada script pembaruan GitHub agar wildcard file `.env.*` tidak menghasilkan parameter invalid.
Lihat `IOS-BUILD-FIX.md`.
