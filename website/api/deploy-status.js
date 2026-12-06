"use strict";

const crypto = require("crypto");

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(payload));
}

function verifyAdminSession(req) {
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
  try {
    session = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  } catch (_) {
    throw Object.assign(new Error("Sesi admin rusak."), { statusCode: 401 });
  }

  if (!session || !session.exp || session.exp < Math.floor(Date.now() / 1000)) {
    throw Object.assign(new Error("Sesi admin kedaluwarsa."), { statusCode: 401 });
  }
  if (!["zero", "master"].includes(session.role)) {
    throw Object.assign(new Error("Hanya Admin atau Admin Zero yang dapat memeriksa deployment."), { statusCode: 403 });
  }
  return session;
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { ok: false, error: "Gunakan POST." });
  }

  try {
    verifyAdminSession(req);

    const token = String(process.env.VERCEL_TOKEN || "");
    const projectId = String(process.env.VERCEL_PROJECT_ID || "").trim();
    if (!token || !projectId) {
      return send(res, 503, { ok: false, error: "Konfigurasi Vercel belum lengkap." });
    }

    let body = req.body;
    if (typeof body === "string") {
      try { body = JSON.parse(body || "{}"); }
      catch (_) { body = {}; }
    }
    const deploymentId = String(body && body.deploymentId || "").trim();
    if (!/^dpl_[A-Za-z0-9]+$/.test(deploymentId)) {
      return send(res, 400, { ok: false, error: "ID deployment tidak valid." });
    }

    const endpoint = new URL("https://api.vercel.com/v13/deployments/" + encodeURIComponent(deploymentId));
    if (process.env.VERCEL_TEAM_ID) endpoint.searchParams.set("teamId", process.env.VERCEL_TEAM_ID);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    let response;
    try {
      response = await fetch(endpoint.toString(), {
        method: "GET",
        headers: {
          Authorization: "Bearer " + token,
          Accept: "application/json"
        },
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeout);
    }

    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 404) return send(res, 404, { ok: false, error: "Deployment tidak ditemukan pada project yang dikonfigurasi." });
      if (response.status === 429) return send(res, 429, { ok: false, error: "Batas permintaan status Vercel tercapai. Coba kembali sebentar lagi." });
      console.error("Vercel deployment status request failed:", response.status);
      return send(res, 502, { ok: false, error: "Gagal mengambil status deployment dari Vercel." });
    }

    const deploymentProjectId = String(result.projectId || (result.project && result.project.id) || "");
    if (!deploymentProjectId || deploymentProjectId !== projectId) {
      return send(res, 404, { ok: false, error: "Deployment tidak ditemukan pada project yang dikonfigurasi." });
    }

    const readyState = String(result.readyState || result.state || "UNKNOWN").toUpperCase();
    const allowedStates = new Set(["QUEUED", "INITIALIZING", "BUILDING", "READY", "ERROR", "CANCELED", "CANCELLED"]);
    if (!allowedStates.has(readyState)) {
      return send(res, 502, { ok: false, error: "Vercel mengembalikan status deployment yang tidak dikenali." });
    }

    return send(res, 200, {
      ok: true,
      deploymentId,
      readyState,
      url: typeof result.url === "string" ? "https://" + result.url.replace(/^https?:\/\//, "") : null,
      errorCode: readyState === "ERROR" ? String(result.errorCode || "BUILD_ERROR").slice(0, 80) : null
    });
  } catch (error) {
    const statusCode = error.name === "AbortError" ? 504 : (Number(error.statusCode) || 500);
    return send(res, statusCode, {
      ok: false,
      error: error.name === "AbortError" ? "Pemeriksaan status deployment melewati batas waktu." : (error.message || "Gagal memeriksa status deployment.")
    });
  }
};
