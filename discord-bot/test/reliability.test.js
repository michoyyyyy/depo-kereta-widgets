"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const tempDirectory = path.join(os.tmpdir(), "depo-kereta-reliability-" + process.pid);
process.env.LOCO_EVENT_OUTBOX_FILE = path.join(tempDirectory, "outbox.json");
process.env.LOCO_EVENT_ARCHIVE_FILE = path.join(tempDirectory, "archive.json");
process.env.LOCO_COMMUNITY_FILE = path.join(tempDirectory, "community.json");
process.env.LOCO_EVENT_CONFIRM_POLLS = "2";

const outbox = require("../src/services/event-outbox");
const archive = require("../src/services/archive");
const community = require("../src/services/community");
const monitor = require("../src/services/locotrack-monitor");
const { normalizeSnapshot } = require("../src/services/locotrack");
const reports = require("../src/services/reports");

test("event outbox deduplicates a queued event and preserves it until delivery succeeds", async function () {
  const item = {
    type: "train_spawned",
    title: "Spawn",
    description: "A train appeared",
    server_id: "server-a",
    train: { server_id: "server-a", train_id: "train-1", train_name: "KA Test" },
    created_at: new Date().toISOString()
  };
  assert.equal(await outbox.enqueue("logger", "main", [item]), 1);
  assert.equal(await outbox.enqueue("logger", "main", [item]), null);
  const due = await outbox.getDue(Date.now(), 5);
  assert.equal(due.length, 1);
  assert.equal(due[0].events.length, 1);
  await outbox.markFailed(due[0].id, new Error("temporary Discord error"), 1);
  const delayed = await outbox.getDue(Date.now(), 5);
  assert.equal(delayed.length, 0);
});

test("opposite train lifecycle event allows the same train ID to spawn again later", async function () {
  const train = { server_id: "server-b", train_id: "train-2", train_name: "KA Lifecycle" };
  const spawn = { type: "train_spawned", server_id: "server-b", train: train, title: "Spawn", description: "spawn", created_at: new Date().toISOString() };
  const done = { type: "train_done", server_id: "server-b", train: train, title: "Done", description: "done", created_at: new Date().toISOString() };
  assert.equal(await outbox.enqueue("logger", "lifecycle", [spawn]), 1);
  assert.equal(await outbox.enqueue("logger", "lifecycle", [done]), 1);
  assert.equal(await outbox.enqueue("logger", "lifecycle", [spawn]), 1);
  const due = (await outbox.getDue(Date.now(), 5)).filter(function (item) { return item.target === "lifecycle"; });
  assert.equal(due.length, 1);
  assert.deepEqual(due[0].events.map(function (item) { return item.type; }), ["train_spawned", "train_done", "train_spawned"]);
});

test("outbox partial delivery removes only the delivered event instances", async function () {
  const first = { type: "connected", title: "Connected", description: "ready", created_at: new Date().toISOString() };
  const second = { type: "error", title: "Error", description: "temporary", created_at: new Date().toISOString() };
  await outbox.enqueue("logger", "partial", [first, second]);
  const delivery = (await outbox.getDue(Date.now(), 10)).find(function (item) { return item.target === "partial"; });
  assert.ok(delivery);
  const firstId = delivery.events[0].event_instance_id;
  await outbox.markDelivered(delivery.id, [firstId]);
  const pending = (await outbox.getDue(Date.now() + 1000, 10)).find(function (item) { return item.target === "partial"; });
  assert.ok(pending);
  assert.equal(pending.events.length, 1);
  assert.equal(pending.events[0].type, "error");
});

test("archive report counts all events while interactive search remains paginated", async function () {
  const events = [];
  for (let index = 0; index < 40; index += 1) {
    events.push({ event_key: "event-" + index, type: index % 2 ? "train_done" : "train_spawned", title: "Event " + index, created_at: new Date(Date.now() - index * 1000).toISOString() });
  }
  assert.equal(await archive.append(events), 40);
  const report = await archive.report(1);
  assert.equal(report.count, 40);
  assert.equal(report.counts.train_spawned, 20);
  assert.equal(report.counts.train_done, 20);
  assert.equal((await archive.search("", 1)).length, 25);
  assert.equal((await archive.search("", 1, { limit: 10, offset: 5 })).length, 10);
});

test("archive accepts a new spawn after a matching done event even within the dedupe window", async function () {
  const train = { server_id: "archive-server", train_id: "archive-train" };
  const base = Date.now();
  const spawn = { event_key: "train_spawned|archive-server|archive-train", type: "train_spawned", server_id: "archive-server", train: train, created_at: new Date(base).toISOString() };
  const done = { event_key: "train_done|archive-server|archive-train", type: "train_done", server_id: "archive-server", train: train, created_at: new Date(base + 1000).toISOString() };
  const nextSpawn = Object.assign({}, spawn, { created_at: new Date(base + 2000).toISOString() });
  assert.equal(await archive.append([spawn]), 1);
  assert.equal(await archive.append([done]), 1);
  assert.equal(await archive.append([nextSpawn]), 1);
});

test("community file writes serialize concurrent subscription and contribution changes", async function () {
  await Promise.all([
    community.setSubscription("user-a", "kajjalert", true),
    community.setSubscription("user-b", "errors", true),
    community.addContribution("user-a", "Kontribusi A"),
    community.addContribution("user-b", "Kontribusi B")
  ]);
  const subscriptions = await community.subscriptions();
  assert.deepEqual(subscriptions["user-a"], ["kajjalert"]);
  assert.deepEqual(subscriptions["user-b"], ["errors"]);
  assert.equal((await community.profile("user-a")).contributions.length, 1);
  assert.equal((await community.profile("user-b")).contributions.length, 1);
});

