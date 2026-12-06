"use strict";

const crypto = require("crypto");

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(payload));
}

function getSession(req) {
  const header = String(req.headers.authorization || "");
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) throw Object.assign(new Error("Sesi admin tidak ditemukan."), { statusCode: 401 });
  const parts = match[1].split(".");
  if (parts.length !== 2) throw Object.assign(new Error("Sesi admin tidak valid."), { statusCode: 401 });
  const secret = String(process.env.ADMIN_SESSION_SECRET || "");
  if (secret.length < 32) throw Object.assign(new Error("ADMIN_SESSION_SECRET belum dikonfigurasi."), { statusCode: 503 });
  const expected = crypto.createHmac("sha256", secret).update(parts[0]).digest();
  const received = Buffer.from(parts[1], "base64url");
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) {
    throw Object.assign(new Error("Sesi admin tidak valid."), { statusCode: 401 });
  }
  let session;
  try { session = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")); }
  catch (_) { throw Object.assign(new Error("Sesi admin rusak."), { statusCode: 401 }); }
  if (!session || typeof session !== "object" || !session.exp || session.exp < Math.floor(Date.now() / 1000)) {
    throw Object.assign(new Error("Sesi admin kedaluwarsa."), { statusCode: 401 });
  }
  if (!session || !["zero", "master"].includes(session.role)) {
    throw Object.assign(new Error("Hanya Admin atau Admin Zero yang dapat mempublikasikan."), { statusCode: 403 });
  }
  return session;
}

const ALLOWED_FILES = new Set([
  "index.html", "sw.js", "manifest.json", "icon-192.svg", "icon-512.svg", "badge.svg", "live-data.json",
  "notifications.html", "status.html", "monitoring.html",
  "api/supabase.js", "api/analytics.js", "api/locotrack.js",
  "api/locotrack-discord.js", "api/locotrack-logger.js",
  "api/health.js", "api/deploy.js", "api/deploy-status.js",
  "api/push.js", "api/push-worker.js", "api/monitoring.js", "api/widget.js", "api/_lib/push-service.js", "package.json", "vercel.json"
]);
const MAX_DEPLOY_BYTES = 4 * 1024 * 1024;

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { ok: false, error: "Gunakan POST." });
  }

  try {
    getSession(req);
    const token = String(process.env.VERCEL_TOKEN || "");
    const projectName = String(process.env.VERCEL_PROJECT_NAME || "depo-kereta").trim();
    const projectId = String(process.env.VERCEL_PROJECT_ID || "").trim();
    if (!token || !projectName || !projectId) {
      return send(res, 503, { ok: false, error: "Konfigurasi deployment server belum lengkap. Atur VERCEL_TOKEN, VERCEL_PROJECT_ID, dan VERCEL_PROJECT_NAME." });
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    if (!Array.isArray(body.files) || body.files.length < 4 || body.files.length > ALLOWED_FILES.size) {
      return send(res, 400, { ok: false, error: "Daftar file deployment tidak valid." });
    }

    let totalBytes = 0;
    const seen = new Set();
    for (const file of body.files) {
      if (!file || typeof file.file !== "string" || typeof file.data !== "string" || !ALLOWED_FILES.has(file.file)) {
        return send(res, 400, { ok: false, error: "File deployment berisi path yang tidak diizinkan." });
      }
      if (seen.has(file.file)) return send(res, 400, { ok: false, error: "Terdapat file duplikat: " + file.file });
      seen.add(file.file);
      totalBytes += Buffer.byteLength(file.data, "utf8");
      if (totalBytes > MAX_DEPLOY_BYTES) return send(res, 413, { ok: false, error: "Ukuran bundle deployment melebihi 4 MB." });
    }

    for (const required of ["index.html", "sw.js", "manifest.json", "icon-192.svg", "icon-512.svg", "badge.svg", "notifications.html", "status.html", "monitoring.html", "api/deploy.js", "api/deploy-status.js", "api/supabase.js", "api/push.js", "api/push-worker.js", "api/monitoring.js", "api/widget.js", "api/_lib/push-service.js", "package.json", "vercel.json"]) {
      if (!seen.has(required)) return send(res, 400, { ok: false, error: "File wajib tidak ditemukan: " + required });
    }

    const endpoint = new URL("https://api.vercel.com/v13/deployments");
    if (process.env.VERCEL_TEAM_ID) endpoint.searchParams.set("teamId", process.env.VERCEL_TEAM_ID);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    let response;
    try {
      response = await fetch(endpoint.toString(), {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({
          name: projectName,
          project: projectId,
          target: "production",
          files: body.files,
          projectSettings: { framework: null }
        }),
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeout);
    }

    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = result && result.error && result.error.message;
      console.error("Vercel deployment request failed:", response.status, message || "unknown error");
      return send(res, response.status === 429 ? 429 : 502, {
        ok: false,
        error: message || "Vercel menolak permintaan deployment. Periksa token dan akses project."
      });
    }

    return send(res, 202, {
      ok: true,
      deploymentId: result.id || null,
      url: result.url ? "https://" + String(result.url).replace(/^https?:\/\//, "") : null,
      readyState: result.readyState || "QUEUED",
      message: "Permintaan deployment diterima Vercel. Status build perlu diverifikasi sebelum dianggap aktif."
    });
  } catch (error) {
    const statusCode = error.name === "AbortError" ? 504 : (Number(error.statusCode) || 500);
    return send(res, statusCode, {
      ok: false,
      error: error.name === "AbortError" ? "Permintaan ke Vercel melewati batas waktu. Periksa status deployment sebelum mencoba kembali." : (error.message || "Deployment gagal diproses.")
    });
  }
};
