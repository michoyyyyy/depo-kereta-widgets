"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const { config } = require("../config");
const { getLocotrackSnapshot } = require("./locotrack");
const { groupTrains } = require("./train-classifier");
const archive = require("./archive");
const community = require("./community");
const outbox = require("./event-outbox");

let timer = null;
let outboxTimer = null;
let running = false;
let processingOutbox = false;
let stopped = true;
let consecutiveFailures = 0;
let clientRef = null;
let lastSnapshot = null;
let connected = false;
let lastErrorSignature = "";
let lastMentionAt = 0;
let emptySnapshotStreak = 0;
const recentEvents = [];
const pendingTransitions = new Map();
const staleServerPolls = new Map();

function keyOf(train) { return String(train.server_id) + "::" + String(train.train_id); }
function trainMap(snapshot) {
  const result = new Map();
  for (const train of snapshot && snapshot.trains || []) result.set(keyOf(train), train);
  return result;
}

async function readSavedState() {
  try {
    const raw = await fs.readFile(path.resolve(config.stateFile), "utf8");
    const parsed = JSON.parse(raw);
    const savedAt = parsed && parsed.saved_at ? new Date(parsed.saved_at).getTime() : 0;
    if (parsed && parsed.snapshot && Array.isArray(parsed.snapshot.trains) && savedAt > 0 && Date.now() - savedAt <= config.stateMaxAgeMs) return parsed.snapshot;
  } catch (error) {
    if (error && error.code !== "ENOENT") console.warn("State Locotrack tidak dapat dibaca; baseline baru akan dibuat:", error.message);
  }
  return null;
}

async function writeSavedState(snapshot) {
  const destination = path.resolve(config.stateFile);
  await fs.mkdir(path.dirname(destination), { recursive: true });
  const temporary = destination + "." + process.pid + ".tmp";
  await fs.writeFile(temporary, JSON.stringify({ saved_at: new Date().toISOString(), snapshot: snapshot }, null, 2), { encoding: "utf8", mode: 0o600 });
  await fs.rename(temporary, destination);
}

function normalizeIdentityPart(value) {
  return String(value == null ? "" : value).trim().replace(/\s+/g, " ").toLocaleLowerCase("id-ID");
}

function logicalTrainKey(train) {
  const name = normalizeIdentityPart(train && train.train_name);
  const identity = name && name !== "kereta tanpa nama"
    ? name
    : [name, normalizeIdentityPart(train && train.locomotive), normalizeIdentityPart(train && train.route_label)].join("::");
  return normalizeIdentityPart(train && train.server_id) + "::" + identity;
}

function event(type, title, description, train, extra) {
  const result = {
    type: type,
    title: title,
    description: description,
    train: train || null,
    server_id: train ? train.server_id : (extra && extra.server_id) || "",
    is_kajj: Boolean(train && train.is_kajj),
    created_at: new Date().toISOString()
  };
  if (extra && extra.from_driver) result.from_driver = extra.from_driver;
  return result;
}

function matchScore(oldTrain, newTrain) {
  let score = 0;
  if (normalizeIdentityPart(oldTrain.driver_name) === normalizeIdentityPart(newTrain.driver_name)) score += 8;
  if (Boolean(oldTrain.driver_is_auto) === Boolean(newTrain.driver_is_auto)) score += 4;
  if (normalizeIdentityPart(oldTrain.route_label) === normalizeIdentityPart(newTrain.route_label)) score += 2;
  if (normalizeIdentityPart(oldTrain.locomotive) === normalizeIdentityPart(newTrain.locomotive)) score += 1;
  return score;
}

