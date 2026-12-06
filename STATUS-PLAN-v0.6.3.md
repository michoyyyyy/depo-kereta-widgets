# Status Rencana Pengembangan — Depo Kereta One App v0.6.3

Dokumen ini membedakan pekerjaan yang telah diverifikasi pada source/tes lokal dari langkah yang masih memerlukan akses ke project produksi atau perangkat fisik.

## 1. Native App dan Liquid Glass

**Source tersedia:** Android/iOS memakai UI native (bukan WebView/WKWebView), empat tab utama, halaman manajemen Admin/Direktur, Recruitment dan Pusat Bantuan. Navigasi delapan bagian Admin/Direktur horizontal dan bisa digeser. iOS 26+ menggunakan SwiftUI Liquid Glass; versi lebih lama memakai material fallback. Android menggunakan BlurView/BlurTarget dan kapsul monokrom.

**Belum terverifikasi:** visual blur, tracking jari, animasi morph, frame-rate, konsumsi memori, dan kenyamanan pada ukuran ponsel/tablet harus diuji di perangkat fisik. Source-level test bukan pengganti uji GPU/perangkat.

## 2. Navigasi dan Tampilan Utama Native

**Source tersedia:** empat tab Dashboard, Stasiun, Admin, Direktur. Portal dan Widget & Offline Center bukan tab utama. Dashboard/stasiun membaca data melalui API widget dan API manajemen.

**Belum terverifikasi:** login riil, operasi CRUD, dan pergantian tab terhadap backend produksi.

## 3. Website dan UI/UX

**Source tersedia:** tema awal gelap, Welcome bisa digulir, kartu stasiun mobile satu kolom, countdown publik, favorit didahulukan, dan daftar non-favorit alfabetis. Regresi layout dan parsing inline JavaScript diuji otomatis.

**Belum terverifikasi:** inspeksi visual manual pada browser/ponsel/tablet berbagai ukuran dan seluruh interaksi klik.

## 4. Jadwal Kereta dan Countdown

**Source tersedia:** transisi status Datang ke Berangkat lewat live clock; API widget menyiapkan timeline perubahan status; pengaturan estimasi update tersedia melalui app settings/panel Direktur.

**Belum terverifikasi:** konsistensi jam pada API produksi, Android, iOS, dan widget setelah deployment. WidgetKit tetap mengikuti kebijakan penyegaran iOS; tidak ada jaminan refresh setiap detik.

## 5. Recruitment

**Source tersedia:** formulir publik/native, validasi field, token status pelamar, pencegahan lamaran ganda pada schema, pengelolaan lamaran oleh Direktur, status Pending/Ditinjau/Ditolak/Disetujui, template dan integrasi Resend, serta audit atas penghapusan dan resend email.

**Belum diterapkan/diuji:** jalankan `website/supabase-recruitment-migration.sql` pada Supabase produksi; isi `RESEND_API_KEY`, `RECRUITMENT_FROM_EMAIL`, dan `PUBLIC_APP_URL` di Vercel Production; verifikasi sender domain Resend; uji email pendaftaran dan keputusan nyata.

## 6. Direktur, Admin, dan Hak Akses

**Source tersedia:** backend memvalidasi session dan role, pemisahan Direktur/Admin/akun stasiun tetap ada, label UI publik memakai Direktur, dan endpoint manajemen memakai bearer session.

**Belum terverifikasi:** login dengan akun sebenarnya serta percobaan akses silang (Admin mencoba endpoint Direktur, admin stasiun mencoba stasiun lain) pada produksi.

## 7. Fitur Operasional dan Supabase

**Source tersedia:** favorit multi-stasiun lokal, import CSV, laporan bantuan/insiden, inbox Direktur, audit log, tema global, dan Operations Center. Migrasi tersedia: schema utama, atomic schedule, station admin, push, Operations Center, Recruitment.

**Belum diterapkan/diuji:** migrasi Operations Center dan Recruitment harus dijalankan pada Supabase produksi jika belum pernah. Uji laporan, inbox, audit log, import CSV, tema global dan hak akses dengan data uji.

