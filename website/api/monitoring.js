"use strict";

const crypto = require("crypto");
const pushService = require("./_lib/push-service");

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(payload));
}

function verifyAdmin(req) {
  const secret = String(process.env.ADMIN_SESSION_SECRET || "");
  if (secret.length < 32) throw Object.assign(new Error("ADMIN_SESSION_SECRET belum dikonfigurasi."), { statusCode: 503 });
  const match = String(req.headers.authorization || "").match(/^Bearer\s+(.+)$/i);
  if (!match) throw Object.assign(new Error("Sesi admin tidak ditemukan."), { statusCode: 401 });
  const parts = match[1].split(".");
  if (parts.length !== 2) throw Object.assign(new Error("Sesi admin tidak valid."), { statusCode: 401 });
  const expected = crypto.createHmac("sha256", secret).update(parts[0]).digest();
  const received = Buffer.from(parts[1], "base64url");
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) throw Object.assign(new Error("Sesi admin tidak valid."), { statusCode: 401 });
  let session;
  try { session = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")); }
  catch (_) { throw Object.assign(new Error("Sesi admin rusak."), { statusCode: 401 }); }
  if (!session.exp || session.exp < Math.floor(Date.now() / 1000)) throw Object.assign(new Error("Sesi admin kedaluwarsa."), { statusCode: 401 });
  if (!["zero", "master"].includes(session.role)) throw Object.assign(new Error("Monitoring hanya dapat dibuka Admin atau Admin Zero."), { statusCode: 403 });
  return session;
}

async function checkSupabase() {
  const base = String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || "");
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base) || !key.startsWith("sb_secret_")) return { status: "not_configured", latency_ms: null, station_count: null, schedule_count: null };
  const started = Date.now();
  const headers = { apikey: key, Accept: "application/json", Prefer: "count=exact" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const [stationsResponse, schedulesResponse, pushQueueResponse] = await Promise.all([
      fetch(base + "/rest/v1/stations?select=id&limit=1", { headers, signal: controller.signal }),
      fetch(base + "/rest/v1/train_schedules?select=id&limit=1", { headers, signal: controller.signal }),
      fetch(base + "/rest/v1/push_notification_outbox?select=id&status=in.(pending,processing,dead_letter)&limit=1", { headers, signal: controller.signal })
    ]);
    if (!stationsResponse.ok || !schedulesResponse.ok) throw new Error("Supabase menolak pemeriksaan database.");
    const countFrom = function (response) {
      const header = response.headers.get("content-range") || "";
      const match = header.match(/\/(\d+)$/);
      return match ? Number(match[1]) : null;
    };
    let pushQueue = { status: "not_migrated", open_count: null };
    if (pushQueueResponse.ok) pushQueue = { status: "online", open_count: countFrom(pushQueueResponse) };
    else if (pushQueueResponse.status !== 404) pushQueue = { status: "unavailable", open_count: null };
    return { status: "online", latency_ms: Date.now() - started, station_count: countFrom(stationsResponse), schedule_count: countFrom(schedulesResponse), push_queue: pushQueue };
  } catch (_) {
    return { status: "degraded", latency_ms: Date.now() - started, station_count: null, schedule_count: null };
  } finally { clearTimeout(timer); }
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return send(res, 405, { ok: false, error: "Gunakan GET." }); }
  try {
    verifyAdmin(req);
    const supabase = await checkSupabase();
    const pushDiagnostics = pushService.vapidDiagnostics();
    const checks = {
      website_api: { status: "online" },
      supabase: supabase,
      web_push: {
        status: pushDiagnostics.available ? "configured" : (pushDiagnostics.reason === "missing_environment_variables" ? "not_configured" : "invalid"),
        public_key_configured: pushDiagnostics.publicKeyConfigured,
        private_key_configured: pushDiagnostics.privateKeyConfigured,
        subject_configured: pushDiagnostics.subjectConfigured,
        public_key_valid: pushDiagnostics.publicKeyValid,
        private_key_valid: pushDiagnostics.privateKeyValid,
        subject_valid: pushDiagnostics.subjectValid,
        key_pair_matches: pushDiagnostics.pairMatches,
        missing: pushDiagnostics.missing,
        reason: pushDiagnostics.reason
      },
      push_worker: { status: process.env.CRON_SECRET && process.env.CRON_SECRET.length >= 32 ? "configured" : "not_configured" },
      vercel_deploy: { status: process.env.VERCEL_TOKEN && process.env.VERCEL_PROJECT_ID ? "configured" : "not_configured" },
      recruitment_email: { status: process.env.RESEND_API_KEY && process.env.RECRUITMENT_FROM_EMAIL ? "configured" : "not_configured" },
      discord_webhook: { status: process.env.DISCORD_WEBHOOK_URL ? "configured" : "not_configured" },
      locotrack_logger_webhook: { status: process.env.LOCOTRACK_LOGGER_WEBHOOK_URL ? "configured" : "not_configured" }
    };
    return send(res, 200, {
      ok: true,
      service: "Depo Kereta Monitoring",
      timestamp: new Date().toISOString(),
      runtime: { node: process.version, uptime_seconds: Math.round(process.uptime()) },
      checks
    });
  } catch (error) {
    return send(res, Number(error.statusCode) || 500, { ok: false, error: error.message || "Gagal memeriksa sistem." });
  }
};

module.exports.__test = { verifyAdmin, checkSupabase };