function compareSnapshots(previous, current) {
  if (!previous) return [];
  const events = [];
  const oldServers = new Map((previous.servers || []).map(function (server) { return [String(server.server_id), server]; }));
  const newServers = new Map((current.servers || []).map(function (server) { return [String(server.server_id), server]; }));
  const oldTrains = trainMap(previous);
  const newTrains = trainMap(current);
  const unmatchedOld = new Map(oldTrains);
  const unmatchedNew = new Map(newTrains);

  function recordMatchedTrain(oldTrain, newTrain) {
    if (!oldTrain.driver_is_auto && newTrain.driver_is_auto && newTrain.is_kajj) {
      events.push(event(
        "driver_auto",
        "KAJJ Driver Berubah Menjadi AUTO / KOSONG",
        "Driver pada **" + newTrain.train_name + "** (`" + newTrain.train_id + "`) berubah dari **" + oldTrain.driver_name + "** menjadi **AUTO / KOSONG**.\nServer: " + newTrain.server_id + "\nRute: " + newTrain.route_label,
        newTrain,
        { from_driver: oldTrain.driver_name }
      ));
    }
  }

  for (const [key, newTrain] of newTrains) {
    const oldTrain = oldTrains.get(key);
    if (!oldTrain) continue;
    recordMatchedTrain(oldTrain, newTrain);
    unmatchedOld.delete(key);
    unmatchedNew.delete(key);
  }

  const oldByLogicalKey = new Map();
  for (const [key, train] of unmatchedOld) {
    const logicalKey = logicalTrainKey(train);
    if (!oldByLogicalKey.has(logicalKey)) oldByLogicalKey.set(logicalKey, []);
    oldByLogicalKey.get(logicalKey).push({ key: key, train: train });
  }

  for (const [newKey, newTrain] of Array.from(unmatchedNew.entries())) {
    const candidates = oldByLogicalKey.get(logicalTrainKey(newTrain));
    if (!candidates || !candidates.length) continue;
    let bestIndex = 0;
    let bestScore = -1;
    for (let index = 0; index < candidates.length; index += 1) {
      const score = matchScore(candidates[index].train, newTrain);
      if (score > bestScore) {
        bestScore = score;
        bestIndex = index;
      }
    }
    const matched = candidates.splice(bestIndex, 1)[0];
    unmatchedOld.delete(matched.key);
    unmatchedNew.delete(newKey);
    recordMatchedTrain(matched.train, newTrain);
  }

  for (const [serverId] of newServers) {
    if (!oldServers.has(serverId)) events.push(event("server_online", "Server baru terdeteksi", "Server **" + serverId + "** mulai mengirim heartbeat Locotrack.", null, { server_id: serverId }));
  }

  for (const train of unmatchedNew.values()) {
    const driverText = train.driver_is_auto ? "AUTO / KOSONG" : train.driver_name;
    events.push(event("train_spawned", "New Train Has Been Spawned", "**" + train.train_name + "** (`" + train.train_id + "`) muncul pada server **" + train.server_id + "**.\nDriver: **" + driverText + "**\nLokomotif: " + train.locomotive + "\nRute: " + train.route_label, train));
  }

  for (const train of unmatchedOld.values()) {
    if (!newServers.has(String(train.server_id))) continue;
    events.push(event("train_done", "A Train Has Been Deleted / Done", "**" + train.train_name + "** (`" + train.train_id + "`) tidak lagi terdeteksi pada server **" + train.server_id + "**.\nDriver terakhir: " + (train.driver_is_auto ? "AUTO / KOSONG" : train.driver_name) + "\nRute: " + train.route_label, train));
  }

  for (const [serverId] of oldServers) {
    if (!newServers.has(serverId)) events.push(event("server_offline", "Server tidak lagi terdeteksi", "Heartbeat server **" + serverId + "** tidak lagi segar atau tidak lagi tersedia pada sumber Locotrack.", null, { server_id: serverId }));
  }
  return events;
}

