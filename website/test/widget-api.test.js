"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const widget = require("../api/widget");
const { parseTime, getOperation, chooseNextEvent, buildTimeline, getDirection } = widget.__test;

test("widget API parses valid GAPEKA times and rejects Ls or invalid values", () => {
  assert.equal(parseTime("17:32"), 17 * 3600 + 32 * 60);
  assert.equal(parseTime("17:32:15"), 17 * 3600 + 32 * 60 + 15);
  assert.equal(parseTime("Ls"), null);
  assert.equal(parseTime("-"), null);
  assert.equal(parseTime("25:90"), null);
});

test("widget API classifies stop, departure, terminal, and through trains", () => {
  assert.equal(getOperation({ datang: "17:00", berangkat: "17:02" }), "STOP");
  assert.equal(getOperation({ datang: "-", berangkat: "17:02" }), "DEPARTURE");
  assert.equal(getOperation({ datang: "17:02", berangkat: "-" }), "TERMINAL");
  assert.equal(getOperation({ datang: "Ls", berangkat: "17:02" }), "THROUGH");
});

test("widget API chooses the nearest upcoming train event in WIB", () => {
  const now = new Date("2026-12-05T09:00:00.000Z"); // 16:00 WIB
  const result = chooseNextEvent([
    { no: "10", nama: "Lebih jauh", relasi: "GMR-SLO", datang: "17:30", berangkat: "17:32", status: "REGULER" },
    { no: "126", nama: "Batavia", relasi: "GMR-SLO", datang: "16:32", berangkat: "16:34", status: "REGULER" }
  ], now, "next");
  assert.equal(result.train.no, "126");
  assert.equal(result.event.type, "arrival");
  assert.equal(result.event.time, "16:32");
  assert.equal(result.event.secondsRemaining, 32 * 60);
});

test("widget API keeps a dwelling train and counts down to departure", () => {
  const now = new Date("2026-12-05T09:32:00.000Z"); // 16:32 WIB
  const result = chooseNextEvent([
    { no: "126", nama: "Batavia", relasi: "GMR-SLO", datang: "16:32", berangkat: "16:36", status: "REGULER" },
    { no: "10", nama: "Later", relasi: "GMR-SLO", datang: "17:00", berangkat: "17:02", status: "REGULER" }
  ], now, "next");
  assert.equal(result.train.no, "126");
  assert.equal(result.event.type, "departure");
  assert.equal(result.event.time, "16:36");
  assert.equal(result.event.secondsRemaining, 4 * 60);
});

test("widget API selects an earlier train event instead of prioritizing a dwelling train departure", () => {
  const now = new Date("2026-12-05T09:01:00.000Z"); // 16:01 WIB
  const result = chooseNextEvent([
    { no: "126", nama: "Dwelling", relasi: "GMR-SLO", datang: "16:00", berangkat: "16:10", status: "REGULER" },
    { no: "10", nama: "Earlier departure", relasi: "SLO-GMR", datang: "-", berangkat: "16:05", status: "REGULER" }
  ], now, "next");

  assert.equal(result.train.no, "10");
  assert.equal(result.event.type, "departure");
  assert.equal(result.event.time, "16:05");
});

test("widget API timeline includes events scheduled before a dwelling train departs", () => {
  const now = new Date("2026-12-05T09:01:00.000Z"); // 16:01 WIB
  const timeline = buildTimeline([
    { no: "126", nama: "Dwelling", relasi: "GMR-SLO", datang: "16:00", berangkat: "16:10", status: "REGULER" },
    { no: "10", nama: "Earlier departure", relasi: "SLO-GMR", datang: "-", berangkat: "16:05", status: "REGULER" }
  ], now, "next");

  assert.deepEqual(timeline.filter(item => item.available).slice(0, 2).map(item => [item.train.no, item.event.type, item.event.time]), [
    ["10", "departure", "16:05"],
    ["126", "departure", "16:10"]
  ]);
});

test("widget API precomputes arrival, departure, and the following train as timeline states", () => {
  const now = new Date("2026-12-05T09:00:00.000Z"); // 16:00 WIB
  const timeline = buildTimeline([
    { no: "126", nama: "Batavia", relasi: "GMR-SLO", datang: "16:05", berangkat: "16:08", status: "REGULER" },
    { no: "10", nama: "Argo", relasi: "GMR-SLO", datang: "16:10", berangkat: "16:12", status: "FAKULTATIF" }
  ], now, "next");

  assert.equal(timeline.length, 5);
  assert.deepEqual(timeline.filter(item => item.available).map(item => [item.train.no, item.event.type, item.event.time]), [
    ["126", "arrival", "16:05"],
    ["126", "departure", "16:08"],
    ["10", "arrival", "16:10"],
    ["10", "departure", "16:12"]
  ]);
  assert.equal(timeline.at(-1).available, false);
  assert.equal(Date.parse(timeline[1].displayAt), Date.parse(timeline[0].event.targetAt) + 300);
  assert.equal(Date.parse(timeline[2].displayAt), Date.parse(timeline[1].event.targetAt) + 300);
});

test("widget API clears the widget after the final scheduled event expires", () => {
  const now = new Date("2026-12-05T09:00:00.789Z"); // 16:00 WIB, with request milliseconds
  const timeline = buildTimeline([
    { no: "126", nama: "Batavia", relasi: "GMR-SLO", datang: "16:05", berangkat: "16:08", status: "REGULER" }
  ], now, "next");

  assert.equal(timeline.length, 3);
  assert.equal(timeline[0].available, true);
  assert.equal(timeline[1].event.type, "departure");
  assert.equal(timeline[2].available, false);
  assert.equal(timeline[2].train, null);
  assert.equal(timeline[2].event, null);
  assert.equal(new Date(timeline[0].event.targetAt).getUTCMilliseconds(), 0);
});

