"use strict";

const { config } = require("../config");
const { classifyTrain, groupTrains, isAutoDriver } = require("./train-classifier");

let cachedSnapshot = null;
let cachedAt = 0;
let inFlightSnapshot = null;

function sleep(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

function describeFetchError(error, timeoutMs) {
  if (error && (error.name === "TimeoutError" || error.name === "AbortError")) {
    return "Firebase Locotrack melewati batas waktu " + timeoutMs + " ms.";
  }
  const message = String(error && error.message || error || "Kesalahan jaringan tidak diketahui");
  if (/fetch failed|ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|EHOSTUNREACH|ETIMEDOUT/i.test(message)) {
    return "Koneksi ke Firebase gagal: " + message.slice(0, 180);
  }
  return message.slice(0, 240);
}

async function fetchRawSnapshot() {
  let lastError = null;
  for (let attempt = 0; attempt <= config.firebaseRetryCount; attempt += 1) {
    try {
      const response = await fetch(config.firebaseUrl, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(config.firebaseTimeoutMs)
      });
      if (!response.ok) {
        const error = new Error("Firebase HTTP " + response.status);
        error.statusCode = response.status;
        if (response.status < 500 && response.status !== 429) throw error;
        lastError = error;
      } else {
        const data = await response.json();
        if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Format snapshot Firebase tidak valid.");
        return data;
      }
    } catch (error) {
      lastError = error;
      if (error && error.statusCode && error.statusCode < 500 && error.statusCode !== 429) throw error;
    }
    if (attempt < config.firebaseRetryCount) {
      const delay = Math.min(4000, 600 * Math.pow(2, attempt)) + Math.floor(Math.random() * 250);
      await sleep(delay);
    }
  }
  const friendly = new Error(describeFetchError(lastError, config.firebaseTimeoutMs));
  if (lastError && lastError.statusCode) friendly.statusCode = lastError.statusCode;
  friendly.cause = lastError;
  throw friendly;
}

function normalizeSnapshot(rawServers, now) {
  const timestampNow = Number(now) || Date.now();
  const servers = [];
  const allTrains = [];
  let players = 0;
  let staleServers = 0;
  const staleServerIds = [];
  const partialServerIds = [];
  const sourceEntries = Object.entries(rawServers || {});
  sourceEntries.forEach(function (entry) {
    const serverId = String(entry[0]);
    const raw = entry[1];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) { partialServerIds.push(serverId); return; }
    const rawTimestamp = Number(raw.t || raw.updatedAt || raw.last_seen_at);
    const timestamp = rawTimestamp > 0 ? (rawTimestamp < 1000000000000 ? rawTimestamp * 1000 : rawTimestamp) : 0;
    if (!timestamp || timestampNow - timestamp > config.heartbeatStaleMs || timestamp - timestampNow > 30000) {
      staleServers += 1;
      staleServerIds.push(serverId);
      return;
    }
    const playerCount = Math.max(0, Number(raw.p ?? raw.player_count) || 0);
    const validTrainMap = raw.tr && typeof raw.tr === "object" && !Array.isArray(raw.tr);
    if (!validTrainMap) partialServerIds.push(serverId);
    const trainMap = validTrainMap ? raw.tr : {};
    const trains = Object.entries(trainMap).map(function (trainEntry) {
      const id = String(trainEntry[0]);
      const value = trainEntry[1] && typeof trainEntry[1] === "object" ? trainEntry[1] : {};
      const rawDriver = value.d ?? value.driver_name ?? value.driver ?? "";
      const driverAuto = isAutoDriver(rawDriver);
      const train = {
        server_id: serverId,
        train_id: id,
        train_name: String(value.n || value.train_name || value.name || "Kereta tanpa nama"),
        color: String(value.c || value.color || ""),
        raw_color: String(value.c || value.color || ""),
        driver_name: driverAuto ? "AUTO / KOSONG" : String(rawDriver),
        driver_is_auto: driverAuto,
        locomotive: String(value.k || value.loco || value.locomotive || value.locomotive_type || "Tidak diketahui"),
        route_label: String(value.l || value.route_label || value.route || "Rute tidak tersedia"),
        location_label: String(value.s || value.location || value.location_label || ""),
        speed_kmh: Math.max(0, Number(value.v ?? value.speed_kmh) || 0),
        raw_type: String(value.category || value.kategori || value.type || value.train_type || value.service_type || value.kind || ""),
        heading: Number.isFinite(Number(value.h)) ? Number(value.h) : null
      };
      const category = classifyTrain(Object.assign({}, value, train));
      train.category = category.label;
      train.category_key = category.key;
      train.is_kajj = category.isKajj;
      train.status = train.speed_kmh > 0 ? "BERJALAN" : "DIAM / BERHENTI";
      return train;
    });
    servers.push({ server_id: serverId, player_count: playerCount, train_count: trains.length, last_seen_at: new Date(timestamp).toISOString(), trains: trains });
    allTrains.push.apply(allTrains, trains);
    players += playerCount;
  });
  servers.sort(function (a, b) { return a.server_id.localeCompare(b.server_id); });
  const categories = groupTrains(allTrains);
  return {
    updated_at: new Date(timestampNow).toISOString(),
    servers: servers,
    trains: allTrains,
    players: players,
    server_count: servers.length,
    train_count: allTrains.length,
    top_speed: allTrains.reduce(function (maximum, train) { return Math.max(maximum, train.speed_kmh); }, 0),
    categories: categories,
    stale_server_count: staleServers,
    source_server_count: sourceEntries.length,
    source_server_ids: sourceEntries.map(function (entry) { return String(entry[0]); }),
    stale_server_ids: staleServerIds,
    partial_server_ids: partialServerIds
  };
}

async function getLocotrackSnapshot(options) {
  const opts = options || {};
  const now = Date.now();
  if (!opts.force && cachedSnapshot && now - cachedAt <= config.firebaseCacheMs) return cachedSnapshot;
  if (inFlightSnapshot) {
    try { return await inFlightSnapshot; }
    catch (error) {
      if (opts.allowStale && cachedSnapshot) return Object.assign({}, cachedSnapshot, { stale_data: true, stale_age_ms: Date.now() - cachedAt, stale_reason: error.message });
      throw error;
    }
  }
  inFlightSnapshot = (async function () {
    const raw = await fetchRawSnapshot();
    const normalized = normalizeSnapshot(raw);
    cachedSnapshot = normalized;
    cachedAt = Date.now();
    return normalized;
  })();
  try {
    return await inFlightSnapshot;
  } catch (error) {
    if (opts.allowStale && cachedSnapshot) return Object.assign({}, cachedSnapshot, { stale_data: true, stale_age_ms: Date.now() - cachedAt, stale_reason: error.message });
    throw error;
  } finally {
    inFlightSnapshot = null;
  }
}

function getCachedLocotrackSnapshot(maxAgeMs) {
  if (!cachedSnapshot) return null;
  const age = Date.now() - cachedAt;
  if (age > Math.max(0, Number(maxAgeMs) || 0)) return null;
  return Object.assign({}, cachedSnapshot, { stale_data: age > config.firebaseCacheMs, stale_age_ms: age });
}

module.exports = {
  fetchRawSnapshot: fetchRawSnapshot,
  normalizeSnapshot: normalizeSnapshot,
  getLocotrackSnapshot: getLocotrackSnapshot,
  getCachedLocotrackSnapshot: getCachedLocotrackSnapshot
};
