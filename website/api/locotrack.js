"use strict";

const crypto = require("crypto");

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(payload));
}

function parseJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body || "{}"); } catch (_) { return {}; }
  }
  return {};
}

function readAdminSession(req) {
  const secret = String(process.env.ADMIN_SESSION_SECRET || "");
  if (secret.length < 32) throw Object.assign(new Error("ADMIN_SESSION_SECRET belum dikonfigurasi."), { statusCode: 503 });
  const auth = String(req.headers.authorization || "");
  const match = auth.match(/^Bearer\s+(.+)$/i);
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
  if (!session.exp || session.exp < Math.floor(Date.now() / 1000)) {
    throw Object.assign(new Error("Sesi Direktur sudah kedaluwarsa."), { statusCode: 401 });
  }
  if (session.role !== "zero") throw Object.assign(new Error("Fitur ini hanya dapat dikelola oleh Direktur."), { statusCode: 403 });
  return session;
}

function supabaseConfig() {
  const url = String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || "");
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) || !key.startsWith("sb_secret_")) {
    throw Object.assign(new Error("Konfigurasi backend Supabase belum lengkap."), { statusCode: 503 });
  }
  return { url, key };
}

async function supabaseRequest(path, method, body, prefer) {
  const config = supabaseConfig();
  const headers = { apikey: config.key, Accept: "application/json" };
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
    const message = parsed && typeof parsed === "object"
      ? (parsed.message || parsed.details || parsed.hint || parsed.code)
      : parsed;
    throw Object.assign(new Error(message || "Permintaan Supabase ditolak."), {
      statusCode: response.status >= 400 && response.status < 600 ? response.status : 502
    });
  }
  return parsed;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function handleAccessList(req, res) {
  readAdminSession(req);
  const rows = await supabaseRequest(
    "rodabaja_access?select=user_id,display_name,is_active&order=display_name.asc&limit=500",
    "GET"
  );
  return send(res, 200, { ok: true, items: Array.isArray(rows) ? rows : [] });
}

async function handleAccessMutation(req, res) {
  readAdminSession(req);
  const body = parseJsonBody(req);
  const action = String(body.action || "");
  const userId = String(body.user_id || "").trim();
  if (!UUID_RE.test(userId)) {
    return send(res, 400, { ok: false, error: "User ID harus berupa UUID akun Supabase Auth yang valid." });
  }

  if (action === "add-access") {
    const displayName = String(body.display_name || "").trim().slice(0, 80);
    if (!displayName) return send(res, 400, { ok: false, error: "Nama tampilan wajib diisi." });
    const rows = await supabaseRequest(
      "rodabaja_access?on_conflict=user_id",
      "POST",
      { user_id: userId, display_name: displayName, is_active: true },
      "resolution=merge-duplicates,return=representation"
    );
    return send(res, 200, {
      ok: true,
      item: Array.isArray(rows) ? rows[0] : { user_id: userId, display_name: displayName, is_active: true }
    });
  }

  if (action === "set-access") {
    if (typeof body.is_active !== "boolean") return send(res, 400, { ok: false, error: "Status akses tidak valid." });
    const rows = await supabaseRequest(
      "rodabaja_access?user_id=eq." + encodeURIComponent(userId),
      "PATCH",
      { is_active: body.is_active },
      "return=representation"
    );
    return send(res, 200, { ok: true, item: Array.isArray(rows) ? rows[0] || null : null });
  }

  if (action === "delete-access") {
    await supabaseRequest(
      "rodabaja_access?user_id=eq." + encodeURIComponent(userId),
      "DELETE",
      undefined,
      "return=minimal"
    );
    return send(res, 200, { ok: true });
  }

  return send(res, 400, { ok: false, error: "Aksi pengelolaan akses tidak dikenal." });
}

module.exports = async function handler(req, res) {
  try {
    const url = new URL(req.url || "/api/locotrack", "https://localhost");
    if (req.method === "GET" && url.searchParams.get("action") === "access-list") {
      return await handleAccessList(req, res);
    }
    if (req.method === "POST") {
      return await handleAccessMutation(req, res);
    }
    res.setHeader("Allow", "GET, POST");
    return send(res, 405, {
      ok: false,
      error: "Endpoint ini hanya untuk pengelolaan akun Locotrack. Data kereta dibaca langsung dari Firebase Streaming."
    });
  } catch (error) {
    const status = Number(error && error.statusCode) || (error && error.name === "TimeoutError" ? 504 : 502);
    const message = error && error.name === "TimeoutError"
      ? "Permintaan ke Supabase melewati batas waktu."
      : (error && error.message ? error.message : "Gagal memproses permintaan Locotrack.");
    console.error("Locotrack access API:", error && error.message ? error.message : "unknown");
    return send(res, status, { ok: false, error: message });
  }
};
