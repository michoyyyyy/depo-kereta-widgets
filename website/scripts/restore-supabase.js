"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
try { require("dotenv").config({ path: path.resolve(__dirname, "../.env.local") }); } catch (_) {}

function config() {
  const url = String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = String(process.env.SUPABASE_SECRET_KEY || "");
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) || !key.startsWith("sb_secret_")) throw new Error("Atur SUPABASE_URL dan SUPABASE_SECRET_KEY terlebih dahulu.");
  return { url, key };
}
async function request(cfg, pathName, method, body, prefer) {
  const headers = { apikey: cfg.key, Authorization: "Bearer " + cfg.key, Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;
  const response = await fetch(cfg.url + "/rest/v1/" + pathName, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  const raw = await response.text();
  if (!response.ok) throw new Error("Restore gagal (HTTP " + response.status + ") pada " + pathName + ": " + raw.slice(0, 300));
  return raw ? JSON.parse(raw) : null;
}
async function upsertBatches(cfg, table, rows, conflict) {
  for (let index = 0; index < rows.length; index += 250) {
    await request(cfg, table + "?on_conflict=" + conflict, "POST", rows.slice(index, index + 250), "resolution=merge-duplicates,return=minimal");
  }
}
async function main() {
  const fileArg = process.argv.indexOf("--file");
  const file = fileArg >= 0 ? path.resolve(process.argv[fileArg + 1] || "") : "";
  if (!file) throw new Error("Gunakan: npm run restore -- --file <backup.json> --confirm-restore");
  const raw = await fs.readFile(file, "utf8");
  const expected = (await fs.readFile(file + ".sha256", "utf8")).trim().split(/\s+/)[0];
  const actual = crypto.createHash("sha256").update(raw).digest("hex");
  if (actual !== expected) throw new Error("Checksum tidak cocok. Restore dibatalkan.");
  const backup = JSON.parse(raw);
  if (backup.format !== "depo-kereta-core-backup" || backup.version !== 1 || !backup.tables) throw new Error("Format backup tidak dikenali.");
  const counts = Object.fromEntries(Object.entries(backup.tables).map(([name, rows]) => [name, Array.isArray(rows) ? rows.length : 0]));
  if (!process.argv.includes("--confirm-restore")) {
    console.log(JSON.stringify({ dry_run: true, backup: file, counts, message: "Tidak ada data yang diubah. Tambahkan --confirm-restore untuk menjalankan merge restore." }, null, 2));
    return;
  }
  const cfg = config();
  const tables = backup.tables;
  const stations = Array.isArray(tables.stations) ? tables.stations : [];
  const schedules = Array.isArray(tables.train_schedules) ? tables.train_schedules : [];
  if (stations.length) await upsertBatches(cfg, "stations", stations, "id");
  const grouped = new Map();
  schedules.forEach(row => { const id = String(row.station_id || ""); if (!grouped.has(id)) grouped.set(id, []); grouped.get(id).push(row); });
  for (const station of stations) {
    const id = String(station.id || "");
    const rows = (grouped.get(id) || []).sort((a,b) => Number(a.sort_order || 0) - Number(b.sort_order || 0)).map(row => ({
      sort_order: Number(row.sort_order) || 0,
      sort_minutes: Number(row.sort_minutes) || 0,
      is_active: row.is_active !== false,
      schedule_data: row.schedule_data && typeof row.schedule_data === "object" ? row.schedule_data : {}
    }));
    await request(cfg, "rpc/replace_station_schedules", "POST", { p_station_id: id, p_rows: rows, p_station: null });
  }
  if (Array.isArray(tables.station_banners) && tables.station_banners.length) await upsertBatches(cfg, "station_banners", tables.station_banners, "station_id");
  if (Array.isArray(tables.app_settings) && tables.app_settings.length) await upsertBatches(cfg, "app_settings", tables.app_settings, "key");
  if (Array.isArray(tables.station_admin_accounts) && tables.station_admin_accounts.length) await upsertBatches(cfg, "station_admin_accounts", tables.station_admin_accounts, "station_id");
  console.log(JSON.stringify({ restored: true, mode: "merge", counts, note: "Record yang tidak ada di backup tidak dihapus dari database tujuan." }, null, 2));
}
main().catch(error => { console.error("Restore gagal:", error.message || error); process.exitCode = 1; });