test("widget API advances immediately after the exact departure second", () => {
  const now = new Date("2026-12-05T09:08:00.000Z"); // 16:08:00 WIB
  const result = chooseNextEvent([
    { no: "126", nama: "Batavia", relasi: "GMR-SLO", datang: "16:05", berangkat: "16:08", status: "REGULER" },
    { no: "10", nama: "Argo", relasi: "GMR-SLO", datang: "16:10", berangkat: "16:12", status: "REGULER" }
  ], now, "next");
  assert.equal(result.train.no, "10");
  assert.equal(result.event.type, "arrival");
});

test("widget API precomputed timeline respects arrival/departure widget filters", () => {
  const now = new Date("2026-12-05T09:00:00.000Z"); // 16:00 WIB
  const trains = [
    { no: "1", nama: "Stop", relasi: "GMR-SLO", datang: "16:10", berangkat: "16:12", status: "REGULER" },
    { no: "2", nama: "Start", relasi: "SLO-GMR", datang: "-", berangkat: "16:08", status: "REGULER" }
  ];

  const arrivals = buildTimeline(trains, now, "arrival");
  const departures = buildTimeline(trains, now, "departure");
  assert.ok(arrivals.filter(item => item.available).every(item => item.event.type === "arrival"));
  assert.ok(departures.filter(item => item.available).every(item => item.event.type === "departure"));
  assert.equal(arrivals[0].train.no, "1");
  assert.equal(departures[0].train.no, "2");
});

test("widget API handles a train crossing midnight", () => {
  const now = new Date("2026-12-05T17:02:00.000Z"); // 00:02 WIB on Dec 6
  const result = chooseNextEvent([
    { no: "901", nama: "Malam", relasi: "SLO-GMR", datang: "23:58", berangkat: "00:05", status: "REGULER" }
  ], now, "next");
  assert.equal(result.train.no, "901");
  assert.equal(result.event.type, "departure");
  assert.equal(result.event.time, "00:05");
  assert.equal(result.event.secondsRemaining, 180);
});

test("widget API filters arrival and departure modes", () => {
  const now = new Date("2026-12-05T09:00:00.000Z");
  const trains = [
    { no: "1", nama: "Stop", relasi: "GMR-SLO", datang: "16:10", berangkat: "16:12", status: "REGULER" },
    { no: "2", nama: "Berangkat", relasi: "SLO-GMR", datang: "-", berangkat: "16:08", status: "REGULER" }
  ];
  assert.equal(chooseNextEvent(trains, now, "arrival").train.no, "1");
  assert.equal(chooseNextEvent(trains, now, "departure").train.no, "2");
});

test("widget API derives a station direction from its metadata and relation destination", () => {
  const station = {
    direction: { east: "Arah Solo / Timur", west: "Arah Jogja / Barat" },
    _metadata: {
      eastLabel: "Arah Solo / Timur (→ SLO / SGU / ML)",
      westLabel: "Arah Jogja / Barat (→ YK / PSE / GMR)"
    }
  };
  assert.equal(getDirection(station, { relasi: "GMR-SLO" }), "Arah Solo / Timur");
  assert.equal(getDirection(station, { relasi: "SLO-GMR" }), "Arah Jogja / Barat");
});

test("widget API refuses invalid station ids before contacting Supabase", async (t) => {
  const previousFetch = global.fetch;
  const called = false;
  global.fetch = async () => { throw new Error("Supabase must not be contacted"); };
  t.after(() => { global.fetch = previousFetch; });
  const res = { headers: {}, setHeader(key, value) { this.headers[key] = value; }, end(value) { this.body = value; } };
  await widget({ method: "GET", url: "/api/widget?station=..%2Fsecret" }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(JSON.parse(res.body).ok, false);
  assert.equal(called, false);
});

test("widget API returns a public station list without exposing database credentials", async (t) => {
  const previousFetch = global.fetch;
  const previousUrl = process.env.SUPABASE_URL;
  const previousKey = process.env.SUPABASE_SECRET_KEY;
  t.after(() => {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = previousKey;
    widget.__test.clearCache();
  });
  process.env.SUPABASE_URL = "https://widget-test.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "sb_secret_test_only_not_a_real_key";
  global.fetch = async () => new Response(JSON.stringify([
    { id: "delanggu", code: "DL", name: "Stasiun Delanggu", short_name: "Delanggu", daop: "DAOP 6", metadata: { eastShort: "Arah Solo / Timur", westShort: "Arah Jogja / Barat" }, sort_order: 1, is_active: true }
  ]), { status: 200, headers: { "Content-Type": "application/json" } });
  const res = { headers: {}, setHeader(key, value) { this.headers[key] = value; }, end(value) { this.body = value; } };
  await widget({ method: "GET", url: "/api/widget?mode=stations" }, res);
  const body = JSON.parse(res.body);
  assert.equal(res.statusCode, 200);
  assert.equal(body.stations[0].id, "delanggu");
  assert.equal(body.stations[0].direction.east, "Arah Solo / Timur");
  assert.equal(res.headers["Access-Control-Allow-Origin"], "*");
  assert.equal(Object.hasOwn(body, "SUPABASE_SECRET_KEY"), false);
});
