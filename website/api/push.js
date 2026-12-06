"use strict";

const crypto = require("crypto");
const push = require("./_lib/push-service");

const rateLimits = new Map();

function send(res, status, payload, cacheControl) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", cacheControl || "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(payload));
}

function parseBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    if (Buffer.byteLength(req.body, "utf8") > 16384) throw Object.assign(new Error("Ukuran request terlalu besar."), { statusCode: 413 });
    return JSON.parse(req.body || "{}");
  }
  return {};
}

function verifyAdmin(req) {
  const secret = String(process.env.ADMIN_SESSION_SECRET || "");
  if (secret.length < 32) throw Object.assign(new Error("ADMIN_SESSION_SECRET belum dikonfigurasi."), { statusCode: 503 });
  const match = String(req.headers.authorization || "").match(/^Bearer\s+(.+)$/i);
  if (!match) throw Object.assign(new Error("Sesi Admin tidak ditemukan."), { statusCode: 401 });
  const parts = match[1].split(".");
  if (parts.length !== 2) throw Object.assign(new Error("Sesi Admin tidak valid."), { statusCode: 401 });
  const expected = crypto.createHmac("sha256", secret).update(parts[0]).digest();
  const received = Buffer.from(parts[1], "base64url");
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) throw Object.assign(new Error("Sesi Admin tidak valid."), { statusCode: 401 });
  let session;
  try { session = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")); }
  catch (_) { throw Object.assign(new Error("Sesi Admin rusak."), { statusCode: 401 }); }
  if (!session.exp || session.exp < Math.floor(Date.now() / 1000)) throw Object.assign(new Error("Sesi Admin kedaluwarsa."), { statusCode: 401 });
  if (!["zero", "master"].includes(session.role)) throw Object.assign(new Error("Hanya Admin atau Admin Zero yang dapat mengirim notifikasi."), { statusCode: 403 });
  return session;
}

function validateOrigin(req) {
  const origin = String(req.headers.origin || "");
  if (!origin) return;
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim().toLowerCase();
  try {
    if (new URL(origin).host.toLowerCase() !== host) throw Object.assign(new Error("Origin request tidak diizinkan."), { statusCode: 403 });
  } catch (error) {
    if (error.statusCode) throw error;
    throw Object.assign(new Error("Origin request tidak valid."), { statusCode: 403 });
  }
}

function enforceRateLimit(req) {
  const ip = String(req.headers["x-forwarded-for"] || req.socket && req.socket.remoteAddress || "unknown").split(",")[0].trim();
  const now = Date.now();
  const previous = rateLimits.get(ip);
  if (previous && now - previous.startedAt < 60000 && previous.count >= 20) throw Object.assign(new Error("Terlalu banyak permintaan notifikasi. Coba lagi sebentar."), { statusCode: 429 });
  if (!previous || now - previous.startedAt >= 60000) rateLimits.set(ip, { startedAt: now, count: 1 });
  else previous.count += 1;
  if (rateLimits.size > 2000) {
    for (const [key, value] of rateLimits) if (now - value.startedAt > 120000) rateLimits.delete(key);
  }
}

function validSubscription(value) {
  if (!value || typeof value !== "object") return false;
  let endpoint;
  try { endpoint = new URL(String(value.endpoint || "")); } catch (_) { return false; }
  const keys = value.keys && typeof value.keys === "object" ? value.keys : {};
  const host = endpoint.hostname.toLowerCase();
  const approvedPushHosts = ["fcm.googleapis.com", "updates.push.services.mozilla.com", "push.services.mozilla.com", "web.push.apple.com", "notify.windows.com"];
  const approvedHost = approvedPushHosts.some(function (suffix) { return host === suffix || host.endsWith("." + suffix); });
  return endpoint.protocol === "https:" && approvedHost && endpoint.href.length <= 2048 &&
    /^[A-Za-z0-9_-]{40,200}$/.test(String(keys.p256dh || "")) &&
    /^[A-Za-z0-9_-]{16,100}$/.test(String(keys.auth || ""));
}

