"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const { config } = require("../config");

const FILE = path.resolve(config.archiveFile);
let operationQueue = Promise.resolve();
let tempSequence = 0;

function serialize(task) {
  const result = operationQueue.then(task, task);
  operationQueue = result.catch(function () {});
  return result;
}

async function readAll() {
  try {
    const value = JSON.parse(await fs.readFile(FILE, "utf8"));
    return Array.isArray(value) ? value : [];
  } catch (error) {
    if (error && error.code === "ENOENT") return [];
    throw new Error("File Event Archive tidak dapat dibaca; file asli dipertahankan. " + String(error && error.message || error));
  }
}

async function writeAll(events) {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  tempSequence += 1;
  const temporary = FILE + "." + process.pid + "." + tempSequence + ".tmp";
  await fs.writeFile(temporary, JSON.stringify(events, null, 2), { encoding: "utf8", mode: 0o600 });
  await fs.rename(temporary, FILE);
}


function lifecyclePrefix(item) {
  const train = item && item.train || {};
  return String(item && item.server_id || train.server_id || "") + "|" + String(train.train_id || "");
}

function resetRecentLifecycle(recent, item) {
  const prefix = lifecyclePrefix(item);
  if (item && item.type === "train_spawned") {
    recent.delete("train_done|" + prefix);
    recent.delete("driver_auto|" + prefix);
  }
  if (item && item.type === "train_done") {
    recent.delete("train_spawned|" + prefix);
    recent.delete("driver_auto|" + prefix);
  }
}

async function append(events) {
  if (!Array.isArray(events) || !events.length) return 0;
  return serialize(async function () {
    const all = await readAll();
    const now = Date.now();
    const recent = new Map();
    for (const item of all.slice(-1000)) {
      resetRecentLifecycle(recent, item);
      if (!item.event_key) continue;
      const time = new Date(item.created_at || 0).getTime();
      recent.set(item.event_key, Number.isFinite(time) ? time : 0);
    }
    const accepted = [];
    for (const original of events) {
      const item = Object.assign({}, original);
      const time = new Date(item.created_at || now).getTime();
      resetRecentLifecycle(recent, item);
      const previous = item.event_key ? recent.get(item.event_key) : null;
      if (previous && time - previous <= 120000) continue;
      accepted.push(item);
      if (item.event_key) recent.set(item.event_key, Number.isFinite(time) ? time : now);
    }
    if (!accepted.length) return 0;
    all.push.apply(all, accepted);
    await writeAll(all.slice(-config.archiveMaxEvents));
    return accepted.length;
  });
}

async function search(query, days, options) {
  const opts = options || {};
  const all = await readAll();
  const cutoff = days ? Date.now() - Number(days) * 86400000 : 0;
  const needle = String(query || "").toLocaleLowerCase("id-ID");
  const filtered = all.filter(function (item) {
    const time = new Date(item.created_at).getTime();
    return (!cutoff || (Number.isFinite(time) && time >= cutoff)) && (!needle || JSON.stringify(item).toLocaleLowerCase("id-ID").includes(needle));
  }).reverse();
  const offset = Math.max(0, Number(opts.offset) || 0);
  const limit = Math.max(1, Math.min(100, Number(opts.limit) || 25));
  return filtered.slice(offset, offset + limit);
}

async function report(days) {
  const all = await readAll();
  const cutoff = Date.now() - Math.max(1, Number(days) || 1) * 86400000;
  const events = all.filter(function (item) {
    const time = new Date(item.created_at).getTime();
    return Number.isFinite(time) && time >= cutoff;
  });
  const counts = {};
  for (const item of events) counts[item.type] = (counts[item.type] || 0) + 1;
  return { count: events.length, counts: counts, events: events.slice(-25).reverse() };
}

async function reportBetween(startAt, endAt) {
  const start = new Date(startAt).getTime();
  const end = new Date(endAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) throw new Error("Rentang waktu laporan tidak valid.");
  const all = await readAll();
  const events = all.filter(function (item) {
    const time = new Date(item.created_at).getTime();
    return Number.isFinite(time) && time >= start && time < end;
  });
  const counts = {};
  for (const item of events) counts[item.type] = (counts[item.type] || 0) + 1;
  return { count: events.length, counts: counts, events: events.slice(-25).reverse() };
}

async function stats() {
  const all = await readAll();
  return { total_events: all.length, oldest_event_at: all.length ? all[0].created_at || null : null, newest_event_at: all.length ? all[all.length - 1].created_at || null : null, max_events: config.archiveMaxEvents };
}

module.exports = { append: append, search: search, report: report, reportBetween: reportBetween, stats: stats };
