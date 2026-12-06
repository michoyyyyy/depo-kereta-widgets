# Native UI Guide — v0.6.4

## Konsep visual
Depo Kereta menggunakan tampilan **smoky glass monochrome**: latar charcoal yang lembut, permukaan transparan, blur, highlight putih halus, radius konsisten, dan bayangan ringan. Warna background personal/global yang sudah disediakan tetap dapat digunakan.

### iOS
- iOS 26+: gunakan Liquid Glass SwiftUI native melalui `NativeGlassStyle.swift`.
- iOS 17–25: `.ultraThinMaterial` sebagai fallback.
- Grup glass kontrol diletakkan di dalam `GlassEffectContainer` ketika sesuai agar material bisa mengambil sampel visual secara konsisten.
- Jangan memberi tint ungu/biru pada kontrol dekoratif. Gunakan tint hanya bila menyampaikan status/aksi penting.

### Android
- Android memakai `BlurView`/`BlurTarget` untuk floating navigation glass.
- Kartu lain menggunakan gradasi translucent dan stroke lembut sebagai adaptasi native Android; tidak memaksakan bentuk dan perilaku iOS ke Android.
- Ambient glow memakai gradient radial netral agar elemen kaca tidak tampak sebagai kotak transparan datar.

## Area yang dipoles
Top bar, bottom navigation, Dashboard, kartu jadwal/countdown, timeline transisi, picker dan daftar stasiun, favorit, Admin/Direktur, tab panel manajemen, Recruitment, Locotrack, Pusat Bantuan, dan pengaturan background.

## Fitur yang dipertahankan
Autentikasi role, jadwal, edit/tambah/hapus, import CSV, backup/restore JSON, banner, password admin, pengaturan stasiun, global controls, Recruitment, Locotrack, support report, audit, monitoring, widget, cache offline, dan countdown.

## Pemeriksaan manual setelah build
1. Uji iPhone pada iOS 26 untuk glass native dan iOS 17–25 untuk fallback.
2. Uji Android pada layar kecil dan tablet, mode font besar, serta perangkat dengan performa GPU berbeda.
3. Pastikan seluruh kontrol dapat dijangkau, label tidak terpotong, sheet/form tetap bisa discroll, dan keyboard tidak menutupi submit.
4. Uji Dashboard, empat tab utama, delapan bagian Direktur, seluruh modul Admin, Recruitment, Locotrack, laporan, dan pengaturan tema.
5. Uji reduce motion, VoiceOver, TalkBack, dan kontras teks.