module.exports = async function handler(req, res) {
  try {
    if (req.method === "GET") {
      // VAPID status must be independent from Supabase history availability.
      // Previously a missing Push migration/table caused this endpoint to fail
      // before the browser could even see a valid VAPID public key.
      const diagnostics = push.vapidDiagnostics();
      const requestUrl = new URL(String(req.url || "/api/push"), "https://depo-kereta.invalid");
      const configOnly = requestUrl.searchParams.get("config") === "1";
      let history = [];
      let historyAvailable = configOnly ? null : true;
      let historyError = null;
      if (!configOnly) {
        try {
          const result = await push.dbRequest("push_notification_history?select=id,title,body,url,category,created_at&order=created_at.desc&limit=20", "GET");
          history = Array.isArray(result) ? result : [];
        } catch (error) {
          historyAvailable = false;
          historyError = String(error && error.message || "Riwayat notifikasi belum tersedia.").slice(0, 180);
        }
      }
      return send(res, 200, {
        ok: true,
        available: diagnostics.available,
        publicKey: diagnostics.publicKey,
        configuration: {
          public_key_configured: diagnostics.publicKeyConfigured,
          private_key_configured: diagnostics.privateKeyConfigured,
          subject_configured: diagnostics.subjectConfigured,
          public_key_valid: diagnostics.publicKeyValid,
          private_key_valid: diagnostics.privateKeyValid,
          subject_valid: diagnostics.subjectValid,
          key_pair_matches: diagnostics.pairMatches,
          missing: diagnostics.missing,
          reason: diagnostics.reason
        },
        history: history,
        history_requested: !configOnly,
        history_available: historyAvailable,
        history_error: historyError,
        timestamp: new Date().toISOString()
      }, "no-store, no-cache, must-revalidate");
    }
    if (req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return send(res, 405, { ok: false, error: "Gunakan GET atau POST." });
    }

    validateOrigin(req);
    const body = parseBody(req);
    const action = String(body.action || "");

    if (action === "subscribe") {
      enforceRateLimit(req);
      if (!push.vapidConfig()) return send(res, 503, { ok: false, error: "Push Notification belum dikonfigurasi di server." });
      if (!validSubscription(body.subscription)) return send(res, 400, { ok: false, error: "Browser Push Subscription tidak valid." });
      const subscription = body.subscription;
      await push.dbRequest("web_push_subscriptions?on_conflict=endpoint", "POST", {
        endpoint: subscription.endpoint,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
        preferences: push.normalizePreferences(body.preferences),
        user_agent: String(req.headers["user-agent"] || "").slice(0, 240),
        updated_at: new Date().toISOString(),
        last_seen_at: new Date().toISOString()
      }, "resolution=merge-duplicates,return=minimal");
      return send(res, 200, { ok: true, message: "Perangkat berhasil berlangganan notifikasi Depo Kereta." });
    }

    if (action === "unsubscribe") {
      enforceRateLimit(req);
      const endpoint = String(body.endpoint || "");
      let parsed;
      try { parsed = new URL(endpoint); } catch (_) { parsed = null; }
      if (!parsed || parsed.protocol !== "https:" || endpoint.length > 2048) return send(res, 400, { ok: false, error: "Endpoint subscription tidak valid." });
      await push.dbRequest("web_push_subscriptions?endpoint=eq." + encodeURIComponent(endpoint), "DELETE");
      return send(res, 200, { ok: true, message: "Subscription notifikasi dihapus dari server." });
    }

    if (action === "send") {
      verifyAdmin(req);
      const notification = push.cleanNotification(body.notification);
      if (!notification.title || !notification.body) return send(res, 400, { ok: false, error: "Judul dan isi notifikasi wajib diisi." });
      if (!push.vapidConfig()) return send(res, 503, { ok: false, error: "VAPID belum dikonfigurasi. Notifikasi tidak dapat dijadwalkan." });
      const result = await push.enqueuePushNotification(notification);
      return send(res, 202, { ok: true, notification: { title: notification.title, category: notification.category }, delivery: result, message: "Notifikasi dimasukkan ke antrean dan akan dikirim oleh worker." });
    }

    return send(res, 400, { ok: false, error: "Action notifikasi tidak dikenal." });
  } catch (error) {
    const status = Number(error && error.statusCode) || (error && error.name === "TimeoutError" ? 504 : 502);
    const message = error && error.name === "TimeoutError" ? "Permintaan notifikasi melewati batas waktu." : (error.message || "Gagal memproses notifikasi.");
    if (status >= 500) console.error("Push API:", message);
    return send(res, status, { ok: false, error: message });
  }
};

module.exports.__test = { validSubscription, verifyAdmin, normalizePreferences: push.normalizePreferences };
