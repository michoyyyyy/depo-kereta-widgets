"use strict";

const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } = require("discord.js");
const { config, isAdmin } = require("./config");
const data = require("./services/data");
const { getLocotrackSnapshot } = require("./services/locotrack");
const { getRecentEvents } = require("./services/locotrack-monitor");
const adminApi = require("./services/admin-api");
const ui = require("./ui/embeds");
const archive = require("./services/archive");
const eventOutbox = require("./services/event-outbox");
const community = require("./services/community");

function wib(value) {
  return new Date(value).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", hour12: false });
}

async function logAdminActivity(client, interaction, action, result) {
  if (!config.adminActivityChannelId) return;
  try {
    const channel = await client.channels.fetch(config.adminActivityChannelId);
    if (!channel || !channel.isTextBased() || typeof channel.send !== "function") return;
    await channel.send({
      embeds: [new EmbedBuilder().setColor(0x8b91a7).setTitle("🛡️ ADMIN ACTIVITY")
        .setDescription("**Aktor:** <@" + interaction.user.id + ">\n**Aksi:** " + action + "\n**Hasil:** " + result).setTimestamp()],
      allowedMentions: { users: [interaction.user.id], parse: [] }
    });
  } catch (error) { console.error("Admin activity logger:", error.message || error); }
}

async function commandGapeka(interaction) {
  const delta = config.gapekaTargetUtc - Date.now();
  let status;
  if (delta > 0) {
    const days = Math.floor(delta / 86400000);
    const hours = Math.floor((delta % 86400000) / 3600000);
    const minutes = Math.floor((delta % 3600000) / 60000);
    status = "Mulai berlaku dalam **" + days + " hari " + hours + " jam " + minutes + " menit**.";
  } else {
    const elapsed = -delta;
    status = "**GAPEKA 2026 telah berlaku.** Sudah berjalan " + Math.floor(elapsed / 86400000) + " hari " + Math.floor((elapsed % 86400000) / 3600000) + " jam.";
  }
  const embed = new EmbedBuilder().setColor(0x3d72df).setTitle("🗓️ GAPEKA 2026")
    .setDescription(status)
    .addFields(
      { name: "Tanggal pemberlakuan", value: "1 Desember 2026 · 00:00 WIB", inline: true },
      { name: "Zona waktu", value: "Asia/Jakarta (WIB)", inline: true },
      { name: "Portal jadwal", value: "[Buka Depo Kereta](" + config.appUrl + ")", inline: false }
    )
    .setURL(config.appUrl).setTimestamp();
  return interaction.reply({ embeds: [embed] });
}

async function commandLocotrack(interaction) {
  await interaction.deferReply();
  const snapshot = await getLocotrackSnapshot({ allowStale: true });
  const section = interaction.options.getSubcommand();
  const staleNotice = snapshot.stale_data
    ? "⚠️ Menampilkan snapshot tersimpan karena Firebase sedang lambat/gagal diakses. Umur data: " + Math.round((snapshot.stale_age_ms || 0) / 1000) + " detik.\n\n"
    : "";
  if (section === "train") {
    const query = interaction.options.getString("id", true).toLowerCase();
    const train = snapshot.trains.find(function (item) {
      return String(item.train_id).toLowerCase() === query || String(item.train_name).toLowerCase().includes(query);
    });
    if (!train) return interaction.editReply({ content: staleNotice + "Kereta tidak ditemukan pada server yang heartbeat-nya masih segar." });
    return interaction.editReply({ content: staleNotice || undefined, embeds: [ui.buildTrainDetailEmbed(train)] });
  }
  if (section === "events") {
    const events = getRecentEvents(10);
    if (!events.length) return interaction.editReply({ content: "Belum ada event Locotrack yang tercatat sejak bot berjalan." });
    const embed = new EmbedBuilder().setColor(0x3d72df).setTitle("📋 Event Locotrack Terbaru");
    for (const item of events.slice(0, 10)) {
      embed.addFields({ name: item.title, value: String(item.description || "-").slice(0, 850) + "\n" + wib(item.created_at) + " WIB", inline: false });
    }
    return interaction.editReply({ embeds: [embed] });
  }
  return interaction.editReply({ content: staleNotice || undefined, embeds: [ui.buildLocotrackEmbed(snapshot, section)] });
}

