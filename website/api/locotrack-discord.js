"use strict";

const crypto = require("crypto");
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_3IP7LKEfRRKePWCMyyLY8w_BK9iWldR";
const DISCORD_STATE_KEY = "locotrack_discord_status_message";
let lastDiscordUpdateAt = 0;

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(payload));
}

function parseBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body || "{}"); } catch (_) { return {}; }
  }
  return {};
}

function bearer(req) {
  const match = String(req.headers.authorization || "").match(/^Bearer\s+(.+)$/i);
  return match ? match[1] : "";
}

function readDirectorSession(req) {
  const secret = String(process.env.ADMIN_SESSION_SECRET || "");
  if (secret.length < 32) throw Object.assign(new Error("ADMIN_SESSION_SECRET belum dikonfigurasi."), { statusCode: 503 });
  const token = bearer(req);
  if (!token) throw Object.assign(new Error("Sesi Direktur tidak ditemukan. Login ulang."), { statusCode: 401 });
  const parts = token.split(".");
  if (parts.length !== 2) throw Object.assign(new Error("Format sesi Direktur tidak valid."), { statusCode: 401 });
  const expected = crypto.createHmac("sha256", secret).update(parts[0]).digest();
  const received = Buffer.from(parts[1], "base64url");
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) {
    throw Object.assign(new Error("Sesi Direktur tidak valid."), { statusCode: 401 });
  }
  let session;
  try { session = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")); }
  catch (_) { throw Object.assign(new Error("Sesi Direktur tidak dapat dibaca."), { statusCode: 401 }); }
  if (!session.exp || session.exp < Math.floor(Date.now() / 1000)) {
    throw Object.assign(new Error("Sesi Direktur sudah kedaluwarsa."), { statusCode: 401 });
  }
  if (session.role !== "zero") throw Object.assign(new Error("Fitur ini hanya dapat dikelola oleh Direktur."), { statusCode: 403 });
  return session;
}

function supabaseConfig() {
  const url = String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const secret = String(process.env.SUPABASE_SECRET_KEY || "");
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) || !secret.startsWith("sb_secret_")) {
    throw Object.assign(new Error("Konfigurasi Supabase backend belum lengkap."), { statusCode: 503 });
  }
  return { url, secret };
}

function webhookUrl() {
  const value = String(process.env.DISCORD_WEBHOOK_URL || "").trim();
  let parsed;
  try { parsed = new URL(value); } catch (_) { parsed = null; }
  if (!parsed || parsed.protocol !== "https:" || !["discord.com", "discordapp.com"].includes(parsed.hostname) || !/^\/api\/webhooks\/\d+\/[^/]+/.test(parsed.pathname)) {
    throw Object.assign(new Error("DISCORD_WEBHOOK_URL belum diisi dengan URL webhook Discord yang valid."), { statusCode: 503 });
  }
  parsed.search = "";
  return parsed;
}

async function supabaseRequest(path, method, body, prefer) {
  const config = supabaseConfig();
  const headers = { apikey: config.secret, Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;
  const response = await fetch(config.url + "/rest/v1/" + path, {
    method: method || "GET",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(8000)
  });
  const raw = await response.text();
  let parsed = null;
  try { parsed = raw ? JSON.parse(raw) : null; } catch (_) { parsed = raw; }
  if (!response.ok) {
    const detail = parsed && typeof parsed === "object" ? (parsed.message || parsed.details || parsed.hint || parsed.code) : parsed;
    throw Object.assign(new Error("Supabase penyimpanan status Discord gagal (HTTP " + response.status + "): " + (detail || "permintaan ditolak")), { statusCode: 502 });
  }
  return parsed;
}

async function verifyLocotrackAccess(accessToken) {
  if (!accessToken || accessToken.length > 5000) {
    throw Object.assign(new Error("Sesi Locotrack tidak ditemukan. Silakan login kembali."), { statusCode: 401 });
  }
  const config = supabaseConfig();
  const authResponse = await fetch(config.url + "/auth/v1/user", {
    method: "GET",
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + accessToken, Accept: "application/json" },
    signal: AbortSignal.timeout(8000)
  });
  const authUser = await authResponse.json().catch(() => null);
  if (!authResponse.ok || !authUser || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(authUser.id || ""))) {
    throw Object.assign(new Error("Sesi Supabase Locotrack tidak valid atau sudah kedaluwarsa. Silakan login kembali."), { statusCode: 401 });
  }
  const accessUrl = config.url + "/rest/v1/rodabaja_access?select=user_id&user_id=eq." + encodeURIComponent(authUser.id) + "&is_active=eq.true&limit=1";
  const accessResponse = await fetch(accessUrl, {
    method: "GET",
    headers: { apikey: config.secret, Accept: "application/json" },
    signal: AbortSignal.timeout(8000)
  });
  const accessRows = await accessResponse.json().catch(() => null);
  if (!accessResponse.ok) throw Object.assign(new Error("Gagal memeriksa daftar akses Locotrack di Supabase."), { statusCode: 502 });
  if (!Array.isArray(accessRows) || !accessRows.length) {
    throw Object.assign(new Error("Akun ini tidak memiliki izin aktif untuk memperbarui pesan status Locotrack."), { statusCode: 403 });
  }
  return { id: authUser.id, email: String(authUser.email || "") };
}

