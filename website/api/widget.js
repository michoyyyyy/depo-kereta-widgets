"use strict";

const SUPABASE_TIMEOUT_MS = 6000;
const PAGE_SIZE = 500;
const MAX_SCHEDULE_ROWS = 10000;
const CACHE_TTL_MS = 15000;
const MAX_WIDGET_TIMELINE_ENTRIES = 32;
const WIDGET_TIMELINE_HORIZON_MS = 24 * 60 * 60 * 1000;
const WIDGET_TRANSITION_GRACE_MS = 300;
const cache = new Map();

function send(res, status, payload, cacheSeconds) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", cacheSeconds ? "public, max-age=" + cacheSeconds + ", s-maxage=" + cacheSeconds + ", stale-while-revalidate=30" : "no-store");
  res.end(JSON.stringify(payload));
}

function getQuery(req) {
  const url = new URL(req.url || "/", "https://widget.local");
  return url.searchParams;
}

function getSupabaseConfig() {
  const url = String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || "");
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) || !key.startsWith("sb_secret_")) {
    const error = new Error("Konfigurasi database widget belum tersedia.");
    error.statusCode = 503;
    throw error;
  }
  return { url, key };
}

function cached(key) {
  const item = cache.get(key);
  if (!item || item.expiresAt <= Date.now()) return null;
  return item.value;
}

function storeCache(key, value) {
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  if (cache.size > 100) {
    for (const [cacheKey, item] of cache.entries()) {
      if (item.expiresAt <= Date.now()) cache.delete(cacheKey);
    }
  }
  return value;
}

async function supabaseGet(path, range) {
  const config = getSupabaseConfig();
  const headers = { apikey: config.key, Accept: "application/json" };
  if (range) headers.Range = range;
  const response = await fetch(config.url + "/rest/v1/" + path, {
    method: "GET",
    headers,
    signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS)
  });
  const raw = await response.text();
  let payload = null;
  try { payload = raw ? JSON.parse(raw) : null; } catch (_) { payload = null; }
  if (!response.ok) {
    const message = payload && typeof payload === "object" ? payload.message || payload.details || payload.code : "";
    const error = new Error("Database widget gagal dibaca (HTTP " + response.status + "). " + (message || ""));
    error.statusCode = response.status >= 500 || response.status === 429 ? 503 : 502;
    throw error;
  }
  return Array.isArray(payload) ? payload : [];
}

async function getStations() {
  const key = "stations";
  const hit = cached(key);
  if (hit) return hit;
  const rows = await supabaseGet("stations?select=id,code,name,short_name,daop,metadata,sort_order,is_active&is_active=eq.true&order=sort_order.asc&limit=300");
  const stations = rows.map(row => ({
    id: String(row.id || ""),
    code: String(row.code || ""),
    name: String(row.name || row.short_name || row.id || ""),
    shortName: String(row.short_name || row.name || row.id || ""),
    daop: String(row.daop || ""),
    direction: {
      east: String(row.metadata && row.metadata.eastShort || "Arah Timur"),
      west: String(row.metadata && row.metadata.westShort || "Arah Barat")
    }
  })).filter(row => /^[a-z][a-z0-9]{1,40}$/.test(row.id));
  return storeCache(key, stations);
}

async function getSchedules(stationId) {
  const key = "schedules:" + stationId;
  const hit = cached(key);
  if (hit) return hit;
  const path = "train_schedules?select=sort_order,is_active,schedule_data,updated_at&station_id=eq." + encodeURIComponent(stationId) + "&is_active=eq.true&order=sort_order.asc";
  const rows = [];
  for (let offset = 0; offset < MAX_SCHEDULE_ROWS; offset += PAGE_SIZE) {
    const page = await supabaseGet(path, offset + "-" + (offset + PAGE_SIZE - 1));
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  const schedules = rows
    .filter(row => row && row.is_active !== false && row.schedule_data && typeof row.schedule_data === "object")
    .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0))
    .map(row => row.schedule_data);
  return storeCache(key, schedules);
}

function parseTime(value) {
  const text = String(value == null ? "" : value).trim();
  if (!text || text.toLowerCase() === "ls" || text === "-") return null;
  const match = text.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = Number(match[3] || 0);
  if (hour > 23 || minute > 59 || second > 59) return null;
  return hour * 3600 + minute * 60 + second;
}

function getWibClock(date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
  }).formatToParts(date);
  const values = {};
  parts.forEach(part => { values[part.type] = Number(part.value); });
  return values.hour * 3600 + values.minute * 60 + values.second;
}