async function commandAdmin(interaction, client) {
  if (!isAdmin(interaction)) throw new Error("Command ini hanya untuk role/user Discord yang diizinkan.");
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const action = interaction.options.getSubcommand();

  if (action === "outbox-retry") {
    const count = await eventOutbox.retryDeadLetters();
    await logAdminActivity(client, interaction, "Retry Locotrack Outbox", "Berhasil · " + count + " delivery dikembalikan ke antrean.");
    return interaction.editReply(count ? "✅ **" + count + " delivery** dead-letter dikembalikan ke antrean. Worker akan mencoba mengirim ulang." : "Tidak ada delivery dead-letter yang perlu diulang.");
  }

  if (action === "jadwal-tambah") {
    const station = await data.getStation(interaction.options.getString("stasiun", true));
    if (!station) throw new Error("Stasiun tidak ditemukan.");
    const existing = await data.getStationSchedules(station.id, true);
    const result = await adminApi.addSchedule(station, {
      no: interaction.options.getString("nomor", true),
      relasi: interaction.options.getString("relasi", true),
      nama: interaction.options.getString("nama", true),
      datang: interaction.options.getString("datang") || "Ls",
      berangkat: interaction.options.getString("berangkat") || "-",
      status: interaction.options.getString("status") || "REGULER"
    }, existing);
    data.invalidateStationCache(station.id);
    await logAdminActivity(client, interaction, "Tambah jadwal di " + station.name, "Berhasil · " + result.count + " jadwal");
    return interaction.editReply("✅ Jadwal berhasil disimpan ke **" + station.name + "**. Total: **" + result.count + " jadwal**.");
  }

  if (action === "recruitment-list") {
    const status = interaction.options.getString("status") || "ALL";
    const result = await adminApi.listApplications(status, 15);
    const embed = new EmbedBuilder().setColor(0x3d72df).setTitle("👥 Recruitment · " + status.toUpperCase())
      .setDescription("Total: **" + result.total + "**\nPending: " + (result.counts.pending || 0) + " · Reviewing: " + (result.counts.reviewing || 0) + " · Approved: " + (result.counts.approved || 0) + " · Rejected: " + (result.counts.rejected || 0));
    for (const item of (result.items || []).slice(0, 15)) {
      embed.addFields({ name: String(item.full_name || "Tanpa nama") + " · " + String(item.status || "pending").toUpperCase(), value: "ID: `" + item.id + "`\nDibuat: " + wib(item.created_at) + " WIB", inline: false });
    }
    embed.setFooter({ text: "Data kontak dan isi lamaran disembunyikan dari Discord." });
    await logAdminActivity(client, interaction, "Lihat Recruitment " + status, "Berhasil · " + (result.items || []).length + " data");
    return interaction.editReply({ embeds: [embed] });
  }

  if (action === "recruitment-status") {
    const id = interaction.options.getString("id", true);
    const status = interaction.options.getString("status", true);
    const result = await adminApi.updateApplication(id, status, interaction.options.getString("catatan") || "Diperbarui melalui Discord Bot.");
    await logAdminActivity(client, interaction, "Ubah status Recruitment " + id, "Berhasil · " + status + " · Email terkirim: " + String(result.emailSent));
    return interaction.editReply("✅ Status lamaran menjadi **" + status.toUpperCase() + "**.\n" + String(result.message || ""));
  }

  if (action === "recruitment-delete") {
    const id = interaction.options.getString("id", true);
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("recruitment-delete:confirm:" + interaction.user.id + ":" + id).setLabel("Ya, hapus lamaran").setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId("recruitment-delete:cancel:" + interaction.user.id).setLabel("Batalkan").setStyle(ButtonStyle.Secondary)
    );
    return interaction.editReply({ content: "⚠️ Konfirmasi penghapusan lamaran `" + id + "`. Data yang dihapus tidak dapat dipulihkan.", components: [row] });
  }
}

async function autocomplete(interaction) {
  const focused = interaction.options.getFocused(true);
  if (focused.name !== "stasiun") return interaction.respond([]);
  const stations = await data.listStations();
  const query = String(focused.value || "").toLowerCase();
  return interaction.respond(stations.filter(function (station) {
    return [station.name, station.short_name, station.code, station.id].some(function (value) { return String(value || "").toLowerCase().includes(query); });
  }).slice(0, 25).map(function (station) {
    return { name: String(station.name || station.code).slice(0, 100), value: station.id };
  }));
}

