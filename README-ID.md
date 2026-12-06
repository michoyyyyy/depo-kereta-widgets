# Depo Kereta One App — Native Standalone · v0.5.9

**v0.5.9 menyesuaikan navbar Android dengan referensi kapsul smoky-glass: latar layar di belakang benar-benar diburamkan, tab aktif lebih gelap, dan lensa mengikuti geseran jari dengan peregangan elastis. iOS tetap memakai Liquid Glass native Apple.** Android memakai UI native Java dan iOS memakai SwiftUI; aplikasi tidak membuka website melalui WebView/WKWebView. Widget Android dan WidgetKit disertakan dalam paket aplikasi masing-masing.

## Isi paket

- `widget-apps/android/` — aplikasi Android native, empat tab, pengelolaan Admin/Direktur, Recruitment, Locotrack, AppWidget, cache, AlarmManager, dan backup/restore jadwal.
- `widget-apps/ios/` — aplikasi SwiftUI native, empat tab, pengelolaan Admin/Direktur, Recruitment, Locotrack, WidgetKit, dan App Group.
- `website/` — portal browser dan backend API Vercel/Supabase. Tetap berjalan sebagai panel website tersendiri; bukan layar aplikasi native.
- `discord-bot/` — Discord.js bot yang sudah ada.
- `.github/workflows/build-one-app.yml` — build APK Android dan IPA iOS unsigned.

## Fitur native

### Aplikasi umum
- Dashboard jadwal dengan countdown dan transisi snapshot timeline.
- Pencarian/pemilihan stasiun dan status data.
- Navigasi empat tab: Dashboard, Stasiun, Admin, Direktur.
- UI utama tidak memakai WebView, tab Pusat, atau Widget & Offline Center.
- Tombol palet di header membuka Pengaturan Tampilan native; pilihan preset dan warna custom mengubah background aplikasi tanpa memberi tint warna pada material Liquid Glass.
- Pengaturan background aplikasi disimpan lokal di perangkat. Pengaturan tema widget tetap terpisah pada konfigurasi widget.

### Admin
- Login native untuk Admin Stasiun dan Admin Master.
- Tambah/edit/hapus jadwal, aktif/nonaktif, status layanan, kedatangan/keberangkatan.
- Backup jadwal ke JSON melalui share sheet dan restore melalui file picker.
- Pengelolaan banner stasiun.
- Ubah password admin stasiun.
- Master dapat membuka monitoring sistem.

### Direktur
- Pengaturan Recruitment: buka/tutup pendaftaran, countdown pembukaan, filter status, review, catatan, keputusan, kirim ulang email, dan penghapusan lamaran.
- Pengelolaan stasiun: tambah, edit metadata, hapus sesuai aturan server.
- Informasi update, estimasi selesai, countdown publik, dan waktu pembaruan peta per stasiun.
- Kontrol Global: broadcast/matikan banner seluruh stasiun, aktif/nonaktif KLB lintas stasiun, dan pengurutan jadwal seluruh stasiun. Operasi massal meminta konfirmasi dan menolak menulis bila data jadwal tidak lengkap; stasiun tanpa jadwal dilewati tanpa dikosongkan.
- Locotrack: ringkasan Firebase native, daftar kereta bergerak, interval refresh lokal, pengelolaan akses Supabase UUID, dan tes Status Live/Event Logger.
- Sistem: monitoring API/Supabase/Web Push/email/Discord, analitik pengunjung Vercel, riwayat notifikasi, dan pengiriman Web Push.

### Recruitment publik
- Form lamaran native, validasi, kirim ke database, dan pemeriksaan status lamaran.
- Tidak membutuhkan halaman website untuk menampilkan form.

### Widget dan jadwal otomatis
- Android AppWidget tersedia dari galeri widget sistem; alarm batas jadwal memakai AlarmManager dan cache lokal.
- iOS WidgetKit tersedia dari galeri widget sistem; timeline disiapkan sebelumnya, tetapi waktu refresh tetap mengikuti kebijakan WidgetKit.
- iOS 26+: navbar memakai Liquid Glass native SwiftUI (`GlassEffectContainer`, `.glassEffect`, `glassEffectID`) dan diletakkan sebagai overlay di atas area konten yang bergerak sehingga sistem dapat membiaskan/memburamkan tampilan di belakangnya. Gesture drag memakai simultaneous gesture agar tab tetap dapat disentuh dan diseret. iOS 17–25 memakai `.ultraThinMaterial` sebagai fallback native.
- Android memakai BlurView/BlurTarget dengan kapsul luar smoky charcoal, blur konten native di belakang, rim putih tipis, dan kapsul aktif lebih gelap seperti referensi yang kamu kirim. Lensa mengikuti sentuhan, meregang saat digeser, lalu mengendap dengan spring. Hasil blur dapat berbeda antar versi Android/GPU.
- Material kaca navbar tetap monokrom/transparan (hitam/arang dan highlight putih); warna preset hanya mengubah background aplikasi, bukan memberi tint pada kaca.

