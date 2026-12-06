# Depo Kereta One App — Native Standalone · v0.5.0

**Depo Kereta One App v0.5.0 mengubah aplikasi terpasang menjadi aplikasi native-first.** Android tidak lagi membuka website melalui WebView, dan iOS tidak lagi menggunakan WKWebView sebagai layar utama. Pengguna memasang satu APK Android atau satu IPA iOS; widget Home Screen/Lock Screen dibundel bersama aplikasi yang sama.

## Struktur paket

- `widget-apps/android/` — aplikasi Android native Java dengan empat tab Dashboard, Stasiun, Admin, dan Direktur; Android AppWidget, konfigurasi widget sistem, cache lokal, penerima alarm transisi jadwal, pemulihan setelah restart, dan 23 tema latar.
- `widget-apps/ios/` — aplikasi native SwiftUI dengan empat tab yang sama; navbar Liquid Glass asli melalui SwiftUI pada iOS 26+, fallback `.ultraThinMaterial` pada iOS 17–25, dan WidgetKit Extension yang disematkan ke dalam aplikasi.
- `website/` — website tetap menjadi portal pengelolaan berbasis browser dan menyediakan API Vercel/Supabase. Website **tidak ditanam sebagai layar aplikasi**.
- `discord-bot/` — source bot Discord yang tetap terpisah dari aplikasi.
- `scripts/` — konfigurasi endpoint build, smoke test API, dan validasi source native.
- `.github/workflows/build-one-app.yml` — workflow build APK Android dan IPA iOS unsigned.

## Pengalaman aplikasi native

1. **Dashboard** menampilkan stasiun terpilih, kereta aktif, status kedatangan/keberangkatan/melintas, countdown, dan transisi jadwal berikutnya.
2. **Stasiun** menyediakan pencarian dan pemilihan stasiun dari daftar API yang tersimpan di cache lokal.
3. **Admin** dan **Direktur** menggunakan form login native dan memanggil endpoint manajemen server secara langsung. Token sesi disimpan di memori aplikasi dan otorisasi tetap divalidasi server.
4. **Widget** tidak memerlukan aplikasi/widget center terpisah. Android AppWidget provider berada di APK yang sama; iOS WidgetKit Extension berada di IPA yang sama. Pengguna menambahkan widget dari galeri widget sistem operasi.
5. Navbar aplikasi memiliki empat menu: Dashboard, Stasiun, Admin, dan Direktur. Tidak ada tab Portal, Pusat, atau Widget & Offline Center.

### Batas fungsi Admin/Direktur pada v0.5.0

Layar Admin dan Direktur saat ini sudah native dan tidak memuat website, tetapi antarmuka operasi masih berupa pemilih aksi dan editor payload JSON untuk endpoint yang didukung. Ini **belum setara secara visual maupun kemudahan pakai dengan seluruh formulir Admin/Direktur di website**. Validasi role dan izin tetap dilakukan oleh server. Migrasi setiap formulir pengelolaan website menjadi formulir native yang terstruktur merupakan pekerjaan lanjutan; jangan menganggap semua layar admin website sudah dipindahkan 1:1 pada versi ini.

## Widget dan countdown

- API produksi `https://depo-kereta.vercel.app/api/widget` mengirim snapshot timeline jadwal yang telah disiapkan server, termasuk perpindahan kedatangan ke keberangkatan untuk kereta yang sama dan kereta berikutnya.
- Dashboard Android dan iOS menggunakan timeline lokal untuk menentukan keadaan kereta yang berlaku. Dashboard native menghitung ulang kartu jadwal setiap detik; ketika batas `displayAt` lewat, nama kereta dan label status ikut berpindah, bukan hanya angka countdown.
- Android memakai `AlarmManager` dan `WidgetBoundaryReceiver` untuk mengganti snapshot widget dari cache lokal tanpa meminta jaringan pada detik transisi. Pada Android 12+, izin **Alarm & pengingat** membantu penjadwalan yang lebih presisi. Tanpa akses alarm presisi, Android dapat memakai alarm perkiraan; mode hemat baterai/Doze tetap dapat menunda pemicu.
- iOS menyertakan beberapa snapshot ke timeline WidgetKit. WidgetKit mengendalikan waktu render dan Apple dapat menunda refresh; aplikasi tidak dapat menjamin pembaruan widget tepat pada detik yang ditentukan.
- Saat offline, aplikasi/widget menggunakan cache yang sudah tersimpan. Data terbaru, daftar stasiun terbaru, dan tindakan Admin/Direktur membutuhkan koneksi ke API/Supabase. **Standalone berarti UI aplikasi native tidak bergantung pada website, bukan berarti seluruh data/backend tertanam offline di APK/IPA.**

