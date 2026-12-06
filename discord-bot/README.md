# Depo Kereta Discord Bot

Discord bot untuk informasi GAPEKA 2026, jadwal multi-stasiun, Locotrack, dan beberapa fungsi administrasi website Depo Kereta.

## Command

- `/panel`: pusat kendali berbasis button dan select menu.
- `/stasiun`: daftar stasiun aktif.
- `/jadwal stasiun:<stasiun> [kategori]`: jadwal dengan pagination dan filter KAJJ, KRL, barang/dinas, dan lokal/lainnya.
- `/kereta cari:<kata>`: pencarian nomor, nama, relasi, dan status kereta.
- `/gapeka`: informasi pemberlakuan GAPEKA 2026 (1 Desember 2026 pukul 00:00 WIB).
- `/locotrack status|servers|trains|train|events`: status, server, kereta terkelompok, detail kereta, dan riwayat event.
- `/admin jadwal-tambah`: tambah jadwal ke database website melalui backend website.
- `/admin recruitment-list|recruitment-status|recruitment-delete`: kelola Recruitment.

## Locotrack Event Logger

Kereta dikelompokkan menjadi **KRL**, **Intercity**, dan **Loco / Other**. Klasifikasi mengikuti kode warna kategori pada sumber Locotrack: merah → KRL, biru → Intercity/KAJJ, kuning → Loco / Other. Metadata kategori eksplisit menjadi fallback bila warna tidak tersedia. Nama kereta, nama driver, dan rute tidak digunakan untuk menentukan kategori.

Event penting yang dicatat: Firebase connected/disconnected/error, server baru/tidak lagi terdeteksi, kereta baru muncul, kereta tidak lagi terdeteksi, dan driver KAJJ berubah dari nama driver normal menjadi AUTO/kosong.

Identitas event tidak hanya mengandalkan `train_id` Firebase. Bila ID berubah tetapi layanan pada server yang sama tetap sama, monitor mencocokkan nama layanan dan atribut pendukung agar pergantian ID tidak menghasilkan pasangan event spawn/done palsu. Jumlah kereta dengan nama layanan yang sama tetap dihitung, sehingga kemunculan unit tambahan tetap dapat dilaporkan.

`@everyone` dinonaktifkan secara default. Jika diaktifkan melalui `KAJJ_EVERYONE_MENTION=true`, mention hanya berlaku untuk KAJJ baru atau driver KAJJ yang berubah menjadi AUTO/kosong, dengan cooldown default 15 menit (`KAJJ_EVERYONE_COOLDOWN_MS=900000`). Tidak ada ping untuk update speed, heartbeat, deletion/done, atau driver yang sejak awal AUTO. Event dalam satu siklus polling digabung ke satu pesan. Snapshot disimpan di `data/locotrack-state.json`, sehingga restart normal tidak menyebabkan semua kereta dianggap baru. Snapshot yang terlalu lama (default lima menit) diabaikan dan dijadikan baseline baru agar bot yang lama offline tidak memicu ping massal saat hidup kembali.

Untuk pengiriman event, isi `DISCORD_LOGGER_CHANNEL_ID` (disarankan) agar bot mengirim langsung lewat Discord.js. Website memakai `LOCOTRACK_LOGGER_WEBHOOK_URL` di Vercel hanya untuk tombol tes ke channel Event Logger yang sama. Alternatifnya, isi URL webhook Logger yang sama pada `LOCOTRACK_LOGGER_WEBHOOK_URL` di Vercel dan `.env` bot, lalu kosongkan `DISCORD_LOGGER_CHANNEL_ID`. Webhook Status Live tetap memakai `DISCORD_WEBHOOK_URL`; gunakan channel berbeda dari Event Logger. Pastikan webhook/bot mendapat izin mengirim pesan dan embed. Untuk mention melalui channel bot, berikan permission `Mention @everyone, @here, and All Roles`.

## Setup

