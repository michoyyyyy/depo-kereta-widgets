"use strict";

const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } = require("discord.js");
const { groupTrains } = require("../services/train-classifier");
const { config } = require("../config");

function stationLabel(station) {
  return station ? (station.name || station.short_name || station.code) : "Stasiun";
}

function buildPanelEmbed() {
  return new EmbedBuilder()
    .setColor(0x3d72df)
    .setAuthor({ name: "DEPO KERETA · MANAGEMENT CENTER" })
    .setTitle("🚆 Pusat Kendali Depo Kereta")
    .setDescription("Pilih layanan melalui tombol atau gunakan slash command. Data operasional dibaca dari backend website Depo Kereta.")
    .addFields(
      { name: "🚉 Railway Information", value: "Jadwal stasiun, pencarian kereta, daftar stasiun, dan informasi GAPEKA 2026.", inline: true },
      { name: "🚦 Locotrack", value: "Status live, server, pengelompokan kereta, driver, serta event penting.", inline: true },
      { name: "🛡️ Administration", value: "Pengelolaan jadwal dan Recruitment khusus role admin yang diizinkan.", inline: true }
    )
    .setFooter({ text: "Depo Kereta · GAPEKA 2026" })
    .setTimestamp();
}

function panelComponents() {
  const buttons = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("panel:railway").setLabel("Railway").setEmoji("🚉").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("panel:locotrack").setLabel("Locotrack").setEmoji("🚦").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId("panel:admin").setLabel("Admin").setEmoji("🛡️").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("panel:recruitment").setLabel("Recruitment").setEmoji("👥").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setLabel("Website").setEmoji("🌐").setStyle(ButtonStyle.Link).setURL(config.appUrl)
  );
  const select = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId("panel:quick")
      .setPlaceholder("Pilih layanan cepat…")
      .addOptions(
        { label: "Jadwal Stasiun", value: "schedules", description: "Cari dan lihat jadwal stasiun", emoji: "🚉" },
        { label: "Daftar Stasiun", value: "stations", description: "Lihat seluruh stasiun aktif", emoji: "🏢" },
        { label: "Locotrack Status", value: "locotrack", description: "Ringkasan live Locotrack", emoji: "🚦" },
        { label: "GAPEKA 2026", value: "gapeka", description: "Informasi pemberlakuan GAPEKA 2026", emoji: "🗓️" }
      )
  );
  return [buttons, select];
}

function buildStationsEmbed(stations, page, pageSize) {
  const size = pageSize || 15;
  const totalPages = Math.max(1, Math.ceil(stations.length / size));
  const currentPage = Math.min(Math.max(0, page || 0), totalPages - 1);
  const slice = stations.slice(currentPage * size, currentPage * size + size);
  const lines = slice.map(function (station, index) {
    return "`" + String(currentPage * size + index + 1).padStart(2, "0") + "` **" + stationLabel(station) + "** · `" + station.code + "`";
  });
  return new EmbedBuilder()
    .setColor(0x3d72df)
    .setTitle("🏢 Daftar Stasiun Depo Kereta")
    .setDescription(lines.join("\n") || "Belum ada stasiun aktif.")
    .setFooter({ text: "Halaman " + (currentPage + 1) + "/" + totalPages + " · " + stations.length + " stasiun aktif" });
}

function filterScheduleRows(rows, category) {
  const needle = String(category || "ALL").toUpperCase();
  return (rows || []).filter(function (row) {
    const haystack = [row.no, row.nama, row.relasi, row.status].join(" ").toLowerCase();
    if (needle === "ALL") return true;
    if (needle === "KAJJ") return /argo|taksaka|bima|gajayana|matarmaja|kertajaya|jayabaya|lodaya|turangga|malabar|harina|gumarang|pasundan|progo|serayu|kahuripan|brantas|logawa|sawunggalih|bogowonto|maharani|sritanjung|ranggajati|pandalungan|blambangan|mutiara|parahyangan|manahan|papandayan|ciremai|menoreh|tawang jaya/i.test(haystack);
    if (needle === "KRL") return /krl|commuter|prameks|yogya/i.test(haystack);
    if (needle === "BARANG") return /barang|parcel|bbm|cargo|petikemas|dinas/i.test(haystack);
    return !/argo|taksaka|bima|gajayana|matarmaja|kertajaya|jayabaya|lodaya|turangga|malabar|harina|gumarang|pasundan|progo|serayu|kahuripan|brantas|logawa|sawunggalih|bogowonto|maharani|sritanjung|ranggajati|pandalungan|blambangan|mutiara|parahyangan|manahan|papandayan|ciremai|menoreh|tawang jaya|krl|commuter|barang|parcel|bbm|cargo|petikemas|dinas/i.test(haystack);
  });
}

