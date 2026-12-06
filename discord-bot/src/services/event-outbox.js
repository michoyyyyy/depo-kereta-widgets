"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { config } = require("../config");

const FILE = path.resolve(config.outboxFile);
const MAX_DELIVERIES = config.outboxMaxDeliveries;
const MAX_SEEN = 6000;
const SEEN_TTL_MS = 72 * 60 * 60 * 1000;
let writeQueue = Promise.resolve();
let tempSequence = 0;

function serialize(task) {
  const result = writeQueue.then(task, task);
  writeQueue = result.catch(function () {});
  return result;
}

function emptyState() {
  return { version: 1, deliveries: [], seen_events: {}, target_last_sent: {} };
}

async function readState() {
  try {
    const parsed = JSON.parse(await fs.readFile(FILE, "utf8"));
    if (!parsed || typeof parsed !== "object") return emptyState();
    return {
      version: 1,
      deliveries: Array.isArray(parsed.deliveries) ? parsed.deliveries : [],
      seen_events: parsed.seen_events && typeof parsed.seen_events === "object" ? parsed.seen_events : {},
      target_last_sent: parsed.target_last_sent && typeof parsed.target_last_sent === "object" ? parsed.target_last_sent : {}
    };
  } catch (error) {
    if (error && error.code === "ENOENT") return emptyState();
    throw new Error("File Locotrack outbox tidak dapat dibaca; file asli dipertahankan. " + String(error && error.message || error));
  }
}

async function writeState(state) {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  tempSequence += 1;
  const temporary = FILE + "." + process.pid + "." + tempSequence + ".tmp";
  await fs.writeFile(temporary, JSON.stringify(state, null, 2), { encoding: "utf8", mode: 0o600 });
  await fs.rename(temporary, FILE);
}

function getEventKey(item) {
  if (item && item.event_key) return String(item.event_key);
  const server = String(item && item.server_id || "unknown");
  const train = item && item.train || {};
  const trainId = String(train.train_id || "unknown");
  if (item && ["train_spawned", "train_done", "driver_auto"].includes(item.type)) {
    return item.type + "|" + server + "|" + trainId;
  }
  if (item && ["server_online", "server_offline"].includes(item.type)) return item.type + "|" + server;
  if (item && ["connected", "disconnected"].includes(item.type)) return item.type;
  const message = String(item && (item.description || item.title) || "").toLowerCase().replace(/\s+/g, " ").trim();
  const time = new Date(item && item.created_at || Date.now()).getTime();
  const bucket = Math.floor((Number.isFinite(time) ? time : Date.now()) / (5 * 60 * 1000));
  return String(item && item.type || "event") + "|" + server + "|" + crypto.createHash("sha1").update(message).digest("hex").slice(0, 12) + "|" + bucket;
}

function scopeKey(kind, target, eventKey) {
  return kind + ":" + String(target) + "|" + eventKey;
}

function clearSeenPrefix(state, prefix) {
  for (const key of Object.keys(state.seen_events)) {
    if (key.endsWith("|" + prefix)) delete state.seen_events[key];
  }
}

function applyLifecycleReset(state, item) {
  if (item.type === "train_spawned") {
    clearSeenPrefix(state, "train_done|" + item.server_id + "|" + item.train.train_id);
    clearSeenPrefix(state, "driver_auto|" + item.server_id + "|" + item.train.train_id);
  }
  if (item.type === "train_done") {
    clearSeenPrefix(state, "train_spawned|" + item.server_id + "|" + item.train.train_id);
    clearSeenPrefix(state, "driver_auto|" + item.server_id + "|" + item.train.train_id);
  }
  if (item.type === "server_online") clearSeenPrefix(state, "server_offline|" + item.server_id);
  if (item.type === "server_offline") clearSeenPrefix(state, "server_online|" + item.server_id);
  if (item.type === "connected") clearSeenPrefix(state, "disconnected");
  if (item.type === "disconnected") clearSeenPrefix(state, "connected");
}

function pruneSeen(state, now) {
  const entries = Object.entries(state.seen_events).filter(function (entry) {
    return Number(entry[1]) > now - SEEN_TTL_MS;
  }).sort(function (a, b) { return Number(b[1]) - Number(a[1]); }).slice(0, MAX_SEEN);
  state.seen_events = Object.fromEntries(entries);
}

async function enqueue(kind, target, events) {
  if (!Array.isArray(events) || !events.length) return null;
  if (!kind || target == null) throw new Error("Jenis dan tujuan delivery wajib diisi.");
  return serialize(async function () {
    const state = await readState();
    const now = Date.now();
    for (const item of events) applyLifecycleReset(state, item);
    const accepted = [];
    for (const original of events) {
      const item = Object.assign({}, original, { event_key: getEventKey(original) });
      const seenKey = scopeKey(kind, target, item.event_key);
      const previousAt = Number(state.seen_events[seenKey] || 0);
      if (previousAt && now - previousAt <= SEEN_TTL_MS) continue;
      state.seen_events[seenKey] = now;
      item.event_instance_id = original.event_instance_id || crypto.randomUUID();
      accepted.push(item);
    }
    if (!accepted.length) {
      pruneSeen(state, now);
      await writeState(state);
      return null;
    }

    const existing = state.deliveries.find(function (item) {
      return item.kind === kind && String(item.target) === String(target) && item.status === "pending";
    });
    const cooldownKey = kind + ":" + String(target);
    const lastSent = Number(state.target_last_sent[cooldownKey] || 0);
    const nextAt = kind === "dm" ? Math.max(now, lastSent + config.subscriberDmCooldownMs) : now;
    if (existing) {
      const present = new Set((existing.events || []).map(function (item) { return item.event_instance_id || item.event_key || getEventKey(item); }));
      for (const item of accepted) if (!present.has(item.event_instance_id)) existing.events.push(item);
      existing.next_attempt_at = Math.min(Number(existing.next_attempt_at) || nextAt, nextAt);
      existing.updated_at = new Date(now).toISOString();
    } else {
      if (state.deliveries.length >= MAX_DELIVERIES) {
        const deadIndex = state.deliveries.findIndex(function (delivery) { return delivery.status === "dead_letter"; });
        if (deadIndex >= 0) state.deliveries.splice(deadIndex, 1);
        else throw new Error("Outbox penuh; delivery baru ditahan agar tidak menghapus antrean aktif.");
      }
      state.deliveries.push({
        id: crypto.randomUUID(),
        kind: kind,
        target: String(target),
        events: accepted,
        status: "pending",
        attempts: 0,
        next_attempt_at: nextAt,
        created_at: new Date(now).toISOString(),
        updated_at: new Date(now).toISOString(),
        last_error: ""
      });
    }
    pruneSeen(state, now);
    await writeState(state);
    return accepted.length;
  });
}

