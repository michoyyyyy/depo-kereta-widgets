# Depo Kereta Native Widgets — GitHub Actions build (v0.2.0)

Paket ini berisi source companion widget native:

- Android: widget Square (2x2) dan Rectangle yang dapat di-resize.
- iOS 17+: WidgetKit Small (Square), Medium (Rectangle), dan Large.
- API data: endpoint publik website Depo Kereta `/api/widget`.

Paket ini sengaja **tidak** menyertakan source website utama, Discord bot, file `.env`, Supabase secret, VAPID private key, Apple credentials, atau signing certificates.

## Penting: cara build gratis

Workflow memakai GitHub Actions standard hosted runners. Untuk menghindari biaya macOS, gunakan repository **Public** khusus widget. Kode di repository public dapat dilihat orang lain, jadi hanya upload source widget yang ada di paket ini. Jangan pernah menaruh source privat website/bot atau kredensial di repository ini.

GitHub menyatakan standard hosted runners gratis dan tidak terbatas untuk repository public. Repository private memakai kuota/ketentuan penggunaan plan akun.

## 1. Buat repository

1. Buat repository GitHub baru bernama `depo-kereta-widgets`.
2. Set visibility ke **Public** agar job macOS menggunakan standard runner gratis.
3. Ekstrak ZIP dan upload semua isi folder ini ke root repository. Pastikan `.github/workflows/build-widgets.yml` berada tepat di path tersebut.
4. Jangan upload ZIP proyek Depo Kereta utama atau file Environment Variables.

## 2. Masukkan alamat API (wajib)

Di GitHub repository:

1. Buka **Settings → Secrets and variables → Actions → Variables**.
2. Pilih **New repository variable**.
3. Name: `DEPO_WIDGET_API_BASE`
4. Value: `https://DOMAIN-PRODUKSI-KAMU/api/widget`
5. Save.

Ini URL publik, bukan secret. Jangan masukkan Supabase secret key ke sini.

Sebelum build, uji dua endpoint di browser:

- `https://DOMAIN-PRODUKSI-KAMU/api/widget?mode=stations`
- `https://DOMAIN-PRODUKSI-KAMU/api/widget?station=delanggu`

Keduanya harus mengembalikan JSON yang valid. Endpoint widget harus sudah dideploy di proyek Vercel utama.

## 3. Jalankan build

1. Buka tab **Actions** di repository.
2. Pilih workflow **Build Depo Kereta Widgets**.
3. Klik **Run workflow** pada branch `main`.
4. Dua job akan berjalan: `Build Android APK` dan `Build unsigned iOS IPA for Sideloadly`.
5. Setelah selesai, buka hasil run dan bagian **Artifacts**.
6. Unduh `depo-kereta-android-debug-apk` dan/atau `depo-kereta-ios-unsigned-ipa`.

Workflow hanya berjalan saat diminta manual, jadi tidak menghabiskan runner setiap kali README atau source diubah.

## 4. Instal Android

1. Ekstrak artifact `depo-kereta-android-debug-apk`.
2. Pindahkan `app-debug.apk` ke perangkat Android.
3. Buka APK, izinkan pemasangan dari aplikasi file/browser jika diminta, lalu Install.
4. Tekan lama Home Screen → Widgets → Depo Kereta.
5. Tambahkan Square atau Rectangle, pilih stasiun dan mode.

APK ini menggunakan debug signing untuk pengujian pribadi. Untuk distribusi reguler, buat Android release keystore sendiri dan simpan sebagai GitHub Actions Secrets; jangan commit ke GitHub.

## 5. Instal iPhone tanpa TestFlight

Workflow iOS menghasilkan **IPA unsigned**. Ini memang disengaja: GitHub Actions tidak meminta atau menyimpan Apple Account pengguna. IPA perlu ditandatangani secara lokal dari Windows menggunakan Sideloadly dan Apple Account yang diizinkan untuk Personal Team.

1. Unduh dan ekstrak artifact `depo-kereta-ios-unsigned-ipa`.
2. Instal Sideloadly hanya dari situs resminya: https://sideloadly.io/.
3. Instal komponen Apple untuk Windows yang diminta oleh dokumentasi Sideloadly; gunakan installer resmi Apple/Sideloadly.
4. Hubungkan iPhone ke Windows dengan kabel USB, buka kunci iPhone dan tekan **Trust This Computer** bila diminta.
5. Buka Sideloadly, pilih perangkat, lalu tarik `DepoKeretaWidget-unsigned.ipa` ke jendela aplikasi.
6. Proses signing menggunakan Apple Account dilakukan langsung di komputer/perangkat yang kamu kendalikan. Jangan kirim password, kode verifikasi, atau recovery key ke chat, GitHub, atau file workflow.
7. Klik Start dan tunggu pemasangan selesai.
8. Di iPhone, buka **Settings → General → VPN & Device Management** dan trust developer profile bila iOS memintanya.
9. Pada iOS 16 atau lebih baru, aktifkan Developer Mode bila diminta melalui **Settings → Privacy & Security → Developer Mode**, lalu restart dan konfirmasi.
10. Buka aplikasi Depo Kereta Widget sekali. Tekan lama Home Screen → `+` → cari Depo Kereta → pilih Small (Square) atau Medium (Rectangle) → Add Widget.
11. Tekan lama widget → Edit Widget → pilih stasiun dan mode.

Jika Apple Account memerlukan persetujuan atau pengelolaan orang tua/wali, minta mereka menangani bagian akun/signing. Jangan mencoba melewati persyaratan usia atau verifikasi Apple.

### Batasan signing gratis Apple

- Profil gratis umumnya berlaku 7 hari; setelah kedaluwarsa aplikasi perlu ditandatangani dan dipasang ulang.
- Apple Personal Team membatasi jumlah perangkat dan aplikasi yang dapat dipasang. Apple saat ini menyebut maksimal 3 perangkat dan 3 aplikasi terpasang, dengan App ID/provisioning yang kedaluwarsa setelah 7 hari.
- Sideloadly memiliki opsi auto-refresh yang membutuhkan komputer berjalan dan perangkat tersedia melalui USB atau Wi-Fi. Jangan menganggapnya akan memperbarui aplikasi jika Windows mati atau perangkat tidak terhubung.
- Widget adalah extension di dalam aplikasi; jangan menghapus aplikasi companion jika ingin widget tetap tersedia.

## Catatan keamanan

- Repository public hanya berisi client widget dan script build. URL API adalah alamat publik.
- Endpoint `/api/widget` harus hanya mengembalikan data jadwal/stasiun publik minimum.
- Jangan menaruh `SUPABASE_SECRET_KEY`, Discord token, VAPID private key, Apple password, `.p8`, certificate, atau provisioning profile di repository.
- Bila repository tidak boleh public, GitHub Actions macOS untuk private repo dapat menghabiskan kuota berbayar. Periksa Billing → Actions sebelum menjalankan workflow.

## Batasan platform

- WidgetKit dan Android App Widget dikendalikan oleh sistem operasi. Countdown dapat dihitung lokal; pengambilan data server tidak berjalan setiap detik dan waktu refresh tidak dijamin tepat.
- Build iOS dilakukan di macOS runner GitHub. Signing Personal Team dilakukan secara lokal dengan Sideloadly, bukan di GitHub.
- Source ini adalah starter native; hasil build perlu dites pada model HP dan versi OS yang digunakan.
