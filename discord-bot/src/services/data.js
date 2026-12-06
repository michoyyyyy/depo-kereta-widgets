"use strict";

const { config } = require("../config");
const cache = new Map();

async function request(path) {
  const response = await fetch(config.supabaseUrl + "/rest/v1/" + path, {
    method: "GET",
    headers: {
      apikey: config.supabasePublishableKey,
      Authorization: "Bearer " + config.supabasePublishableKey,
      Accept: "application/json"
    },
    signal: AbortSignal.timeout(12000)
  });
  const raw = await response.text();
  let body;
  try { body = raw ? JSON.parse(raw) : null; } catch (_) { body = raw; }
  if (!response.ok) {
    const detail = body && typeof body === "object" ? body.message || body.details || body.hint || body.code : body;
    throw new Error("Supabase HTTP " + response.status + ": " + (detail || "permintaan gagal"));
  }
  return body;
}

function cached(key) {
  const item = cache.get(key);
  if (item && Date.now() - item.at < config.cacheMs) return item.value;
  return null;
}

function store(key, value) { cache.set(key, { at: Date.now(), value: value }); return value; }

async function listStations(force) {
  if (!force) {
    const value = cached("stations");
    if (value) return value;
  }
  const rows = await request("stations?select=id,code,name,short_name,sort_order,is_active,last_updated&order=sort_order.asc&limit=2000");
  return store("stations", (Array.isArray(rows) ? rows : []).filter(function (row) { return row.is_active !== false; }));
}

async function getStation(query) {
  const stations = await listStations();
  const value = String(query || "").trim().toLocaleLowerCase("id-ID");
  if (!value) return null;
  return stations.find(function (station) {
    return [station.id, station.code, station.name, station.short_name].some(function (field) {
      return String(field || "").toLocaleLowerCase("id-ID") === value;
    });
  }) || stations.find(function (station) {
    return [station.id, station.code, station.name, station.short_name].some(function (field) {
      return String(field || "").toLocaleLowerCase("id-ID").includes(value);
    });
  }) || null;
}

async function getStationSchedules(stationId, force) {
  const key = "schedules:" + stationId;
  if (!force) {
    const value = cached(key);
    if (value) return value;
  }
  const pageSize = 1000;
  const all = [];
  for (let offset = 0; offset < config.maxScheduleRows; offset += pageSize) {
    const path = "train_schedules?select=station_id,sort_order,is_active,schedule_data&station_id=eq." +
      encodeURIComponent(stationId) + "&order=sort_order.asc&limit=" + pageSize + "&offset=" + offset;
    const rows = await request(path);
    if (!Array.isArray(rows)) break;
    all.push.apply(all, rows);
    if (rows.length < pageSize) break;
  }
  const normalized = all.filter(function (row) { return row.is_active !== false && row.schedule_data && typeof row.schedule_data === "object"; })
    .map(function (row) { return Object.assign({}, row.schedule_data, { active: row.is_active !== false }); });
  return store(key, normalized);
}

async function searchTrains(query, limit) {
  const stations = await listStations();
  const results = [];
  const needle = String(query || "").toLocaleLowerCase("id-ID");
  if (!needle) return results;
  for (const station of stations) {
    const rows = await getStationSchedules(station.id);
    for (const train of rows) {
      const haystack = [train.no, train.nomor, train.relasi, train.nama, train.status].join(" ").toLocaleLowerCase("id-ID");
      if (haystack.includes(needle)) {
        results.push({ station: station, train: train });
        if (results.length >= (limit || 25)) return results;
      }
    }
  }
  return results;
}

async function getOnGoingUpdate() {
  const rows = await request("app_settings?select=value&key=eq.on_going_update&limit=1");
  return Array.isArray(rows) && rows[0] ? rows[0].value : null;
}

async function getLastUpdatedMap() {
  const rows = await request("app_settings?select=value&key=eq.last_updated_map&limit=1");
  return Array.isArray(rows) && rows[0] ? rows[0].value : null;
}

function invalidateStationCache(stationId) {
  cache.delete("schedules:" + stationId);
  cache.delete("stations");
}

module.exports = {
  request: request,
  listStations: listStations,
  getStation: getStation,
  getStationSchedules: getStationSchedules,
  searchTrains: searchTrains,
  getOnGoingUpdate: getOnGoingUpdate,
  getLastUpdatedMap: getLastUpdatedMap,
  invalidateStationCache: invalidateStationCache
};