function mergeSnapshot(previous, current, emptyStreak) {
  if (!previous) return current;
  const preservedIds = new Set((current.partial_server_ids || []).map(String));
  const offlineIds = new Set();
  const oldServerIds = new Set((previous.servers || []).map(function (server) { return String(server.server_id); }));
  const staleIds = new Set((current.stale_server_ids || []).map(String));
  const partialIds = new Set((current.partial_server_ids || []).map(String));

  for (const serverId of current.source_server_ids || []) {
    if (!staleIds.has(String(serverId))) staleServerPolls.delete(String(serverId));
  }
  for (const serverId of staleIds) {
    const count = (staleServerPolls.get(serverId) || 0) + 1;
    staleServerPolls.set(serverId, count);
    if (!oldServerIds.has(serverId)) {
      if (count >= config.eventConfirmPolls) offlineIds.add(serverId);
    } else if (count < config.eventConfirmPolls) {
      preservedIds.add(serverId);
    } else {
      offlineIds.add(serverId);
    }
  }

  if (Number(current.source_server_count) === 0 && previous.server_count > 0) {
    if (emptyStreak < config.eventConfirmPolls) {
      for (const server of previous.servers || []) preservedIds.add(String(server.server_id));
    } else {
      for (const server of previous.servers || []) offlineIds.add(String(server.server_id));
    }
  }

  for (const serverId of partialIds) staleServerPolls.delete(serverId);
  if (!preservedIds.size && !offlineIds.size) return current;

  const servers = new Map((current.servers || []).map(function (server) { return [String(server.server_id), server]; }));
  const trains = new Map((current.trains || []).map(function (train) { return [keyOf(train), train]; }));
  const previousServers = new Map((previous.servers || []).map(function (server) { return [String(server.server_id), server]; }));
  for (const serverId of preservedIds) {
    const oldServer = previousServers.get(serverId);
    if (!oldServer) continue;
    servers.set(serverId, oldServer);
    for (const train of previous.trains || []) {
      if (String(train.server_id) === serverId) trains.set(keyOf(train), train);
    }
  }
  for (const serverId of offlineIds) {
    servers.delete(serverId);
    for (const [key, train] of trains) {
      if (String(train.server_id) === serverId) trains.delete(key);
    }
  }

  const mergedServers = Array.from(servers.values()).sort(function (a, b) { return String(a.server_id).localeCompare(String(b.server_id)); });
  const mergedTrains = Array.from(trains.values());
  return Object.assign({}, current, {
    servers: mergedServers,
    trains: mergedTrains,
    server_count: mergedServers.length,
    train_count: mergedTrains.length,
    players: mergedServers.reduce(function (sum, server) { return sum + (Number(server.player_count) || 0); }, 0),
    top_speed: mergedTrains.reduce(function (max, train) { return Math.max(max, Number(train.speed_kmh) || 0); }, 0),
    categories: groupTrains(mergedTrains),
    preserved_server_count: preservedIds.size,
    offline_server_ids: Array.from(offlineIds),
    snapshot_degraded: preservedIds.size > 0 || offlineIds.size > 0
  });
}

function findMatchingTrain(snapshot, candidate) {
  const trains = snapshot && snapshot.trains || [];
  const exact = trains.find(function (train) { return keyOf(train) === keyOf(candidate); });
  if (exact) return exact;
  return trains.find(function (train) { return logicalTrainKey(train) === logicalTrainKey(candidate); }) || null;
}

function transitionKey(item) {
  if (item.train) return item.type + "|" + keyOf(item.train);
  return item.type + "|" + String(item.server_id || "");
}

function transitionStillValid(item, snapshot) {
  if (item.type === "train_spawned") return Boolean(findMatchingTrain(snapshot, item.train));
  if (item.type === "driver_auto") {
    const match = findMatchingTrain(snapshot, item.train);
    return Boolean(match && match.driver_is_auto);
  }
  if (item.type === "train_done") {
    const serverExists = (snapshot.servers || []).some(function (server) { return String(server.server_id) === String(item.server_id); });
    return serverExists && !findMatchingTrain(snapshot, item.train);
  }
  if (item.type === "server_online") return (snapshot.servers || []).some(function (server) { return String(server.server_id) === String(item.server_id); });
  if (item.type === "server_offline") {
    const serverId = String(item.server_id);
    const confirmedOffline = (snapshot.offline_server_ids || []).map(String).includes(serverId);
    const rawContainsServer = (snapshot.source_server_ids || []).map(String).includes(serverId);
    const sourceIsPartial = (snapshot.partial_server_ids || []).map(String).includes(serverId);
    return confirmedOffline || (!(snapshot.servers || []).some(function (server) { return String(server.server_id) === serverId; }) && !rawContainsServer && !sourceIsPartial);
  }
  return true;
}