test("spawn and driver AUTO events require two consistent observations", function () {
  const train = { server_id: "server-c", train_id: "train-3", train_name: "KA Confirm", driver_is_auto: true, is_kajj: true };
  const snapshot = { servers: [{ server_id: "server-c" }], trains: [train], stale_server_ids: [] };
  const item = { type: "train_spawned", server_id: "server-c", train: train, title: "Spawn", description: "spawn" };
  assert.equal(monitor.confirmTransitions([item], snapshot).length, 0);
  const confirmed = monitor.confirmTransitions([], snapshot);
  assert.equal(confirmed.length, 1);
  assert.equal(confirmed[0].type, "train_spawned");
});

test("a one-poll train disappearance is discarded instead of generating a done event", function () {
  const train = { server_id: "server-d", train_id: "train-4", train_name: "KA Flicker", driver_is_auto: false };
  const before = { servers: [{ server_id: "server-d" }], trains: [train], stale_server_ids: [] };
  const missing = { servers: [{ server_id: "server-d" }], trains: [], stale_server_ids: [] };
  const item = { type: "train_done", server_id: "server-d", train: train, title: "Done", description: "done" };
  assert.equal(monitor.confirmTransitions([item], missing).length, 0);
  assert.equal(monitor.confirmTransitions([], before).length, 0);
});

test("stale or partial server snapshots preserve last known trains during comparison", function () {
  const train = { server_id: "server-e", train_id: "train-5", train_name: "KA Preserve", driver_is_auto: false };
  const previous = {
    servers: [{ server_id: "server-e", player_count: 1, trains: [train] }],
    trains: [train],
    server_count: 1,
    train_count: 1,
    players: 1
  };
  const current = {
    servers: [], trains: [], server_count: 0, train_count: 0, players: 0,
    source_server_count: 1, stale_server_ids: ["server-e"], partial_server_ids: []
  };
  const merged = monitor.mergeSnapshot(previous, current, 0);
  assert.equal(merged.server_count, 1);
  assert.equal(merged.train_count, 1);
  assert.equal(monitor.compareSnapshots(previous, merged).some(function (item) { return item.type === "server_offline" || item.type === "train_done"; }), false);
});

test("repeated stale heartbeat confirms server offline without fabricating train-done events", function () {
  const train = { server_id: "server-stale", train_id: "train-stale", train_name: "KA Stale", driver_is_auto: false };
  const previous = { servers: [{ server_id: "server-stale", player_count: 1, trains: [train] }], trains: [train], server_count: 1, train_count: 1, players: 1 };
  const stale = { servers: [], trains: [], server_count: 0, train_count: 0, players: 0, source_server_count: 1, source_server_ids: ["server-stale"], stale_server_ids: ["server-stale"], partial_server_ids: [] };
  const firstStale = monitor.mergeSnapshot(previous, stale, 0);
  assert.equal(firstStale.server_count, 1);
  assert.equal(firstStale.train_count, 1);
  const confirmedOffline = monitor.mergeSnapshot(previous, stale, 0);
  assert.equal(confirmedOffline.server_count, 0);
  assert.deepEqual(confirmedOffline.offline_server_ids, ["server-stale"]);
  const events = monitor.compareSnapshots(previous, confirmedOffline);
  const offline = events.find(function (item) { return item.type === "server_offline"; });
  assert.ok(offline);
  assert.equal(events.some(function (item) { return item.type === "train_done"; }), false);
  assert.equal(monitor.confirmTransitions([offline], confirmedOffline).length, 0);
  const stillOffline = monitor.mergeSnapshot(confirmedOffline, stale, 0);
  assert.equal(monitor.confirmTransitions([], stillOffline).length, 1);
});

test("snapshot normalization records stale and partial server metadata", function () {
  const now = Date.now();
  const normalized = normalizeSnapshot({
    "fresh-server": { t: now, p: 1, tr: { "train-a": { n: "KA Fresh" } } },
    "partial-server": { t: now, p: 0 },
    "stale-server": { t: now - 180000, p: 0, tr: {} }
  }, now);
  assert.equal(normalized.source_server_count, 3);
  assert.deepEqual(normalized.partial_server_ids, ["partial-server"]);
  assert.deepEqual(normalized.stale_server_ids, ["stale-server"]);
  assert.equal(normalized.server_count, 2);
});

test("daily report boundaries use Asia/Jakarta calendar days", function () {
  assert.equal(reports.dayWib(new Date("2026-12-04T17:30:00.000Z")), "2026-12-05");
  assert.equal(reports.wibDayStartUtc("2026-12-05"), Date.parse("2026-12-04T17:00:00.000Z"));
});

test("temporary empty Firebase root does not immediately remove all previous servers", function () {
  const previous = { servers: [{ server_id: "server-f", player_count: 1, trains: [] }], trains: [], server_count: 1, train_count: 0, players: 1 };
  const empty = { servers: [], trains: [], server_count: 0, train_count: 0, players: 0, source_server_count: 0, stale_server_ids: [], partial_server_ids: [] };
  const firstEmpty = monitor.mergeSnapshot(previous, empty, 1);
  assert.equal(firstEmpty.server_count, 1);
  const confirmedEmpty = monitor.mergeSnapshot(previous, empty, 2);
  assert.equal(confirmedEmpty.server_count, 0);
});

test("test temp files are removed", async function () {
  await fs.rm(tempDirectory, { recursive: true, force: true });
});
