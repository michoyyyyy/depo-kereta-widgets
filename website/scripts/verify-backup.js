"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");

async function verifyBackup(file) {
  const resolved = path.resolve(String(file || ""));
  if (!file) throw new Error("Path file backup wajib diisi.");
  const raw = await fs.readFile(resolved, "utf8");
  const actual = crypto.createHash("sha256").update(raw).digest("hex");
  const sidecar = await fs.readFile(resolved + ".sha256", "utf8");
  const expected = sidecar.trim().split(/\s+/)[0];
  if (!/^[a-f0-9]{64}$/i.test(expected) || actual !== expected) throw new Error("Checksum backup tidak cocok. File mungkin berubah atau rusak.");
  const data = JSON.parse(raw);
  if (data.format !== "depo-kereta-core-backup" || data.version !== 1 || !data.tables || typeof data.tables !== "object") throw new Error("Format backup tidak dikenali.");
  const counts = Object.fromEntries(Object.entries(data.tables).map(([name, rows]) => {
    if (!Array.isArray(rows)) throw new Error("Isi tabel " + name + " bukan array.");
    return [name, rows.length];
  }));
  return { verified: true, backup: resolved, created_at: data.created_at, project_ref: data.project_ref, counts, skipped: data.skipped || [] };
}

async function main() {
  const index = process.argv.indexOf("--file");
  const file = index >= 0 ? path.resolve(process.argv[index + 1] || "") : "";
  if (!file) throw new Error("Gunakan: npm run verify:backup -- --file <path-backup.json>");
  console.log(JSON.stringify(await verifyBackup(file), null, 2));
}

module.exports = { verifyBackup };
if (require.main === module) main().catch(error => { console.error("Verifikasi backup gagal:", error.message || error); process.exitCode = 1; });