function confirmTransitions(detectedEvents, snapshot) {
  const immediate = [];
  const detectedKeys = new Set();
  const eligible = new Set(["train_spawned", "train_done", "driver_auto", "server_online", "server_offline"]);
  for (const item of detectedEvents || []) {
    if (!eligible.has(item.type)) {
      immediate.push(item);
      continue;
    }
    const key = transitionKey(item);
    detectedKeys.add(key);
    const current = pendingTransitions.get(key);
    if (current) current.count += 1;
    else pendingTransitions.set(key, { event: item, count: 1 });
  }

  const confirmed = immediate.slice();
  for (const [key, candidate] of pendingTransitions) {
    if (!detectedKeys.has(key)) {
      if (transitionStillValid(candidate.event, snapshot)) candidate.count += 1;
      else {
        pendingTransitions.delete(key);
        continue;
      }
    }
    if (candidate.count >= config.eventConfirmPolls) {
      confirmed.push(candidate.event);
      pendingTransitions.delete(key);
    }
  }
  return confirmed;
}

function mayMentionEveryone(events) {
  if (!config.kajjEveryoneMention) return false;
  const eligible = events.some(function (item) { return item.is_kajj && (item.type === "train_spawned" || item.type === "driver_auto"); });
  if (!eligible) return false;
  const now = Date.now();
  if (config.kajjMentionCooldownMs > 0 && now - lastMentionAt < config.kajjMentionCooldownMs) return false;
  lastMentionAt = now;
  return true;
}

