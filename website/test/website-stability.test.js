"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");

function createResponse() {
  const headers = {};
  return {
    statusCode: 200,
    headers,
    body: "",
    setHeader(name, value) { headers[name.toLowerCase()] = value; },
    end(value) { this.body = value == null ? "" : String(value); }
  };
}

function createAdminToken(secret, role = "zero", extra = {}) {
  const payload = Buffer.from(JSON.stringify({ ...extra, role, exp: Math.floor(Date.now() / 1000) + 600 })).toString("base64url");
  const signature = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  return payload + "." + signature;
}

test("schedule replacement uses one RPC transaction and includes station metadata", async (t) => {
  const api = require("../api/supabase");
  const previousFetch = global.fetch;
  const previousUrl = process.env.SUPABASE_URL;
  const previousKey = process.env.SUPABASE_SECRET_KEY;
  t.after(() => {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = previousKey;
  });

  process.env.SUPABASE_URL = "https://example-project.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "sb_secret_test_only_not_a_real_key";
  let captured;
  global.fetch = async (url, options) => {
    captured = { url, options, body: JSON.parse(options.body) };
    return new Response(null, { status: 204 });
  };

  await api.__test.replaceSchedules("delanggu", [
    { sort_order: 0, sort_minutes: 315, is_active: true, schedule_data: { no: "1", nama: "Contoh" } }
  ], { id: "delanggu", name: "Stasiun Delanggu", last_updated: "04/12/2026 21:00 WIB" });

  assert.match(captured.url, /\/rpc\/replace_station_schedules$/);
  assert.equal(captured.options.method, "POST");
  assert.equal(captured.body.p_station_id, "delanggu");
  assert.equal(captured.body.p_rows.length, 1);
  assert.equal(captured.body.p_station.id, "delanggu");
  assert.doesNotMatch(captured.url, /train_schedules\?station_id=.*DELETE/i);
});

