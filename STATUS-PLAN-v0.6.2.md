# Status Rencana Pengembangan — Depo Kereta One App v0.6.2

Dokumen ini memisahkan implementasi yang sudah ada di source, hasil tes lokal, dan pekerjaan yang hanya bisa dibuktikan setelah akses ke layanan/perangkat produksi tersedia.

## 1. Native App dan Liquid Glass

**Source:** tersedia. Android dan iOS menggunakan UI native, bukan WebView. Shell memakai empat tab utama; layar Admin/Direktur, Recruitment, laporan bantuan, dan widget memiliki implementasi native. Liquid Glass/material monokrom disiapkan untuk platform yang mendukungnya. Navigasi delapan bagian Admin/Direktur diperbaiki menjadi strip horizontal yang bisa digeser.

**Belum terverifikasi:** kualitas blur/animasi, frame-rate, penggunaan memori, dan konsistensi pada berbagai ponsel/tablet perlu diuji di perangkat fisik. iOS memakai Liquid Glass native pada iOS 26+ dan material fallback pada versi lebih lama; Android menyesuaikan blur dengan kemampuan perangkat.

## 2. Navigasi dan Tampilan Utama Native

**Source:** empat tab utama Dashboard, Stasiun, Admin, dan Direktur tersedia pada aplikasi native. Portal dan Widget & Offline Center tidak menjadi tab utama. Data operasional ditarik melalui API/Supabase.

**Belum terverifikasi:** login, navigasi, serta operasi data perlu dijalankan terhadap project Supabase produksi dan perangkat nyata.

## 3. Website dan UI/UX

**Source:** tema awal `night`/gelap, Welcome dapat digulir, kartu stasiun disusun satu kolom pada breakpoint ponsel, countdown publik memiliki empat unit waktu, favorit diletakkan di atas, dan daftar lain diurutkan alfabetis. Pemeriksaan regresi layout ponsel tersedia.

**Belum terverifikasi:** inspeksi visual lintas browser/ukuran perangkat dan uji semua tombol secara manual belum dilakukan di browser/perangkat fisik pada tugas ini.

## 4. Jadwal Kereta dan Countdown

**Source:** status perjalanan memakai tahap `Datang` lalu `Berangkat` dan diperbarui melalui live clock tanpa reload. API widget menyusun timeline kedatangan/keberangkatan untuk pergantian pada batas waktu. Pengaturan countdown update publik tersimpan melalui `app_settings` dan disediakan dari panel Direktur.

**Belum terverifikasi:** konsistensi jam di perangkat produksi, API publik, dan widget aktual harus diuji sesudah deployment. Penyegaran iOS WidgetKit tetap diatur sistem operasi, bukan timer real-time yang dijamin.

## 5. Recruitment

**Source:** form publik, validasi kolom wajib/opsional, token status pelamar, status Pending/Ditinjau/Ditolak/Disetujui, pengelolaan Direktur, serta integrasi email Resend tersedia pada source. Migrasi database Recruitment baru ditambahkan pada v0.6.2 dengan indeks unik pencegah lamaran ganda dan akses server-only.

**Belum dilakukan:** menjalankan `website/supabase-recruitment-migration.sql` pada Supabase produksi, mengisi environment variable Vercel, memverifikasi sender domain Resend, dan menguji pengiriman email nyata.

## 6. Direktur, Admin, dan Hak Akses

**Source:** pemeriksaan role dilakukan pada API; role internal `zero` dipertahankan untuk kompatibilitas autentikasi, tetapi label UI publik memakai istilah Direktur. Label tombol keamanan, monitoring, dan Locotrack yang tertinggal sudah dirapikan. Regression test mencegah label lama muncul lagi.

**Belum terverifikasi:** pengujian role pada akun riil dan deployment produksi masih diperlukan.

## 7. Fitur Operasional dan Supabase

**Source:** favorit multi-stasiun, import CSV, laporan bantuan, inbox Direktur, audit log, pengaturan tema global, dan Operations Center sudah memiliki implementasi source. Migrasi Operations Center dan Recruitment tersedia dalam folder `website/`.

**Belum dilakukan:** migrasi SQL belum dijalankan di project Supabase. Favorit saat ini disimpan lokal per perangkat; sinkronisasi lintas perangkat membutuhkan identitas/akun pengguna yang belum tersedia pada model pengguna saat ini. Override tema personal juga masih lokal; tema global dapat dibagikan melalui `app_settings`.

## 8. Native Widget Android dan iOS

**Source:** Android AppWidget dan iOS WidgetKit tersedia, menggunakan API timeline dan penyimpanan snapshot lokal untuk mempertahankan data terakhir. Pergantian status dapat mengikuti timeline yang sudah diterima.

**Belum terverifikasi:** pengujian launcher, offline, refresh, dan perubahan jadwal di perangkat fisik. Refresh iOS mengikuti kebijakan WidgetKit. Native FCM/APNs belum dikonfigurasi; ini terpisah dari Web Push website.

## 9. Build, Pengujian, dan Deployment

**Sudah diverifikasi lokal:** 80/80 tes Node.js lulus; validasi struktur/resource native lulus; semua file Swift berhasil di-parse; `Info.plist` WidgetKit cocok dengan versi `0.6.2` build `24`. Workflow GitHub Actions disiapkan untuk build APK dan unsigned IPA.

**Belum dilakukan:** APK dan IPA belum dibangun di runner; tidak ada Android SDK/Gradle/Xcode/Apple SDK pada lingkungan eksekusi ini. Uji perangkat fisik, signing iOS, migrasi Supabase, pengiriman Resend, dan deployment Vercel belum dijalankan. Ketersediaan endpoint produksi juga belum dapat diverifikasi dari lingkungan ini.

## Langkah penerapan

1. Terapkan `website/supabase-operations-center-migration.sql` bila belum pernah dijalankan.
2. Terapkan `website/supabase-recruitment-migration.sql` satu kali.
3. Atur `RESEND_API_KEY`, `RECRUITMENT_FROM_EMAIL`, `PUBLIC_APP_URL`, dan `DEPO_WIDGET_API_BASE` pada environment/variable yang tepat. Jangan menaruh secret di source atau aplikasi native.
4. Sinkronkan source v0.6.2 ke repository menggunakan `APPLY-TO-GITHUB.ps1` setelah memeriksa perbedaan source/repository.
5. Jalankan workflow **Build Depo Kereta One App** di GitHub Actions; instal artifact Android dan lakukan signing iOS sebelum instalasi perangkat.
6. Jalankan skenario uji login role, Recruitment/email, CRUD jadwal, laporan/audit, offline widget, countdown, dan responsif UI pada perangkat nyata.
