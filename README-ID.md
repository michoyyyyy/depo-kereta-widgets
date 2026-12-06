# Depo Kereta Native Widgets v0.3.5

Paket sumber lengkap aplikasi pendamping dan widget native **Android + iOS**. Widget membaca jadwal dari endpoint publik Depo Kereta yang sama pada kedua platform.

## Yang diperbaiki

### Tampilan dan logo
- Layout Android dipisah untuk Square, Rectangle, Tall, dan Lock Screen. Panel countdown pada ukuran Tall tidak lagi memanjang memenuhi seluruh ruang kosong.
- Layout iOS dipisah untuk Home Screen Small, Medium, Large, serta Lock Screen rectangular, circular, dan inline.
- Ukuran teks, jarak antarbagian, dan panel countdown disesuaikan agar lebih seimbang pada area sempit.
- Teks **arah perjalanan** dihilangkan dari widget. Informasi rute/relasi tetap ditampilkan, misalnya `SGU–BD` atau `GMR–SLO`.
- Logo baru dipakai pada ikon aplikasi Android, AppIcon iOS, dan header aplikasi.

### Perbaikan pemuatan iOS
- Pembacaan daftar stasiun dibuat toleran terhadap field bernilai angka/null dan variasi nama `shortName`/`short_name`.
- Pembacaan payload jadwal mendukung nilai boolean/angka/string yang lazim dikirim JSON.
- Request jadwal memiliki timeout lebih singkat dan satu percobaan ulang untuk gangguan jaringan/server sementara.
- Jika server gagal dijangkau, widget mencoba menampilkan cache lama. Pesan kesalahan lokal membantu membedakan timeout, DNS, HTTPS, dan HTTP server.
- `available` yang tidak dikirim API tidak otomatis dianggap gagal apabila objek kereta dan event memang tersedia.

> Saya dapat memeriksa source dan melakukan validasi statis di sini, tetapi tidak dapat menguji request ke domain Vercel milikmu atau memasang widget pada iPhone fisik dari lingkungan ini. Setelah build, periksa pesan diagnostik pada widget iOS bila masih gagal memuat data.

## Offline: apa yang bisa dan tidak bisa

**Bisa:** setelah proses unduh selesai ketika online, pengguna dapat membuka konfigurasi widget dan memilih stasiun lain dari daftar yang tersimpan secara lokal, walaupun perangkat sedang offline. Snapshot per stasiun juga bisa ditampilkan tanpa koneksi. Cache dan pilihan tema tetap tersimpan saat perangkat direstart.

**Batasannya:** paket ini menyimpan payload kartu widget untuk tiga mode (`next`, `arrival`, `departure`) pada setiap stasiun, bukan menyalin seluruh tabel jadwal harian. Data offline adalah snapshot terakhir; perubahan jadwal terbaru baru diterima setelah perangkat kembali online dan cache disegarkan.

### Android
1. Buka aplikasi **Depo Kereta Widget**.
2. Pilih tema gradasi di bagian **Tema Tampilan**. Tema disimpan di `SharedPreferences` perangkat.
3. Sambungkan internet, lalu tekan **Unduh Semua Stasiun untuk Offline**.
4. Tunggu sampai status unduh selesai. Ringkasan cache menunjukkan jumlah stasiun dan kartu jadwal yang tersimpan.
5. Tambahkan widget dari menu Widgets di launcher.
6. Untuk pindah stasiun saat offline, tekan lama widget → **Edit/Konfigurasi** → pilih stasiun dari daftar lokal → simpan.

Cache dan tema bertahan ketika aplikasi ditutup atau HP restart. Data akan hilang jika aplikasi dihapus, penyimpanan aplikasi dibersihkan, atau perangkat melakukan reset pabrik.

### iOS
- **Jika App Group aktif:** aplikasi pengaturan dan Widget Extension dapat berbagi daftar stasiun, cache, dan tema default. Aplikasi menyediakan tombol **Unduh Semua Stasiun untuk Offline**.
- **Jika App Group tidak tersedia pada signing:** cache extension tetap tersimpan di perangkat. Tambahkan widget Home Screen ukuran Small/Medium/Large saat online, kemudian tekan tombol ikon unduh / **SIMPAN OFFLINE** pada widget. Proses tersebut berjalan di Widget Extension dan mengisi cache yang nantinya dapat dipakai saat offline.
- Setelah proses unduh, tekan lama widget → **Edit Widget** → pilih **Stasiun**, **Jenis perjalanan**, dan **Tema**. StationQuery menggunakan daftar lokal ketika tidak ada jaringan.
- Pada signing tanpa App Group, pilihan tema dalam aplikasi tidak dapat dibagikan otomatis ke extension. Pilihan **Tema** pada Edit Widget disimpan oleh iOS sebagai konfigurasi widget dan tetap ada setelah restart.

**Catatan App Group:** paket memakai identifier `group.id.depokereta.widget`. App Group hanya aktif apabila identifier tersebut terdaftar dan diizinkan oleh provisioning profile Apple yang digunakan saat signing. Jangan memaksa entitlement yang tidak diizinkan. Jika tidak aktif, gunakan jalur cache extension dan tema per-widget di atas.

## Widget Lock Screen