1. Buat bot di Discord Developer Portal. Invite dengan scopes `bot` dan `applications.commands`.
2. Salin `.env.example` menjadi `.env`; isi token, Application ID, Guild ID, logger channel/webhook, Supabase URL, dan Publishable Key.
3. Isi `DISCORD_ADMIN_ROLE_IDS` atau `DISCORD_ADMIN_USER_IDS`.
4. Isi `BOT_ADMIN_ZERO_PASSWORD` jika fitur admin akan dipakai. Samakan nilainya dengan `ADMIN_ZERO_PASSWORD` di Vercel.
5. Jalankan `npm install`.
6. Jalankan `npm start`. Secara default, bot otomatis mendaftarkan slash command ke `DISCORD_GUILD_ID` saat login (`AUTO_DEPLOY_COMMANDS=true`).
7. Jika ingin mendaftarkan command secara manual, jalankan `npm run deploy`.

Untuk Windows, jalankan pada mesin/server yang selalu aktif. `ecosystem.config.cjs` adalah contoh konfigurasi PM2. Gunakan tepat satu instance monitor untuk mencegah event terkirim ganda.

## Keamanan dan batasan

- Jangan commit `.env`, token bot, webhook URL, atau password Direktur.
- Supabase Publishable Key hanya digunakan untuk pembacaan yang diizinkan oleh Row Level Security. Operasi admin dilakukan melalui API website.
- Data pribadi dan isi lamaran tidak ditampilkan pada channel umum; daftar Recruitment hanya menampilkan nama, status, ID, dan tanggal secara ephemeral.
- Command admin dibatasi oleh role/user Discord dan diverifikasi ulang oleh sesi Direktur di backend website.
- Discord Gateway harus berjalan sebagai proses persisten (VPS/PC/server bot), bukan Vercel Serverless Function.


### Pengelompokan kereta

Classifier tidak menggunakan daftar nama KA. Ia membaca aksen warna dari `c`/`color` yang sama dengan kategori warna pada UI sumber: merah → KRL, biru → Intercity/KAJJ, kuning → Loco / Other. Metadata tipe eksplisit menjadi fallback saat sumber tidak mengirim warna. Nama kereta, rute, dan nama driver tidak digunakan untuk menebak kategori.



## Rich Presence dan slash command otomatis

Saat bot berhasil login, Rich Presence diatur menjadi **Watching Locotrack** dengan status Online. Bot otomatis mendaftarkan slash command ke guild pada `DISCORD_GUILD_ID` setiap startup jika `AUTO_DEPLOY_COMMANDS=true` (default). Pastikan Application ID, Bot Token, dan Guild ID berasal dari aplikasi/server yang benar serta aplikasi sudah diundang dengan OAuth2 scopes `bot` dan `applications.commands`. Guild deployment biasanya muncul lebih cepat daripada global deployment.


## v1.2.0 — Fitur tambahan

Command baru: `/depo`, `/archive`, `/intelligence`, `/subscribe`, `/unsubscribe`, `/report`, `/integrity`, `/system`, dan `/railway`. Event Locotrack direkam ke `data/locotrack-events.json` (maksimal 5.000 event) dan profil/subscription ke `data/community.json`. Atur `DISCORD_REPORT_CHANNEL_ID` untuk daily report terjadwal. Fitur Incident Management sengaja tidak disertakan.


## v1.2.1 — ketahanan koneksi dan Discord interaction

- Pembacaan Firebase menggunakan timeout yang bisa diatur, retry bertahap, dan single-flight cache agar monitor dan slash command tidak menggandakan request.
- Polling monitor memakai retry backoff sampai 60 detik ketika Firebase gagal, lalu kembali ke interval normal ketika pulih.
- `/locotrack` dapat menampilkan snapshot terakhir yang tersimpan dalam memori jika Firebase sedang timeout, disertai penanda umur data.
- Semua opsi ephemeral lama diganti ke `MessageFlags.Ephemeral`.
- Error Discord `10062` (Unknown interaction) dan `40060` tidak lagi memicu percobaan reply kedua yang juga gagal.

Environment opsional baru:

- `LOCO_FETCH_TIMEOUT_MS=15000`
- `LOCO_FETCH_RETRIES=2`
- `LOCO_FETCH_CACHE_MS=2000`

Nilai tersebut sudah memiliki default di kode. Setelah update source, jalankan `npm install` jika package lock/dependency berubah, lalu `npm run check` dan restart bot. Simpan `.env` dan folder `data/` yang sudah ada.


## v1.2.2 — Locotrack event spam fix