function getOperation(train) {
  const arrivalText = String(train.datang == null ? "-" : train.datang).trim();
  const departureText = String(train.berangkat == null ? "-" : train.berangkat).trim();
  const arrival = parseTime(arrivalText);
  const departure = parseTime(departureText);
  if (arrivalText.toLowerCase() === "ls" || departureText.toLowerCase() === "ls") return "THROUGH";
  if (arrival !== null && departure !== null) return "STOP";
  if (arrival === null && departure !== null) return "DEPARTURE";
  if (arrival !== null && departure === null) return "TERMINAL";
  return "UNKNOWN";
}

function chooseNextEvent(schedules, nowDate, eventFilter) {
  const filter = ["next", "arrival", "departure"].includes(String(eventFilter || "next")) ? String(eventFilter || "next") : "next";
  const now = nowDate || new Date();
  const nowSeconds = getWibClock(now);
  let dwelling = null;
  for (const train of schedules || []) {
    if (!train || train.active === false) continue;
    const type = getOperation(train);
    const arrival = parseTime(train.datang);
    const departure = parseTime(train.berangkat);

    if ((filter === "next" || filter === "departure") && type === "STOP" && arrival !== null && departure !== null) {
      for (let dayOffset = -1; dayOffset <= 1; dayOffset += 1) {
        const arrivalAt = dayOffset * 86400 + arrival;
        let departureAt = dayOffset * 86400 + departure;
        if (departure < arrival) departureAt += 86400;
        if (arrivalAt <= nowSeconds && nowSeconds < departureAt) {
          if (!dwelling || departureAt < dwelling.targetSeconds) {
            dwelling = { train, stage: "DEPARTURE", targetSeconds: departureAt, targetTime: train.berangkat };
          }
        }
      }
    }
  }
  // A train currently dwelling at the station contributes its departure as
  // one candidate; it must not hide another train scheduled to move earlier.
  const candidates = dwelling ? [dwelling] : [];

  function add(train, seconds, stage, time) {
    if (seconds > nowSeconds) candidates.push({ train, targetSeconds: seconds, stage, targetTime: time });
  }

  for (const train of schedules || []) {
    if (!train || train.active === false) continue;
    const type = getOperation(train);
    const arrival = parseTime(train.datang);
    const departure = parseTime(train.berangkat);
    for (let dayOffset = -1; dayOffset <= 1; dayOffset += 1) {
      const dayBase = dayOffset * 86400;
      if ((filter === "next" || filter === "arrival") && type === "STOP" && arrival !== null) add(train, dayBase + arrival, "ARRIVAL", train.datang);
      else if ((filter === "next" || filter === "departure") && (type === "DEPARTURE" || type === "STOP") && departure !== null) add(train, dayBase + departure, "DEPARTURE", train.berangkat);
      else if ((filter === "next" || filter === "arrival") && type === "TERMINAL" && arrival !== null) add(train, dayBase + arrival, "ARRIVAL", train.datang);
      else if (filter === "next" && type === "THROUGH") {
        const time = departure !== null ? departure : arrival;
        const label = departure !== null ? train.berangkat : train.datang;
        if (time !== null) add(train, dayBase + time, "THROUGH", label);
      }
    }
  }
  candidates.sort((a, b) => a.targetSeconds - b.targetSeconds);
  if (!candidates.length) return null;
  return finishEvent(candidates[0], now, nowSeconds);
}

function finishEvent(event, now, nowSeconds) {
  const secondsRemaining = Math.max(0, Math.round(event.targetSeconds - nowSeconds));
  const operationLabel = event.stage === "ARRIVAL" ? "KEDATANGAN" : event.stage === "DEPARTURE" ? "KEBERANGKATAN" : "MELINTAS";
  return {
    train: {
      no: String(event.train.no || "-"),
      name: String(event.train.nama || "Tanpa Nama"),
      relation: String(event.train.relasi || "-"),
      arrival: String(event.train.datang || "-"),
      departure: String(event.train.berangkat || "-"),
      status: String(event.train.status || "REGULER")
    },
    event: {
      type: event.stage.toLowerCase(),
      label: operationLabel,
      time: String(event.targetTime || "-"),
      secondsRemaining,
      // Align to the exact WIB second; Date may carry milliseconds from the API request.
      targetAt: new Date(now.getTime() - now.getMilliseconds() + Math.max(0, event.targetSeconds - nowSeconds) * 1000).toISOString()
    }
  };
}

/**
 * Pre-compute future widget states while the schedule is available on the server.
 * Native widgets can then switch from arrival -> departure -> the next train
 * without needing to wake the app or make a network request at every boundary.
 */