function safeText(value, maxLength) {
  return String(value == null || value === "" ? "-" : value)
    .replace(/[\r\n\t]+/g, " ")
    .replace(/@/g, "＠")
    .trim()
    .slice(0, maxLength || 180) || "-";
}

function normalizeSnapshot(input) {
  const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const sourceServers = Array.isArray(source.servers) ? source.servers : [];
  const serverMap = new Map();
  sourceServers.forEach(function (server) {
    const row = server && typeof server === "object" ? server : {};
    const id = safeText(row.server_id || "", 80);
    if (id !== "-") serverMap.set(id, {
      server_id: id,
      player_count: Math.max(0, Number(row.player_count) || 0),
      train_count: Math.max(0, Number(row.train_count) || 0),
      last_seen_at: row.last_seen_at ? new Date(row.last_seen_at).toISOString() : ""
    });
  });

  const trainsInput = Array.isArray(source.trains) ? source.trains : [];
  const trains = trainsInput.slice(0, 250).map(function (train, index) {
    const row = train && typeof train === "object" ? train : {};
    const speed = Math.max(0, Number(row.speed_kmh) || 0);
    return {
      server_id: safeText(row.server_id || "", 80),
      train_id: safeText(row.train_id || index + 1, 32),
      train_name: safeText(row.train_name || "Kereta tanpa nama", 100),
      driver_name: safeText(row.driver_name || "Tidak diketahui", 100),
      locomotive: safeText(row.locomotive || row.locomotive_type || "", 120),
      route_label: safeText(row.route_label || "Rute tidak tersedia", 140),
      location_label: safeText(row.location_label || row.location || "", 100),
      heading: Number.isFinite(Number(row.heading)) ? Number(row.heading) : null,
      speed_kmh: speed,
      status: speed > 0 ? "BERJALAN" : "DIAM / BERHENTI"
    };
  }).filter(function (train) { return train.speed_kmh > 0; });

  const grouped = new Map();
  trains.forEach(function (train) {
    if (!grouped.has(train.server_id)) grouped.set(train.server_id, []);
    grouped.get(train.server_id).push(train);
    if (!serverMap.has(train.server_id) && train.server_id !== "-") {
      serverMap.set(train.server_id, { server_id: train.server_id, player_count: 0, train_count: 0, last_seen_at: "" });
    }
  });
  const servers = Array.from(serverMap.values()).map(function (server) {
    const groupedTrains = grouped.get(server.server_id) || [];
    return Object.assign({}, server, { train_count: groupedTrains.length });
  }).filter(function (server) { return server.train_count > 0; })
    .sort(function (a, b) { return b.train_count - a.train_count || a.server_id.localeCompare(b.server_id); });

  const players = servers.reduce(function (sum, server) { return sum + server.player_count; }, 0);
  const topSpeed = trains.reduce(function (max, train) { return Math.max(max, train.speed_kmh); }, 0);
  const updatedDate = source.updated_at ? new Date(source.updated_at) : new Date();
  return {
    servers,
    server_count: servers.length,
    players,
    trains,
    train_count: trains.length,
    top_speed: Math.max(0, Number(source.top_speed) || topSpeed),
    updated_at: Number.isNaN(updatedDate.getTime()) ? new Date().toISOString() : updatedDate.toISOString()
  };
}

