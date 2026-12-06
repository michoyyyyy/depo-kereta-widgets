"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
try { require("dotenv").config({ path: path.resolve(__dirname, "../.env.local") }); } catch (_) {}

const TABLES = [
  { name: "stations", select: "*" },
  { name: "train_schedules", select: "*" },
  { name: "station_banners", select: "*" },
  { name: "app_settings", select: "*" },
  { name: "station_admin_accounts", select: "station_id,password_hash,updated_at" }
];

function config() {
  const url = String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || "");
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) || !key.startsWith("sb_secret_")) {
    throw new Error("Atur SUPABASE_URL dan SUPABASE_SECRET_KEY di environment atau website/.env.local.");
  }
  return { url, key };
}

const ORDER_BY = {
  stations: "sort_order.asc,id.asc",
  train_schedules: "station_id.asc,sort_order.asc",
  station_banners: "station_id.asc",
  app_settings: "key.asc",
  station_admin_accounts: "station_id.asc"
};

async function fetchTable(cfg, table, select) {
  const rows = [];
  const pageSize = 1000;
  const order = ORDER_BY[table];
  if (!order) throw new Error("Tabel backup tidak dikenal: " + table);
  for (let offset = 0; ; offset += pageSize) {
    const url = cfg.url + "/rest/v1/" + table + "?select=" + encodeURIComponent(select) + "&order=" + encodeURIComponent(order);
    const response = await fetch(url, {
      headers: { apikey: cfg.key, Authorization: "Bearer " + cfg.key, Accept: "application/json", Range: offset + "-" + (offset + pageSize - 1) },
      signal: AbortSignal.timeout(15000)
    });
    const raw = await response.text();
    if (!response.ok) throw new Error("Backup tabel " + table + " gagal (HTTP " + response.status + "): " + raw.slice(0, 300));
    const page = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(page)) throw new Error("Format tabel " + table + " bukan array.");
    rows.push.apply(rows, page);
    if (page.length < pageSize) break;
  }
  return rows;
}

async function main() {
  const cfg = config();
  const startedAt = new Date().toISOString();
  const tables = {};
  const skipped = [];
  for (const item of TABLES) {
    try { tables[item.name] = await fetchTable(cfg, item.name, item.select); }
    catch (error) {
      if (/HTTP 404|PGRST205|does not exist|schema cache/i.test(error.message)) { skipped.push({ table: item.name, reason: "table_not_found" }); continue; }
      throw error;
    }
  }
  const payload = {
    format: "depo-kereta-core-backup",
    version: 1,
    created_at: startedAt,
    project_ref: new URL(cfg.url).hostname.split(".")[0],
    consistency: "REST multi-table export; not a point-in-time transaction",
    tables,
    skipped
  };
  const serialized = JSON.stringify(payload, null, 2) + "\n";
  const checksum = crypto.createHash("sha256").update(serialized).digest("hex");
  const outputDir = path.resolve(process.env.BACKUP_DIR || path.join(__dirname, "../backups"));
  await fs.mkdir(outputDir, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const output = path.join(outputDir, "depo-kereta-core-" + stamp + ".json");
  await fs.writeFile(output, serialized, { encoding: "utf8", mode: 0o600, flag: "wx" });
  await fs.writeFile(output + ".sha256", checksum + "  " + path.basename(output) + "\n", { encoding: "utf8", mode: 0o600, flag: "wx" });
  console.log(JSON.stringify({ backup: output, sha256: checksum, counts: Object.fromEntries(Object.entries(tables).map(([name, rows]) => [name, rows.length])), skipped }, null, 2));
  console.warn("PERINGATAN: backup memuat password_hash admin stasiun. Simpan file secara privat dengan akses terbatas.");
  console.warn("Backup REST ini bukan point-in-time dump; gunakan Supabase PITR/pg_dump untuk pemulihan lengkap.");
}

module.exports = { ORDER_BY, fetchTable };

if (require.main === module) main().catch(error => { console.error("Backup gagal:", error.message || error); process.exitCode = 1; });
