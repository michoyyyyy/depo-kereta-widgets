"use strict";

const pushService = require("./_lib/push-service");

let databaseHealthCache = { expiresAt: 0, value: null };
let databaseHealthInFlight = null;

async function checkDatabase(options) {
  const opts = options || {};
  if (!opts.force && databaseHealthCache.value && Date.now() < databaseHealthCache.expiresAt) return databaseHealthCache.value;
  if (databaseHealthInFlight) return databaseHealthInFlight;
  databaseHealthInFlight = checkDatabaseUncached();
  try {
    const result = await databaseHealthInFlight;
    databaseHealthCache = { value: result, expiresAt: Date.now() + 15000 };
    return result;
  } finally {
    databaseHealthInFlight = null;
  }
}

async function checkDatabaseUncached() {
  const url = String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || "");
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) || !key.startsWith("sb_secret_")) return { status: "not_configured", latency_ms: null };
  const started = Date.now();
  try {
    const response = await fetch(url + "/rest/v1/stations?select=id&limit=1", {
      headers: { apikey: key, Accept: "application/json" },
      signal: AbortSignal.timeout(5000)
    });
    return { status: response.ok ? "online" : "degraded", latency_ms: Date.now() - started };
  } catch (_) {
    return { status: "degraded", latency_ms: Date.now() - started };
  }
}

module.exports = async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); res.statusCode = 405; return res.end(JSON.stringify({ ok: false, error: "Gunakan GET." })); }
  const supabase = await checkDatabase();
  const pushDiagnostics = pushService.vapidDiagnostics();
  const checks = {
    vercel_function: true,
    supabase: supabase.status,
    web_push: pushDiagnostics.available ? "configured" : (pushDiagnostics.reason === "missing_environment_variables" ? "not_configured" : "invalid"),
    web_push_details: {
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
    push_worker: Boolean(process.env.CRON_SECRET && process.env.CRON_SECRET.length >= 32),
    vercel_deploy: Boolean(process.env.VERCEL_TOKEN && process.env.VERCEL_PROJECT_ID),
    discord_status_webhook: Boolean(process.env.DISCORD_WEBHOOK_URL),
    discord_logger_webhook: Boolean(process.env.LOCOTRACK_LOGGER_WEBHOOK_URL)
  };
  const status = supabase.status === "online" ? "online" : "degraded";
  res.statusCode = 200;
  res.end(JSON.stringify({ ok: true, service: "Depo Kereta API", status, checks, latency_ms: supabase.latency_ms, timestamp: new Date().toISOString() }));
};

module.exports.__test = { checkDatabase, checkDatabaseUncached };
