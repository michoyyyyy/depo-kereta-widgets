"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const websiteApiPath = path.resolve(__dirname, "../../website/api/locotrack-logger.js");
const websiteHtmlPath = path.resolve(__dirname, "../../website/index.html");

if (!fs.existsSync(websiteApiPath) || !fs.existsSync(websiteHtmlPath)) {
  test("website integration boundary tests require the separate website project", { skip: "Website source is not included in this Discord bot package." }, function () {});
} else {
  const vm = require("node:vm");
  const loggerHandler = require("../../website/api/locotrack-logger");
  const html = fs.readFileSync(websiteHtmlPath, "utf8");

function makeResponse() {
  return {
    statusCode: 200,
    headers: {},
    setHeader(key, value) { this.headers[key] = value; },
    end(body) { this.body = JSON.parse(body); }
  };
}

function directorToken() {
  const crypto = require("node:crypto");
  const secret = "local-test-secret-value-with-more-than-32-characters";
  process.env.ADMIN_SESSION_SECRET = secret;
  const payload = Buffer.from(JSON.stringify({ role: "zero", exp: Math.floor(Date.now() / 1000) + 120 })).toString("base64url");
  const signature = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  return payload + "." + signature;
}

test("website exposes category filter and uses Discord.js as the only operational event monitor", function () {
  assert.match(html, /id="rbCategoryFilters"/);
  assert.match(html, /function rbClassifyLocotrackTrain/);
  assert.doesNotMatch(html, /function rbSendLoggerEvent/);
  assert.match(html, /Event operasional dipantau satu kali oleh Discord\.js Bot/);
});

test("browser category classifier separates KRL, KAJJ and freight/duty", function () {
  const start = html.indexOf("      function rbParseLocotrackRgb(value) {");
  const end = html.indexOf("      function rbRenderCategoryFilters() {", start);
  assert.ok(start >= 0 && end > start, "category classifier function exists");
  const context = {};
  vm.createContext(context);
  vm.runInContext(html.slice(start, end) + "\nglobalThis.classify = rbClassifyLocotrackTrain;", context);
  assert.equal(context.classify({ train_name: "Nama tidak dikenal", raw_color: "#e94b4b" }).key, "KRL");
  assert.equal(context.classify({ train_name: "Jaya Utama Selatan", raw_color: "#479AF2" }).isKajj, true);
  assert.equal(context.classify({ train_name: "Nama tidak dikenal", raw_color: "#e4b52e" }).key, "LOCO_OTHER");
  assert.doesNotMatch(html, /kajjNames|KAJJ_NAMES/);
});

test("website Logger endpoint refuses operational event actions to prevent duplicate monitoring", async function () {
  let fetchCalls = 0;
  const previousFetch = global.fetch;
  global.fetch = async function () { fetchCalls += 1; return new Response("{}", { status: 200 }); };
  try {
    const response = makeResponse();
    await loggerHandler({ method: "POST", headers: {}, body: { action: "event", event: { type: "train_spawned" } } }, response);
    assert.equal(response.statusCode, 409);
    assert.equal(fetchCalls, 0);
  } finally {
    global.fetch = previousFetch;
  }
});

test("Director test action sends a test message to the separate Logger webhook", async function () {
  process.env.LOCOTRACK_LOGGER_WEBHOOK_URL = "https://discord.com/api/webhooks/123456789012345678/test-token";
  const previousFetch = global.fetch;
  let captured = null;
  global.fetch = async function (url, options) {
    captured = { url: String(url), options: options };
    return new Response(JSON.stringify({ id: "test-message-id" }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    const response = makeResponse();
    await loggerHandler({ method: "POST", headers: { authorization: "Bearer " + directorToken() }, body: { action: "test" } }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.ok, true);
    assert.ok(captured.url.includes("discord.com/api/webhooks/"));
    const payload = JSON.parse(captured.options.body);
    assert.match(payload.embeds[0].title, /TEST EVENT/);
    assert.deepEqual(payload.allowed_mentions.parse, []);
  } finally {
    global.fetch = previousFetch;
  }
});

}