async function buttonHandler(interaction, client) {
  if (interaction.customId === "depo:locotrack") { await interaction.deferReply({flags:MessageFlags.Ephemeral}); return interaction.editReply({embeds:[ui.buildLocotrackEmbed(await getLocotrackSnapshot({ allowStale: true }),"status")]}); }
  if (interaction.customId === "depo:health") { await interaction.deferReply({flags:MessageFlags.Ephemeral}); return interaction.editReply("Gunakan `/system health` untuk pemeriksaan website dan Firebase. Status bot: online selama interaksi ini berhasil diproses."); }
  const parts = interaction.customId.split(":");
  if (parts[0] === "panel") {
    if (parts[1] === "railway") return interaction.reply({ content: "🚉 **Railway Information**\n`/jadwal` · `/stasiun` · `/kereta` · `/gapeka`", flags: MessageFlags.Ephemeral });
    if (parts[1] === "locotrack") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      return interaction.editReply({ embeds: [ui.buildLocotrackEmbed(await getLocotrackSnapshot({ allowStale: true }), "status")] });
    }
    if (parts[1] === "admin" || parts[1] === "recruitment") {
      if (!isAdmin(interaction)) return interaction.reply({ content: "🔒 Kamu tidak memiliki izin administrasi.", flags: MessageFlags.Ephemeral });
      return interaction.reply({ content: "🛡️ **Administration**\n`/admin jadwal-tambah` · `/admin recruitment-list` · `/admin recruitment-status` · `/admin recruitment-delete`", flags: MessageFlags.Ephemeral });
    }
  }
  if (parts[0] === "schedule") {
    if (parts[1] === "filter") return;
    const station = await data.getStation(parts[2]);
    if (!station) return interaction.reply({ content: "Stasiun tidak ditemukan.", flags: MessageFlags.Ephemeral });
    const rows = await data.getStationSchedules(station.id, true);
    const category = parts[4] || "ALL";
    const totalPages = Math.max(1, Math.ceil(ui.filterScheduleRows(rows, category).length / 10));
    const page = Math.min(Math.max(0, Number(parts[3]) || 0), totalPages - 1);
    return interaction.update({ embeds: [ui.buildScheduleEmbed(station, rows, page, category)], components: ui.scheduleComponents(station, page, category, page < totalPages - 1) });
  }
  if (parts[0] === "recruitment-delete") {
    const owner = parts[2];
    if (owner !== interaction.user.id || !isAdmin(interaction)) return interaction.reply({ content: "Aksi ini bukan milikmu atau kamu tidak memiliki izin.", flags: MessageFlags.Ephemeral });
    if (parts[1] === "cancel") return interaction.update({ content: "Penghapusan dibatalkan.", components: [] });
    if (parts[1] === "confirm") {
      await interaction.deferUpdate();
      const id = parts.slice(3).join(":");
      const result = await adminApi.deleteApplication(id);
      await logAdminActivity(client, interaction, "Hapus lamaran Recruitment " + id, "Berhasil");
      return interaction.editReply({ content: "✅ " + result.message, components: [] });
    }
  }
}

async function selectHandler(interaction) {
  const parts = interaction.customId.split(":");
  const value = interaction.values[0];
  if (parts[0] === "panel" && parts[1] === "quick") {
    if (value === "stations") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      return interaction.editReply({ embeds: [ui.buildStationsEmbed(await data.listStations(true), 0, 25)] });
    }
    if (value === "locotrack") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      return interaction.editReply({ embeds: [ui.buildLocotrackEmbed(await getLocotrackSnapshot({ allowStale: true }), "status")] });
    }
    if (value === "gapeka") return commandGapeka(interaction);
    return interaction.reply({ content: "Gunakan `/jadwal stasiun:<nama stasiun>` untuk melihat jadwal.", flags: MessageFlags.Ephemeral });
  }
  if (parts[0] === "schedule" && parts[1] === "filter") {
    const station = await data.getStation(parts[2]);
    if (!station) return interaction.reply({ content: "Stasiun tidak ditemukan.", flags: MessageFlags.Ephemeral });
    const rows = await data.getStationSchedules(station.id, true);
    const filtered = ui.filterScheduleRows(rows, value);
    const total = Math.max(1, Math.ceil(filtered.length / 10));
    return interaction.update({ embeds: [ui.buildScheduleEmbed(station, rows, 0, value)], components: ui.scheduleComponents(station, 0, value, total > 1) });
  }
}

