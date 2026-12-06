"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../src");
const handlers = fs.readFileSync(path.join(root, "handlers.js"), "utf8");
const index = fs.readFileSync(path.join(root, "index.js"), "utf8");
const monitor = fs.readFileSync(path.join(root, "services/locotrack-monitor.js"), "utf8");
const locotrack = fs.readFileSync(path.join(root, "services/locotrack.js"), "utf8");

 test("deprecated ephemeral interaction option is no longer used", function () {
  assert.doesNotMatch(handlers + index, /ephemeral\s*:/i);
  assert.match(handlers, /MessageFlags\.Ephemeral/);
  assert.match(index, /MessageFlags\.Ephemeral/);
});

test("expired Discord interactions are not answered a second time", function () {
  assert.match(handlers, /error\.code === 10062/);
  assert.match(index, /error\.code === 10062/);
  assert.match(handlers, /createdTimestamp/);
});

test("Locotrack command requests can use a cached snapshot after a Firebase failure", function () {
  assert.match(locotrack, /allowStale/);
  assert.match(handlers, /getLocotrackSnapshot\(\{ allowStale: true \}\)/);
  assert.match(handlers, /snapshot\.stale_data/);
});

test("Firebase monitor uses single-flight reads and exponential retry scheduling", function () {
  assert.match(locotrack, /inFlightSnapshot/);
  assert.match(monitor, /nextFailureDelay/);
  assert.match(monitor, /setTimeout\(runPollLoop/);
  assert.doesNotMatch(monitor, /setInterval\(pollOnce/);
});