async function getDue(now, limit) {
  return serialize(async function () {
    const state = await readState();
    const current = Number(now) || Date.now();
    return state.deliveries
      .filter(function (item) { return item.status === "pending" && Number(item.next_attempt_at || 0) <= current; })
      .sort(function (a, b) { return Number(a.next_attempt_at) - Number(b.next_attempt_at); })
      .slice(0, Math.max(1, Math.min(25, Number(limit) || 5)))
      .map(function (item) { return JSON.parse(JSON.stringify(item)); });
  });
}

async function markDelivered(id, deliveredKeys) {
  return serialize(async function () {
    const state = await readState();
    const item = state.deliveries.find(function (delivery) { return delivery.id === id; });
    if (!item) return false;
    const delivered = new Set(deliveredKeys || []);
    item.events = (item.events || []).filter(function (event) { return !delivered.has(event.event_instance_id || event.event_key || getEventKey(event)); });
    if (!item.events.length) {
      const kind = item.kind;
      const target = String(item.target);
      state.deliveries = state.deliveries.filter(function (delivery) { return delivery.id !== id; });
      state.target_last_sent[kind + ":" + target] = Date.now();
    } else {
      const sentAt = Date.now();
      state.target_last_sent[item.kind + ":" + String(item.target)] = sentAt;
      item.next_attempt_at = item.kind === "dm" ? sentAt + config.subscriberDmCooldownMs : sentAt;
      item.updated_at = new Date(sentAt).toISOString();
    }
    await writeState(state);
    return true;
  });
}

async function markFailed(id, error, retryAfterMs) {
  return serialize(async function () {
    const state = await readState();
    const item = state.deliveries.find(function (delivery) { return delivery.id === id; });
    if (!item) return false;
    item.attempts = Number(item.attempts || 0) + 1;
    item.last_error = String(error && error.message || error || "Delivery gagal").slice(0, 500);
    item.updated_at = new Date().toISOString();
    if (item.attempts >= config.outboxMaxAttempts) {
      item.status = "dead_letter";
      item.next_attempt_at = 0;
      console.error("Outbox masuk dead-letter:", item.kind, item.target, item.last_error);
    } else {
      const backoff = Math.min(config.outboxMaxRetryMs, config.outboxRetryBaseMs * Math.pow(2, item.attempts - 1));
      const retryDelay = Math.max(backoff, Math.max(0, Number(retryAfterMs) || 0));
      item.next_attempt_at = Date.now() + retryDelay + Math.floor(Math.random() * 1000);
    }
    await writeState(state);
    return true;
  });
}

async function reconcileSnapshot(snapshot) {
  return serialize(async function () {
    const state = await readState();
    const activeDrivers = new Map();
    for (const train of snapshot && snapshot.trains || []) {
      activeDrivers.set(String(train.server_id) + "|" + String(train.train_id), Boolean(train.driver_is_auto));
    }
    for (const key of Object.keys(state.seen_events)) {
      const match = key.match(/\|driver_auto\|([^|]+)\|([^|]+)$/);
      if (!match) continue;
      const trainKey = match[1] + "|" + match[2];
      if (activeDrivers.get(trainKey) === false) delete state.seen_events[key];
    }
    pruneSeen(state, Date.now());
    await writeState(state);
  });
}

async function stats() {
  return serialize(async function () {
    const state = await readState();
    const pending = state.deliveries.filter(function (item) { return item.status === "pending"; });
    const dead = state.deliveries.filter(function (item) { return item.status === "dead_letter"; });
    return {
      pending_deliveries: pending.length,
      pending_events: pending.reduce(function (sum, item) { return sum + (item.events || []).length; }, 0),
      dead_letter_deliveries: dead.length,
      oldest_pending_at: pending.length ? pending.reduce(function (oldest, item) { return !oldest || item.created_at < oldest ? item.created_at : oldest; }, "") : null
    };
  });
}

async function retryDeadLetters() {
  return serialize(async function () {
    const state = await readState();
    let count = 0;
    for (const item of state.deliveries) {
      if (item.status === "dead_letter") {
        item.status = "pending";
        item.attempts = 0;
        item.next_attempt_at = Date.now();
        item.last_error = "";
        count += 1;
      }
    }
    await writeState(state);
    return count;
  });
}

module.exports = {
  enqueue: enqueue,
  getEventKey: getEventKey,
  getDue: getDue,
  markDelivered: markDelivered,
  markFailed: markFailed,
  reconcileSnapshot: reconcileSnapshot,
  stats: stats,
  retryDeadLetters: retryDeadLetters
};