function buildTimeline(schedules, now, eventFilter) {
  const start = now instanceof Date ? now : new Date(now || Date.now());
  const horizon = start.getTime() + WIDGET_TIMELINE_HORIZON_MS;
  const entries = [];
  let cursor = new Date(start.getTime());

  for (let index = 0; index < MAX_WIDGET_TIMELINE_ENTRIES; index += 1) {
    const selected = chooseNextEvent(schedules, cursor, eventFilter);
    if (!selected || !selected.event) {
      // Clear an expired final train instead of leaving a negative countdown visible.
      if (entries.length) {
        entries.push({ displayAt: cursor.toISOString(), available: false, train: null, event: null });
      }
      break;
    }

    const targetAt = Date.parse(selected.event.targetAt);
    if (!Number.isFinite(targetAt) || targetAt <= cursor.getTime()) break;
    if (targetAt > horizon) {
      if (entries.length) entries.push({ displayAt: cursor.toISOString(), available: false, train: null, event: null });
      break;
    }

    entries.push({
      displayAt: (index === 0 ? start : cursor).toISOString(),
      available: true,
      train: selected.train,
      event: selected.event
    });

    const nextCursor = new Date(targetAt + WIDGET_TRANSITION_GRACE_MS);
    if (nextCursor.getTime() <= cursor.getTime()) break;
    cursor = nextCursor;
  }

  return entries;
}

function getDirection(station, train) {
  const parts = String(train.relasi || "").toUpperCase().split(/[-–—]/).map(value => value.trim()).filter(Boolean);
  const destination = parts.length > 1 ? parts[parts.length - 1] : "";
  if (!destination) return "Arah perjalanan";
  const metadata = station && station.direction ? station.direction : {};
  const matches = (label, code) => {
    if (!label || !code) return false;
    return new RegExp("(^|[^A-Z0-9])" + code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "([^A-Z0-9]|$)", "i").test(label);
  };
  const fullStation = station && station._metadata || {};
  if (matches(String(fullStation.eastLabel || ""), destination)) return String(metadata.east || "Arah Timur");
  if (matches(String(fullStation.westLabel || ""), destination)) return String(metadata.west || "Arah Barat");
  return "Tujuan " + destination;
}

async function getPayload(stationId, eventFilter) {
  const stations = await getStations();
  const station = stations.find(item => item.id === stationId);
  if (!station) {
    const error = new Error("Stasiun tidak ditemukan atau tidak aktif.");
    error.statusCode = 404;
    throw error;
  }
  const schedules = await getSchedules(stationId);
  const now = new Date();
  const timelineEvents = buildTimeline(schedules, now, eventFilter);
  const event = timelineEvents[0];
  if (!event) return { ok: true, available: false, station, train: null, event: null, timeline: [], updatedAt: now.toISOString() };
  const rawStation = await getStationMetadata(stationId);
  const directionFor = train => getDirection({ direction: station.direction, _metadata: rawStation && rawStation.metadata }, train);
  const timeline = timelineEvents.map(item => ({
    displayAt: item.displayAt,
    available: item.available !== false,
    station,
    train: item.train,
    event: item.event,
    direction: item.train ? directionFor(item.train) : ""
  }));
  return {
    ok: true,
    ...timeline[0],
    timeline,
    updatedAt: now.toISOString()
  };
}

async function getStationMetadata(stationId) {
  const key = "station-meta:" + stationId;
  const hit = cached(key);
  if (hit) return hit;
  const rows = await supabaseGet("stations?select=id,metadata&id=eq." + encodeURIComponent(stationId) + "&limit=1");
  return storeCache(key, rows[0] || null);
}

module.exports = async function widgetHandler(req, res) {
  if (req.method === "OPTIONS") return send(res, 204, {}, 0);
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET, OPTIONS");
    return send(res, 405, { ok: false, error: "Gunakan GET." }, 0);
  }
  try {
    const query = getQuery(req);
    const mode = String(query.get("mode") || "next").toLowerCase();
    if (mode === "stations") {
      const stations = await getStations();
      return send(res, 200, { ok: true, stations, updatedAt: new Date().toISOString() }, 30);
    }
    const stationId = String(query.get("station") || "").trim().toLowerCase();
    if (!/^[a-z][a-z0-9]{1,40}$/.test(stationId)) {
      return send(res, 400, { ok: false, error: "Parameter station wajib diisi dengan ID stasiun yang valid." }, 0);
    }
    const eventFilter = String(query.get("event") || "next").toLowerCase();
    if (!["next", "arrival", "departure"].includes(eventFilter)) return send(res, 400, { ok: false, error: "Parameter event harus next, arrival, atau departure." }, 0);
    const payload = await getPayload(stationId, eventFilter);
    return send(res, 200, payload, 15);
  } catch (error) {
    return send(res, Number(error.statusCode) || 500, { ok: false, error: error.message || "Widget API gagal memuat jadwal." }, 0);
  }
};

module.exports.__test = {
  parseTime,
  getOperation,
  chooseNextEvent,
  buildTimeline,
  getDirection,
  clearCache: () => cache.clear()
};
