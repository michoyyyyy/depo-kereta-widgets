DEPO KERETA — WEBSITE DEPLOYMENT

ROOT DIRECTORY
- Atur Root Directory proyek Vercel ke folder website/.
- Pastikan folder api/, index.html, sw.js, manifest.json, serta icon-192.svg, icon-512.svg, badge.svg, dan live-data.json (yang dihasilkan Auto-Deploy) ikut ter-deploy.
- Discord bot berada di folder discord-bot/ dan diperbarui terpisah di host bot; jangan deploy bot melalui target website Vercel.

WAJIB SEBELUM DEPLOY API BARU
1. Buka Supabase SQL Editor.
2. Jalankan seluruh isi supabase-atomic-schedules-migration.sql.
3. Pastikan fungsi public.replace_station_schedules(text, jsonb, jsonb) dan
   public.create_station_with_schedules(jsonb, jsonb, jsonb, text) berhasil dibuat.
4. Jangan deploy API baru sebelum migration berhasil. Penyimpanan jadwal versi baru
   menggunakan RPC tersebut agar perubahan metadata dan jadwal berjalan atomik.

WAJIB SEBELUM RECRUITMENT DIBUKA
- Jalankan supabase-recruitment-migration.sql satu kali pada Supabase SQL Editor.
- Pastikan tabel recruitment_settings, recruitment_applications, dan recruitment_email_logs tersedia.
- Pastikan indeks unik email_normalized, phone_normalized, dan public_token_hash tersedia.
- Tambahkan RESEND_API_KEY, RECRUITMENT_FROM_EMAIL, dan PUBLIC_APP_URL pada Vercel Production. Alamat pengirim harus terverifikasi di Resend.
- Status lamaran publik menggunakan token acak; database hanya menyimpan SHA-256 hash token.

VERCEL ENVIRONMENT VARIABLES
- SUPABASE_URL
- SUPABASE_SECRET_KEY (Supabase Secret Key dengan prefix sb_secret_)
- ADMIN_SESSION_SECRET (acak, minimum 32 karakter)
- ADMIN_ZERO_PASSWORD
- ADMIN_MASTER_PASSWORD (bila akun Master digunakan)
- VERCEL_TOKEN (Vercel Personal Access Token; bukan VERCEL_OIDC_TOKEN)
- VERCEL_PROJECT_ID (Project ID dari Vercel Project Settings > General)
- VERCEL_PROJECT_NAME (nama project)
- VERCEL_TEAM_ID (opsional untuk project milik team)
- ANALYTICS_VERCEL_PROJECT_ID dan ANALYTICS_VERCEL_TEAM_ID (bila analytics digunakan)
- PUBLIC_APP_URL
- DISCORD_WEBHOOK_URL dan LOCOTRACK_LOGGER_WEBHOOK_URL (bila webhook digunakan)
- RESEND_API_KEY dan RECRUITMENT_FROM_EMAIL (bila email recruitment digunakan)

BOOTSTRAP AUTO-DEPLOY
- Deployment pertama setelah pembaruan ini harus dilakukan manual melalui Vercel CLI
  atau dashboard, karena endpoint /api/deploy dan /api/deploy-status baru tersedia setelah source baru terpasang.
- Setelah kedua endpoint aktif dan seluruh Environment Variables tersedia, tombol
  Auto-Deploy dapat mengirim bundle melalui server-side API dan memeriksa status hingga
  Vercel menyatakan deployment READY. Versi Service Worker hanya disimpan setelah READY. Token tidak dikirim ke browser.
- Pastikan deployment pertama berstatus READY sebelum menguji Auto-Deploy dari Admin.

KEAMANAN DAN PASSWORD STASIUN
- File .env, .env.local, .vercel/ dan kredensial lokal tidak boleh dibagikan atau masuk ZIP.
- Gunakan .env.example hanya sebagai template tanpa nilai rahasia.
- Password khusus yang dibuat/diganti dari menu admin stasiun wajib 10–128 karakter.
- Untuk mempermudah provisioning, akun stasiun baru atau akun yang belum memiliki hash
  menggunakan password awal "admin" + kode stasiun huruf kecil (contoh DL -> admindl,
  NJ -> adminnj, KW -> adminkw). Ganti password bawaan segera setelah login.
- Akun yang sudah memiliki password hash tidak diubah atau di-reset oleh proses ini.
- ADMIN_STATION_PASSWORDS dapat dipakai untuk override password awal per station ID;
  password override khusus wajib 10–128 karakter.

CHECKS
- Jalankan: npm run sync:api
- Jalankan: npm run check
- Pastikan seluruh test lulus sebelum deployment.

STATUS DEPLOYMENT
- API /api/deploy hanya mengirim permintaan deployment; HTTP 202 bukan bukti website sudah aktif.
- API /api/deploy-status memeriksa deployment ID pada project Vercel yang telah dikonfigurasi.
- Admin hanya melihat status Terpublikasi dan versi Service Worker diperbarui setelah status READY.
- Jika proses masih QUEUED/BUILDING melewati batas pemeriksaan, deployment dianggap belum terverifikasi dan versi lokal tidak dinaikkan.

