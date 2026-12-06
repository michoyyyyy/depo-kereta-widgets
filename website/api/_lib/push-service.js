"use strict";

const crypto = require("crypto");
const PUSH_CATEGORIES = new Set(["schedule", "announcements", "maintenance"]);

function supabaseConfig() {
  const url = String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || "");
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) || !key.startsWith("sb_secret_")) {
    throw Object.assign(new Error("Konfigurasi Supabase server belum lengkap."), { statusCode: 503 });
  }
  return { url, key };
}

function vapidDiagnostics() {
  const publicKey = String(process.env.VAPID_PUBLIC_KEY || "").trim();
  const privateKey = String(process.env.VAPID_PRIVATE_KEY || "").trim();
  const subject = String(process.env.VAPID_SUBJECT || "").trim();
  const publicBytes = /^[A-Za-z0-9_-]{80,100}$/.test(publicKey) ? Buffer.from(publicKey, "base64url") : Buffer.alloc(0);
  const privateBytes = /^[A-Za-z0-9_-]{40,60}$/.test(privateKey) ? Buffer.from(privateKey, "base64url") : Buffer.alloc(0);
  const publicKeyValid = publicBytes.length === 65 && publicBytes[0] === 4;
  const privateKeyValid = privateBytes.length === 32;
  const subjectValid = /^(mailto:[^\s@]+@[^\s@]+|https:\/\/[^\s]+)$/i.test(subject);
  let pairMatches = false;
  if (publicKeyValid && privateKeyValid) {
    try {
      const ecdh = crypto.createECDH("prime256v1");
      ecdh.setPrivateKey(privateBytes);
      pairMatches = ecdh.getPublicKey(undefined, "uncompressed").equals(publicBytes);
    } catch (_) { pairMatches = false; }
  }
  const missing = [];
  if (!publicKey) missing.push("VAPID_PUBLIC_KEY");
  if (!privateKey) missing.push("VAPID_PRIVATE_KEY");
  if (!subject) missing.push("VAPID_SUBJECT");
  let reason = null;
  if (missing.length) reason = "missing_environment_variables";
  else if (!publicKeyValid) reason = "invalid_public_key";
  else if (!privateKeyValid) reason = "invalid_private_key";
  else if (!pairMatches) reason = "vapid_key_pair_mismatch";
  else if (!subjectValid) reason = "invalid_vapid_subject";
  return {
    available: !reason,
    publicKeyConfigured: Boolean(publicKey),
    privateKeyConfigured: Boolean(privateKey),
    subjectConfigured: Boolean(subject),
    publicKeyValid,
    privateKeyValid,
    subjectValid,
    pairMatches,
    missing,
    reason,
    publicKey: !reason ? publicKey : null
  };
}

function vapidConfig() {
  const diagnostics = vapidDiagnostics();
  if (!diagnostics.available) return null;
  return {
    publicKey: diagnostics.publicKey,
    privateKey: String(process.env.VAPID_PRIVATE_KEY || "").trim(),
    subject: String(process.env.VAPID_SUBJECT || "").trim()
  };
}

async function dbRequest(path, method, body, prefer, extraHeaders) {
  const config = supabaseConfig();
  const headers = Object.assign({ apikey: config.key, Accept: "application/json" }, extraHeaders || {});
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;
  const response = await fetch(config.url + "/rest/v1/" + path, {
    method: method || "GET",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(9000)
  });
  const raw = await response.text();
  let parsed = null;
  try { parsed = raw ? JSON.parse(raw) : null; } catch (_) { parsed = raw; }
  if (!response.ok) {
    const detail = parsed && typeof parsed === "object" ? parsed.message || parsed.details || parsed.hint || parsed.code : parsed;
    throw Object.assign(new Error(String(detail || "Permintaan database gagal.")), { statusCode: response.status >= 500 ? 503 : response.status });
  }
  return parsed;
}

function normalizePreferences(value) {
  const input = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return { schedule: input.schedule !== false, announcements: input.announcements !== false, maintenance: input.maintenance !== false };
}

function cleanNotification(value) {
  const item = value && typeof value === "object" ? value : {};
  const category = PUSH_CATEGORIES.has(String(item.category || "")) ? String(item.category) : "announcements";
  const title = String(item.title || "Depo Kereta").trim().slice(0, 80);
  const body = String(item.body || "Ada informasi baru dari Depo Kereta.").trim().slice(0, 220);
  let url = "/";
  try {
    const app = new URL(String(process.env.PUBLIC_APP_URL || "https://depo-kereta.vercel.app"));
    const parsed = new URL(String(item.url || "/"), app);
    if (parsed.origin === app.origin) url = parsed.pathname + parsed.search + parsed.hash;
  } catch (_) {}
  const tag = String(item.tag || (category + "-" + Date.now())).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  return { title: title || "Depo Kereta", body: body || "Ada informasi baru.", category, url, tag };
}

function notificationKey(notification) {
  const bucket = Math.floor(Date.now() / 120000);
  return crypto.createHash("sha256").update([
    notification.category, notification.tag, notification.title, notification.body, bucket
  ].join("\\n")).digest("hex");
}

async function enqueuePushNotification(input) {
  const notification = cleanNotification(input);
  const key = notificationKey(notification);
  const rows = await dbRequest("push_notification_outbox?on_conflict=notification_key", "POST", {
    notification_key: key,
    title: notification.title,
    body: notification.body,
    url: notification.url,
    category: notification.category,
    tag: notification.tag,
    status: "pending",
    attempts: 0,
    available_at: new Date().toISOString(),
    created_at: new Date().toISOString()
  }, "resolution=ignore-duplicates,return=representation");
  return { queued: true, duplicate: Array.isArray(rows) && rows.length === 0, notification_key: key };
}