function buildScheduleEmbed(station, rows, page, category) {
  const size = 10;
  const filtered = filterScheduleRows(rows, category);
  const totalPages = Math.max(1, Math.ceil(filtered.length / size));
  const currentPage = Math.min(Math.max(0, page || 0), totalPages - 1);
  const visible = filtered.slice(currentPage * size, currentPage * size + size);
  const fields = visible.map(function (row) {
    return {
      name: "🚆 " + String(row.no || row.nomor || "-") + " · " + String(row.nama || "Kereta tanpa nama").slice(0, 180),
      value: "Relasi: **" + String(row.relasi || "-") + "**\nDatang: `" + String(row.datang || "-") + "` · Berangkat: `" + String(row.berangkat || "-") + "`\nStatus: `" + String(row.status || "REGULER") + "`",
      inline: false
    };
  });
  return new EmbedBuilder()
    .setColor(0x3d72df)
    .setTitle("🚉 Jadwal " + stationLabel(station))
    .setDescription("GAPEKA 2026 · Filter: **" + String(category || "ALL") + "** · Total: **" + filtered.length + " jadwal aktif**")
    .addFields(fields.length ? fields : [{ name: "Tidak ada jadwal", value: "Tidak ditemukan jadwal untuk filter tersebut." }])
    .setFooter({ text: "Halaman " + (currentPage + 1) + "/" + totalPages + " · Sumber data website Depo Kereta" });
}

function scheduleComponents(station, page, category, hasNext) {
  const current = page || 0;
  const buttons = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("schedule:prev:" + station.id + ":" + Math.max(0, current - 1) + ":" + (category || "ALL")).setLabel("Sebelumnya").setStyle(ButtonStyle.Secondary).setDisabled(current <= 0),
    new ButtonBuilder().setCustomId("schedule:next:" + station.id + ":" + (current + 1) + ":" + (category || "ALL")).setLabel("Berikutnya").setStyle(ButtonStyle.Primary).setDisabled(hasNext === false)
  );
  const filter = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId("schedule:filter:" + station.id)
      .setPlaceholder("Filter kategori kereta…")
      .addOptions(
        { label: "Semua Kereta", value: "ALL", default: (category || "ALL") === "ALL" },
        { label: "KA Jarak Jauh (KAJJ)", value: "KAJJ", default: category === "KAJJ" },
        { label: "KRL / Commuter", value: "KRL", default: category === "KRL" },
        { label: "Barang / Dinas", value: "BARANG", default: category === "BARANG" },
        { label: "Lokal / Lainnya", value: "LOKAL", default: category === "LOKAL" }
      )
  );
  return [buttons, filter];
}