## Pengaturan background aplikasi

- Android: tekan ikon palet di header, pilih salah satu dari 23 preset atau masukkan dua warna HEX untuk gradient custom. Tekan Terapkan warna custom untuk menyimpan.
- iOS: tekan ikon palet di header, pilih preset atau buka Warna custom untuk memakai dua ColorPicker native.
- Background aplikasi disimpan di preferensi lokal perangkat. Tema widget masih memiliki pengaturan tersendiri; pilihan background aplikasi ini tidak mengubah tema widget.
- Pilihan background website lama tersimpan pada localStorage browser dan tidak otomatis disinkronkan ke aplikasi native. Sinkronisasi lintas perangkat memerlukan konfigurasi background bersama di backend.

## Gaya visual

- Monokrom: hitam/arang transparan, putih/abu untuk highlight dan teks. Tidak ada tint ungu/biru pada navbar.
- Efek Liquid Glass sistem Apple digunakan pada iOS 26+. Android menggunakan dynamic blur dan animasi kaca native semirip mungkin; Android tidak memakai API Liquid Glass milik Apple.
- Efek kaca dibatasi pada navigasi/panel penting agar scrolling dan dashboard tetap ringan.

## Batas fungsional yang memang tetap server/website

- Website tetap diperlukan sebagai backend/API dan panel browser bagi orang yang memilih mengelola data lewat web. Native UI tidak bergantung pada halaman website, tetapi data jadwal, login, Recruitment, dan perubahan Admin/Direktur tetap tersinkron melalui Supabase/API.
- Perubahan password utama Direktur disimpan di Vercel Environment Variable `ADMIN_ZERO_PASSWORD`; demi keamanan, aplikasi tidak dapat membaca atau mengubah environment variable Vercel secara langsung. Ubah dari Vercel lalu deploy ulang.
- Publikasi website melalui Vercel CLI/GitHub Actions tetap merupakan operasi deployment sumber website, bukan fitur yang dijalankan dari APK.
- Import batch metadata dan jadwal banyak stasiun dari editor kode website belum dipindahkan; native menyediakan tambah/edit/hapus stasiun dan backup/restore jadwal stasiun.
- Audit log browser yang sebelumnya bersifat lokal belum dipindahkan sebagai riwayat audit server-native.
- Web Push yang ada tetap ditujukan ke subscription browser/perangkat Web Push. Push native FCM/APNs belum dikonfigurasi.
- Locotrack native menggunakan polling Firebase dengan interval 5–30 detik; bukan stream WebSocket/SSE kontinu.
- Vercel Web Analytics membutuhkan `VERCEL_TOKEN` dan `ANALYTICS_VERCEL_PROJECT_ID` di environment server. Bila belum tersedia, panel akan menampilkan pesan konfigurasi.

## Konfigurasi build

GitHub Actions Variable:

- `DEPO_WIDGET_API_BASE` = `https://depo-kereta.vercel.app/api/widget`

API Production harus dapat diakses oleh aplikasi tanpa prompt autentikasi Vercel. Jangan memasukkan Supabase secret/service-role key, Vercel token, VAPID private key, atau password ke APK/IPA.

## Pembaruan repository

1. Ekstrak ZIP v0.5.9 di folder terpisah.
2. Jalankan `powershell -ExecutionPolicy Bypass -File .\APPLY-TO-GITHUB.ps1`.
3. Periksa SOURCE dan REPO. Skrip melakukan mirror source; data lokal sensitif `.env`, `.vercel`, `node_modules`, dan `.git` dikecualikan. Cadangkan modifikasi lokal sebelum mengetik `GANTI`.
4. Pastikan GitHub Variable `DEPO_WIDGET_API_BASE` sudah diatur.
5. Jalankan GitHub → Actions → **Build Depo Kereta One App** → Run workflow.
6. Unduh artifact `depo-kereta-oneapp-android-apk` dan `depo-kereta-oneapp-ios-unsigned-ipa`.

## Instalasi

- Android: ekstrak artifact lalu pasang `app-debug.apk`. Izinkan Alarms & reminders agar alarm presisi dapat dijadwalkan.
- iOS: workflow menghasilkan IPA unsigned. Pasang setelah ditandatangani dengan sertifikat dan provisioning profile yang cocok; App Group `group.id.depokereta.widget` harus terdaftar pada target aplikasi dan extension.

## Validasi

- Website dan API: `cd website; npm test`.
- Validator native: `python scripts/validate_widget_source.py`.
- Swift parser dan pembuatan project/kompilasi native dijalankan dalam workflow macOS.
- Lingkungan penyusunan paket ini tidak menjalankan Android SDK/Gradle atau Xcode. Build final hanya dapat dinyatakan berhasil setelah kedua job GitHub Actions sukses; perilaku visual/gesture dan widget tetap perlu diuji pada perangkat fisik.
