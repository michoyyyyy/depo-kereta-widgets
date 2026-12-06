# Depo Kereta — Production Smoke Test

Checklist ini dijalankan setelah migration dan Environment Variables dipasang. Gunakan akun uji dan lakukan tes penulisan pada stasiun/data uji, bukan dengan menghapus atau mengubah jadwal produksi sembarangan.

## Website dan database

- [ ] `https://<domain>/api/health` merespons JSON tanpa mengembalikan secret.
- [ ] Public `/status.html` menampilkan status website dan database.
- [ ] Login Admin Zero/Master berfungsi.
- [ ] Admin stasiun dapat login dengan password yang memang telah diprovisikan.
- [ ] Simpan jadwal pada stasiun uji berhasil dan seluruh jumlah baris tetap benar.
- [ ] Buat stasiun uji melalui alur normal, lalu pastikan metadata, banner, jadwal dan hash akun tercatat.
- [ ] Uji import jadwal invalid; data yang lama tidak terhapus.
- [ ] Uji logout/kedaluwarsa sesi; endpoint admin menolak permintaan tanpa sesi.

## Web Push

- [ ] `supabase-push-notifications-migration.sql` sudah berhasil diterapkan.
- [ ] VAPID public/private key, VAPID subject, dan CRON_SECRET terpasang pada Environment Variables Production.
- [ ] Buka `/notifications.html` menggunakan HTTPS pada browser yang mendukung Web Push.
- [ ] Aktifkan izin dan subscription pada perangkat uji.
- [ ] Ubah preferensi kategori, refresh halaman, dan pastikan preferensi tetap tersimpan di server.
- [ ] Kirim notifikasi uji dari sesi Admin; API harus mengembalikan status accepted/queued, bukan melakukan fan-out sinkron di request.
- [ ] Pastikan record masuk `push_notification_outbox` dengan status pending.
- [ ] Pastikan Vercel Schedules terdaftar dan invocation worker menghasilkan status sukses.
- [ ] Pastikan Push Outbox pada `/monitoring.html` berkurang setelah event berhasil diproses.
- [ ] Matikan subscription dari perangkat dan pastikan endpoint dihapus dari database.

Catatan: jadwal worker adalah setiap 15 menit pada Asia/Jakarta. Vercel Schedules dapat menerapkan jitter; tes tidak boleh mengharapkan notifikasi tiba pada detik/menit yang persis sama.

## Monitoring dan backup

- [ ] `/monitoring.html` menolak akses tanpa login Admin Zero/Master.
- [ ] Monitoring menampilkan jumlah stasiun, jadwal, dan antrean Push yang belum selesai.
- [ ] Monitoring tidak menampilkan kredensial atau subscription endpoint.
- [ ] Jalankan `npm run backup` dari folder `website/` pada mesin privat.
- [ ] Jalankan `npm run verify:backup -- --file <backup.json>` dan pastikan checksum cocok.
- [ ] Uji restore terlebih dahulu pada project staging menggunakan dry-run.
- [ ] Lakukan merge restore staging dan cocokkan jumlah data sebelum mempertimbangkan prosedur pemulihan produksi.

Backup REST bawaan tidak mencakup data Recruitment dan bukan snapshot point-in-time penuh. Gunakan PITR atau `pg_dump` untuk rencana disaster recovery lengkap.

## Discord bot

- [ ] Bot login dan seluruh slash command terdaftar.
- [ ] `/system health` menampilkan koneksi website/Firebase dan ringkasan outbox.
- [ ] `/intelligence overview`, `/intelligence traffic`, `/intelligence anomalies`, dan `/intelligence drivers` merespons.
- [ ] Uji satu spawn, done, dan driver AUTO pada server uji.
- [ ] Uji ID train berubah tanpa menghasilkan spam spawn/done palsu.
- [ ] Uji snapshot stale/parsial dan server offline; tidak boleh menghasilkan event done palsu.
- [ ] Uji channel logger gagal sementara; event harus tetap di outbox dan retry.
- [ ] Uji DM subscriber dan cooldown; pastikan tidak ada pengiriman ganda yang tidak diharapkan.
- [ ] Pastikan hanya satu instance bot aktif dan data/ serta .env lama dipertahankan.

## Kriteria selesai

Rilis produksi dinyatakan lulus setelah seluruh tes yang relevan dijalankan, error kritis tidak tersisa di Vercel/Discord logs, queue tidak menumpuk tanpa batas, dan satu backup berhasil diverifikasi serta dipulihkan di staging.
