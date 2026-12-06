const fs = require('fs');
const vm = require('vm');

const targetFile = fs.existsSync('index.html') ? 'index.html' : 'index_2.html';
const html = fs.readFileSync(targetFile, 'utf8');

const scriptBlocks = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
  .map((m) => m[1])
  .join('\n');

function findStationId(scriptText, stationKey) {
  const varName = `DEFAULT_${stationKey}_ROWS`;
  const usageRegex = new RegExp(`(?<!(?:const|let|var)\\s+)${varName}\\b`);
  const usageMatch = usageRegex.exec(scriptText);
  if (usageMatch) {
    const start = Math.max(0, usageMatch.index - 400);
    const snippet = scriptText.slice(start, usageMatch.index + 200);
    const idMatches = [...snippet.matchAll(/\bid\s*:\s*['"]([^'"]+)['"]/g)];
    if (idMatches.length > 0) {
      return idMatches[idMatches.length - 1][1];
    }
  }
  return stationKey.toLowerCase();
}

function parseMinutes(t) {
  if (!t || t === '-' || String(t).toLowerCase() === 'ls') return null;
  const m = String(t).match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

function getSortMinutes(arr, dep) {
  const depMin = parseMinutes(dep);
  if (depMin !== null) return depMin;
  const arrMin = parseMinutes(arr);
  if (arrMin !== null) return arrMin;
  return 0;
}

const esc = (val) => String(val ?? '').replace(/'/g, "''");
const regex = /(?:const|let|var)\s+DEFAULT_([A-Z0-9_]+)_ROWS\s*=\s*(\[\s*['"][\s\S]*?\]);/g;
const sandbox = {};
let match;
const stationSummary = [];
const valuesList = [];

while ((match = regex.exec(scriptBlocks)) !== null) {
  const stationKey = match[1];
  const arrayCode = match[2];
  const stationId = findStationId(scriptBlocks, stationKey);

  vm.runInNewContext(`rows = ${arrayCode}`, sandbox);
  const rows = sandbox.rows || [];

  stationSummary.push({ stationKey, stationId, count: rows.length });

  rows.forEach((raw) => {
    const parts = String(raw).split('|').map((v) => v.trim());
    const trainNumber = parts[0] || '';
    const relation = parts[1] || '';
    const trainName = parts[2] || '';
    const arrivalTime = parts[3] || '-';
    const departureTime = parts[4] || '-';
    const serviceStatus = parts[5] || 'REGULER';
    const sortMinutes = getSortMinutes(arrivalTime, departureTime);

    valuesList.push(
      `  ('${esc(stationId)}', '${esc(trainNumber)}', '${esc(trainName)}', '${esc(relation)}', '${esc(arrivalTime)}', '${esc(departureTime)}', ${sortMinutes}, '${esc(serviceStatus)}', true, NOW())`
    );
  });
}

const sql = ['BEGIN;', ''];
const BATCH_SIZE = 500;

for (let i = 0; i < valuesList.length; i += BATCH_SIZE) {
  const chunk = valuesList.slice(i, i + BATCH_SIZE);
  sql.push(
    'INSERT INTO public.train_schedules (station_id, train_number, train_name, relation, arrival_time, departure_time, sort_minutes, service_status, is_active, updated_at) VALUES'
  );
  sql.push(chunk.join(',\n') + ';');
  sql.push('');
}

sql.push('COMMIT;');
fs.writeFileSync('seed_supabase.sql', sql.join('\n'), 'utf8');

console.log(`Total Stasiun : ${stationSummary.length}`);
console.log(`Total Jadwal  : ${valuesList.length} baris`);
console.table(stationSummary);
console.log('File seed_supabase.sql siap dijalankan di SQL Editor Supabase.');