"use strict";

const crypto = require("crypto");
const push = require("./_lib/push-service");

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(payload));
}

function authorize(req) {
  const secret = String(process.env.CRON_SECRET || "");
  if (secret.length < 32) throw Object.assign(new Error("CRON_SECRET belum dikonfigurasi."), { statusCode: 503 });
  const match = String(req.headers.authorization || "").match(/^Bearer\s+(.+)$/i);
  if (!match || match[1].length !== secret.length) throw Object.assign(new Error("Worker tidak terautentikasi."), { statusCode: 401 });
  const actual = Buffer.from(match[1], "utf8");
  const expected = Buffer.from(secret, "utf8");
  if (!crypto.timingSafeEqual(actual, expected)) throw Object.assign(new Error("Worker tidak terautentikasi."), { statusCode: 401 });
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return send(res, 405, { ok: false, error: "Gunakan GET atau POST." });
  }
  try {
    authorize(req);
    const result = await push.processPushQueue(2);
    return send(res, 200, { ok: true, service: "Depo Kereta Push Worker", result, timestamp: new Date().toISOString() });
  } catch (error) {
    const status = Number(error.statusCode) || (error.name === "TimeoutError" ? 504 : 503);
    if (status >= 500) console.error("Push worker:", error.message || error);
    return send(res, status, { ok: false, error: error.message || "Worker gagal memproses antrean." });
  }
};

module.exports.__test = { authorize };