## Tema/background

Aplikasi native menyediakan 23 preset warna yang mengikuti keluarga preset website. Pilihan tema disimpan lokal di Android atau App Group iOS dan diterapkan ke layar aplikasi serta widget. Catatan penting: pengaturan background website saat ini disimpan di `localStorage` browser, jadi perubahan di website tidak otomatis tersinkron ke APK/IPA. Pilih tema di aplikasi native untuk mengubah tampilan aplikasi dan widget pada perangkat itu.

## Liquid Glass dan fallback

- iOS 26+: navbar menggunakan API SwiftUI `GlassEffectContainer` dan `.glassEffect(..., in: Capsule())`.
- iOS 17–25: navbar memakai material native `.ultraThinMaterial` sebagai fallback.
- Android: navbar dibuat sebagai komponen View native dengan kapsul translucent, lapisan highlight/rim, selected glass lens, dan elevation. Ini adalah **gaya kaca native Android**, bukan API Liquid Glass Apple yang eksklusif untuk iOS.

## API dan konfigurasi build

GitHub Actions variable yang diperlukan:

- `DEPO_WIDGET_API_BASE` = `https://depo-kereta.vercel.app/api/widget`

Endpoint Production harus dapat diakses oleh aplikasi tanpa Vercel Deployment Protection interaktif. Smoke test build akan memeriksa bahwa respons API memiliki `timeline` berupa array sebelum build native berjalan. Jangan menanam Supabase service-role key atau secret server ke APK/IPA.

## Build melalui GitHub Actions

1. Cadangkan perubahan lokal/repository terlebih dahulu. Ekstrak ZIP ini di folder terpisah.
2. Dari folder hasil ekstrak, jalankan PowerShell: `powershell -ExecutionPolicy Bypass -File .\APPLY-TO-GITHUB.ps1`. Skrip akan menyamakan source paket ke folder repository `.git` yang dipilih, lalu commit dan push. Skrip mempertahankan folder `.git`, `.vercel`, `node_modules`, dan file `.env` lokal. Periksa folder repository sebelum mengetik `GANTI`; file source lain yang tidak ada di paket dapat terhapus karena proses mirror.
3. Pastikan `DEPO_WIDGET_API_BASE` ada di GitHub → Settings → Secrets and variables → Actions → Variables.
4. Buka Actions → **Build Depo Kereta One App** → Run workflow.
5. Unduh artifact:
   - `depo-kereta-oneapp-android-apk` — APK debug untuk instalasi/uji Android.
   - `depo-kereta-oneapp-ios-unsigned-ipa` — IPA unsigned untuk ditandatangani dengan provisioning profile/sertifikat yang sesuai sebelum instalasi.

## Build website/Vercel

Website tetap dideploy terpisah melalui Vercel dan dapat diperbarui lewat VS Code dengan `vercel --prod` sesuai konfigurasi project. Root Directory project Vercel harus `website`. Aplikasi native tidak memuat halaman website; aplikasi mengakses API widget dan API manajemen secara langsung.

## Persyaratan build

- Android: JDK 17, Android SDK Platform 35, Build Tools 35.0.0, Gradle 8.9.
- iOS: macOS hosted runner `macos-26`, Xcode 26 atau lebih baru yang tersedia pada runner, Swift 6.2+, dan XcodeGen. Target deployment minimum iOS 17.
- iOS App Group: `group.id.depokereta.widget` diperlukan untuk berbagi cache/pengaturan antara aplikasi dan WidgetKit Extension. Bundle ID/App Group harus disesuaikan dengan akun Apple Developer saat signing/distribusi.

## Validasi yang telah dilakukan pada source paket

- Website/API dan native integration tests: 65/65 lulus.
- Python native source validator: lulus.
- Android XML/resource/manifest validation: lulus.
- Swift syntax parse: lulus.
- Build APK Gradle aktual dan build Xcode/IPA aktual belum dijalankan di lingkungan penyusunan paket ini. Jalankan GitHub Actions untuk menghasilkan dan menguji artifact di runner resmi masing-masing platform.