**Batas fitur:** favorit pengguna umum saat ini lokal per perangkat; sinkronisasi favorit lintas perangkat belum dapat diaktifkan secara aman karena aplikasi tidak memiliki sistem akun pengguna umum. Login yang tersedia adalah login role Admin/Direktur/stasiun, bukan identitas seluruh pengguna. Override tema personal juga lokal; hanya tema global Direktur yang dapat dibagikan. Penyelesaian sync personal memerlukan desain akun/identitas pengguna dan kebijakan privasi lebih dulu, bukan sekadar menambahkan tabel publik.

## 8. Native Widget Android dan iOS

**Source tersedia:** Android AppWidget dan iOS WidgetKit, timeline transisi, cache/snapshot lokal, serta jalur fallback offline. Android menggunakan alarm batas jadwal; iOS menyusun entri WidgetKit.

**Belum terverifikasi:** penambahan widget dari launcher, izin alarm, offline, refresh jadwal, dan transisi di perangkat fisik. FCM/APNs native belum terintegrasi; Web Push website berbeda dari push native.

## 9. Build, Pengujian, dan Deployment

**Verifikasi lokal rilis v0.6.3:** website/API Node test, unit test konfigurasi API host, validasi struktur native, parse Swift, pemeriksaan XML/Plist, serta pemeriksaan API base Android/iOS. Android versionName/versionCode `0.6.3`/`25`; iOS marketing/build `0.6.3`/`25`. Workflow GitHub Actions menyiapkan APK dan IPA unsigned.

**Belum terverifikasi:** Gradle APK build, Xcode build, iOS signing, instalasi fisik, deployment Vercel, migrasi Supabase dan email Resend. Lingkungan pengerjaan tidak memiliki Android SDK/Gradle/Xcode dan tidak memiliki credential project. Tes akses domain produksi gagal sebelum HTTP karena DNS tidak dapat di-resolve dari lingkungan ini; ini bukan bukti domain produksi down.

## Penyatuan konfigurasi API di v0.6.3

`DEPO_WIDGET_API_BASE` sekarang menjadi sumber konfigurasi tunggal untuk:
- Android AppWidget (`BuildConfig.WIDGET_API_BASE`)
- Android API Admin/Direktur (`NativeAdminApi.API_BASE`)
- iOS WidgetKit (`WidgetSharedStore.baseURL`)
- iOS API Admin/Direktur (`NativeManagementAPI.baseURL`)

Script `scripts/configure_widget_api.py --check` memverifikasi seluruh endpoint memakai host yang sama. CI menjalankan konfigurasi dan pemeriksaan sebelum build. URL wajib HTTPS dan berakhir tepat di `/api/widget`. Script sinkronisasi PowerShell juga mengecualikan `.vercel` bertingkat dan seluruh `.env.*` agar konfigurasi privat lokal tidak tertimpa saat mirror copy.

## Urutan deployment yang masih dibutuhkan

1. Backup Supabase.
2. Pastikan schema dasar dan migrasi atomic schedule, station admin, push, Operations Center, Recruitment diterapkan satu kali sesuai kondisi project; jangan jalankan ulang migrasi yang sudah diterapkan tanpa pemeriksaan.
3. Set environment variable Supabase, session, Resend, Vercel, dan push yang memang digunakan. Secret hanya di Vercel.
4. Push source v0.6.3 ke GitHub, set repository variable `DEPO_WIDGET_API_BASE` ke `https://<domain-produksi>/api/widget`.
5. Pastikan endpoint `/api/health` dan `/api/widget?mode=stations` publik dan tidak tertahan Deployment Protection.
6. Jalankan GitHub Actions. Ambil artifact APK dan IPA unsigned; tandatangani IPA dengan certificate/profile dan App Group yang sesuai.
7. Uji akun role, CRUD, Recruitment/email, laporan/audit, countdown, offline widget, dan visual pada perangkat nyata.
8. Rilis ke pengguna setelah semua uji produksi lulus.
