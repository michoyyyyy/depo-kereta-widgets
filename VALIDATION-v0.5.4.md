# Validasi Depo Kereta One App v0.5.4

Tanggal paket: 6 Desember 2026

## Pemeriksaan yang berhasil

| Pemeriksaan | Hasil |
|---|---:|
| `npm test` di `website/` | 67 lulus, 0 gagal |
| `python scripts/validate_widget_source.py` | Lulus |
| Swift parser untuk 6 file app/widget | Lulus |
| Parse `.github/workflows/build-one-app.yml` | Lulus |
| Parse `widget-apps/ios/project.yml` | Lulus |
| Parse seluruh Android resource XML | Lulus |
| Pemeriksaan sintaks Java (diagnostik sintaks) | Tidak ada diagnostik sintaks yang ditemukan |

## Batas validasi lokal

- Lingkungan penyusunan paket ini tidak menyediakan Android SDK/Gradle. Karena itu, APK belum dikompilasi di sini dan pemeriksaan Java bukan pengganti kompilasi Android lengkap.
- Lingkungan ini tidak menyediakan Xcode. Swift source berhasil diparse, tetapi project Xcode belum dibangun menjadi app/IPA di sini.
- Kompilasi Android dan iOS yang menentukan harus dijalankan melalui GitHub Actions. Workflow perlu berakhir dengan kedua job berhasil sebelum artifact dipasang.
- Pengalaman visual Liquid Glass, sentuhan/drag di navbar, izin Alarm & reminders, WidgetKit refresh, App Group, login, dan formulir admin perlu diuji pada perangkat fisik.

## Fitur native yang tercakup

- Shell aplikasi native Android dan SwiftUI iOS dengan empat tab Dashboard, Stasiun, Admin, dan Direktur.
- Navbar Liquid Glass monokrom; iOS 26+ memakai API Liquid Glass sistem. Android memakai BlurView/RenderEffect dan animasi lensa mengikuti jari.
- Form Recruitment publik dan workspace Direktur untuk Recruitment, stasiun, update, kontrol global, Locotrack, serta sistem.
- Workspace Admin untuk jadwal, banner, password admin stasiun, dan backup/restore JSON.
- Widget Android dan WidgetKit dibundel di aplikasi.
- Server/API tetap menjadi sumber autentikasi dan data; rahasia tidak ditanam dalam APK/IPA.

## Batas fitur yang belum menjadi UI native penuh

- Import batch metadata/jadwal banyak stasiun dari editor kode website.
- Riwayat audit yang sebelumnya hanya tersimpan lokal di browser.
- Pengiriman push native FCM/APNs; yang tersedia masih pipeline Web Push.
- Publikasi website melalui Vercel CLI/GitHub Actions.
- Pengubahan password utama Direktur yang tetap melalui `ADMIN_ZERO_PASSWORD` di Vercel Environment Variables.
- Locotrack menggunakan polling Firebase 5–30 detik, bukan stream WebSocket/SSE.
- Analitik Vercel membutuhkan `VERCEL_TOKEN` dan `ANALYTICS_VERCEL_PROJECT_ID` pada environment server.