function buildStatusEmbed(snapshot, isTest) {
  const data = normalizeSnapshot(snapshot);
  const active = data.server_count > 0;
  const lines = [
    "**STATUS:** " + (active ? "🟢 ONLINE · ADA PERGERAKAN" : (isTest ? "🟡 MENUNGGU DATA" : "⚪ TIDAK ADA KERETA BERGERAK")),
    "**Pembaruan terakhir:** " + new Date(data.updated_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", hour12: false }) + " WIB",
    "Server yang dihitung hanya server dengan heartbeat segar dan minimal satu kereta berkecepatan di atas 0 km/jam."
  ];

  const fields = [
    { name: "🖥️ Server bergerak", value: String(data.server_count), inline: true },
    { name: "👥 Total pemain", value: String(data.players), inline: true },
    { name: "🚆 Kereta bergerak", value: String(data.train_count), inline: true },
    { name: "⚡ Kecepatan tertinggi", value: data.top_speed + " km/jam", inline: true }
  ];

  let usedChars = lines.join("\n").length + 220;
  let omittedServers = 0;
  let omittedTrains = 0;
  let fieldIndex = 0;
  data.servers.forEach(function (server) {
    if (fields.length >= 25 || usedChars >= 5700) { omittedServers += 1; omittedTrains += server.train_count; return; }
    const serverTrains = data.trains.filter(function (train) { return train.server_id === server.server_id; });
    const serverLines = [
      "**Pemain:** " + server.player_count + " · **Kereta bergerak:** " + serverTrains.length,
      "**Heartbeat:** " + (server.last_seen_at ? new Date(server.last_seen_at).toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour12: false }) + " WIB" : "Tidak tersedia")
    ];
    let shown = 0;
    for (const train of serverTrains) {
      const trainLines = [
        "**" + train.train_name + "** (`" + train.train_id + "`) · **" + train.speed_kmh + " km/jam**",
        "Driver: " + train.driver_name,
        "Rute: " + train.route_label + (train.location_label !== "-" ? " · Lokasi: " + train.location_label : ""),
        train.locomotive !== "-" ? "Lokomotif: " + train.locomotive : ""
      ].filter(Boolean).join("\n");
      const candidate = serverLines.concat([trainLines]).join("\n\n");
      if (candidate.length > 1000 || usedChars + candidate.length > 5700) {
        omittedTrains += serverTrains.length - shown;
        break;
      }
      serverLines.push(trainLines);
      shown += 1;
    }
    const value = serverLines.join("\n\n").slice(0, 1024);
    fields.push({
      name: "🚦 SERVER " + (++fieldIndex) + " · " + server.server_id.slice(0, 8),
      value: value || "Tidak ada detail kereta.",
      inline: false
    });
    usedChars += value.length + server.server_id.length + 30;
  });
  if (omittedServers || omittedTrains) {
    const note = "Detail dibatasi oleh limit embed Discord. Server tidak ditampilkan: " + omittedServers + "; kereta tidak ditampilkan: " + omittedTrains + ".";
    if (fields.length < 25 && usedChars + note.length < 5900) fields.push({ name: "Catatan", value: note, inline: false });
  }

  return {
    title: "🚆 LOCOTRACK LIVE · RODABAJA",
    description: lines.join("\n\n").slice(0, 900),
    color: active ? 0x39c99a : (isTest ? 0x5797ef : 0xe5a33d),
    fields,
    footer: { text: "Depo Kereta · Satu pesan status diperbarui otomatis · Hanya kereta bergerak · Tanpa koordinat" },
    timestamp: data.updated_at
  };
}

async function loadStoredDiscordState() {
  const rows = await supabaseRequest(
    "app_settings?select=value&key=eq." + encodeURIComponent(DISCORD_STATE_KEY) + "&limit=1",
    "GET"
  );
  const value = Array.isArray(rows) && rows[0] ? rows[0].value : null;
  if (typeof value === "string") return { message_id: value, updated_at: "" };
  if (!value || typeof value !== "object" || Array.isArray(value)) return { message_id: "", updated_at: "" };
  return { message_id: String(value.message_id || ""), updated_at: String(value.updated_at || "") };
}

async function saveStoredDiscordState(messageId, updatedAt) {
  await supabaseRequest(
    "app_settings?on_conflict=key",
    "POST",
    { key: DISCORD_STATE_KEY, value: { message_id: String(messageId), updated_at: String(updatedAt) }, updated_at: new Date().toISOString() },
    "resolution=merge-duplicates,return=minimal"
  );
}

async function discordRequest(url, method, body) {
  const response = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000)
  });
  const responseBody = await response.json().catch(() => null);
  if (!response.ok) {
    const retrySeconds = Number(response.headers.get("Retry-After")) || Number(responseBody && responseBody.retry_after) || 0;
    const status = response.status === 429 ? 429 : (response.status === 404 ? 404 : 502);
    const detail = responseBody && responseBody.message ? " " + responseBody.message : "";
    throw Object.assign(new Error(response.status === 401 || response.status === 404
      ? "Webhook atau pesan status Discord tidak ditemukan. Periksa DISCORD_WEBHOOK_URL."
      : "Discord menolak pembaruan pesan (HTTP " + response.status + ")." + detail), {
      statusCode: status,
      retryAfterMs: retrySeconds > 0 ? Math.ceil(retrySeconds * 1000) : undefined
    });
  }
  return responseBody || {};
}

