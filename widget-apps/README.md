# Depo Kereta Home Screen Widgets

Paket sumber companion app untuk menampilkan kartu **Kereta Berikutnya** dari website Depo Kereta dalam dua ukuran utama:

- **Square**: Android 2×2 cells dan iPhone WidgetKit `.systemSmall`.
- **Rectangle**: Android widget yang dapat di-resize horizontal (layout target sekitar 4×2 cells) dan iPhone WidgetKit `.systemMedium`.
- iPhone `.systemLarge` juga tersedia sebagai opsi rectangle tinggi dengan detail tambahan.

Tampilan mengambil identitas visual dari card website: latar navy/ungu, border kaca, aksen mint, nomor KA, nama kereta, relasi, arah, waktu dan countdown.

## Arsitektur

Aplikasi native hanya memanggil endpoint publik yang mengembalikan data jadwal minimum:

- `GET /api/widget?mode=stations` — daftar stasiun aktif untuk pilihan konfigurasi.
- `GET /api/widget?station=delanggu` — kereta/event berikutnya.
- `GET /api/widget?station=delanggu&event=arrival` — kedatangan berikutnya.
- `GET /api/widget?station=delanggu&event=departure` — keberangkatan berikutnya.

Endpoint berada di `website/api/widget.js`. Ia membaca Supabase dari server menggunakan `SUPABASE_SECRET_KEY`; key tersebut tidak pernah dikirim ke aplikasi. Respons hanya berisi metadata stasiun publik dan satu data jadwal yang sedang ditampilkan.

## 1. Siapkan website API

1. Salin `website/api/widget.js` ke proyek website (sudah ada pada source paket gabungan).
2. Pastikan `SUPABASE_URL` dan `SUPABASE_SECRET_KEY` sudah tersedia di Vercel Production.
3. Jalankan `npm run sync:api` dari folder `website/` agar Auto-Deploy menyertakan sumber endpoint.
4. Jalankan `npm run check`.
5. Deploy website ke Vercel.
6. Uji:

```text
https://YOUR-DEPO-KERETA-DOMAIN/api/widget?mode=stations
https://YOUR-DEPO-KERETA-DOMAIN/api/widget?station=delanggu
```

Endpoint memakai cache server singkat (15–30 detik) dan tidak menyediakan operasi tulis. `station` divalidasi sebagai ID sederhana. API memiliki CORS GET/OPTIONS untuk aplikasi native.

## 2. Android

Persyaratan:

- Android Studio terbaru yang mendukung Android Gradle Plugin 8.7.3.
- JDK 17.
- Android SDK 35.
- Minimum Android 8.0 (API 26).

Langkah:

1. Buka folder `widget-apps/android` dengan Android Studio.
2. Buka `app/build.gradle.kts`.
3. Ganti `https://YOUR-DEPO-KERETA-DOMAIN/api/widget` pada `WIDGET_API_BASE` dengan domain website produksi.
4. Sync Gradle.
5. Build APK melalui **Build > Build APK(s)** atau build AAB untuk distribusi.
6. Pasang aplikasi, lalu tambahkan widget **Depo Kereta · Kereta Berikutnya** dari daftar widget Home Screen.
7. Saat widget ditambahkan, activity konfigurasi terbuka. Pilih stasiun dan mode: Berikutnya, Kedatangan, atau Keberangkatan, lalu simpan.
8. Ubah ukuran widget: persegi untuk Square atau tarik sisi widget agar menjadi Rectangle. Pilihan mode disimpan per widget.

Android menggunakan RemoteViews `Chronometer` untuk countdown lokal per detik. Data jadwal diambil saat widget ditambahkan/diperbarui dan melalui WorkManager periodik (interval minimum 15 menit). Sistem Android/launcher tetap dapat menunda pekerjaan latar belakang karena Doze, battery saver, dan kebijakan vendor.

## 3. iPhone

Persyaratan:

- macOS dan Xcode.
- iOS 17 atau lebih baru untuk source ini.
- XcodeGen (untuk membuat `.xcodeproj` dari `project.yml`).
- Apple Developer signing yang sesuai untuk memasang ke perangkat.

Langkah:

1. Buka `widget-apps/ios/WidgetExtension/DepoKeretaWidget.swift`.
2. Ganti `WidgetAPI.baseURL` dan URL `widgetURL` dari placeholder menjadi domain Depo Kereta.
3. Dari folder `widget-apps/ios`, jalankan `xcodegen generate`.
4. Buka `DepoKeretaWidget.xcodeproj` di Xcode.
5. Atur Signing & Capabilities untuk kedua target.
6. Build dan pasang aplikasi ke iPhone.
7. Tambahkan widget Depo Kereta dari galeri widget.
8. Pilih Square (Small), Rectangle (Medium), atau Rectangle Large; tekan lama widget untuk mengubah stasiun dan mode.

WidgetKit mengambil timeline ulang sekitar setiap 15 menit sebagai permintaan pembaruan. iOS menentukan kapan timeline benar-benar dijalankan. Countdown memakai SwiftUI timer text lokal; jadwalnya tidak mengirim request API setiap detik.

## Batasan pembaruan

Widget Home Screen bukan aplikasi real-time yang bebas refresh. OS mengatur frekuensi fetch untuk menjaga baterai. Countdown bisa dihitung lokal dari target timestamp, tetapi perubahan jadwal baru akan tampak setelah widget diberi kesempatan mengambil timeline/data baru atau setelah pengguna melakukan refresh dari aplikasi/launcher bila tersedia. Jangan gunakan countdown widget sebagai informasi operasional real-time atau pengganti konfirmasi resmi perjalanan.

## Kustomisasi ukuran

| Platform | Square | Rectangle |
|---|---|---|
| Android | 2×2 cells (default) | Resize lebar, layout wide saat ruang cukup |
| iPhone | WidgetKit Small | WidgetKit Medium; Large tersedia |

Desain Square memprioritaskan nama KA, nomor, relasi dan countdown. Rectangle menampilkan seluruh detail: stasiun, nomor, nama, relasi, arah, jenis event, jam, status dan countdown.

## Catatan rilis

Paket ini adalah **native source starter**, bukan APK/IPA yang sudah ditandatangani. APK perlu dibangun dengan Android Studio; aplikasi iPhone perlu dibangun dan ditandatangani melalui Xcode pada macOS. Source website dan bot yang ada tetap terpisah dari companion app.