function makeEventEmbed(events, mention) {
  const timestamp = new Date();
  const fields = events.slice(0, 20).map(function (item) {
    const train = item.train;
    const eventTime = new Date(item.created_at || timestamp);
    const detail = [item.description, train ? "Kategori: " + train.category : "", "Waktu: " + eventTime.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", hour12: false }) + " WIB"]
      .filter(Boolean).join("\n\n");
    return { name: String(item.title || item.type).slice(0, 256), value: detail.slice(0, 1024) || "Event Locotrack", inline: false };
  });
  if (events.length > 20) fields.push({ name: "Event lainnya", value: (events.length - 20) + " event tambahan dalam antrean.", inline: false });
  const hasError = events.some(function (item) { return item.type === "error" || item.type === "disconnected"; });
  const hasKajj = events.some(function (item) { return item.is_kajj && (item.type === "train_spawned" || item.type === "driver_auto"); });
  return {
    content: mention ? "@everyone" : undefined,
    embeds: [{
      title: "🚦 LOCOTRACK EVENT LOGGER",
      description: mention ? "Perhatian: terdapat aktivitas KAJJ yang memerlukan perhatian." : "Aktivitas penting Locotrack terdeteksi.",
      color: hasError ? 0xe05252 : (hasKajj ? 0xe5a33d : 0x4388d8),
      fields: fields,
      footer: { text: "Depo Kereta · Locotrack Event Monitor · Tanpa koordinat" },
      timestamp: timestamp.toISOString()
    }],
    allowed_mentions: { parse: mention ? ["everyone"] : [] }
  };
}

function subscriberMatches(preferences, item) {
  return preferences.includes("all") ||
    (preferences.includes("kajjalert") && item.is_kajj && (item.type === "train_spawned" || item.type === "driver_auto")) ||
    (preferences.includes("errors") && (item.type === "error" || item.type === "disconnected" || item.type === "server_offline"));
}

async function queueEventDeliveries(events) {
  if (!events || !events.length) return;
  const prepared = events.map(function (item) { return Object.assign({}, item, { event_key: outbox.getEventKey(item) }); });
  for (const item of prepared) recentEvents.unshift(item);
  recentEvents.splice(50);
  await outbox.enqueue("logger", "main", prepared);
  const subscriptions = await community.subscriptions();
  for (const [userId, preferences] of Object.entries(subscriptions)) {
    if (!Array.isArray(preferences) || !preferences.length) continue;
    const selected = prepared.filter(function (item) { return subscriberMatches(preferences, item); });
    if (selected.length) await outbox.enqueue("dm", userId, selected);
  }
  await archive.append(prepared).catch(function (error) { console.error("Gagal menyimpan Event Archive:", error.message); });
}

async function deliverLogger(events) {
  const payload = makeEventEmbed(events, mayMentionEveryone(events));
  if (config.loggerWebhookUrl) {
    const response = await fetch(config.loggerWebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) {
      const error = new Error("Discord Logger webhook HTTP " + response.status);
      error.statusCode = response.status;
      throw error;
    }
    return;
  }
  if (!clientRef) throw new Error("Discord client belum siap untuk mengirim event.");
  const channel = await clientRef.channels.fetch(config.loggerChannelId);
  if (!channel || !channel.isTextBased() || typeof channel.send !== "function") throw new Error("Channel Logger tidak ditemukan atau tidak mendukung pesan.");
  const { allowed_mentions: allowedMentions, ...message } = payload;
  const { EmbedBuilder } = require("discord.js");
  await channel.send({
    content: message.content,
    embeds: message.embeds.map(function (item) { return new EmbedBuilder(item); }),
    allowedMentions: { parse: allowedMentions.parse }
  });
}

function isPermanentDiscordError(error) {
  return Boolean(error && [10003, 10004, 10007, 10013, 50001, 50007].includes(Number(error.code)));
}

async function deliverSubscriberDm(delivery, events) {
  if (!clientRef) throw new Error("Discord client belum siap untuk mengirim DM.");
  const subscriptions = await community.subscriptions();
  const preferences = subscriptions[delivery.target];
  if (!Array.isArray(preferences) || !preferences.length) return;
  const selected = events.filter(function (item) { return subscriberMatches(preferences, item); });
  if (!selected.length) return;
  const user = await clientRef.users.fetch(delivery.target);
  const description = selected.slice(0, 8).map(function (item) {
    return "**" + String(item.title || item.type) + "**\n" + String(item.description || "").slice(0, 550);
  }).join("\n\n").slice(0, 3900);
  try {
    await user.send({
      embeds: [{ title: "🚦 Depo Kereta · Locotrack Alert", description: description, color: 0x3d72df, timestamp: new Date().toISOString(), footer: { text: selected.length + " event · Notifikasi sesuai preferensi" } }],
      allowedMentions: { parse: [] }
    });
  } catch (error) {
    if (isPermanentDiscordError(error)) {
      error.permanentDelivery = true;
    }
    throw error;
  }
}

async function flushOutbox() {
  if (processingOutbox || stopped || !clientRef) return;
  processingOutbox = true;
  try {
    const deliveries = await outbox.getDue(Date.now(), 5);
    for (const delivery of deliveries) {
      const batch = (delivery.events || []).slice(0, delivery.kind === "dm" ? 8 : 20);
      const keys = batch.map(function (item) { return item.event_instance_id || item.event_key; });
      try {
        if (delivery.kind === "logger") await deliverLogger(batch);
        else if (delivery.kind === "dm") await deliverSubscriberDm(delivery, batch);
        else throw new Error("Jenis delivery tidak dikenal: " + delivery.kind);
        await outbox.markDelivered(delivery.id, keys);
      } catch (error) {
        if (error && error.permanentDelivery) {
          await outbox.markDelivered(delivery.id, keys);
          console.warn("DM Locotrack tidak dapat diterima pengguna " + delivery.target + ": " + String(error.message || error).slice(0, 180));
        } else {
          const retryAfterSeconds = error && error.data && Number(error.data.retry_after) ? Number(error.data.retry_after) : 0;
          const retryAfter = Math.max(Number(error && error.retryAfter) || 0, retryAfterSeconds * 1000);
          await outbox.markFailed(delivery.id, error, retryAfter);
          console.error("Delivery Locotrack tertunda (" + delivery.kind + "/" + delivery.target + "):", error.message || error);
        }
      }
    }
  } catch (error) {
    console.error("Outbox worker gagal:", error.message || error);
  } finally {
    processingOutbox = false;
  }
}

function nextFailureDelay() {
  const exponent = Math.min(4, Math.max(0, consecutiveFailures - 1));
  const base = Math.min(60000, config.pollIntervalMs * Math.pow(2, exponent));
  return base + Math.floor(Math.random() * 1000);
}

async function pollOnce() {
  if (running || stopped) return false;
  running = true;
  let current;
  try {
    current = await getLocotrackSnapshot({ force: true });
    consecutiveFailures = 0;
  } catch (error) {
    consecutiveFailures += 1;
    const message = String(error && error.message || "Kesalahan tidak diketahui").slice(0, 300);
    const signature = message.toLowerCase();
    if (connected) {
      connected = false;
      await queueEventDeliveries([
        event("disconnected", "Locotrack terputus / mencoba menyambung kembali", "Koneksi pembacaan Firebase gagal. Bot akan mencoba kembali otomatis.\nError: " + message),
        event("error", "Locotrack Error", message)
      ]).catch(function (queueError) { console.error("Gagal mengantrekan event disconnect:", queueError.message); });
    } else if (signature !== lastErrorSignature) {
      await queueEventDeliveries([event("error", "Locotrack Error", message)]).catch(function (queueError) { console.error("Gagal mengantrekan event error:", queueError.message); });
    }
    if (signature !== lastErrorSignature) console.warn("Locotrack monitor:", message, "| percobaan gagal:", consecutiveFailures, "| retry berikutnya:", Math.round(nextFailureDelay() / 1000), "detik");
    lastErrorSignature = signature;
    running = false;
    return false;
  }

  try {
    if (Number(current.source_server_count) === 0 && lastSnapshot && lastSnapshot.server_count > 0) emptySnapshotStreak += 1;
    else emptySnapshotStreak = 0;
    const comparable = mergeSnapshot(lastSnapshot, current, emptySnapshotStreak);
    const detected = compareSnapshots(lastSnapshot, comparable);
    const confirmed = confirmTransitions(detected, comparable);
    const outgoing = [];
    if (!connected) outgoing.push(event("connected", "Locotrack berhasil terhubung", "Bot berhasil membaca Firebase Realtime Database dan menerima snapshot server terbaru."));
    outgoing.push.apply(outgoing, confirmed);

    if (outgoing.length) await queueEventDeliveries(outgoing);
    await outbox.reconcileSnapshot(comparable);
    await writeSavedState(comparable);
    lastSnapshot = comparable;
    connected = true;
    lastErrorSignature = "";
    await flushOutbox();
    return true;
  } catch (error) {
    console.error("Locotrack snapshot berhasil dibaca tetapi pemrosesan state/event gagal; snapshot lama dipertahankan:", error.message || error);
    return true;
  } finally {
    running = false;
  }
}

async function runPollLoop() {
  if (stopped) return;
  const succeeded = await pollOnce();
  if (stopped) return;
  const delay = succeeded ? config.pollIntervalMs : nextFailureDelay();
  timer = setTimeout(runPollLoop, delay);
}

async function startLocotrackMonitor(client) {
  clientRef = client;
  stopped = false;
  consecutiveFailures = 0;
  emptySnapshotStreak = 0;
  staleServerPolls.clear();
  if (timer) clearTimeout(timer);
  if (outboxTimer) clearInterval(outboxTimer);
  timer = null;
  lastSnapshot = await readSavedState();
  pendingTransitions.clear();
  console.log("Locotrack monitor dimulai; polling setiap " + config.pollIntervalMs + " ms, konfirmasi event " + config.eventConfirmPolls + " polling, dan durable outbox aktif.");
  outboxTimer = setInterval(function () { flushOutbox().catch(function (error) { console.error("Outbox worker:", error.message); }); }, 5000);
  flushOutbox().catch(function () {});
  runPollLoop().catch(function (error) {
    console.error("Loop Locotrack berhenti karena error tak terduga:", error.message || error);
    if (!stopped) timer = setTimeout(runPollLoop, nextFailureDelay());
  });
}

function stopLocotrackMonitor() {
  stopped = true;
  if (timer) clearTimeout(timer);
  if (outboxTimer) clearInterval(outboxTimer);
  timer = null;
  outboxTimer = null;
  clientRef = null;
}

module.exports = {
  startLocotrackMonitor: startLocotrackMonitor,
  stopLocotrackMonitor: stopLocotrackMonitor,
  pollOnce: pollOnce,
  compareSnapshots: compareSnapshots,
  confirmTransitions: confirmTransitions,
  mergeSnapshot: mergeSnapshot,
  makeEventEmbed: makeEventEmbed,
  flushOutbox: flushOutbox,
  getRecentEvents: function (limit) { return recentEvents.slice(0, Math.max(1, Math.min(20, Number(limit) || 10))); }
};
