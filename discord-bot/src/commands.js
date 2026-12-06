"use strict";

const { SlashCommandBuilder } = require("discord.js");

const commands = [
  new SlashCommandBuilder()
    .setName("panel")
    .setDescription("Buka pusat kendali Depo Kereta."),

  new SlashCommandBuilder()
    .setName("stasiun")
    .setDescription("Lihat daftar stasiun aktif Depo Kereta."),

  new SlashCommandBuilder()
    .setName("jadwal")
    .setDescription("Lihat jadwal perjalanan kereta berdasarkan stasiun.")
    .addStringOption(function (option) {
      return option.setName("stasiun").setDescription("Nama, kode, atau ID stasiun.").setRequired(true).setAutocomplete(true);
    })
    .addStringOption(function (option) {
      return option.setName("kategori").setDescription("Filter jenis perjalanan.").setRequired(false)
        .addChoices(
          { name: "Semua Kereta", value: "ALL" },
          { name: "KA Jarak Jauh (KAJJ)", value: "KAJJ" },
          { name: "KRL / Commuter", value: "KRL" },
          { name: "Barang / Dinas", value: "BARANG" },
          { name: "Lokal / Lainnya", value: "LOKAL" }
        );
    }),

  new SlashCommandBuilder()
    .setName("kereta")
    .setDescription("Cari nomor atau nama kereta dalam basis data jadwal.")
    .addStringOption(function (option) { return option.setName("cari").setDescription("Nomor, nama, atau relasi kereta.").setRequired(true); }),

  new SlashCommandBuilder()
    .setName("gapeka")
    .setDescription("Informasi pemberlakuan GAPEKA 2026."),

  new SlashCommandBuilder()
    .setName("locotrack")
    .setDescription("Monitor Locotrack Rodabaja secara langsung.")
    .addSubcommand(function (sub) { return sub.setName("status").setDescription("Ringkasan server, pemain, dan kereta."); })
    .addSubcommand(function (sub) { return sub.setName("servers").setDescription("Daftar server aktif beserta jumlah pemain dan kereta."); })
    .addSubcommand(function (sub) { return sub.setName("trains").setDescription("Daftar kereta dikelompokkan KRL, Intercity, dan Loco / Other."); })
    .addSubcommand(function (sub) { return sub.setName("train").setDescription("Detail satu kereta.").addStringOption(function (opt) { return opt.setName("id").setDescription("ID atau nama kereta.").setRequired(true); }); })
    .addSubcommand(function (sub) { return sub.setName("events").setDescription("Lihat event Locotrack terbaru."); }),

  new SlashCommandBuilder()
    .setName("admin")
    .setDescription("Fitur administrasi Depo Kereta — akses terbatas.")
    .addSubcommand(function (sub) {
      return sub.setName("jadwal-tambah").setDescription("Tambah jadwal kereta ke stasiun.")
        .addStringOption(function (opt) { return opt.setName("stasiun").setDescription("Stasiun tujuan.").setRequired(true).setAutocomplete(true); })
        .addStringOption(function (opt) { return opt.setName("nomor").setDescription("Nomor kereta.").setRequired(true); })
        .addStringOption(function (opt) { return opt.setName("relasi").setDescription("Relasi asal-tujuan, contoh SLO-PSE.").setRequired(true); })
        .addStringOption(function (opt) { return opt.setName("nama").setDescription("Nama kereta.").setRequired(true); })
        .addStringOption(function (opt) { return opt.setName("datang").setDescription("Jam datang: HH:MM, HH:MM:SS, atau Ls.").setRequired(false); })
        .addStringOption(function (opt) { return opt.setName("berangkat").setDescription("Jam berangkat: HH:MM atau -.").setRequired(false); })
        .addStringOption(function (opt) { return opt.setName("status").setDescription("Status perjalanan.").setRequired(false)
          .addChoices(
            { name: "REGULER", value: "REGULER" },
            { name: "FAKULTATIF", value: "FAKULTATIF" },
            { name: "KLB", value: "KLB" },
            { name: "Dinas Lok", value: "DINAS LOK" },
            { name: "Dinas Rangk", value: "DINAS RANGK" },
            { name: "Dinas LL", value: "DINAS LL" }
          ); });
    })
    .addSubcommand(function (sub) {
      return sub.setName("recruitment-list").setDescription("Lihat daftar lamaran Recruitment.")
        .addStringOption(function (opt) { return opt.setName("status").setDescription("Filter status lamaran.").setRequired(false)
          .addChoices(
            { name: "Semua", value: "ALL" },
            { name: "Pending", value: "pending" },
            { name: "Reviewing", value: "reviewing" },
            { name: "Approved", value: "approved" },
            { name: "Rejected", value: "rejected" }
          ); });
    })
    .addSubcommand(function (sub) {
      return sub.setName("recruitment-status").setDescription("Ubah status lamaran dan jalankan email keputusan website.")
        .addStringOption(function (opt) { return opt.setName("id").setDescription("UUID lamaran.").setRequired(true); })
        .addStringOption(function (opt) { return opt.setName("status").setDescription("Status baru.").setRequired(true)
          .addChoices(
            { name: "Pending", value: "pending" },
            { name: "Reviewing", value: "reviewing" },
            { name: "Approved", value: "approved" },
            { name: "Rejected", value: "rejected" }
          ); })
        .addStringOption(function (opt) { return opt.setName("catatan").setDescription("Catatan admin (opsional).").setRequired(false); });
    })
    .addSubcommand(function (sub) {
      return sub.setName("recruitment-delete").setDescription("Hapus lamaran Recruitment.")
        .addStringOption(function (opt) { return opt.setName("id").setDescription("UUID lamaran.").setRequired(true); });
    })
    .addSubcommand(function (sub) {
      return sub.setName("outbox-retry").setDescription("Ulangi delivery Locotrack yang masuk dead-letter.");
    }),

  new SlashCommandBuilder().setName("archive").setDescription("Cari arsip historis event Locotrack.")
    .addStringOption(function (opt) { return opt.setName("query").setDescription("Server, kereta, driver, atau tipe event.").setRequired(false); }),
  new SlashCommandBuilder().setName("intelligence").setDescription("Analisis aktivitas Locotrack.")
    .addSubcommand(function (sub) { return sub.setName("overview").setDescription("Ringkasan aktivitas dan kategori."); })
    .addSubcommand(function (sub) { return sub.setName("traffic").setDescription("Kepadatan kereta per server dan kategori."); })
    .addSubcommand(function (sub) { return sub.setName("anomalies").setDescription("Deteksi snapshot anomali sederhana."); })
    .addSubcommand(function (sub) { return sub.setName("drivers").setDescription("Rekap driver dan kereta yang sedang aktif."); }),
  new SlashCommandBuilder().setName("subscribe").setDescription("Kelola notifikasi Locotrack pribadi.")
    .addStringOption(function (opt) { return opt.setName("kategori").setDescription("Jenis event untuk notifikasi DM.").setRequired(true)
      .addChoices({name:"KAJJ spawn / driver AUTO",value:"kajjalert"},{name:"Semua event penting",value:"all"},{name:"Gangguan koneksi",value:"errors"}); }),
  new SlashCommandBuilder().setName("unsubscribe").setDescription("Matikan notifikasi Locotrack pribadi.")
    .addStringOption(function (opt) { return opt.setName("kategori").setDescription("Jenis langganan.").setRequired(true)
      .addChoices({name:"KAJJ spawn / driver AUTO",value:"kajjalert"},{name:"Semua event penting",value:"all"},{name:"Gangguan koneksi",value:"errors"},{name:"Semua",value:"all-clear"}); }),
  new SlashCommandBuilder().setName("report").setDescription("Buat laporan aktivitas Locotrack.")
    .addSubcommand(function (sub) { return sub.setName("daily").setDescription("Ringkasan harian dari arsip bot."); })
    .addSubcommand(function (sub) { return sub.setName("weekly").setDescription("Ringkasan tujuh hari terakhir dari arsip bot."); }),
  new SlashCommandBuilder().setName("integrity").setDescription("Periksa kualitas data website atau Locotrack.")
    .addSubcommand(function (sub) { return sub.setName("website").setDescription("Validasi data jadwal dan metadata stasiun."); })
    .addSubcommand(function (sub) { return sub.setName("locotrack").setDescription("Periksa snapshot, server, dan kereta."); }),
  new SlashCommandBuilder().setName("system").setDescription("Status layanan Depo Kereta.")
    .addSubcommand(function (sub) { return sub.setName("health").setDescription("Periksa website dan API publik."); })
    .addSubcommand(function (sub) { return sub.setName("status").setDescription("Status bot, Firebase, dan website."); }),
  new SlashCommandBuilder().setName("railway").setDescription("Profil dan kontribusi Railway Community.")
    .addSubcommand(function (sub) { return sub.setName("profile").setDescription("Lihat profil railway Discord.").addUserOption(function (opt) { return opt.setName("user").setDescription("Anggota yang dilihat.").setRequired(false); }); })
    .addSubcommand(function (sub) { return sub.setName("contribute").setDescription("Catat kontribusi railway.").addStringOption(function (opt) { return opt.setName("detail").setDescription("Ringkasan kontribusi.").setRequired(true); }); }),
  new SlashCommandBuilder().setName("depo").setDescription("Buka Railway Digital Command Center.")
].map(function (command) { return command.toJSON(); });

module.exports = { commands: commands };