- Monitor mencocokkan ID kereta yang berganti berdasarkan identitas layanan pada server yang sama untuk mencegah event spawn/done palsu.
- Penambahan unit dengan nama layanan sama tetap dideteksi berdasarkan perubahan jumlah.
- Perubahan driver ke AUTO tetap terdeteksi meskipun ID Firebase berubah.
- `@everyone` tidak aktif secara default; bila diaktifkan, cooldown default 15 menit.
- Tes yang membutuhkan source website terpisah otomatis dilewati pada paket bot-only; tes bot tetap dijalankan.

## v1.3.0 — Locotrack delivery reliability

Pembaruan Discord setelah website v1.0.1. Website pada paket induk dipertahankan; perubahan utama berada di `discord-bot/`.

### Locotrack monitor

- Spawn, done, server online/offline, dan driver KAJJ AUTO/kosong harus konsisten pada minimal dua polling (`LOCO_EVENT_CONFIRM_POLLS=2`) sebelum menjadi event. Ini mengurangi event dari perubahan snapshot sesaat.
- Server dengan heartbeat stale, payload kereta yang belum lengkap, atau root Firebase yang sementara kosong tidak langsung dianggap hilang. Data terakhir dipertahankan selama snapshot sumber masih menunjukkan kondisi stale/partial.
- Snapshot Locotrack baru disimpan setelah event berhasil masuk antrean persisten. Kegagalan penyimpanan antrean tidak membuat baseline bergerak maju diam-diam.

### Persistent delivery outbox

- Logger channel/webhook dan Subscriber DM memakai antrean persisten `data/locotrack-outbox.json`.
- Kegagalan Discord tidak langsung membuang event. Worker mengulang dengan exponential backoff, maksimal 8 percobaan secara default, sampai 15 menit jeda maksimum.
- Event yang sama dideduplikasi; event train spawn/done berlawanan membuka kembali siklus kereta sehingga ID train yang dipakai ulang tetap bisa dicatat.
- Beberapa event per pengguna digabung menjadi DM, maksimal 8 event per pesan, dengan cooldown default 60 detik.
- Error permanen DM (misalnya pengguna memblokir DM) tidak dicoba terus-menerus. Delivery yang gagal berulang masuk status dead-letter dan dapat diulang admin melalui `/admin outbox-retry`.
- `/system health` juga menampilkan jumlah delivery pending, event pending, dead-letter, dan ukuran archive.

### Archive, community, dan daily report

- Archive tetap dibatasi maksimal 5.000 event secara default, tetapi `/report` kini menghitung seluruh event dalam periode, bukan hanya 25 hasil pencarian terbaru.
- `/archive` tetap menampilkan hasil terbaru dan mendukung pagination internal melalui service API.
- Penulisan archive dan community diserialisasi agar update bersamaan tidak saling menimpa.
- File JSON yang rusak tidak otomatis ditimpa dengan data kosong; operasi akan gagal dengan pesan yang menjelaskan file perlu diperiksa.
- Daily Report menggunakan batas hari WIB dan menyimpan tanggal laporan terakhir di `data/daily-report-state.json` agar restart normal tidak mengirim ulang laporan hari yang sama.

### Environment baru (semua opsional)

- `LOCO_EVENT_CONFIRM_POLLS=2`
- `LOCO_EVENT_OUTBOX_FILE=./data/locotrack-outbox.json`
- `LOCO_OUTBOX_MAX_DELIVERIES=2000`
- `LOCO_OUTBOX_MAX_ATTEMPTS=8`
- `LOCO_OUTBOX_RETRY_BASE_MS=15000`
- `LOCO_OUTBOX_MAX_RETRY_MS=900000`
- `SUBSCRIBER_DM_COOLDOWN_MS=60000`
- `LOCO_EVENT_ARCHIVE_FILE=./data/locotrack-events.json`
- `LOCO_EVENT_ARCHIVE_MAX=5000`
- `LOCO_COMMUNITY_FILE=./data/community.json`
- `DAILY_REPORT_STATE_FILE=./data/daily-report-state.json`

Upgrade: pertahankan `.env` lama serta seluruh folder `data/`. File `locotrack-outbox.json` dan `daily-report-state.json` akan dibuat otomatis. Gunakan satu instance bot aktif saja; dua instance akan membaca dan mengirim antrean yang sama secara bersamaan.


## Locotrack Intelligence

`/intelligence drivers` menampilkan ringkasan driver dan kereta yang sedang terdeteksi pada snapshot aktif. Data tersebut adalah snapshot saat ini, bukan statistik histori pemain.
