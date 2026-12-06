"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const presenceSource = fs.readFileSync(path.resolve(__dirname, "../src/services/presence.js"), "utf8");
const indexSource = fs.readFileSync(path.resolve(__dirname, "../src/index.js"), "utf8");

test("Rich Presence is configured as Watching Locotrack", function () {
  assert.match(presenceSource, /name:\s*"Locotrack"/);
  assert.match(presenceSource, /type:\s*ActivityType\.Watching/);
  assert.match(presenceSource, /status:\s*"online"/);
  assert.match(indexSource, /applyLocotrackPresence\(readyClient\.user\)/);
});

test("slash commands are automatically registered after Discord login", function () {
  assert.match(indexSource, /registerCommands\(\)/);
  assert.match(indexSource, /config\.autoDeployCommands/);
  assert.match(indexSource, /Berhasil mendaftarkan/);
});