async function saveHistory(notification, stats) {
  return dbRequest("push_notification_history", "POST", {
    title: notification.title,
    body: notification.body,
    url: notification.url,
    category: notification.category,
    attempted: stats.attempted,
    sent: stats.sent,
    failed: stats.failed,
    created_at: new Date().toISOString()
  }, "return=minimal");
}

async function listEligibleSubscriptions(category) {
  const targets = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const page = await dbRequest(
      "web_push_subscriptions?select=endpoint,p256dh,auth,preferences&order=updated_at.asc&limit=" + pageSize + "&offset=" + offset,
      "GET"
    );
    const rows = Array.isArray(page) ? page : [];
    rows.forEach(function (row) {
      const preferences = normalizePreferences(row.preferences);
      if (preferences[category] !== false && row.endpoint && row.p256dh && row.auth) targets.push(row);
    });
    if (rows.length < pageSize) break;
  }
  return targets;
}

async function sendPushNotification(input) {
  const notification = cleanNotification(input);
  const vapid = vapidConfig();
  if (!vapid) return { skipped: true, reason: "vapid_not_configured", attempted: 0, sent: 0, failed: 0 };
  let webPush;
  try { webPush = require("web-push"); }
  catch (_) { throw Object.assign(new Error("Dependensi web-push belum terpasang. Jalankan npm install pada website/."), { statusCode: 503 }); }
  webPush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  const targets = await listEligibleSubscriptions(notification.category);
  const stats = { attempted: targets.length, sent: 0, failed: 0, removed: 0 };
  const expired = [];
  const payload = JSON.stringify({ title: notification.title, body: notification.body, url: notification.url, category: notification.category, tag: notification.tag, timestamp: Date.now() });
  for (let index = 0; index < targets.length; index += 20) {
    const outcomes = await Promise.all(targets.slice(index, index + 20).map(async function (row) {
      try {
        await webPush.sendNotification({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, payload, {
          TTL: 3600,
          urgency: notification.category === "maintenance" ? "high" : "normal"
        });
        return { ok: true };
      } catch (error) {
        const status = Number(error && error.statusCode) || 0;
        if (status === 404 || status === 410) expired.push(row.endpoint);
        return { ok: false };
      }
    }));
    outcomes.forEach(function (result) { if (result.ok) stats.sent += 1; else stats.failed += 1; });
  }
  for (const endpoint of expired) {
    try { await dbRequest("web_push_subscriptions?endpoint=eq." + encodeURIComponent(endpoint), "DELETE"); stats.removed += 1; }
    catch (_) {}
  }
  try { await saveHistory(notification, stats); }
  catch (error) { console.error("Push history write failed:", error.message || error); }
  return stats;
}

async function claimPushNotifications(limit) {
  return dbRequest("rpc/claim_push_notifications", "POST", { p_limit: Math.max(1, Math.min(20, Number(limit) || 10)) });
}

async function updateOutbox(id, patch) {
  return dbRequest("push_notification_outbox?id=eq." + encodeURIComponent(id), "PATCH", Object.assign({}, patch, { updated_at: new Date().toISOString() }), "return=minimal");
}

async function processPushQueue(limit) {
  const claimed = await claimPushNotifications(limit);
  const rows = Array.isArray(claimed) ? claimed : [];
  const result = { claimed: rows.length, sent: 0, retried: 0, dead_letter: 0, failed: 0 };
  for (const row of rows) {
    const notification = cleanNotification(row);
    try {
      const delivery = await sendPushNotification(notification);
      if (delivery.skipped) throw new Error("Web Push/VAPID belum dikonfigurasi.");
      const partialFailure = delivery.failed > 0;
      if (partialFailure && Number(row.attempts || 0) < 8) {
        const delayMinutes = Math.min(60, Math.pow(2, Math.max(0, Number(row.attempts || 1) - 1)));
        await updateOutbox(row.id, {
          status: "pending",
          available_at: new Date(Date.now() + delayMinutes * 60000).toISOString(),
          locked_at: null,
          last_error: "Sebagian delivery gagal; " + delivery.sent + " terkirim, " + delivery.failed + " gagal."
        });
        result.retried += 1;
      } else {
        await updateOutbox(row.id, {
          status: partialFailure ? "dead_letter" : "sent",
          sent_at: new Date().toISOString(),
          locked_at: null,
          last_error: partialFailure ? delivery.failed + " delivery gagal setelah batas retry." : null
        });
        if (partialFailure) result.dead_letter += 1;
        else result.sent += 1;
      }
    } catch (error) {
      const attempts = Number(row.attempts || 1);
      const dead = attempts >= 8;
      const delayMinutes = Math.min(60, Math.pow(2, Math.max(0, attempts - 1)));
      try {
        await updateOutbox(row.id, {
          status: dead ? "dead_letter" : "pending",
          available_at: new Date(Date.now() + delayMinutes * 60000).toISOString(),
          locked_at: null,
          last_error: String(error && error.message || "Push delivery gagal.").slice(0, 500)
        });
      } catch (updateError) { console.error("Push outbox status update failed:", updateError.message || updateError); }
      result.failed += 1;
      if (dead) result.dead_letter += 1; else result.retried += 1;
    }
  }
  return result;
}

module.exports = {
  PUSH_CATEGORIES, supabaseConfig, vapidConfig, vapidDiagnostics, dbRequest, normalizePreferences,
  cleanNotification, notificationKey, enqueuePushNotification, sendPushNotification,
  claimPushNotifications, updateOutbox, processPushQueue
};
