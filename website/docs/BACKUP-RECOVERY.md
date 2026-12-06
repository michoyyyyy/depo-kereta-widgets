# Depo Kereta — Backup & Recovery

## Cakupan backup lokal

`npm run backup` mengekspor tabel inti portal: `stations`, `train_schedules`, `station_banners`, `app_settings`, dan `station_admin_accounts`. File ditulis dengan permission `0600`, disertai file SHA-256. Backup mencakup `password_hash` admin stasiun; perlakukan sebagai data rahasia.

Backup memakai Supabase REST API per tabel, sehingga bukan snapshot point-in-time lintas tabel. Untuk pemulihan penuh, termasuk Recruitment dan schema, aktifkan Supabase PITR sesuai paket atau lakukan `pg_dump` database secara berkala.

## Membuat dan memverifikasi backup

1. Atur `SUPABASE_URL` dan `SUPABASE_SECRET_KEY` pada environment lokal atau `website/.env.local`.
2. Dari folder `website/`, jalankan `npm run backup`.
3. Simpan output JSON dan `.sha256` di lokasi privat di luar repository dan di luar ZIP distribusi.
4. Jalankan `npm run verify:backup -- --file <path-backup.json>`.

## Recovery (merge)

1. Pulihkan dahulu ke project staging atau database tujuan yang sudah memiliki migration atomic schedules.
2. Jalankan `npm run restore -- --file <path-backup.json>` untuk dry-run.
3. Periksa jumlah data yang ditampilkan.
4. Jalankan `npm run restore -- --file <path-backup.json> --confirm-restore` hanya setelah yakin project tujuan benar.
5. Restore meng-upsert stasiun, mengganti jadwal setiap stasiun dari backup melalui RPC atomik, lalu meng-upsert banner, settings, dan hash password admin.
6. Restore tidak menghapus record tambahan yang tidak ada pada backup. Ini adalah merge restore, bukan penggantian database penuh.

## Batasan

- Tabel Recruitment tidak termasuk dalam backup lokal ini karena berisi data pribadi pelamar. Gunakan backup database penuh Supabase untuk cakupan tersebut.
- File backup admin harus disimpan dengan akses privat dan tidak diunggah ke chat, Git, atau paket rilis.
- Uji restore berkala pada staging; keberhasilan membuat backup saja belum membuktikan recovery berhasil.

## Penjadwalan backup

Jadwalkan `npm run backup` di Windows Task Scheduler atau cron pada mesin tepercaya yang memiliki akses ke Supabase. Pada Windows, buat task harian yang menjalankan `npm.cmd run backup` dengan working directory ke folder `website/`; gunakan akun OS pribadi dan pastikan `.env.local` hanya dapat dibaca oleh akun tersebut. Simpan hasil ke drive privat/terenkripsi dan buat kebijakan retensi (misalnya simpan backup harian 30 hari dan backup bulanan lebih lama). Jangan menyimpan backup admin di repository atau ZIP distribusi. Untuk backup yang konsisten lintas seluruh tabel, aktifkan Supabase PITR atau jadwalkan `pg_dump`; skrip REST ini hanya backup tabel inti yang tercantum.
