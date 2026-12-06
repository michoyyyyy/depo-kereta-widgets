"use strict";

const crypto = require("crypto");

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(payload));
}

function parseBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body || "{}"); } catch (_) { return {}; }
  }
  return {};
}

function readDirectorSession(req) {
  const secret = String(process.env.ADMIN_SESSION_SECRET || "");
  if (secret.length < 32) throw Object.assign(new Error("ADMIN_SESSION_SECRET belum dikonfigurasi."), { statusCode: 503 });
  const match = String(req.headers.authorization || "").match(/^Bearer\s+(.+)$/i);
  if (!match) throw Object.assign(new Error("Sesi Direktur tidak ditemukan. Login ulang."), { statusCode: 401 });
  const parts = match[1].split(".");
  if (parts.length !== 2) throw Object.assign(new Error("Format sesi Direktur tidak valid."), { statusCode: 401 });
  const expected = crypto.createHmac("sha256", secret).update(parts[0]).digest();
  const received = Buffer.from(parts[1], "base64url");
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) {
    throw Object.assign(new Error("Sesi Direktur tidak valid."), { statusCode: 401 });
  }
  let session;
  try { session = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")); }
  catch (_) { throw Object.assign(new Error("Sesi Direktur tidak dapat dibaca."), { statusCode: 401 }); }
  if (!session.exp || session.exp < Math.floor(Date.now() / 1000)) throw Object.assign(new Error("Sesi Direktur sudah kedaluwarsa."), { statusCode: 401 });
  if (session.role !== "zero") throw Object.assign(new Error("Fitur ini hanya dapat dikelola oleh Direktur."), { statusCode: 403 });
  return session;
}

function getLoggerWebhook() {
  const value = String(process.env.LOCOTRACK_LOGGER_WEBHOOK_URL || "").trim();
  let parsed;
  try { parsed = new URL(value); } catch (_) { parsed = null; }
  if (!parsed || parsed.protocol !== "https:" || !["discord.com", "discordapp.com"].includes(parsed.hostname) || !/^\/api\/webhooks\/\d+\/[^/]+/.test(parsed.pathname)) {
    throw Object.assign(new Error("LOCOTRACK_LOGGER_WEBHOOK_URL belum diisi dengan webhook Discord yang valid."), { statusCode: 503 });
  }
  parsed.search = "";
  parsed.searchParams.set("wait", "true");
  return parsed;
}

async function sendTestMessage() {
  const webhook = getLoggerWebhook();
  const response = await fetch(webhook.toString(), {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      username: "Depo Kereta · Locotrack Logger",
      embeds: [{
        title: "🧪 LOCOTRACK LOGGER · TEST EVENT",
        description: "Pengujian webhook Event Logger dari Panel Direktur berhasil. Event operasional tetap dikirim oleh Discord.js Bot agar tidak terjadi notifikasi ganda.",
        color: 0x5797ef,
        fields: [{ name: "Status", value: "Webhook Logger dapat menerima pesan.", inline: true }],
        footer: { text: "Depo Kereta · Event Logger · Test only" },
        timestamp: new Date().toISOString()
      }],
      allowed_mentions: { parse: [] }
    }),
    signal: AbortSignal.timeout(10000)
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const retry = Number(response.headers.get("Retry-After")) || Number(result && result.retry_after) || 0;
    throw Object.assign(new Error("Discord Logger menolak pesan tes (HTTP " + response.status + ")."), {
      statusCode: response.status === 429 ? 429 : 502,
      retryAfterMs: retry > 0 ? Math.ceil(retry * 1000) : undefined
    });
  }
  return result || {};
}

module.exports = async function handler(req, res) {
  try {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return send(res, 405, { ok: false, error: "Gunakan POST." });
    }
    const body = parseBody(req);
    if (body.action !== "test") {
      return send(res, 409, { ok: false, error: "Event otomatis dikelola oleh Discord.js Bot. Endpoint website hanya menerima action test untuk mencegah notifikasi ganda." });
    }
    readDirectorSession(req);
    await sendTestMessage();
    return send(res, 200, { ok: true, message: "Tes Event Logger berhasil dikirim ke kanal Logger." });
  } catch (error) {
    const status = Number(error && error.statusCode) || (error && error.name === "TimeoutError" ? 504 : 502);
    const payload = {
      ok: false,
      error: error && error.name === "TimeoutError" ? "Pengiriman pesan tes ke Discord melewati batas waktu." : (error.message || "Gagal mengirim tes Event Logger.")
    };
    if (error && error.retryAfterMs) payload.retry_after_ms = error.retryAfterMs;
    console.error("Locotrack Logger test:", payload.error);
    return send(res, status, payload);
  }
};
