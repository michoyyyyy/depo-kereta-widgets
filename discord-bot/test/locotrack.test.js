"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { classifyTrain, colorCategory, isAutoDriver, groupTrains } = require("../src/services/train-classifier");
const { normalizeSnapshot } = require("../src/services/locotrack");
const { compareSnapshots, makeEventEmbed } = require("../src/services/locotrack-monitor");

function train(overrides) {
  return Object.assign({
    server_id: "SERVER-A",
    train_id: "KA-001",
    train_name: "KA Argo Bromo Anggrek",
    driver_name: "Dimas",
    driver_is_auto: false,
    locomotive: "CC206",
    route_label: "Gambir - Surabaya Pasarturi",
    speed_kmh: 80,
    category: "Intercity · KAJJ",
    category_key: "INTERCITY",
    is_kajj: true,
    status: "BERJALAN"
  }, overrides || {});
}

function snapshot(trains, serverIds) {
  const servers = (serverIds || ["SERVER-A"]).map(function (id) {
    return { server_id: id, player_count: 2, train_count: trains.filter(function (item) { return item.server_id === id; }).length, last_seen_at: new Date().toISOString() };
  });
  return { servers: servers, trains: trains, players: 2, server_count: servers.length, train_count: trains.length };
}

test("blue source accent classifies any train as Intercity/KAJJ without reading its name", function () {
  const result = classifyTrain({ train_name: "Jaya Utama Selatan", raw_color: "#479AF2" });
  assert.equal(result.key, "INTERCITY");
  assert.equal(result.isKajj, true);
  assert.equal(result.source, "color");
});

test("source accent colors map to KRL, Intercity and Loco/Other", function () {
  assert.equal(colorCategory("#e94b4b"), "KRL");
  assert.equal(colorCategory("rgb(70, 154, 242)"), "INTERCITY");
  assert.equal(colorCategory("#e4b52e"), "LOCO_OTHER");
  const groups = groupTrains([
    { train_name: "Nama apa saja", raw_color: "#e94b4b" },
    { train_name: "Tidak ada di daftar", raw_color: "#479AF2" },
    { train_name: "Kereta tanpa nama spesifik", raw_color: "#e4b52e" }
  ]);
  assert.equal(groups.find(function (item) { return item.key === "KRL"; }).trains.length, 1);
  assert.equal(groups.find(function (item) { return item.key === "INTERCITY"; }).trains.length, 1);
  assert.equal(groups.find(function (item) { return item.key === "LOCO_OTHER"; }).trains.length, 1);
});

test("classification never uses service names, driver names or route names", function () {
  assert.equal(classifyTrain({ train_name: "Commuter Line Yogyakarta" }).key, "LOCO_OTHER");
  assert.equal(classifyTrain({ train_name: "KA Argo Lawu" }).key, "LOCO_OTHER");
  assert.equal(classifyTrain({ train_name: "KA Parcel Tengah" }).key, "LOCO_OTHER");
  assert.equal(classifyTrain({ train_name: "Unknown", route_label: "Yogyakarta - Solo", driver_name: "KRL Driver" }).key, "LOCO_OTHER");
});

test("explicit source category metadata is used only when no category color is available", function () {
  assert.equal(classifyTrain({ raw_type: "intercity" }).isKajj, true);
  assert.equal(classifyTrain({ raw_type: "KRL" }).key, "KRL");
  assert.equal(classifyTrain({ raw_type: "freight" }).key, "LOCO_OTHER");
  assert.equal(classifyTrain({ raw_type: "KRL", raw_color: "#479AF2" }).key, "INTERCITY");
});

test("Firebase normalization preserves category accent and derives the Intercity class", function () {
  const snapshotData = normalizeSnapshot({
    "SERVER-1": {
      t: Date.now(),
      p: 2,
      tr: {
        "83": { n: "Jaya Utama Selatan", c: "#479AF2", d: "Driver A", v: 30 },
        "104": { n: "R01004 Commuter Line", c: "#e94b4b", d: "Driver B", v: 40 },
        "246": { n: "Banyupahit", c: "#e4b52e", d: "Auto", v: 20 }
      }
    }
  });
  assert.equal(snapshotData.trains.find(function (item) { return item.train_id === "83"; }).is_kajj, true);
  assert.equal(snapshotData.trains.find(function (item) { return item.train_id === "104"; }).category_key, "KRL");
  assert.equal(snapshotData.trains.find(function (item) { return item.train_id === "246"; }).category_key, "LOCO_OTHER");
});

test("AUTO/blank driver values are normalized but named drivers are not", function () {
  assert.equal(isAutoDriver(""), true);
  assert.equal(isAutoDriver("AUTO"), true);
  assert.equal(isAutoDriver("Auto Driver"), true);
  assert.equal(isAutoDriver("Dimas"), false);
});

test("new KAJJ produces a spawn event", function () {
  const events = compareSnapshots(snapshot([]), snapshot([train()]));
  const spawn = events.find(function (item) { return item.type === "train_spawned"; });
  assert.ok(spawn);
  assert.equal(spawn.is_kajj, true);
});

