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


test("Recruitment migration provisions application, settings and email tables with duplicate protection", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const sql = fs.readFileSync(path.join(__dirname, "../supabase-recruitment-migration.sql"), "utf8");
  for (const table of ["recruitment_settings", "recruitment_applications", "recruitment_email_logs"]) {
    assert.match(sql, new RegExp("create table if not exists public\\." + table));
    assert.match(sql, new RegExp("alter table public\\." + table + " enable row level security"));
  }
  assert.match(sql, /recruitment_email_normalized_unique_idx/);
  assert.match(sql, /recruitment_phone_normalized_unique_idx/);
  assert.match(sql, /recruitment_public_token_hash_unique_idx/);
  assert.match(sql, /revoke all on public\.recruitment_applications from anon, authenticated/);
  assert.match(sql, /grant select, insert, update, delete on public\.recruitment_applications to service_role/);
});


test("Recruitment validates required reason and WhatsApp channel link conditionally", () => {
  const validate = require("../api/supabase").__test.validateRecruitmentApplication;
  const base = {
    fullName: "Pelamar Depo",
    phone: "081234567890",
    email: "pelamar@example.com",
    reason: "Saya ingin bergabung dan membantu operasional Depo Kereta."
  };
  const clean = validate(base);
  assert.equal(clean.phone, "+6281234567890");
  assert.equal(clean.experience, "");
  assert.throws(() => validate({ ...base, reason: "Singkat" }), /Alasan bergabung wajib diisi/);
  assert.throws(() => validate({ ...base, channelExperience: "Pernah mengelola saluran" }), /Link saluran WhatsApp wajib diisi/);
  assert.throws(() => validate({ ...base, channelExperience: "Pernah mengelola saluran", channelUrl: "https://example.com" }), /tautan saluran WhatsApp yang valid/);
  assert.equal(validate({ ...base, channelExperience: "Pernah mengelola saluran", channelUrl: "https://whatsapp.com/channel/abc123" }).channelUrl, "https://whatsapp.com/channel/abc123");
});
