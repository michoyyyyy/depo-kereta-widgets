"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

function response() {
  return {
    statusCode: 200,
    headers: {},
    body: "",
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(value) { this.body = value == null ? "" : String(value); }
  };
}

function token(secret, role = "zero", extra = {}) {
  const payload = Buffer.from(JSON.stringify({ ...extra, role, exp: Math.floor(Date.now() / 1000) + 600 })).toString("base64url");
  return payload + "." + crypto.createHmac("sha256", secret).update(payload).digest("base64url");
}

test("support report rejects short and malformed submissions before touching Supabase", async (t) => {
  const api = require("../api/supabase");
  const previous = process.env.ADMIN_SESSION_SECRET;
  process.env.ADMIN_SESSION_SECRET = "test-session-secret-with-at-least-32-characters";
  t.after(() => { if (previous === undefined) delete process.env.ADMIN_SESSION_SECRET; else process.env.ADMIN_SESSION_SECRET = previous; });
  await assert.rejects(() => api.__test.submitSupportReport({ headers: {}, socket: {} }, {
    category: "incident", title: "bad", description: "too short"
  }), /Judul laporan/);
});

test("public support report validates category and station ID", async (t) => {
  const api = require("../api/supabase");
  const previous = process.env.ADMIN_SESSION_SECRET;
  process.env.ADMIN_SESSION_SECRET = "test-session-secret-with-at-least-32-characters";
  t.after(() => { if (previous === undefined) delete process.env.ADMIN_SESSION_SECRET; else process.env.ADMIN_SESSION_SECRET = previous; });
  await assert.rejects(() => api.__test.submitSupportReport({ headers: {}, socket: {} }, {
    category: "unknown", title: "Laporan valid", description: "Deskripsi laporan yang cukup panjang.", stationId: "../invalid"
  }), /Kategori laporan/);
});

test("audit log stores role-scoped metadata without credentials", async (t) => {
  const api = require("../api/supabase");
  const previousFetch = global.fetch;
  const previousEnv = { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SECRET_KEY };
  process.env.SUPABASE_URL = "https://operations-test.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "sb_secret_test_only_not_a_real_key";
  let captured;
  global.fetch = async (url, options) => {
    captured = { url: String(url), options, body: JSON.parse(options.body) };
    return new Response(null, { status: 204 });
  };
  t.after(() => {
    global.fetch = previousFetch;
    if (previousEnv.url === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = previousEnv.url;
    if (previousEnv.key === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = previousEnv.key;
  });
  await api.__test.writeAuditLog({ role: "station", stationId: "delanggu" }, "save_schedules", "station", "delanggu", { count: 23 });
  assert.match(captured.url, /admin_audit_logs$/);
  assert.equal(captured.body.actor_role, "station");
  assert.equal(captured.body.actor_station_id, "delanggu");
  assert.equal(captured.body.details.count, 23);
  assert.equal(captured.options.headers.apikey, process.env.SUPABASE_SECRET_KEY);
});

test("audit log endpoint rejects station admin before database access", async (t) => {
  const handler = require("../api/supabase");
  const previousFetch = global.fetch;
  const previous = process.env.ADMIN_SESSION_SECRET;
  process.env.ADMIN_SESSION_SECRET = "test-session-secret-with-at-least-32-characters";
  let called = false;
  global.fetch = async () => { called = true; throw new Error("Database should not be reached"); };
  t.after(() => {
    global.fetch = previousFetch;
    if (previous === undefined) delete process.env.ADMIN_SESSION_SECRET; else process.env.ADMIN_SESSION_SECRET = previous;
  });
  const res = response();
  await handler({ method: "POST", headers: { authorization: "Bearer " + token(process.env.ADMIN_SESSION_SECRET, "station", { stationId: "delanggu" }) }, body: { action: "getAuditLogs" } }, res);
  assert.equal(res.statusCode, 403);
  assert.equal(called, false);
});


test("global native theme accepts only normalized six-digit HEX colors", () => {
  const api = require("../api/supabase");
  assert.deepEqual(api.__test.normalizeNativeAppTheme({ start: "#0a0b0c", end: "#DDEEFF" }), {
    start: "#0A0B0C", end: "#DDEEFF"
  });
  assert.throws(() => api.__test.normalizeNativeAppTheme({ start: "red", end: "#112233" }), /format HEX/);
});

test("public native theme endpoint returns only the safe theme value without a login token", async (t) => {
  const handler = require("../api/supabase");
  const previousFetch = global.fetch;
  const previousEnv = { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SECRET_KEY };
  process.env.SUPABASE_URL = "https://operations-theme-test.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "sb_secret_test_only_not_a_real_key";
  global.fetch = async () => new Response(JSON.stringify([{ value: { start: "#111111", end: "#333333" } }]), {
    status: 200, headers: { "content-type": "application/json" }
  });
  t.after(() => {
    global.fetch = previousFetch;
    if (previousEnv.url === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = previousEnv.url;
    if (previousEnv.key === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = previousEnv.key;
  });
  const res = response();
  await handler({ method: "POST", headers: {}, body: { action: "getNativeAppTheme" } }, res);
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.body);
  assert.deepEqual(body.theme, { start: "#111111", end: "#333333" });
  assert.equal(body.configured, true);
  assert.equal(JSON.stringify(body).includes("sb_secret"), false);
});