test("saveSchedules refuses a missing array instead of clearing existing station schedules", async (t) => {
  const handler = require("../api/supabase");
  const previousFetch = global.fetch;
  const envKeys = ["ADMIN_SESSION_SECRET"];
  const previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
  t.after(() => {
    global.fetch = previousFetch;
    for (const key of envKeys) {
      if (previousEnv[key] === undefined) delete process.env[key];
      else process.env[key] = previousEnv[key];
    }
  });
  process.env.ADMIN_SESSION_SECRET = "test-session-secret-with-at-least-32-characters";
  let called = false;
  global.fetch = async () => { called = true; throw new Error("Database must not be reached"); };
  const res = createResponse();
  await handler({
    method: "POST",
    headers: { authorization: "Bearer " + createAdminToken(process.env.ADMIN_SESSION_SECRET, "station", { stationId: "delanggu" }) },
    body: { action: "saveSchedules", stationId: "delanggu" }
  }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(called, false);
  assert.match(res.body, /tidak akan menghapus jadwal/);
});

test("schedule replacement rejects invalid IDs, non-arrays, and oversized batches", async () => {
  const { replaceSchedules } = require("../api/supabase").__test;
  await assert.rejects(() => replaceSchedules("../stations", []), /ID stasiun tidak valid/);
  await assert.rejects(() => replaceSchedules("delanggu", {}), /array/);
  await assert.rejects(() => replaceSchedules("delanggu", Array.from({ length: 10001 }, () => ({}))), /10\.000/);
});

test("server-side deployment rejects unauthenticated requests", async (t) => {
  const handler = require("../api/deploy");
  const previousFetch = global.fetch;
  let called = false;
  global.fetch = async () => { called = true; throw new Error("Network must not be reached"); };
  t.after(() => { global.fetch = previousFetch; });

  const res = createResponse();
  await handler({ method: "POST", headers: {}, body: { files: [] } }, res);
  assert.equal(res.statusCode, 401);
  assert.equal(called, false);
  assert.match(res.body, /Sesi admin/);
});

test("server-side deployment binds request to configured Vercel project", async (t) => {
  const handler = require("../api/deploy");
  const previousFetch = global.fetch;
  const envKeys = ["ADMIN_SESSION_SECRET", "VERCEL_TOKEN", "VERCEL_PROJECT_ID", "VERCEL_PROJECT_NAME"];
  const previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
  t.after(() => {
    global.fetch = previousFetch;
    for (const key of envKeys) {
      if (previousEnv[key] === undefined) delete process.env[key];
      else process.env[key] = previousEnv[key];
    }
  });

  process.env.ADMIN_SESSION_SECRET = "test-session-secret-with-at-least-32-characters";
  process.env.VERCEL_TOKEN = "test-token-not-a-real-credential";
  process.env.VERCEL_PROJECT_ID = "prj_test_project_id";
  process.env.VERCEL_PROJECT_NAME = "depo-kereta-test";
  let outbound;
  global.fetch = async (url, options) => {
    outbound = { url, options, body: JSON.parse(options.body) };
    return new Response(JSON.stringify({ id: "dpl_test", url: "depo-kereta-preview.vercel.app", readyState: "QUEUED" }), {
      status: 201,
      headers: { "Content-Type": "application/json" }
    });
  };

  const files = [
    "index.html", "sw.js", "manifest.json", "icon-192.svg", "icon-512.svg", "badge.svg", "notifications.html", "status.html", "monitoring.html",
    "api/deploy.js", "api/deploy-status.js", "api/supabase.js", "api/push.js", "api/push-worker.js", "api/monitoring.js", "api/widget.js", "api/_lib/push-service.js", "package.json", "vercel.json"
  ].map(file => ({ file, data: file === "package.json" ? JSON.stringify({ dependencies: { "web-push": "^3.6.7" } }) : "test-source" }));
  const res = createResponse();
  await handler({
    method: "POST",
    headers: { authorization: "Bearer " + createAdminToken(process.env.ADMIN_SESSION_SECRET) },
    body: { files }
  }, res);

  assert.equal(res.statusCode, 202);
  assert.equal(outbound.body.project, "prj_test_project_id");
  assert.equal(outbound.body.target, "production");
  assert.equal(outbound.options.headers.Authorization, "Bearer test-token-not-a-real-credential");
  assert.equal(JSON.parse(res.body).readyState, "QUEUED");
});

test("deployment status rejects unauthenticated requests without contacting Vercel", async (t) => {
  const handler = require("../api/deploy-status");
  const previousFetch = global.fetch;
  let called = false;
  global.fetch = async () => { called = true; throw new Error("Network must not be reached"); };
  t.after(() => { global.fetch = previousFetch; });

  const res = createResponse();
  await handler({ method: "POST", headers: {}, body: { deploymentId: "dpl_example123" } }, res);
  assert.equal(res.statusCode, 401);
  assert.equal(called, false);
});

test("deployment status validates project ownership and returns only safe status fields", async (t) => {
  const handler = require("../api/deploy-status");
  const previousFetch = global.fetch;
  const envKeys = ["ADMIN_SESSION_SECRET", "VERCEL_TOKEN", "VERCEL_PROJECT_ID"];
  const previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
  t.after(() => {
    global.fetch = previousFetch;
    for (const key of envKeys) {
      if (previousEnv[key] === undefined) delete process.env[key];
      else process.env[key] = previousEnv[key];
    }
  });

  process.env.ADMIN_SESSION_SECRET = "test-session-secret-with-at-least-32-characters";
  process.env.VERCEL_TOKEN = "test-token-not-a-real-credential";
  process.env.VERCEL_PROJECT_ID = "prj_test_project_id";
  let outbound;
  global.fetch = async (url, options) => {
    outbound = { url, options };
    return new Response(JSON.stringify({
      id: "dpl_example123",
      projectId: "prj_test_project_id",
      readyState: "READY",
      url: "depo-kereta-example.vercel.app",
      token: "SHOULD_NOT_BE_RETURNED"
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  const res = createResponse();
  await handler({
    method: "POST",
    headers: { authorization: "Bearer " + createAdminToken(process.env.ADMIN_SESSION_SECRET) },
    body: { deploymentId: "dpl_example123" }
  }, res);

  const payload = JSON.parse(res.body);
  assert.equal(res.statusCode, 200);
  assert.equal(payload.readyState, "READY");
  assert.equal(payload.url, "https://depo-kereta-example.vercel.app");
  assert.equal(Object.hasOwn(payload, "token"), false);
  assert.match(outbound.url, /api\.vercel\.com\/v13\/deployments\/dpl_example123/);
  assert.equal(outbound.options.headers.Authorization, "Bearer test-token-not-a-real-credential");
});

test("deployment status refuses deployments belonging to another Vercel project", async (t) => {
  const handler = require("../api/deploy-status");
  const previousFetch = global.fetch;
  const envKeys = ["ADMIN_SESSION_SECRET", "VERCEL_TOKEN", "VERCEL_PROJECT_ID"];
  const previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
  t.after(() => {
    global.fetch = previousFetch;
    for (const key of envKeys) {
      if (previousEnv[key] === undefined) delete process.env[key];
      else process.env[key] = previousEnv[key];
    }
  });

  process.env.ADMIN_SESSION_SECRET = "test-session-secret-with-at-least-32-characters";
  process.env.VERCEL_TOKEN = "test-token-not-a-real-credential";
  process.env.VERCEL_PROJECT_ID = "prj_test_project_id";
  global.fetch = async () => new Response(JSON.stringify({ projectId: "prj_someone_else", readyState: "READY" }), { status: 200 });

  const res = createResponse();
  await handler({
    method: "POST",
    headers: { authorization: "Bearer " + createAdminToken(process.env.ADMIN_SESSION_SECRET) },
    body: { deploymentId: "dpl_example123" }
  }, res);
  assert.equal(res.statusCode, 404);
  assert.match(res.body, /tidak ditemukan/);
});

test("health endpoint reports configuration state without serializing secrets", async (t) => {
  const handler = require("../api/health");
  const keys = ["SUPABASE_URL", "SUPABASE_SECRET_KEY", "ADMIN_SESSION_SECRET", "ADMIN_ZERO_PASSWORD", "VERCEL_TOKEN", "VERCEL_PROJECT_ID", "DISCORD_WEBHOOK_URL", "LOCOTRACK_LOGGER_WEBHOOK_URL"];
  const previousEnv = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const key of keys) {
      if (previousEnv[key] === undefined) delete process.env[key];
      else process.env[key] = previousEnv[key];
    }
  });
  for (const key of keys) process.env[key] = "SECRET_SENTINEL_" + key;

  const res = createResponse();
  await handler({ method: "GET" }, res);
  assert.equal(res.statusCode, 200);
  for (const key of keys) assert.equal(res.body.includes("SECRET_SENTINEL_" + key), false);
  const payload = JSON.parse(res.body);
  assert.equal(payload.ok, true);
  assert.equal(payload.checks.supabase, "not_configured");
  assert.equal(payload.checks.vercel_deploy, true);
  assert.equal(payload.checks.discord_status_webhook, true);
});

test("push send endpoint requires a signed Admin/Zero session", async (t) => {
  const handler = require("../api/push");
  const previousSecret = process.env.ADMIN_SESSION_SECRET;
  const previousFetch = global.fetch;
  process.env.ADMIN_SESSION_SECRET = "test-session-secret-with-at-least-32-characters";
  let called = false;
  global.fetch = async () => { called = true; throw new Error("Database must not be reached"); };
  t.after(() => {
    global.fetch = previousFetch;
    if (previousSecret === undefined) delete process.env.ADMIN_SESSION_SECRET;
    else process.env.ADMIN_SESSION_SECRET = previousSecret;
  });
  const res = createResponse();
  await handler({ method: "POST", headers: { host: "example.test", origin: "https://example.test" }, body: { action: "send", notification: { title: "Test", body: "Test" } } }, res);
  assert.equal(res.statusCode, 401);
  assert.equal(called, false);
});

test("push subscription validation rejects non-HTTPS and malformed keys", () => {
  const { validSubscription } = require("../api/push").__test;
  assert.equal(validSubscription({ endpoint: "http://push.example.test/abc", keys: { p256dh: "A".repeat(80), auth: "B".repeat(24) } }), false);
  assert.equal(validSubscription({ endpoint: "https://push.example.test/abc", keys: { p256dh: "bad", auth: "short" } }), false);
  assert.equal(validSubscription({ endpoint: "https://fcm.googleapis.com/fcm/send/test", keys: { p256dh: "A".repeat(80), auth: "B".repeat(24) } }), true);
  assert.equal(validSubscription({ endpoint: "https://push.example.test/abc", keys: { p256dh: "A".repeat(80), auth: "B".repeat(24) } }), false);
});

test("push worker rejects requests without the Vercel Cron secret", async (t) => {
  const handler = require("../api/push-worker");
  const previous = process.env.CRON_SECRET;
  process.env.CRON_SECRET = "test-cron-secret-with-at-least-32-characters";
  t.after(() => { if (previous === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = previous; });
  const res = createResponse();
  await handler({ method: "GET", headers: {} }, res);
  assert.equal(res.statusCode, 401);
  assert.match(res.body, /tidak terautentikasi/i);
});

test("push worker uses constant-time authentication for the configured cron secret", () => {
  const { authorize } = require("../api/push-worker").__test;
  const previous = process.env.CRON_SECRET;
  process.env.CRON_SECRET = "test-cron-secret-with-at-least-32-characters";
  try {
    assert.doesNotThrow(() => authorize({ headers: { authorization: "Bearer " + process.env.CRON_SECRET } }));
    assert.throws(() => authorize({ headers: { authorization: "Bearer wrong-secret" } }), /tidak terautentikasi/i);
  } finally {
    if (previous === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = previous;
  }
});

test("monitoring probes include unresolved Push outbox count without returning row data", async (t) => {
  const { checkSupabase } = require("../api/monitoring").__test;
  const previousFetch = global.fetch;
  const envKeys = ["SUPABASE_URL", "SUPABASE_SECRET_KEY"];
  const previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
  t.after(() => {
    global.fetch = previousFetch;
    for (const key of envKeys) {
      if (previousEnv[key] === undefined) delete process.env[key]; else process.env[key] = previousEnv[key];
    }
  });
  process.env.SUPABASE_URL = "https://example-project.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "sb_secret_test_only_not_a_real_key";
  const requested = [];
  global.fetch = async (url) => {
    requested.push(String(url));
    return new Response("[]", { status: 200, headers: { "content-range": "0-0/7" } });
  };
  const result = await checkSupabase();
  assert.equal(result.status, "online");
  assert.equal(result.push_queue.status, "online");
  assert.equal(result.push_queue.open_count, 7);
  assert.ok(requested.some((url) => url.includes("push_notification_outbox") && url.includes("dead_letter")));
});

test("monitoring endpoint does not disclose service configuration to unauthenticated users", async (t) => {
  const handler = require("../api/monitoring");
  const previousSecret = process.env.ADMIN_SESSION_SECRET;
  t.after(() => { if (previousSecret === undefined) delete process.env.ADMIN_SESSION_SECRET; else process.env.ADMIN_SESSION_SECRET = previousSecret; });
  process.env.ADMIN_SESSION_SECRET = "test-session-secret-with-at-least-32-characters";
  const res = createResponse();
  await handler({ method: "GET", headers: {} }, res);
  assert.equal(res.statusCode, 401);
  assert.doesNotMatch(res.body, /SUPABASE_SECRET_KEY|VERCEL_TOKEN|VAPID_PRIVATE_KEY/);
});

test("push outbox uses service-role-only access and row-locking claim semantics", () => {
  const sql = fs.readFileSync(path.join(root, "supabase-push-notifications-migration.sql"), "utf8");
  assert.match(sql, /create table if not exists public\.push_notification_outbox/);
  assert.match(sql, /for update skip locked/i);
  assert.match(sql, /grant execute on function public\.claim_push_notifications\(integer\) to service_role/i);
  assert.match(sql, /revoke all on public\.push_notification_outbox from public, anon, authenticated/i);
});

test("Vercel Schedules invokes the protected push worker every 15 minutes in WIB", () => {
  const config = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
  assert.equal(config.schedules["push-worker"].path, "/api/push-worker");
  assert.equal(config.schedules["push-worker"].requestMethod, "POST");
  assert.equal(config.schedules["push-worker"].schedule, "*/15 * * * *");
  assert.equal(config.schedules["push-worker"].timezone, "Asia/Jakarta");
  assert.equal(config.functions["api/push-worker.js"].maxDuration, 60);
  assert.equal(Object.hasOwn(config, "crons"), false);
  assert.match(fs.readFileSync(path.join(root, "api/push-worker.js"), "utf8"), /CRON_SECRET/);
});

test("schedule and announcement changes enqueue Push instead of synchronously fanning out", () => {
  const source = fs.readFileSync(path.join(root, "api/supabase.js"), "utf8");
  assert.match(source, /pushService\.enqueuePushNotification/);
  assert.doesNotMatch(source, /pushService\.sendPushNotification/);
});

test("backup export uses deterministic columns that exist in each core table", () => {
  const { ORDER_BY } = require("../scripts/backup-supabase");
  assert.equal(ORDER_BY.stations, "sort_order.asc,id.asc");
  assert.equal(ORDER_BY.train_schedules, "station_id.asc,sort_order.asc");
  assert.equal(ORDER_BY.station_banners, "station_id.asc");
  assert.equal(ORDER_BY.app_settings, "key.asc");
  assert.equal(ORDER_BY.station_admin_accounts, "station_id.asc");
});

test("service worker only removes its own cache namespace and bypasses API caching", () => {
  const source = fs.readFileSync(path.join(root, "sw.js"), "utf8");
  assert.match(source, /const CACHE_PREFIX = "depo-kereta-"/);
  assert.match(source, /const CACHE_NAME = "depo-kereta-offline-v54"/);
  assert.match(source, /key\.startsWith\(CACHE_PREFIX\)/);
  assert.match(source, /url\.pathname\.startsWith\(apiPath\)/);
  assert.match(source, /caches\.open\(CACHE_NAME\)\.then\(\(cache\) => cache\.match/);
  assert.doesNotMatch(source, /caches\.match\(event\.request\)/);
});

test("Supabase website reads use narrow projections and coalesce overlapping refreshes", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /fetchAllSupabaseRows\("stations", "id,code,name/);
  assert.match(html, /fetchAllSupabaseRows\("train_schedules", "station_id,sort_order,is_active,schedule_data"/);
  assert.match(html, /if \(SUPABASE_LOAD_PROMISE\)/);
  assert.match(html, /SUPABASE_REFRESH_PENDING = true/);
});

test("public status page coalesces overlapping refreshes and bounds its health request", () => {
  const html = fs.readFileSync(path.join(root, "status.html"), "utf8");
  assert.match(html, /let refreshPromise=null/);
  assert.match(html, /if\(refreshPromise\)return refreshPromise/);
  assert.match(html, /AbortSignal\.timeout\(7000\)/);
  assert.match(html, /document\.visibilityState!=="hidden"/);
});

test("public health checks cache Supabase probes briefly to avoid visitor-driven query bursts", () => {
  const source = fs.readFileSync(path.join(root, "api/health.js"), "utf8");
  assert.match(source, /databaseHealthCache/);
  assert.match(source, /Date\.now\(\) \+ 15000/);
});

test("all inline JavaScript blocks in shipped website HTML pages parse successfully", () => {
  const pages = ["index.html", "notifications.html", "status.html", "monitoring.html"];
  let checked = 0;
  for (const page of pages) {
    const html = fs.readFileSync(path.join(root, page), "utf8");
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    for (const [index, match] of scripts.entries()) {
      const attributes = match[1] || "";
      if (/\bsrc\s*=/.test(attributes)) continue;
      if (/type\s*=\s*["']application\/(?:ld\+)?json["']/i.test(attributes)) continue;
      const source = match[2].trim();
      if (!source) continue;
      new vm.Script(source, { filename: `${page}-inline-script-${index + 1}.js` });
      checked += 1;
    }
  }
  assert.ok(checked >= 8, `Expected inline scripts across all pages to be checked, got ${checked}`);
});

test("embedded API sources in index.html match deployable api files", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const sources = {
    SUPABASE_API_SOURCE: "api/supabase.js",
    ANALYTICS_API_SOURCE: "api/analytics.js",
    LOCOTRACK_API_SOURCE: "api/locotrack.js",
    LOCOTRACK_DISCORD_API_SOURCE: "api/locotrack-discord.js",
    LOCOTRACK_LOGGER_API_SOURCE: "api/locotrack-logger.js",
    HEALTH_API_SOURCE: "api/health.js",
    DEPLOY_API_SOURCE: "api/deploy.js",
    DEPLOY_STATUS_API_SOURCE: "api/deploy-status.js",
    PUSH_API_SOURCE: "api/push.js",
    MONITORING_API_SOURCE: "api/monitoring.js",
    PUSH_SERVICE_SOURCE: "api/_lib/push-service.js",
    WIDGET_API_SOURCE: "api/widget.js",
    SERVICE_WORKER_SOURCE: "sw.js",
    NOTIFICATIONS_HTML_SOURCE: "notifications.html",
    STATUS_HTML_SOURCE: "status.html",
    MONITORING_HTML_SOURCE: "monitoring.html",
    PACKAGE_JSON_SOURCE: "package.json",
    PUSH_CLIENT_SOURCE: "push-client.js"
  };

  function readEmbedded(name) {
    const marker = "const " + name + " = ";
    const index = html.indexOf(marker);
    assert.notEqual(index, -1, `Missing embedded source: ${name}`);
    const valueStart = index + marker.length;
    assert.equal(html[valueStart], "\"");
    let cursor = valueStart + 1;
    let escaped = false;
    while (cursor < html.length) {
      const character = html[cursor];
      if (escaped) { escaped = false; cursor += 1; continue; }
      if (character === "\\") { escaped = true; cursor += 1; continue; }
      if (character === "\"") break;
      cursor += 1;
    }
    assert.ok(cursor < html.length, `Unterminated embedded source: ${name}`);
    return JSON.parse(html.slice(valueStart, cursor + 1));
  }

  for (const [name, relativePath] of Object.entries(sources)) {
    const actual = fs.readFileSync(path.join(root, relativePath), "utf8");
    assert.equal(readEmbedded(name), actual, `${name} is stale; run npm run sync:api`);
  }
});


test("auto-deploy bundle includes Web Push pages, API helper, and package dependencies", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  for (const file of ["notifications.html", "status.html", "monitoring.html", "api/push.js", "api/push-worker.js", "api/monitoring.js", "api/widget.js", "api/_lib/push-service.js", "package.json", "vercel.json"]) {
    assert.match(html, new RegExp('file: "' + file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '"'));
  }
  const deploy = fs.readFileSync(path.join(root, "api/deploy.js"), "utf8");
  assert.match(deploy, /"package\.json"/);
  assert.match(deploy, /"vercel\.json"/);
});

test("PWA and Push notification icons exist and are included in Auto-Deploy", () => {
  const root = path.resolve(__dirname, "..");
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
  for (const file of ["icon-192.svg", "icon-512.svg", "badge.svg"]) {
    assert.ok(fs.statSync(path.join(root, file)).size > 100, `${file} must exist and be non-empty`);
  }
  assert.ok(manifest.icons.some((icon) => icon.src === "./icon-192.svg"));
  assert.ok(manifest.icons.some((icon) => icon.src === "./icon-512.svg"));
  const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
  assert.match(sw, /icon: "\.\/icon-192\.svg"/);
  assert.match(sw, /badge: "\.\/badge\.svg"/);
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  for (const file of ["icon-192.svg", "icon-512.svg", "badge.svg"]) {
    assert.match(html, new RegExp('file: "' + file + '"'));
  }
  const deploy = fs.readFileSync(path.join(root, "api/deploy.js"), "utf8");
  for (const file of ["icon-192.svg", "icon-512.svg", "badge.svg"]) assert.ok(deploy.includes('"' + file + '"'));
});

test("auto-deploy only persists the Service Worker version after Vercel READY", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /async function waitForVercelDeployment\(deploymentId, logEl\)/);
  assert.match(html, /await waitForVercelDeployment\(result\.deploymentId, logEl\)/);
  assert.match(html, /localStorage\.setItem\(STORAGE_KEYS\.swVersion, nextVersion\)/);
  assert.match(html, /const ROUTE_FIX_SW_VERSION_NUMBER = \"?\s*\d+\s*;|const ROUTE_FIX_SW_VERSION_NUMBER = \d+;/);
  assert.match(html, /buildUpdatedIndexHtmlContent\(nextVersion\)/);
});

test("Supabase transactional functions are restricted to service_role", () => {
  const sql = fs.readFileSync(path.join(root, "supabase-atomic-schedules-migration.sql"), "utf8");
  assert.match(sql, /create or replace function public\.replace_station_schedules\([\s\S]*?security definer/i);
  assert.match(sql, /create or replace function public\.create_station_with_schedules\([\s\S]*?security definer/i);
  assert.match(sql, /revoke all on function public\.replace_station_schedules\(text, jsonb, jsonb\) from public, anon, authenticated/i);
  assert.match(sql, /grant execute on function public\.replace_station_schedules\(text, jsonb, jsonb\) to service_role/i);
  assert.doesNotMatch(sql, /p_station jsonb default null/i);
  assert.match(sql, /grant execute on function public\.create_station_with_schedules\(jsonb, jsonb, jsonb, text\) to service_role/i);
});

test("station defaults use admin plus lowercase station code and custom passwords stay strong", async () => {
  const api = require("../api/supabase").__test;
  assert.equal(api.defaultStationAdminPassword("DL"), "admindl");
  assert.equal(api.defaultStationAdminPassword("NJ"), "adminnj");
  assert.equal(api.defaultStationAdminPassword("KW"), "adminkw");
  assert.equal(api.defaultStationAdminPassword("bad code"), "");

  const defaultHash = await api.hashPassword("admindl", { expectedDefaultPassword: "admindl" });
  assert.equal(await api.verifyPassword("admindl", defaultHash), true);
  assert.equal(await api.verifyPassword("wrong-password", defaultHash), false);
  await assert.rejects(() => api.hashPassword("admindl"), /minimal 10/);
  await assert.rejects(() => api.hashPassword("short", { expectedDefaultPassword: "adminkw" }), /minimal 10/);
  const changedHash = await api.hashPassword("Password-Baru-2026");
  assert.equal(await api.verifyPassword("Password-Baru-2026", changedHash), true);

  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /password awal otomatis admin \+ kode stasiun/i);
  assert.match(html, /contoh: admindl/i);
  assert.match(html, /Ganti password bawaan setelah login/i);
});

test("missing station accounts are provisioned from station codes without overwriting existing accounts", async (t) => {
  const api = require("../api/supabase").__test;
  const previousFetch = global.fetch;
  const envKeys = ["SUPABASE_URL", "SUPABASE_SECRET_KEY", "ADMIN_STATION_PASSWORDS"];
  const previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
  t.after(() => {
    global.fetch = previousFetch;
    for (const key of envKeys) {
      if (previousEnv[key] === undefined) delete process.env[key];
      else process.env[key] = previousEnv[key];
    }
  });

  process.env.SUPABASE_URL = "https://example-project.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "sb_secret_test_only_not_a_real_key";
  process.env.ADMIN_STATION_PASSWORDS = "{}";
  const existingHash = await api.hashPassword("Existing-Password-2026");
  const writes = [];
  global.fetch = async (url, options) => {
    if (options.method === "GET") {
      if (String(url).includes("station_id=eq.keepstation")) {
        return new Response(JSON.stringify([{ station_id: "keepstation", password_hash: existingHash }]), { status: 200 });
      }
      return new Response("[]", { status: 200 });
    }
    writes.push(JSON.parse(options.body));
    return new Response(null, { status: 204 });
  };

  const result = await api.ensureStationAdminAccounts([
    { id: "delanggu", code: "DL" },
    { id: "nganjuk", code: "NJ" },
    { id: "keepstation", code: "KS" }
  ]);
  assert.deepEqual(result, { created: 2, needsSetup: 0 });
  assert.equal(writes.length, 2);
  assert.equal(await api.verifyPassword("admindl", writes[0].password_hash), true);
  assert.equal(await api.verifyPassword("adminnj", writes[1].password_hash), true);
});


test("new station, schedules, banner, and password hash are sent through one atomic RPC", async (t) => {
  const handler = require("../api/supabase");
  const previousFetch = global.fetch;
  const previousSecret = process.env.ADMIN_SESSION_SECRET;
  const previousUrl = process.env.SUPABASE_URL;
  const previousKey = process.env.SUPABASE_SECRET_KEY;
  const previousVapidPublic = process.env.VAPID_PUBLIC_KEY;
  const previousVapidPrivate = process.env.VAPID_PRIVATE_KEY;
  const previousVapidSubject = process.env.VAPID_SUBJECT;
  t.after(() => {
    global.fetch = previousFetch;
    if (previousSecret === undefined) delete process.env.ADMIN_SESSION_SECRET; else process.env.ADMIN_SESSION_SECRET = previousSecret;
    if (previousUrl === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = previousKey;
    if (previousVapidPublic === undefined) delete process.env.VAPID_PUBLIC_KEY; else process.env.VAPID_PUBLIC_KEY = previousVapidPublic;
    if (previousVapidPrivate === undefined) delete process.env.VAPID_PRIVATE_KEY; else process.env.VAPID_PRIVATE_KEY = previousVapidPrivate;
    if (previousVapidSubject === undefined) delete process.env.VAPID_SUBJECT; else process.env.VAPID_SUBJECT = previousVapidSubject;
  });

  process.env.ADMIN_SESSION_SECRET = "test-session-secret-with-at-least-32-characters";
  process.env.SUPABASE_URL = "https://example-project.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "sb_secret_test_only_not_a_real_key";
  const vapidEcdh = crypto.createECDH("prime256v1");
  vapidEcdh.generateKeys();
  process.env.VAPID_PUBLIC_KEY = vapidEcdh.getPublicKey(undefined, "uncompressed").toString("base64url");
  process.env.VAPID_PRIVATE_KEY = vapidEcdh.getPrivateKey().toString("base64url");
  process.env.VAPID_SUBJECT = "mailto:test@example.com";
  const outbound = [];
  global.fetch = async (url, options) => {
    outbound.push({ url, body: options.body ? JSON.parse(options.body) : null });
    return new Response(null, { status: 204 });
  };

  const rawPassword = "admincbr";
  const res = createResponse();
  await handler({
    method: "POST",
    headers: { authorization: "Bearer " + createAdminToken(process.env.ADMIN_SESSION_SECRET, "zero") },
    body: {
      action: "createStation",
      station: { id: "contohbaru", code: "CBR", name: "Stasiun Contoh Baru", short_name: "Contoh Baru" },
      schedules: [{ sort_order: 0, sort_minutes: 100, is_active: true, schedule_data: { no: "1" } }],
      banner: { active: false }
    }
  }, res);

  assert.equal(res.statusCode, 200);
  const rpcCall = outbound.find(call => /\/rpc\/create_station_with_schedules$/.test(call.url));
  assert.ok(rpcCall, "atomic station RPC must be called");
  assert.equal(rpcCall.body.p_station.id, "contohbaru");
  assert.equal(rpcCall.body.p_rows.length, 1);
  assert.match(rpcCall.body.p_password_hash, /^scrypt\$16384\$8\$1\$/);
  assert.equal(await handler.__test.verifyPassword(rawPassword, rpcCall.body.p_password_hash), true);
  assert.ok(outbound.some(call => String(call.url).includes("push_notification_outbox")), "notification must be enqueued separately");
  assert.match(res.body, /station_code_default/);
  assert.equal(res.body.includes(rawPassword), false);
});

test("createStation accepts a custom initial password only when it has at least 10 characters", async (t) => {
  const handler = require("../api/supabase");
  const previousFetch = global.fetch;
  const previousSecret = process.env.ADMIN_SESSION_SECRET;
  t.after(() => {
    global.fetch = previousFetch;
    if (previousSecret === undefined) delete process.env.ADMIN_SESSION_SECRET; else process.env.ADMIN_SESSION_SECRET = previousSecret;
  });
  process.env.ADMIN_SESSION_SECRET = "test-session-secret-with-at-least-32-characters";
  let called = false;
  global.fetch = async () => { called = true; return new Response(null, { status: 204 }); };
  const res = createResponse();
  await handler({
    method: "POST",
    headers: { authorization: "Bearer " + createAdminToken(process.env.ADMIN_SESSION_SECRET, "zero") },
    body: {
      action: "createStation",
      station: { id: "contohbaru", code: "CBR", name: "Stasiun Contoh Baru" },
      schedules: [],
      initialPassword: "short"
    }
  }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(called, false);
  assert.match(res.body, /10–128 karakter/);
});



test("push worker processes a bounded queue batch to protect serverless execution time", async (t) => {
  const handler = require("../api/push-worker");
  const push = require("../api/_lib/push-service");
  const previous = push.processPushQueue;
  const oldSecret = process.env.CRON_SECRET;
  t.after(() => {
    push.processPushQueue = previous;
    if (oldSecret === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = oldSecret;
  });
  process.env.CRON_SECRET = "worker-secret-at-least-32-characters-long";
  let batchLimit = null;
  push.processPushQueue = async (limit) => { batchLimit = limit; return { claimed: 0, sent: 0, retried: 0, dead_letter: 0, failed: 0 }; };
  const res = createResponse();
  await handler({ method: "GET", headers: { authorization: "Bearer " + process.env.CRON_SECRET } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(batchLimit, 2);
});

test("push outbox returns an unavailable push to pending with retry after VAPID is missing", async (t) => {
  const push = require("../api/_lib/push-service");
  const previousFetch = global.fetch;
  const envKeys = ["SUPABASE_URL", "SUPABASE_SECRET_KEY", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"];
  const previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
  t.after(() => {
    global.fetch = previousFetch;
    for (const key of envKeys) {
      if (previousEnv[key] === undefined) delete process.env[key]; else process.env[key] = previousEnv[key];
    }
  });
  process.env.SUPABASE_URL = "https://example-project.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "sb_secret_test_only_not_a_real_key";
  delete process.env.VAPID_PUBLIC_KEY;
  delete process.env.VAPID_PRIVATE_KEY;
  delete process.env.VAPID_SUBJECT;
  const calls = [];
  global.fetch = async (url, options) => {
    calls.push({ url: String(url), method: options.method, body: options.body ? JSON.parse(options.body) : null });
    if (String(url).includes("/rpc/claim_push_notifications")) {
      return new Response(JSON.stringify([{ id: "outbox-test", title: "Test", body: "Test body", category: "announcements", tag: "test-tag", attempts: 1 }]), { status: 200 });
    }
    return new Response(null, { status: 204 });
  };
  const result = await push.processPushQueue(1);
  assert.equal(result.claimed, 1);
  assert.equal(result.retried, 1);
  const update = calls.find((call) => call.method === "PATCH");
  assert.ok(update);
  assert.equal(update.body.status, "pending");
  assert.ok(update.body.available_at);
  assert.equal(update.body.locked_at, null);
});

test("backup verifier validates SHA-256 and rejects altered backups", async (t) => {
  const os = require("node:os");
  const { verifyBackup } = require("../scripts/verify-backup");
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), "depo-backup-test-"));
  t.after(() => fs.promises.rm(directory, { recursive: true, force: true }));
  const file = path.join(directory, "backup.json");
  const raw = JSON.stringify({ format: "depo-kereta-core-backup", version: 1, created_at: "2026-12-05T00:00:00.000Z", project_ref: "test", tables: { stations: [{ id: "delanggu" }], train_schedules: [] }, skipped: [] });
  const checksum = crypto.createHash("sha256").update(raw).digest("hex");
  await fs.promises.writeFile(file, raw);
  await fs.promises.writeFile(file + ".sha256", checksum + "  backup.json\n");
  const verified = await verifyBackup(file);
  assert.equal(verified.verified, true);
  assert.deepEqual(verified.counts, { stations: 1, train_schedules: 0 });
  await fs.promises.writeFile(file, raw + " ");
  await assert.rejects(() => verifyBackup(file), /Checksum backup tidak cocok/);
});

test("Supabase request timeout is converted into a retryable service error", async (t) => {
  const { supabaseRequest } = require("../api/supabase").__test;
  const previousFetch = global.fetch;
  const previousUrl = process.env.SUPABASE_URL;
  const previousKey = process.env.SUPABASE_SECRET_KEY;
  t.after(() => {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = previousKey;
  });
  process.env.SUPABASE_URL = "https://example-project.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "sb_secret_test_only_not_a_real_key";
  global.fetch = async () => { const error = new Error("timeout"); error.name = "AbortError"; throw error; };
  await assert.rejects(() => supabaseRequest("stations?select=id", "GET"), (error) => {
    assert.equal(error.statusCode, 503);
    assert.match(error.message, /15 detik/);
    return true;
  });
});

test("VAPID diagnostics validates key format, private/public pair and subject without exposing private key", async (t) => {
  const service = require("../api/_lib/push-service");
  const keys = ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  t.after(() => keys.forEach((key) => previous[key] === undefined ? delete process.env[key] : process.env[key] = previous[key]));

  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  process.env.VAPID_PUBLIC_KEY = ecdh.getPublicKey(undefined, "uncompressed").toString("base64url");
  process.env.VAPID_PRIVATE_KEY = ecdh.getPrivateKey().toString("base64url");
  process.env.VAPID_SUBJECT = "mailto:admin@example.com";
  const valid = service.vapidDiagnostics();
  assert.equal(valid.available, true);
  assert.equal(valid.pairMatches, true);
  assert.equal(valid.publicKey, process.env.VAPID_PUBLIC_KEY);
  assert.equal(Object.hasOwn(valid, "privateKey"), false);

  const other = crypto.createECDH("prime256v1");
  other.generateKeys();
  process.env.VAPID_PRIVATE_KEY = other.getPrivateKey().toString("base64url");
  const mismatch = service.vapidDiagnostics();
  assert.equal(mismatch.available, false);
  assert.equal(mismatch.reason, "vapid_key_pair_mismatch");
});

test("push config endpoint reports VAPID even when push history migration/database is unavailable", async (t) => {
  const handler = require("../api/push");
  const push = require("../api/_lib/push-service");
  const previousDbRequest = push.dbRequest;
  const envKeys = ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"];
  const previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
  t.after(() => {
    push.dbRequest = previousDbRequest;
    envKeys.forEach((key) => previousEnv[key] === undefined ? delete process.env[key] : process.env[key] = previousEnv[key]);
  });
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  process.env.VAPID_PUBLIC_KEY = ecdh.getPublicKey(undefined, "uncompressed").toString("base64url");
  process.env.VAPID_PRIVATE_KEY = ecdh.getPrivateKey().toString("base64url");
  process.env.VAPID_SUBJECT = "mailto:admin@example.com";
  push.dbRequest = async () => { throw new Error("push_notification_history relation is missing"); };
  const res = createResponse();
  await handler({ method: "GET", url: "/api/push?config=1", headers: {} }, res);
  const body = JSON.parse(res.body);
  assert.equal(res.statusCode, 200);
  assert.equal(body.available, true);
  assert.equal(body.publicKey, process.env.VAPID_PUBLIC_KEY);
  assert.equal(body.history_requested, false);
  assert.equal(body.history_available, null);
  assert.doesNotMatch(res.body, new RegExp(process.env.VAPID_PRIVATE_KEY));
});

test("main website preserves native scroll restoration and has no automatic scroll-to-top on page load", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.doesNotMatch(html, /depo-initial-viewport-position-v\d+/);
  assert.doesNotMatch(html, /history\.scrollRestoration\s*=\s*["']manual["']/);
  assert.match(html, /Native browser scroll restoration is preserved/);
  assert.doesNotMatch(html, /window\.location\.reload\s*\(/);
  assert.match(html, /function refreshVisibleRouteAfterSupabaseSync/);
  assert.match(html, /SUPABASE_UI_DATA_SIGNATURE/);
});

test("notification settings page refreshes subscriptions when the VAPID public key changes", () => {
  const page = fs.readFileSync(path.join(root, "notifications.html"), "utf8");
  assert.match(page, /previousPublicKey!==config\.publicKey/);
  assert.match(page, /subscription\.unsubscribe\(\)/);
  assert.match(page, /depo_push_public_key_v1/);
});

test("push client auto-resubscribes previously granted devices and requests permission only from its explicit button", () => {
  const client = fs.readFileSync(path.join(root, "push-client.js"), "utf8");
  assert.match(client, /Notification\.permission === "granted"/);
  assert.match(client, /ensureSubscription\(\)/);
  assert.match(client, /addEventListener\("click", async function/);
  assert.match(client, /Notification\.requestPermission\(\)/);
  assert.match(client, /api\/push\?config=1/);
  assert.match(client, /previousPublicKey !== config\.publicKey/);
  assert.match(client, /await subscription\.unsubscribe\(\)/);
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(index, /\{ file: "push-client\.js", data: PUSH_CLIENT_SOURCE \}/);
  const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
  assert.match(sw, /"\.\/push-client\.js"/);
});


test("mobile website keeps Welcome scrollable, countdown visible and station cards in one column", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /welcome-screen/);
  assert.match(html, /welcome-scroll-cue/);
  assert.match(html, /\.station-cards-grid\{grid-template-columns:minmax\(0,1fr\)!important/);
  assert.match(html, /\.gapeka-cd-grid\{width:100%;grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(html, /Favorit selalu berada di kelompok paling atas/);
  assert.match(html, /Stasiun non-favorit diurutkan alfabetis/);
  assert.doesNotMatch(html, /Berhenti\s+\d{2}:\d{2}\s*\/\s*\d{2}:\d{2}/);
  assert.match(html, /nextObj\.stage === "DEPARTURE"[\s\S]{0,100}Berangkat/);
  assert.match(html, /Datang \${train\.datang} WIB/);
});

test("public-facing Director labels no longer expose legacy Zero or Owner wording", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, />Direktur — Kontrol Global Semua Stasiun</);
  assert.match(html, />Keluar Direktur</);
  assert.match(html, />Simpan Password Direktur</);
  assert.match(html, /LOCOTRACK • AKSES KHUSUS DIREKTUR/);
  const monitoring = fs.readFileSync(path.join(root, "monitoring.html"), "utf8");
  assert.match(monitoring, /DIREKTUR &amp; MASTER · SYSTEM DIAGNOSTICS/);
  assert.doesNotMatch(monitoring, /ADMIN ZERO · SYSTEM DIAGNOSTICS/);
  assert.doesNotMatch(html, />(?:ZERO|Kunci Zero|Simpan Password Zero)</);
  assert.doesNotMatch(html, /LOCOTRACK • AKSES HANYA UNTUK OWNER/);
  assert.doesNotMatch(html, /ADMIN ZERO · SYSTEM DIAGNOSTICS/);
});