async function upsertSingleStatusMessage(embed, bypassInterval) {
  const now = Date.now();
  const minInterval = Math.max(1000, Math.min(60000, Number(process.env.DISCORD_MIN_EDIT_INTERVAL_MS) || 5000));
  const stored = await loadStoredDiscordState();
  const persistedLastUpdate = stored.updated_at ? new Date(stored.updated_at).getTime() : 0;
  const previousUpdate = Math.max(lastDiscordUpdateAt, Number.isFinite(persistedLastUpdate) ? persistedLastUpdate : 0);
  if (!bypassInterval && previousUpdate > 0 && now - previousUpdate < minInterval) {
    throw Object.assign(new Error("Pesan Discord sedang menunggu jeda edit minimum."), {
      statusCode: 429,
      retryAfterMs: minInterval - (now - previousUpdate)
    });
  }

  const hook = webhookUrl();
  const payload = { embeds: [embed], allowed_mentions: { parse: [] } };
  let messageId = stored.message_id;
  let createdNewMessage = false;
  if (messageId) {
    const editUrl = new URL(hook.toString());
    editUrl.pathname = editUrl.pathname.replace(/\/$/, "") + "/messages/" + encodeURIComponent(messageId);
    try {
      await discordRequest(editUrl.toString(), "PATCH", payload);
    } catch (error) {
      if (error.statusCode !== 404) throw error;
      messageId = "";
    }
  }
  if (!messageId) {
    const createUrl = new URL(hook.toString());
    createUrl.searchParams.set("wait", "true");
    const created = await discordRequest(createUrl.toString(), "POST", Object.assign({ username: "Depo Kereta · Locotrack" }, payload));
    messageId = String(created.id || "");
    if (!messageId) throw Object.assign(new Error("Discord tidak mengembalikan ID pesan status."), { statusCode: 502 });
    createdNewMessage = true;
  }
  await saveStoredDiscordState(messageId, new Date().toISOString());
  lastDiscordUpdateAt = Date.now();
  return { message_id: messageId, edited: Boolean(stored.message_id && stored.message_id === messageId), min_interval_ms: minInterval };
}

function defaultTestSnapshot() {
  return {
    server_count: 1,
    players: 2,
    top_speed: 92,
    servers: [{ server_id: "TEST-SERVER-01", player_count: 2, train_count: 2, last_seen_at: new Date().toISOString() }],
    trains: [
      { server_id: "TEST-SERVER-01", train_id: "105", train_name: "RO105 Manggaljaya", driver_name: "Contoh Driver", locomotive: "CC206", route_label: "Malajang - Kertasari", location_label: "Mergangsan", speed_kmh: 92 },
      { server_id: "TEST-SERVER-01", train_id: "445", train_name: "RO445 Commuter Line Pawarakan", driver_name: "Contoh Driver 2", locomotive: "CC203", route_label: "Pawarakan - Kertasari", location_label: "Pawarakan", speed_kmh: 48 }
    ],
    updated_at: new Date().toISOString()
  };
}

module.exports = async function handler(req, res) {
  try {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return send(res, 405, { ok: false, error: "Gunakan POST." });
    }
    const body = parseBody(req);
    if (body.action === "test") {
      readDirectorSession(req);
      const result = await upsertSingleStatusMessage(buildStatusEmbed(defaultTestSnapshot(), true), true);
      return send(res, 200, {
        ok: true,
        message_id: result.message_id,
        edited_existing: result.edited,
        message: result.edited ? "Pesan status Locotrack yang sama berhasil diperbarui." : "Pesan status utama berhasil dibuat. Pembaruan Firebase berikutnya akan mengedit pesan ini."
      });
    }
    if (body.action !== "sync") return send(res, 400, { ok: false, error: "Action tidak dikenal. Gunakan sync atau test." });
    await verifyLocotrackAccess(bearer(req));
    const snapshot = normalizeSnapshot(body.snapshot);
    const result = await upsertSingleStatusMessage(buildStatusEmbed(snapshot, false), false);
    return send(res, 200, { ok: true, message_id: result.message_id, edited_existing: result.edited, min_interval_ms: result.min_interval_ms });
  } catch (error) {
    const status = Number(error && error.statusCode) || (error && error.name === "TimeoutError" ? 504 : 502);
    const payload = {
      ok: false,
      error: error && error.name === "TimeoutError" ? "Pembaruan pesan Discord atau verifikasi Supabase melewati batas waktu." : (error.message || "Gagal memperbarui pesan status Discord Locotrack.")
    };
    if (error && error.retryAfterMs) payload.retry_after_ms = error.retryAfterMs;
    console.error("Locotrack Discord single-message:", payload.error);
    return send(res, status, payload);
  }
};

module.exports.normalizeSnapshot = normalizeSnapshot;
module.exports.buildStatusEmbed = buildStatusEmbed;
