# Panduan singkat Depo Kereta Widget (Windows + GitHub Actions)

## File yang harus ada di root GitHub

- `.github/workflows/build-widgets.yml`
- `scripts/configure_widget_api.py`
- `widget-apps/android/`
- `widget-apps/ios/`
- `README.md`

## Konfigurasi URL API

GitHub → Repository → Settings → Secrets and variables → Actions → Variables → New repository variable.

- Name: `DEPO_WIDGET_API_BASE`
- Value: `https://DOMAIN-KAMU/api/widget`

Ganti `DOMAIN-KAMU` dengan domain aktif Depo Kereta. Jangan gunakan Supabase secret key.

## Build

GitHub → Actions → Build Depo Kereta Widgets → Run workflow → tunggu dua job selesai → Artifacts.

- `depo-kereta-android-debug-apk`: untuk instalasi Android.
- `depo-kereta-ios-unsigned-ipa`: untuk ditandatangani dari Windows menggunakan Sideloadly.

## iPhone tanpa TestFlight

IPA yang dihasilkan workflow belum ditandatangani. Pakai Sideloadly resmi (`https://sideloadly.io/`) di Windows untuk sign dan install dengan Apple Account yang diizinkan menggunakan Personal Team. Jika persetujuan orang tua/wali diperlukan, minta mereka mengelola bagian Apple Account. Jangan bagikan password atau kode verifikasi ke chat/repository.

Dengan Personal Team gratis, aplikasi umumnya perlu dipasang ulang/re-sign setiap 7 hari. Batas Apple saat ini: maksimal 3 aplikasi terpasang dan 3 perangkat untuk Personal Team. Sideloadly auto-refresh memerlukan PC tersedia dan perangkat terhubung.