async function commandHandler(interaction, client) {
  const name = interaction.commandName;
  if (name === "panel") return interaction.reply({ embeds: [ui.buildPanelEmbed()], components: ui.panelComponents() });
  if (name === "stasiun") {
    await interaction.deferReply();
    return interaction.editReply({ embeds: [ui.buildStationsEmbed(await data.listStations(true), 0, 25)] });
  }
  if (name === "jadwal") {
    await interaction.deferReply();
    const station = await data.getStation(interaction.options.getString("stasiun", true));
    if (!station) throw new Error("Stasiun tidak ditemukan.");
    const rows = await data.getStationSchedules(station.id, true);
    const category = interaction.options.getString("kategori") || "ALL";
    const total = Math.max(1, Math.ceil(ui.filterScheduleRows(rows, category).length / 10));
    return interaction.editReply({ embeds: [ui.buildScheduleEmbed(station, rows, 0, category)], components: ui.scheduleComponents(station, 0, category, total > 1) });
  }
  if (name === "kereta") {
    await interaction.deferReply();
    const query = interaction.options.getString("cari", true);
    const results = await data.searchTrains(query, 12);
    if (!results.length) return interaction.editReply({ content: "Tidak ditemukan kereta yang cocok dengan **" + query + "**." });
    const embed = new EmbedBuilder().setColor(0x3d72df).setTitle("🔎 Hasil Pencarian Kereta").setDescription("Ditemukan " + results.length + " hasil pertama.");
    for (const item of results.slice(0, 10)) {
      const train = item.train;
      embed.addFields({ name: "🚆 " + String(train.no || train.nomor || "-") + " · " + String(train.nama || "Kereta tanpa nama"), value: "Stasiun: **" + (item.station.name || item.station.code) + "**\nRelasi: " + String(train.relasi || "-") + "\nDatang: `" + String(train.datang || "-") + "` · Berangkat: `" + String(train.berangkat || "-") + "`\nStatus: `" + String(train.status || "REGULER") + "`", inline: false });
    }
    return interaction.editReply({ embeds: [embed] });
  }
  if (name === "gapeka") return commandGapeka(interaction);
  if (name === "locotrack") return commandLocotrack(interaction);
  if (name === "admin") return commandAdmin(interaction, client);
  if (name === "depo") {
    const embed = new EmbedBuilder().setColor(0x3d72df).setTitle("🚆 DEPO KERETA · RAILWAY COMMAND CENTER")
      .setDescription("Pusat navigasi layanan Depo Kereta. Pilih fitur melalui slash command atau tautan di bawah.")
      .addFields({name:"Locotrack Live",value:"`/locotrack status` · `/locotrack servers` · `/locotrack trains` · `/locotrack train`",inline:false},
        {name:"Railway Data",value:"`/stasiun` · `/jadwal` · `/kereta` · `/gapeka`",inline:false},
        {name:"Intelligence & Archive",value:"`/intelligence overview|traffic|anomalies|drivers` · `/archive` · `/report` · `/integrity`",inline:false},
        {name:"System & Community",value:"`/system health` · `/system status` · `/railway profile` · `/subscribe`",inline:false})
      .setFooter({text:"Depo Kereta • Command Center"}).setTimestamp();
    const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setLabel("Buka Website").setStyle(ButtonStyle.Link).setURL(config.appUrl),new ButtonBuilder().setCustomId("depo:locotrack").setLabel("Locotrack Snapshot").setStyle(ButtonStyle.Primary),new ButtonBuilder().setCustomId("depo:health").setLabel("System Health").setStyle(ButtonStyle.Secondary));
    return interaction.reply({embeds:[embed],components:[row]});
  }
  if (name === "archive") {
    await interaction.deferReply({flags:MessageFlags.Ephemeral}); const q=interaction.options.getString("query")||""; const events=await archive.search(q,0);
    if(!events.length)return interaction.editReply("Belum ada event terarsip yang cocok. Arsip mulai terkumpul setelah bot aktif merekam event.");
    const embed=new EmbedBuilder().setColor(0x3d72df).setTitle("🗄️ Locotrack Event Archive").setDescription("Hasil " + events.length + " event terbaru" + (q?" untuk `"+q+"`":""));
    events.slice(0,10).forEach(e=>embed.addFields({name:String(e.title||e.type).slice(0,256),value:String(e.description||"-").slice(0,900)+"\n"+wib(e.created_at)+" WIB",inline:false}));
    return interaction.editReply({embeds:[embed]});
  }
  if (name === "intelligence") {
    await interaction.deferReply(); const snap=await getLocotrackSnapshot({ allowStale: true }); const section=interaction.options.getSubcommand();
    const counts={KRL:0,INTERCITY:0,LOCO_OTHER:0}; snap.trains.forEach(t=>counts[t.category_key]=(counts[t.category_key]||0)+1);
    const eventReport=await archive.report(1); const spawn=eventReport.counts.train_spawned||0; const done=eventReport.counts.train_done||0;
    const anomalies=[]; if(snap.stale_server_count>0)anomalies.push(snap.stale_server_count+" server heartbeat stale/tidak dihitung");
    if(snap.trains.some(t=>!t.train_id||!t.train_name))anomalies.push("Kereta memiliki ID/nama kosong");
    if(snap.trains.some(t=>t.speed_kmh>400))anomalies.push("Kecepatan di atas 400 km/jam, perlu verifikasi data sumber");
    if(section==="anomalies")return interaction.editReply({embeds:[new EmbedBuilder().setColor(anomalies.length?0xe5a33d:0x35b78b).setTitle("🧪 Locotrack Anomaly Check").setDescription(anomalies.join("\n")||"Tidak ditemukan anomali dasar pada snapshot terbaru.").addFields({name:"Snapshot",value:wib(snap.updated_at)+" WIB",inline:true},{name:"Server aktif",value:String(snap.server_count),inline:true})]});
    if(section==="drivers") {
      const drivers = new Map();
      for (const train of snap.trains) {
        const name = String(train.driver_name || "").trim();
        if (!name || /^(AUTO\s*\/\s*KOSONG|AUTO|KOSONG|UNKNOWN|N\/A)$/i.test(name)) continue;
        const key = name.toLocaleLowerCase("id-ID");
        if (!drivers.has(key)) drivers.set(key, { name: name.slice(0, 80), trains: [], servers: new Set(), categories: new Set() });
        const item = drivers.get(key);
        item.trains.push(train);
        item.servers.add(String(train.server_id || "-"));
        item.categories.add(String(train.category || train.category_key || "Other"));
      }
      const ranked = Array.from(drivers.values()).sort((a, b) => b.trains.length - a.trains.length || b.servers.size - a.servers.size || a.name.localeCompare(b.name)).slice(0, 12);
      if (!ranked.length) return interaction.editReply({ content: (snap.stale_data ? "⚠️ Snapshot tersimpan mungkin sudah usang.\n" : "") + "Belum ada driver bernama yang terdeteksi pada snapshot ini." });
      const escapeField = value => String(value || "-").replace(/[\\`*_~|>]/g, "\\$&").slice(0, 180);
      const driverEmbed = new EmbedBuilder().setColor(0x3d72df).setTitle("👤 Locotrack Driver Intelligence")
        .setDescription("Driver yang terdeteksi pada snapshot terbaru. Jumlah adalah kereta aktif saat snapshot, bukan total histori pemain.")
        .addFields(ranked.map(item => ({
          name: escapeField(item.name) + " · " + item.trains.length + " kereta",
          value: "Server: **" + item.servers.size + "** · Kategori: " + escapeField(Array.from(item.categories).join(", ")) + "\n" + item.trains.slice(0, 5).map(train => "• " + escapeField(train.train_name) + " (`" + escapeField(train.train_id) + "`) · " + escapeField(train.locomotive)).join("\n") + (item.trains.length > 5 ? "\n…dan " + (item.trains.length - 5) + " kereta lainnya" : ""),
          inline: false
        })))
        .setFooter({ text: "Snapshot " + wib(snap.updated_at) + " WIB" }).setTimestamp();
      if (snap.stale_data) driverEmbed.setDescription("⚠️ Menggunakan snapshot tersimpan; data mungkin tidak terbaru.\n\n" + driverEmbed.data.description);
      return interaction.editReply({ embeds: [driverEmbed] });
    }
    const e=new EmbedBuilder().setColor(0x3d72df).setTitle(section==="traffic"?"🚦 Railway Traffic Intelligence":"📈 Locotrack Intelligence Overview").addFields({name:"Server",value:String(snap.server_count),inline:true},{name:"Kereta",value:String(snap.train_count),inline:true},{name:"Pemain",value:String(snap.players),inline:true},{name:"Top speed",value:snap.top_speed+" km/jam",inline:true},{name:"KRL",value:String(counts.KRL),inline:true},{name:"Intercity / KAJJ (kategori warna/data)",value:String(counts.INTERCITY),inline:true},{name:"Loco / Other",value:String(counts.LOCO_OTHER),inline:true},{name:"Event spawn 24 jam arsip",value:String(spawn),inline:true},{name:"Event done 24 jam arsip",value:String(done),inline:true});
    if(section==="traffic")for(const server of snap.servers.slice(0,15))e.addFields({name:"SERVER · "+server.server_id,value:"Pemain: "+server.player_count+" · Kereta: "+server.train_count,inline:false});
    return interaction.editReply({embeds:[e]});
  }
  if (name === "subscribe" || name === "unsubscribe") {
    const category=interaction.options.getString("kategori",true); const enabled=name==="subscribe"; const prefs=await community.setSubscription(interaction.user.id,category,enabled);
    return interaction.reply({content:enabled?"✅ Langganan aktif: `"+category+"`. Event yang cocok akan dikirim ke DM Anda.":"🔕 Langganan diperbarui. Aktif sekarang: `"+(prefs.join(", ")||"tidak ada")+"`.",flags:MessageFlags.Ephemeral});
  }
  if (name === "report") {
    await interaction.deferReply({flags:MessageFlags.Ephemeral}); const days=interaction.options.getSubcommand()==="weekly"?7:1; const r=await archive.report(days);
    const breakdown=Object.entries(r.counts).map(([k,v])=>"• "+k+": **"+v+"**").join("\n")||"Tidak ada event pada arsip periode ini.";
    return interaction.editReply({embeds:[new EmbedBuilder().setColor(0x3d72df).setTitle("📊 Locotrack Report · "+days+" hari").setDescription("Event tercatat: **"+r.count+"**\n\n"+breakdown).setFooter({text:"Arsip hanya sejak bot mulai merekam; bukan histori sebelum bot aktif."}).setTimestamp()]});
  }
  if (name === "integrity") {
    await interaction.deferReply({flags:MessageFlags.Ephemeral}); const section=interaction.options.getSubcommand(); let issues=[];
    if(section==="website") { const stations=await data.listStations(true); if(!stations.length)issues.push("Metadata stasiun kosong"); for(const st of stations){if(!st.id||!st.name)issues.push("Stasiun dengan ID/nama kosong");const rows=await data.getStationSchedules(st.id,true);if(!Array.isArray(rows))issues.push("Jadwal tidak berbentuk array untuk "+st.name);else rows.forEach((r,i)=>{if(!r.no&&!r.nomor)issues.push(st.name+" row "+(i+1)+": nomor kereta kosong");if(!r.nama)issues.push(st.name+" row "+(i+1)+": nama kereta kosong");if(issues.length>=30)return;});if(issues.length>=30)break;} }
    else { const snap=await getLocotrackSnapshot({ allowStale: true });if(!snap.server_count)issues.push("Tidak ada server heartbeat segar");if(snap.stale_server_count)issues.push(snap.stale_server_count+" server heartbeat stale");snap.trains.forEach(t=>{if(!t.train_id)issues.push("Train ID kosong pada server "+t.server_id);if(t.speed_kmh>400)issues.push("Kecepatan anomali "+t.train_id+" "+t.speed_kmh);}); }
    return interaction.editReply({embeds:[new EmbedBuilder().setColor(issues.length?0xe5a33d:0x35b78b).setTitle("🛡️ Data Integrity Check").setDescription(issues.slice(0,25).map(x=>"• "+x).join("\n")||"Pemeriksaan dasar selesai, tidak ditemukan issue.").setFooter({text:"Read-only checker: tidak mengubah atau menghapus data."})]});
  }
  if (name === "system") {
    await interaction.deferReply({flags:MessageFlags.Ephemeral}); const results=[]; const targets=[{name:"Website Vercel",url:config.appUrl},{name:"Vercel API Health",url:config.appUrl+"/api/health"},{name:"Firebase Locotrack",url:config.firebaseUrl}];
    for(const t of targets){const start=Date.now();try{const r=await fetch(t.url,{signal:AbortSignal.timeout(8000),cache:"no-store"});results.push({name:t.name,ok:r.ok,status:r.status,ms:Date.now()-start});}catch(e){results.push({name:t.name,ok:false,status:"timeout/error",ms:Date.now()-start});}}
    const queueStats=await eventOutbox.stats(); const archiveStats=await archive.stats();
    const e=new EmbedBuilder().setColor(results.every(x=>x.ok)?0x35b78b:0xe05252).setTitle("🩺 Depo Kereta · System Health").addFields({name:"Discord Bot",value:"Online · Gateway aktif",inline:false});
    results.forEach(x=>e.addFields({name:x.name,value:(x.ok?"🟢 ONLINE":"🔴 ERROR")+" · HTTP "+x.status+" · "+x.ms+" ms",inline:false}));
    e.addFields({name:"Locotrack Event Outbox",value:"Pending: **"+queueStats.pending_events+"** event · Delivery: **"+queueStats.pending_deliveries+"** · Dead-letter: **"+queueStats.dead_letter_deliveries+"**",inline:false});
    e.addFields({name:"Event Archive",value:"**"+archiveStats.total_events+" / "+archiveStats.max_events+"** event tersimpan",inline:false});
    e.setFooter({text:"Vercel /api/health memeriksa Supabase; Firebase dibaca dari snapshot Locotrack."});return interaction.editReply({embeds:[e]});
  }
  if (name === "railway") {
    const sub=interaction.options.getSubcommand(); if(sub==="contribute"){const detail=interaction.options.getString("detail",true);const p=await community.addContribution(interaction.user.id,detail);return interaction.reply({content:"✅ Kontribusi dicatat. Total kontribusi profil: **"+p.contributions.length+"**. Catatan ini self-reported dan belum diverifikasi admin.",flags:MessageFlags.Ephemeral});}
    const user=interaction.options.getUser("user")||interaction.user;const p=await community.profile(user.id);return interaction.reply({embeds:[new EmbedBuilder().setColor(0x3d72df).setTitle("🚆 Railway Community Profile").setDescription("Profil "+user.tag).addFields({name:"Kontribusi tercatat",value:String((p.contributions||[]).length),inline:true},{name:"Member sejak profil",value:p.joined_at?wib(p.joined_at)+" WIB":"Belum ada tanggal profil",inline:true},{name:"Kontribusi terbaru",value:(p.contributions||[]).slice(-5).reverse().map(c=>"• "+c.detail).join("\n")||"Belum ada kontribusi.",inline:false}).setFooter({text:"Kontribusi dicatat sendiri; bukan verifikasi kompetensi."})],flags:MessageFlags.Ephemeral});
  }
}

async function handleInteraction(interaction, client) {
  try {
    if (interaction.isAutocomplete()) return await autocomplete(interaction);
    if (interaction.isChatInputCommand()) return await commandHandler(interaction, client);
    if (interaction.isButton()) return await buttonHandler(interaction, client);
    if (interaction.isStringSelectMenu()) return await selectHandler(interaction);
  } catch (error) {
    if (error && (error.code === 10062 || error.code === 40060)) {
      console.warn("Interaksi Discord sudah kedaluwarsa atau sudah di-ack; tidak mengirim balasan kedua.");
      return;
    }
    console.error("Interaction handler:", error);
    const message = "⚠️ " + String(error.message || "Permintaan gagal.").slice(0, 900);
    const age = Date.now() - Number(interaction.createdTimestamp || Date.now());
    if (!interaction.deferred && !interaction.replied && age > 2500) {
      console.warn("Tidak mengirim error reply karena batas waktu acknowledgement hampir/lewat.");
      return;
    }
    try {
      if (interaction.deferred || interaction.replied) return await interaction.followUp({ content: message, flags: MessageFlags.Ephemeral });
      return await interaction.reply({ content: message, flags: MessageFlags.Ephemeral });
    } catch (responseError) {
      if (responseError && (responseError.code === 10062 || responseError.code === 40060)) return;
      console.error("Gagal mengirim balasan error interaction:", responseError.message || responseError);
    }
  }
}

module.exports = { handleInteraction: handleInteraction };