WEB PUSH NOTIFICATION
- Jalankan supabase-push-notifications-migration.sql setelah backup database.
- Tambahkan VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, dan CRON_SECRET (minimal 32 karakter acak) pada Vercel Environment Variables.
- Generate pasangan key dengan `npx web-push generate-vapid-keys`; simpan private key hanya di Vercel.
- Masukkan nilai VAPID tanpa tanda kutip tambahan atau spasi. Pastikan ketiganya berada pada Vercel Project yang benar dan environment Production, kemudian redeploy.
- Endpoint `/api/push?config=1` memeriksa format public/private key, kecocokan pasangan, dan VAPID_SUBJECT tanpa bergantung pada tabel riwayat. Halaman Notifikasi akan menampilkan variabel yang hilang atau penyebab pasangan key tidak valid.
- Prompt izin ditampilkan pada website untuk perangkat yang belum memilih. Browser tetap meminta persetujuan eksplisit pengguna; setelah disetujui sekali, subscription perangkat disinkronkan otomatis pada kunjungan berikutnya. Jika key dirotasi, subscription lama akan diganti otomatis.
- Masukkan nilai VAPID tanpa tanda kutip tambahan dan tanpa spasi/newline. Letakkan ketiganya pada Environment Variables untuk Production, lalu lakukan redeploy; `.env.local` di komputer tidak otomatis mengubah Vercel.
- Endpoint `/api/push?config=1` memvalidasi format public/private key, kecocokan pasangan, dan VAPID_SUBJECT tanpa meminta tabel riwayat. Halaman Notifikasi menampilkan variabel yang hilang atau penyebab key tidak valid.
- Di halaman utama, pengunjung mendapat prompt izin yang sopan. Browser tetap mewajibkan persetujuan pengguna; izin tidak dapat diaktifkan diam-diam oleh website. Setelah sekali disetujui, perangkat otomatis didaftarkan ulang pada kunjungan berikutnya.
- Jika pasangan VAPID diganti, perangkat yang sudah pernah berlangganan akan otomatis mengganti subscription lama saat website dibuka kembali.
- Pastikan dependency website terpasang dengan `npm install` (package.json memakai web-push).
- Jalankan `npm install` agar `web-push` tersedia, lalu deploy notifications.html, status.html, monitoring.html, api/push.js, api/push-worker.js, api/monitoring.js, api/_lib/push-service.js, package.json, dan vercel.json bersama index.html serta sw.js.
- Vercel Schedules memanggil `/api/push-worker` melalui POST setiap 15 menit dengan zona waktu Asia/Jakarta. Pastikan CRON_SECRET di Vercel minimal 32 karakter; Vercel mengirimkannya sebagai Bearer token ke path target.
- Schedules sedang berstatus public beta dan tersedia pada semua paket. Pada Hobby, interval minimum adalah 15 menit; jadwal dapat memiliki jitter sehingga push tidak dijamin terkirim tepat pada menit tertentu. Untuk interval lebih rapat, evaluasi batas paket dan scheduler yang sesuai sebelum mengubah konfigurasi.
- Push hanya dikirim setelah subscription aktif. Pilihan kategori disimpan per perangkat. Setiap izin berlaku terpisah untuk setiap browser/perangkat dan pengguna tetap dapat menonaktifkannya.

SYSTEM MONITORING
- /status.html adalah halaman status publik dengan informasi yang disanitasi.
- /monitoring.html memerlukan login Direktur atau Master; token hanya ada di memori halaman.
- Notifikasi yang dipicu perubahan jadwal/banner/maintenance dimasukkan ke push outbox agar request admin tidak menunggu pengiriman ke semua perangkat. Worker mengambil antrean dan retry dengan backoff.
- Status Discord/Firebase tidak diklaim dari Vercel; periksa sisi bot melalui `/system health`.

BACKUP & RECOVERY
- Set SUPABASE_URL dan SUPABASE_SECRET_KEY secara lokal, lalu jalankan `npm run backup` dari folder website.
- File backup berisi jadwal, metadata, banner, settings, dan hash akun admin stasiun. Simpan file dengan akses terbatas.
- Verifikasi backup menggunakan `npm run verify:backup -- --file <path>`.
- Restore merge memerlukan `npm run restore -- --file <path> --confirm-restore`; skrip memulihkan stasiun, jadwal melalui RPC atomik per stasiun, banner, setting, dan hash akun.
- Untuk backup point-in-time lengkap termasuk data Recruitment dan schema, gunakan Supabase PITR/pg_dump terpisah. Skrip REST backup ini hanya untuk core portal dan bukan pengganti PITR.


NATIVE HOME SCREEN WIDGETS (ANDROID + IPHONE)
- Endpoint publik berada di /api/widget.js. Endpoint menyediakan daftar stasiun aktif serta event saat ini dan urutan hingga 32 perubahan jadwal ke depan dalam horizon 24 jam; tidak pernah mengirim SUPABASE_SECRET_KEY ke aplikasi.
- Uji daftar stasiun: /api/widget?mode=stations
- Uji widget default: /api/widget?station=delanggu. Respons harus menyertakan properti `timeline` (array), bukan hanya `train` dan `event`.
- Jenis event: event=next, event=arrival, atau event=departure.
- Auto-Deploy sudah memasukkan api/widget.js; jalankan `npm run sync:api` sebelum melakukan Auto-Deploy dari Admin agar salinan tertanam `WIDGET_API_SOURCE` tetap sama dengan api/widget.js.
- Source companion app ada di ../widget-apps/. Ikuti widget-apps/README.md untuk Android Studio dan Xcode.
- Android menyediakan layout 2x2 Square dan wide Rectangle yang dapat di-resize. iPhone menyediakan WidgetKit Small (Square), Medium (Rectangle), dan Large.
- Widget mengambil data melalui endpoint server-side. Jangan memasukkan SUPABASE_SECRET_KEY, VAPID_PRIVATE_KEY, atau CRON_SECRET ke source native app.
- Pembaruan data mengikuti kebijakan refresh OS. Countdown dapat berjalan lokal, tetapi widget bukan kanal real-time dengan jaminan detik-per-detik.