function buildLocotrackEmbed(snapshot, section) {
  const selected = String(section || "status");
  const groups = groupTrains(snapshot.trains || []);
  const embed = new EmbedBuilder()
    .setColor(0x35b78b)
    .setTitle("🚦 LOCOTRACK LIVE · RODABAJA")
    .setDescription("Sumber: Firebase Realtime Database · Heartbeat segar maksimal " + Math.round(config.heartbeatStaleMs / 1000) + " detik.")
    .addFields(
      { name: "🖥️ Server aktif", value: String(snapshot.server_count), inline: true },
      { name: "👥 Pemain", value: String(snapshot.players), inline: true },
      { name: "🚆 Kereta", value: String(snapshot.train_count), inline: true },
      { name: "⚡ Top speed", value: String(snapshot.top_speed) + " km/jam", inline: true }
    );

  if (selected === "servers" || selected === "status") {
    for (const server of (snapshot.servers || []).slice(0, selected === "status" ? 10 : 20)) {
      embed.addFields({
        name: "━━━━━━━━ SERVER · " + server.server_id,
        value: "Pemain: **" + server.player_count + "** · Kereta: **" + server.train_count + "**\nHeartbeat: `" + new Date(server.last_seen_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", hour12: false }) + " WIB`",
        inline: false
      });
    }
  }

  if (selected === "trains" || selected === "status") {
    let fieldsUsed = embed.data.fields ? embed.data.fields.length : 0;
    let omitted = 0;
    for (const server of snapshot.servers || []) {
      const serverTrains = (snapshot.trains || []).filter(function (train) { return train.server_id === server.server_id; });
      if (!serverTrains.length) continue;
      if (fieldsUsed >= 24) { omitted += serverTrains.length; continue; }
      embed.addFields({
        name: "━━━━━━━━ SERVER · " + server.server_id,
        value: "Pemain: **" + server.player_count + "** · Kereta aktif: **" + serverTrains.length + "**",
        inline: false
      });
      fieldsUsed += 1;
      for (const group of groupTrains(serverTrains)) {
        if (!group.trains.length) continue;
        if (fieldsUsed >= 25) { omitted += group.trains.length; continue; }
        const lines = group.trains.slice(0, 18).map(function (train) {
          const driver = train.driver_is_auto ? "⚠️ AUTO / KOSONG" : train.driver_name;
          const kajjTag = train.is_kajj ? " · **KAJJ**" : "";
          return "**" + train.train_name + "** (`" + train.train_id + "`)" + kajjTag + " · **" + train.speed_kmh + " km/jam**\nDriver: " + driver + " · Lokomotif: " + train.locomotive + "\nRute: " + train.route_label;
        });
        const value = lines.join("\n\n").slice(0, 1024);
        embed.addFields({ name: group.emoji + " " + group.label + " · " + group.trains.length + " kereta", value: value, inline: false });
        fieldsUsed += 1;
        if (group.trains.length > lines.length) omitted += group.trains.length - lines.length;
      }
    }
    if (!snapshot.servers || !snapshot.servers.length) {
      const groups = groupTrains(snapshot.trains || []);
      for (const group of groups) {
        if (!group.trains.length || fieldsUsed >= 25) continue;
        const lines = group.trains.slice(0, 18).map(function (train) {
          return "**" + train.train_name + "** (`" + train.train_id + "`) · **" + train.speed_kmh + " km/jam**\nServer: " + train.server_id + " · Driver: " + (train.driver_is_auto ? "AUTO / KOSONG" : train.driver_name) + "\nRute: " + train.route_label;
        });
        embed.addFields({ name: group.emoji + " " + group.label + " · " + group.trains.length + " kereta", value: lines.join("\n\n").slice(0, 1024), inline: false });
        fieldsUsed += 1;
      }
    }
    if (omitted > 0 && fieldsUsed < 25) embed.addFields({ name: "Detail lainnya", value: omitted + " kereta tidak ditampilkan karena batas field embed Discord.", inline: false });
  }

  embed.setFooter({ text: "Pembaruan snapshot: " + new Date(snapshot.updated_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", hour12: false }) + " WIB · Tanpa koordinat" });
  return embed;
}

function buildTrainDetailEmbed(train) {
  return new EmbedBuilder()
    .setColor(train.is_kajj ? 0xe5a33d : 0x3d72df)
    .setTitle("🚆 " + train.train_name)
    .setDescription("Kategori: **" + train.category + "**")
    .addFields(
      { name: "ID Kereta", value: String(train.train_id), inline: true },
      { name: "Server", value: String(train.server_id), inline: true },
      { name: "Kecepatan", value: String(train.speed_kmh) + " km/jam", inline: true },
      { name: "Driver", value: train.driver_is_auto ? "⚠️ AUTO / KOSONG" : train.driver_name, inline: true },
      { name: "Lokomotif", value: train.locomotive, inline: true },
      { name: "Status", value: train.status, inline: true },
      { name: "Rute", value: train.route_label, inline: false },
      { name: "Lokasi teks", value: train.location_label || "Tidak tersedia", inline: false }
    );
}

module.exports = {
  buildPanelEmbed: buildPanelEmbed,
  panelComponents: panelComponents,
  buildStationsEmbed: buildStationsEmbed,
  buildScheduleEmbed: buildScheduleEmbed,
  filterScheduleRows: filterScheduleRows,
  scheduleComponents: scheduleComponents,
  buildLocotrackEmbed: buildLocotrackEmbed,
  buildTrainDetailEmbed: buildTrainDetailEmbed
};