- **iOS:** tersedia tiga bentuk WidgetKit: rectangular, circular, dan inline. iOS menentukan ruang, warna, dan gaya akhir di Lock Screen; tampilan gradasi Home Screen tidak selalu dipertahankan pada mode aksesori.
- **Android:** manifest menyediakan kategori `keyguard` dan layout khusus. Muncul atau tidaknya widget di Lock Screen bergantung pada versi Android, fitur perangkat, serta host/launcher yang digunakan. Jika perangkat tidak menyediakan permukaan widget Lock Screen pihak ketiga, gunakan widget Home Screen. Ini bukan kerusakan pada cache atau jadwal.

## Tutorial menerapkan paket ini

### A. Masukkan source ke repository GitHub
1. Ekstrak ZIP ini.
2. Buka folder `Depo-Kereta-Widgets-v0.3.5` hasil ekstrak.
3. Salin **isi folder tersebut** ke root repository GitHub yang digunakan untuk project widget. Pastikan folder `.github`, `scripts`, dan `widget-apps` berada langsung di root repository.
4. Jika repository sudah memiliki workflow/build file lama, izinkan file dari paket ini menggantikannya agar konfigurasi build dan nama artifact tetap sinkron.

Struktur root yang benar:

```text
repository/
├── .github/workflows/build-widgets.yml
├── assets/logo/
├── scripts/
├── widget-apps/android/
├── widget-apps/ios/
├── README-ID.md
└── README.md
```

### B. Atur URL API
1. Buka repository GitHub → **Settings** → **Secrets and variables** → **Actions** → tab **Variables**.
2. Tambahkan Repository Variable:
   - Name: `DEPO_WIDGET_API_BASE`
   - Value: `https://DOMAIN-WEBSITE-KAMU/api/widget`
3. Ganti `DOMAIN-WEBSITE-KAMU` dengan domain produksi website yang benar-benar memiliki endpoint `/api/widget`. Jangan masukkan `/` tambahan setelah `widget`.
4. Pastikan endpoint tersebut dapat diakses publik tanpa login dan menghasilkan JSON untuk dua request berikut:

```text
https://DOMAIN-WEBSITE-KAMU/api/widget?mode=stations
https://DOMAIN-WEBSITE-KAMU/api/widget?station=delanggu&event=next
```

Endpoint daftar stasiun harus mengembalikan `ok: true` dan array `stations`. Endpoint jadwal harus mengembalikan `ok: true`, objek `station`, dan bila `available: true`, objek `train` serta `event`.

**Jangan** masukkan Supabase Secret Key, password, token pribadi, atau kredensial signing ke Repository Variable ini. Aplikasi hanya memerlukan URL endpoint publik.

### C. Build Android dan iOS
1. Buka tab **Actions** pada repository GitHub.
2. Pilih workflow **Build Depo Kereta Widgets**.
3. Tekan **Run workflow**.
4. Tunggu kedua job selesai. Workflow lebih dulu mengonfigurasi URL API, menjalankan smoke test API, lalu validasi source.
5. Buka hasil run → bagian **Artifacts**.

Artifact yang dihasilkan:
- `depo-kereta-android-debug-apk` — APK untuk instalasi/pengujian Android.
- `depo-kereta-ios-unsigned-ipa` — IPA iOS belum ditandatangani; perlu proses signing yang sah sebelum bisa dipasang.

Apabila workflow berhenti pada **Smoke test public widget API**, periksa `DEPO_WIDGET_API_BASE`, status deployment website, serta apakah dua URL API di atas benar. Build tidak bisa memperbaiki endpoint yang salah atau sedang tidak tersedia.

### D. Pasang dan tambahkan widget

**Android**
1. Instal APK hasil artifact pada perangkat yang mengizinkan instalasi aplikasi pengujian.
2. Buka **Depo Kereta Widget** satu kali.
3. Pilih tema dan unduh semua stasiun saat online.
4. Kembali ke Home Screen, buka pemilih widget, lalu tambahkan **Depo Kereta · Kereta Berikutnya**.
5. Atur stasiun dan jenis perjalanan ketika layar konfigurasi muncul.

**iOS**
1. Tandatangani IPA menggunakan metode Apple yang sah dan provisioning profile yang sesuai. IPA dari GitHub Actions memang unsigned, jadi tidak bisa langsung dipasang.
2. Buka aplikasi **Depo Kereta Widget** sekali.
3. Tambahkan widget Depo Kereta ke Home Screen.
4. Saat online, tekan tombol unduh pada widget Home Screen untuk mengisi cache apabila App Group tidak aktif.
5. Tekan lama widget → Edit Widget untuk mengatur stasiun, mode, dan tema. Tambahkan salah satu bentuk aksesori Depo Kereta pada Lock Screen.

## Konfigurasi dan build lokal

Validasi Android XML, plist, ikon, layout, tema, cache offline, dan widget family:

```bash
python3 scripts/validate_widget_source.py
```

Konfigurasi endpoint secara manual sebelum build lokal:

```bash
python3 scripts/configure_widget_api.py "https://DOMAIN-WEBSITE-KAMU/api/widget"
```

**Build Android lokal:** gunakan Android SDK, JDK 17, dan Gradle 8.9, kemudian jalankan:

```bash
cd widget-apps/android
gradle --no-daemon clean assembleDebug
```

**Build iOS lokal:** diperlukan macOS dengan Xcode dan XcodeGen:

```bash
cd widget-apps/ios
xcodegen generate --spec project.yml
xcodebuild -list -project DepoKeretaWidget.xcodeproj
```

Validasi statis dan Swift parsing bukan pengganti build native penuh serta pengujian di perangkat fisik. Setelah dipasang, uji setidaknya: online, offline setelah cache diunduh, pindah stasiun saat offline, restart perangkat, semua ukuran Home Screen, dan Lock Screen.