test("changing Firebase train IDs for the same service does not create spawn/done spam", function () {
  const before = train({ train_id: "116", train_name: "RO196 Senja Utama Wiryokerto", driver_name: "Podi", locomotive: "CC203 98 21", route_label: "Kertasari - Malajang" });
  const after = train({ train_id: "118", train_name: "RO196 Senja Utama Wiryokerto", driver_name: "Podi", locomotive: "CC203 98 21", route_label: "Kertasari - Malajang" });
  const events = compareSnapshots(snapshot([before]), snapshot([after]));
  assert.equal(events.some(function (item) { return item.type === "train_spawned" || item.type === "train_done"; }), false);
});

test("same logical service changing to AUTO across a new Firebase ID emits only driver_auto", function () {
  const before = train({ train_id: "116", train_name: "RO196 Senja Utama Wiryokerto", driver_name: "Podi", locomotive: "CC203 98 21", route_label: "Kertasari - Malajang" });
  const after = train({ train_id: "118", train_name: "RO196 Senja Utama Wiryokerto", driver_name: "AUTO / KOSONG", driver_is_auto: true, locomotive: "CC203 98 21", route_label: "Kertasari - Malajang" });
  const events = compareSnapshots(snapshot([before]), snapshot([after]));
  assert.equal(events.filter(function (item) { return item.type === "driver_auto"; }).length, 1);
  assert.equal(events.some(function (item) { return item.type === "train_spawned" || item.type === "train_done"; }), false);
});

test("a second simultaneous train with the same service name is still counted as a spawn", function () {
  const first = train({ train_id: "116", train_name: "RO196 Senja Utama Wiryokerto", driver_name: "Podi" });
  const second = train({ train_id: "118", train_name: "RO196 Senja Utama Wiryokerto", driver_name: "AnotherDriver" });
  const events = compareSnapshots(snapshot([first]), snapshot([first, second]));
  assert.equal(events.filter(function (item) { return item.type === "train_spawned"; }).length, 1);
  assert.equal(events.some(function (item) { return item.type === "train_done"; }), false);
});

test("new blue Intercity from Firebase triggers the KAJJ mention event without a known train name", function () {
  const current = normalizeSnapshot({
    "SERVER-A": {
      t: Date.now(),
      p: 1,
      tr: {
        "RO-NEW": { n: "Jaya Utama Selatan", c: "#479AF2", d: "Driver Baru", v: 45, l: "Kertasari - Malajang" }
      }
    }
  });
  const events = compareSnapshots(snapshot([], []), current);
  const spawn = events.find(function (item) { return item.type === "train_spawned"; });
  assert.ok(spawn);
  assert.equal(spawn.is_kajj, true);
  const payload = makeEventEmbed([spawn], true);
  assert.equal(payload.content, "@everyone");
  assert.deepEqual(payload.allowed_mentions.parse, ["everyone"]);
});

test("KAJJ driver becoming AUTO/blank produces a driver_auto event", function () {
  const before = train({ driver_name: "Dimas", driver_is_auto: false });
  const after = train({ driver_name: "AUTO / KOSONG", driver_is_auto: true });
  const events = compareSnapshots(snapshot([before]), snapshot([after]));
  assert.equal(events.filter(function (item) { return item.type === "driver_auto"; }).length, 1);
  assert.equal(events.filter(function (item) { return item.type === "train_spawned"; }).length, 0);
});

test("driver already AUTO does not ping again on the next poll", function () {
  const before = train({ driver_name: "AUTO / KOSONG", driver_is_auto: true });
  const after = train({ driver_name: "AUTO / KOSONG", driver_is_auto: true, speed_kmh: 91 });
  const events = compareSnapshots(snapshot([before]), snapshot([after]));
  assert.equal(events.some(function (item) { return item.type === "driver_auto" || item.type === "train_spawned"; }), false);
});

test("KRL driver changing to AUTO does not mention everyone", function () {
  const before = train({ train_name: "Commuter Line Yogyakarta", is_kajj: false, category: "KRL", category_key: "KRL" });
  const after = Object.assign({}, before, { driver_name: "AUTO / KOSONG", driver_is_auto: true });
  const events = compareSnapshots(snapshot([before]), snapshot([after]));
  assert.equal(events.some(function (item) { return item.type === "driver_auto"; }), false);
});

test("removed train on a still active server is logged as done", function () {
  const events = compareSnapshots(snapshot([train()]), snapshot([]));
  assert.equal(events.some(function (item) { return item.type === "train_done"; }), true);
});

test("server disappearance does not fabricate train deletion events", function () {
  const before = snapshot([train()], ["SERVER-A"]);
  const after = snapshot([], []);
  const events = compareSnapshots(before, after);
  assert.equal(events.some(function (item) { return item.type === "server_offline"; }), true);
  assert.equal(events.some(function (item) { return item.type === "train_done"; }), false);
});

test("mention permission is allowed only in explicit KAJJ alert payload", function () {
  const payload = makeEventEmbed([{ type: "driver_auto", title: "KAJJ driver AUTO", description: "test", is_kajj: true }], true);
  assert.equal(payload.content, "@everyone");
  assert.deepEqual(payload.allowed_mentions.parse, ["everyone"]);
});
