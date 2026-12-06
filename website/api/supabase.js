const crypto = require('crypto');
const { promisify } = require('util');
const scryptAsync = promisify(crypto.scrypt);
const pushService = require("./_lib/push-service");

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 10;
const SUPABASE_REQUEST_TIMEOUT_MS = 15000;
const loginAttempts = new Map();
const supportReportAttempts = new Map();
const SUPPORT_REPORT_WINDOW_MS = 15 * 60 * 1000;
const SUPPORT_REPORT_MAX = 4;

function json(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(data));
}

function parseBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  return {};
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ''), 'utf8');
  const right = Buffer.from(String(b || ''), 'utf8');
  if (!left.length || left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function getSessionSecret() {
  const secret = process.env.ADMIN_SESSION_SECRET || '';
  if (secret.length < 32) throw new Error('ADMIN_SESSION_SECRET belum diatur atau kurang dari 32 karakter.');
  return secret;
}

function issueToken(payload) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return encoded + '.' + signature;
}

function verifyToken(req) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) throw new Error('Sesi admin tidak ditemukan. Silakan login kembali.');
  const parts = match[1].split('.');
  if (parts.length !== 2) throw new Error('Format sesi admin tidak valid.');
  const expected = crypto.createHmac('sha256', getSessionSecret()).update(parts[0]).digest();
  const received = Buffer.from(parts[1], 'base64url');
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) {
    throw new Error('Sesi admin tidak valid. Silakan login kembali.');
  }
  let session;
  try { session = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')); }
  catch (_) { throw new Error('Sesi admin rusak. Silakan login kembali.'); }
  if (!session.exp || session.exp < Math.floor(Date.now() / 1000)) throw new Error('Sesi admin kedaluwarsa. Silakan login kembali.');
  if (!['zero', 'master', 'station'].includes(session.role)) throw new Error('Peran admin tidak dikenal.');
  return session;
}

function stationPasswords() {
  const raw = process.env.ADMIN_STATION_PASSWORDS || '{}';
  let parsed;
  try { parsed = JSON.parse(raw); }
  catch (_) { throw new Error('ADMIN_STATION_PASSWORDS harus berupa JSON yang valid.'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('ADMIN_STATION_PASSWORDS harus berupa objek JSON.');
  return parsed;
}

function defaultStationAdminPassword(stationCode) {
  const code = String(stationCode || '').trim().toLowerCase();
  if (!/^[a-z0-9]{2,5}$/.test(code)) return '';
  return 'admin' + code;
}

async function hashPassword(password, options = {}) {
  const value = String(password || '');
  const isExpectedStationDefault = Boolean(options.expectedDefaultPassword) && value === options.expectedDefaultPassword;
  if ((!isExpectedStationDefault && value.trim().length < 10) || !value.trim() || value.length > 128) {
    const error = new Error('Password minimal 10 dan maksimal 128 karakter. Password bawaan admin+kode hanya boleh dipakai saat pembuatan akun awal.');
    error.statusCode = 400;
    throw error;
  }
  const salt = crypto.randomBytes(16);
  const derived = await scryptAsync(value, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return 'scrypt$16384$8$1$' + salt.toString('base64url') + '$' + Buffer.from(derived).toString('base64url');
}

async function verifyPassword(password, storedHash) {
  const parts = String(storedHash || '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const N = Number(parts[1]), r = Number(parts[2]), p = Number(parts[3]);
  if (![N, r, p].every(Number.isInteger) || N < 16384 || N > 131072 || r !== 8 || p !== 1) return false;
  try {
    const salt = Buffer.from(parts[4], 'base64url');
    const expected = Buffer.from(parts[5], 'base64url');
    if (salt.length < 16 || expected.length !== 64) return false;
    const actual = Buffer.from(await scryptAsync(String(password || ''), salt, expected.length, { N, r, p, maxmem: 128 * 1024 * 1024 }));
    return crypto.timingSafeEqual(actual, expected);
  } catch (_) { return false; }
}

async function getStationAccount(stationId) {
  const rows = await supabaseRequest('station_admin_accounts?select=station_id,password_hash&station_id=eq.' + encodeURIComponent(stationId) + '&limit=1', 'GET');
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

async function saveStationAccountPassword(stationId, password, options = {}) {
  const password_hash = await hashPassword(password, options);
  await supabaseRequest('station_admin_accounts?on_conflict=station_id', 'POST', {
    station_id: stationId,
    password_hash,
    updated_at: new Date().toISOString()
  }, 'resolution=merge-duplicates,return=minimal');
}

async function getStationRecord(stationId) {
  const rows = await supabaseRequest('stations?select=id,code&id=eq.' + encodeURIComponent(stationId) + '&limit=1', 'GET');
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

async function ensureStationAdminAccounts(stations) {
  const configured = stationPasswords();
  let created = 0;
  let needsSetup = 0;
  for (const station of stations || []) {
    if (!station || !station.id || !station.code) continue;
    const existing = await getStationAccount(String(station.id));
    if (existing) continue;
    const defaultPassword = defaultStationAdminPassword(station.code);
    const configuredPassword = String(configured[station.id] || '').trim();
    const initialPassword = configuredPassword || defaultPassword;
    if (!initialPassword || (initialPassword !== defaultPassword && initialPassword.trim().length < 10) || initialPassword.length > 128) {
      needsSetup += 1;
      continue;
    }
    await saveStationAccountPassword(String(station.id), initialPassword, { expectedDefaultPassword: defaultPassword });
    created += 1;
  }
  return { created, needsSetup };
}

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  return String(forwarded || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
}

function enforceLoginRateLimit(req) {
  const ip = getClientIp(req);
  const now = Date.now();
  const record = loginAttempts.get(ip);
  if (!record || now - record.startedAt > LOGIN_WINDOW_MS) {
    loginAttempts.set(ip, { startedAt: now, count: 0 });
    return;
  }
  if (record.count >= MAX_LOGIN_ATTEMPTS) { const error = new Error('Terlalu banyak percobaan login. Coba lagi beberapa menit kemudian.'); error.statusCode = 429; throw error; }
}

function recordFailedLogin(req) {
  const ip = getClientIp(req);
  const now = Date.now();
  const record = loginAttempts.get(ip);
  if (!record || now - record.startedAt > LOGIN_WINDOW_MS) loginAttempts.set(ip, { startedAt: now, count: 1 });
  else record.count += 1;
}

function supportRateKey(req) {
  const secret = getSessionSecret();
  return crypto.createHmac('sha256', secret).update(getClientIp(req)).digest('hex');
}

function enforceSupportReportLimit(req) {
  const key = supportRateKey(req);
  const now = Date.now();
  const record = supportReportAttempts.get(key);
  if (!record || now - record.startedAt >= SUPPORT_REPORT_WINDOW_MS) {
    supportReportAttempts.set(key, { startedAt: now, count: 1 });
    return;
  }
  if (record.count >= SUPPORT_REPORT_MAX) {
    const error = new Error('Batas laporan tercapai. Coba kembali beberapa menit lagi.');
    error.statusCode = 429;
    throw error;
  }
  record.count += 1;
}

async function writeAuditLog(session, action, entity, entityId, details = {}) {
  try {
    await supabaseRequest('admin_audit_logs', 'POST', {
      actor_role: String(session && session.role || 'unknown'),
      actor_station_id: session && session.stationId ? String(session.stationId) : null,
      action: String(action || '').slice(0, 80),
      entity: String(entity || '').slice(0, 60),
      entity_id: entityId == null ? null : String(entityId).slice(0, 120),
      details: details && typeof details === 'object' && !Array.isArray(details) ? details : {},
      created_at: new Date().toISOString()
    }, 'return=minimal');
  } catch (error) {
    // Audit is best-effort: an optional audit migration must never make core ops fail.
    console.error('Depo Kereta audit log unavailable:', error && error.message ? error.message : 'unknown');
  }
}

async function submitSupportReport(req, body) {
  enforceSupportReportLimit(req);
  // Honeypot: bots receive an accepted response without creating a row.
  if (String(body.website || '').trim()) return { accepted: true, status: 'received' };
  const category = String(body.category || 'feedback').trim().toLowerCase();
  const title = String(body.title || '').trim();
  const description = String(body.description || '').trim();
  const stationId = String(body.stationId || '').trim().toLowerCase();
  const contact = String(body.contact || '').trim().slice(0, 160);
  if (!['incident', 'feedback', 'maintenance', 'other'].includes(category)) {
    const error = new Error('Kategori laporan tidak valid.'); error.statusCode = 400; throw error;
  }
  if (title.length < 5 || title.length > 120) {
    const error = new Error('Judul laporan harus 5–120 karakter.'); error.statusCode = 400; throw error;
  }
  if (description.length < 15 || description.length > 3000) {
    const error = new Error('Deskripsi harus 15–3.000 karakter.'); error.statusCode = 400; throw error;
  }
  if (stationId && !/^[a-z][a-z0-9]{1,30}$/.test(stationId)) {
    const error = new Error('Stasiun laporan tidak valid.'); error.statusCode = 400; throw error;
  }
  const ipHash = supportRateKey(req);
  const rows = await supabaseRequest('support_reports', 'POST', {
    category, title, description,
    station_id: stationId || null,
    contact: contact || null,
    status: 'open',
    source: 'native_app',
    ip_hash: ipHash,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  }, 'return=representation');
  const report = Array.isArray(rows) ? rows[0] : null;
  if (!report || !report.id) throw new Error('Laporan belum dapat disimpan. Periksa migrasi Operations Center.');
  return { accepted: true, id: report.id, status: report.status || 'open', message: 'Laporan berhasil diterima.' };
}

async function listSupportReports(body = {}) {
  const limit = Math.max(1, Math.min(100, Number(body.limit) || 50));
  const status = String(body.status || 'ALL').toLowerCase();
  const allowed = new Set(['all', 'open', 'triaged', 'resolved', 'rejected']);
  if (!allowed.has(status)) { const error = new Error('Filter status laporan tidak valid.'); error.statusCode = 400; throw error; }
  const query = new URLSearchParams({
    select: 'id,category,title,description,station_id,contact,status,admin_note,source,created_at,updated_at',
    order: 'created_at.desc',
    limit: String(limit)
  });
  if (status !== 'all') query.set('status', 'eq.' + status);
  const rows = await supabaseRequest('support_reports?' + query.toString(), 'GET');
  return { items: Array.isArray(rows) ? rows : [] };
}

async function updateSupportReport(body, session) {
  const id = String(body.reportId || '');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    const error = new Error('ID laporan tidak valid.'); error.statusCode = 400; throw error;
  }
  const status = String(body.status || '').toLowerCase();
  if (!['open', 'triaged', 'resolved', 'rejected'].includes(status)) {
    const error = new Error('Status laporan tidak valid.'); error.statusCode = 400; throw error;
  }
  const adminNote = String(body.adminNote || '').trim().slice(0, 2000);
  await supabaseRequest('support_reports?id=eq.' + encodeURIComponent(id), 'PATCH', {
    status,
    admin_note: adminNote || null,
    updated_at: new Date().toISOString()
  }, 'return=minimal');
  await writeAuditLog(session, 'update_support_report', 'support_report', id, { status });
  return { saved: true, id, status };
}

async function listAuditLogs(body = {}) {
  const limit = Math.max(1, Math.min(100, Number(body.limit) || 50));
  const query = new URLSearchParams({
    select: 'id,actor_role,actor_station_id,action,entity,entity_id,details,created_at',
    order: 'created_at.desc',
    limit: String(limit)
  });
  const rows = await supabaseRequest('admin_audit_logs?' + query.toString(), 'GET');
  return { items: Array.isArray(rows) ? rows : [] };
}

function authorizeStation(session, stationId) {
  if (!stationId || typeof stationId !== 'string') throw new Error('ID stasiun tidak valid.');
  if (session.role === 'station' && session.stationId !== stationId) {
    const error = new Error('Admin stasiun hanya dapat mengubah data stasiunnya sendiri.');
    error.statusCode = 403;
    throw error;
  }
}

function authorizeGlobal(session) {
  if (!['zero', 'master'].includes(session.role)) {
    const error = new Error('Aksi ini hanya dapat dilakukan Admin atau Direktur.');
    error.statusCode = 403;
    throw error;
  }
}

function supabaseConfig() {
  const url = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.SUPABASE_SECRET_KEY || '';
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) throw new Error('SUPABASE_URL belum diatur dengan benar pada Vercel.');
  if (!key.startsWith('sb_secret_')) throw new Error('SUPABASE_SECRET_KEY belum diatur dengan Secret Key yang baru.');
  return { url, key };
}

async function supabaseRequest(path, method, body, prefer) {
  const config = supabaseConfig();
  const headers = { apikey: config.key, Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (prefer) headers.Prefer = prefer;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), SUPABASE_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(config.url + '/rest/v1/' + path, {
      method: method || 'GET',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal
    });
    const raw = await response.text();
    let parsed = null;
    try { parsed = raw ? JSON.parse(raw) : null; } catch (_) { parsed = raw; }
    if (!response.ok) {
      const message = parsed && typeof parsed === 'object' ? (parsed.message || parsed.details || parsed.hint || parsed.code) : parsed;
      const error = new Error('Supabase REST ' + response.status + ': ' + (message || 'permintaan ditolak'));
      error.statusCode = response.status === 429 ? 429 : (response.status >= 500 ? 503 : 400);
      throw error;
    }
    return parsed;
  } catch (error) {
    if (error && error.name === 'AbortError') {
      const timeoutError = new Error('Supabase tidak merespons dalam 15 detik. Periksa koneksi layanan lalu coba kembali.');
      timeoutError.statusCode = 503;
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}


async function queuePushSafely(notification) {
  if (!pushService.vapidConfig()) return { skipped: true, reason: "push_not_configured" };
  try {
    return await pushService.enqueuePushNotification(notification);
  } catch (error) {
    // Core station/schedule writes must remain available when optional Push migration is pending.
    console.error("Depo Kereta push queue failed:", error && error.message ? error.message : "unknown error");
    return { skipped: true, reason: "push_queue_unavailable" };
  }
}

async function upsertStation(station) {
  if (!station || !/^[a-z][a-z0-9]*$/.test(String(station.id || ''))) throw new Error('Metadata stasiun tidak valid.');
  return supabaseRequest('stations?on_conflict=id', 'POST', station, 'resolution=merge-duplicates,return=minimal');
}

async function replaceSchedules(stationId, rows, stationMetadata) {
  if (!/^[a-z][a-z0-9]*$/.test(String(stationId || ''))) throw new Error('ID stasiun tidak valid.');
  if (!Array.isArray(rows)) throw new Error('Format jadwal harus berupa array.');
  if (rows.length > 10000) throw new Error('Jumlah jadwal melebihi batas 10.000 baris per stasiun.');
  const records = rows.map((row, index) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('Data jadwal pada baris ' + (index + 1) + ' tidak valid.');
    const scheduleData = row.schedule_data && typeof row.schedule_data === 'object' && !Array.isArray(row.schedule_data)
      ? row.schedule_data
      : {};
    return {
      sort_order: Number.isInteger(row.sort_order) ? row.sort_order : index,
      sort_minutes: Math.round(Number(row.sort_minutes) || 0),
      is_active: row.is_active !== false,
      schedule_data: scheduleData
    };
  });
  // A single PostgreSQL function call makes DELETE + INSERT one transaction.
  // If insertion fails, PostgreSQL rolls back and the previous timetable remains intact.
  await supabaseRequest('rpc/replace_station_schedules', 'POST', {
    p_station_id: String(stationId),
    p_rows: records,
    p_station: stationMetadata && typeof stationMetadata === 'object' && !Array.isArray(stationMetadata) ? stationMetadata : null
  });
}

async function saveBanner(stationId, banner) {
  if (!banner || typeof banner !== 'object') throw new Error('Data banner tidak valid.');
  return supabaseRequest('station_banners?on_conflict=station_id', 'POST', {
    station_id: stationId,
    banner,
    updated_at: new Date().toISOString()
  }, 'resolution=merge-duplicates,return=minimal');
}

function normalizeNativeAppTheme(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    const error = new Error('Tema global harus berupa objek warna.'); error.statusCode = 400; throw error;
  }
  const start = String(value.start || value.backgroundStart || '').trim().toUpperCase();
  const end = String(value.end || value.backgroundEnd || '').trim().toUpperCase();
  if (!/^#[0-9A-F]{6}$/.test(start) || !/^#[0-9A-F]{6}$/.test(end)) {
    const error = new Error('Warna tema harus menggunakan format HEX #RRGGBB.'); error.statusCode = 400; throw error;
  }
  return { start, end };
}

async function getNativeAppTheme() {
  const rows = await supabaseRequest('app_settings?select=value&key=eq.native_app_theme&limit=1', 'GET');
  const stored = Array.isArray(rows) && rows[0] ? rows[0].value : null;
  if (!stored) return { theme: { start: '#080808', end: '#202020' }, configured: false };
  try { return { theme: normalizeNativeAppTheme(stored), configured: true }; }
  catch (_) { return { theme: { start: '#080808', end: '#202020' }, configured: false }; }
}

async function saveSetting(key, value) {
  const allowed = new Set(['on_going_update', 'last_updated_map', 'native_app_theme']);
  if (!allowed.has(key)) throw new Error('Pengaturan ini tidak diizinkan untuk disimpan.');
  const safeValue = key === 'native_app_theme' ? normalizeNativeAppTheme(value) : value;
  return supabaseRequest('app_settings?on_conflict=key', 'POST', {
    key,
    value: safeValue,
    updated_at: new Date().toISOString()
  }, 'resolution=merge-duplicates,return=minimal');
}

async function migrateInitialData(body) {
  // Jangan menimpa jadwal yang sudah ada. Metadata stasiun yang telanjur dibuat
  // boleh diperbarui, tetapi data awal hanya dimasukkan jika tabel jadwal masih kosong.
  const existingSchedules = await supabaseRequest('train_schedules?select=station_id&schedule_data=neq.%7B%7D&limit=1', 'GET');
  if (Array.isArray(existingSchedules) && existingSchedules.length) {
    const existingStations = await supabaseRequest('stations?select=id,code', 'GET');
    const accountStatus = await ensureStationAdminAccounts(existingStations);
    return {
      migrated: false,
      reason: 'schedules_already_exist',
      stationAccountsReady: accountStatus.needsSetup === 0,
      stationAccountsCreated: accountStatus.created,
      stationAccountsNeedSetup: accountStatus.needsSetup
    };
  }
  if (!Array.isArray(body.stations) || !body.stations.length || !body.schedules || typeof body.schedules !== 'object') {
    throw new Error('Payload migrasi awal belum lengkap.');
  }
  await supabaseRequest('stations?on_conflict=id', 'POST', body.stations, 'resolution=merge-duplicates,return=minimal');
  for (const station of body.stations) {
    await replaceSchedules(station.id, body.schedules[station.id] || []);
  }
  const banners = Object.entries(body.banners || {}).map(([station_id, banner]) => ({ station_id, banner }));
  if (banners.length) await supabaseRequest('station_banners?on_conflict=station_id', 'POST', banners, 'resolution=merge-duplicates,return=minimal');
  for (const [key, value] of Object.entries(body.settings || {})) await saveSetting(key, value);
  const accountStatus = await ensureStationAdminAccounts(body.stations);
  return {
    migrated: true,
    stationCount: body.stations.length,
    stationAccountsReady: accountStatus.needsSetup === 0,
    stationAccountsCreated: accountStatus.created,
    stationAccountsNeedSetup: accountStatus.needsSetup
  };
}

// =========================================================
// RECRUITMENT — PUBLIC APPLICATION + ADMIN ZERO MANAGEMENT
// =========================================================
const RECRUITMENT_STATUSES = new Set(['pending', 'reviewing', 'rejected', 'approved']);
const recruitmentRateLimit = new Map();
const RECRUITMENT_RATE_WINDOW_MS = 60 * 60 * 1000;
const RECRUITMENT_MAX_ATTEMPTS_PER_IP = 5;

function authorizeRecruitmentZero(session) {
  if (!session || session.role !== 'zero') {
    const error = new Error('Fitur Recruitment hanya dapat dikelola oleh Direktur.');
    error.statusCode = 403;
    throw error;
  }
}

function recruitmentSha256(value) {
  return crypto.createHash('sha256').update(String(value || ''), 'utf8').digest('hex');
}

function escapeRecruitmentHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
    return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char];
  });
}

function normalizeRecruitmentPhone(value) {
  const raw = String(value || '').trim();
  const normalized = raw.replace(/[^\d+]/g, '');
  const digits = normalized.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 16 || (normalized.match(/\+/g) || []).length > 1 || (normalized.includes('+') && !normalized.startsWith('+'))) {
    const error = new Error('Nomor WhatsApp harus berisi 8–16 digit dan formatnya valid.');
    error.statusCode = 400;
    throw error;
  }
  let canonicalDigits = digits;
  // Treat common Indonesian WhatsApp formats as the same identity: 08..., 8..., and 62...
  if (canonicalDigits.startsWith('0')) canonicalDigits = '62' + canonicalDigits.slice(1);
  else if (canonicalDigits.startsWith('8')) canonicalDigits = '62' + canonicalDigits;
  return '+' + canonicalDigits;
}

function recruitmentPublicUrl(req, token) {
  let base = String(process.env.PUBLIC_APP_URL || '').trim();
  if (!base) {
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    const safeHost = /^[a-z0-9.-]+(?::\d{1,5})?$/i.test(host) ? host : 'depo-kereta.vercel.app';
    base = 'https://' + safeHost;
  }
  try {
    const url = new URL(base);
    if (url.protocol !== 'https:' && url.hostname !== 'localhost') throw new Error('PUBLIC_APP_URL harus memakai HTTPS.');
    url.searchParams.set('recruitment_token', token);
    url.hash = 'recruitment';
    return url.toString();
  } catch (_) {
    const fallback = new URL('https://depo-kereta.vercel.app/');
    fallback.searchParams.set('recruitment_token', token);
    fallback.hash = 'recruitment';
    return fallback.toString();
  }
}

async function getRecruitmentSettings() {
  const rows = await supabaseRequest('recruitment_settings?select=id,enabled,use_countdown,opens_at,updated_at&id=eq.1&limit=1', 'GET');
  if (Array.isArray(rows) && rows[0]) return rows[0];
  return { id: 1, enabled: false, use_countdown: false, opens_at: null, updated_at: null };
}

function publicRecruitmentSettings(settings) {
  const opensAt = settings && settings.opens_at ? new Date(settings.opens_at) : null;
  const opensAtValid = Boolean(opensAt && Number.isFinite(opensAt.getTime()));
  const useCountdown = Boolean(settings && settings.use_countdown);
  const enabled = Boolean(settings && settings.enabled);
  // A countdown without a valid target must fail closed, never open applications early.
  const countdownInvalid = Boolean(enabled && useCountdown && !opensAtValid);
  const countdownPending = Boolean(enabled && useCountdown && opensAtValid && opensAt.getTime() > Date.now());
  const isOpen = enabled && (!useCountdown || (opensAtValid && !countdownPending));
  return {
    enabled,
    useCountdown,
    opensAt: opensAtValid ? opensAt.toISOString() : null,
    countdownInvalid,
    isOpen,
    serverTime: new Date().toISOString(),
    updatedAt: settings && settings.updated_at || null
  };
}

function enforceRecruitmentRateLimit(req) {
  const ip = getClientIp(req);
  const now = Date.now();
  const previous = recruitmentRateLimit.get(ip);
  if (!previous || now - previous.startedAt >= RECRUITMENT_RATE_WINDOW_MS) {
    recruitmentRateLimit.set(ip, { startedAt: now, count: 1 });
    return;
  }
  if (previous.count >= RECRUITMENT_MAX_ATTEMPTS_PER_IP) {
    const error = new Error('Terlalu banyak percobaan pendaftaran dari jaringan ini. Coba kembali nanti.');
    error.statusCode = 429;
    throw error;
  }
  previous.count += 1;
}

async function logRecruitmentEmail(applicationId, event, status, providerId, errorMessage, idempotencyKey) {
  try {
    await supabaseRequest('recruitment_email_logs', 'POST', {
      application_id: applicationId,
      event,
      status,
      provider_id: providerId || null,
      error_message: errorMessage ? String(errorMessage).slice(0, 500) : null,
      idempotency_key: idempotencyKey || null,
      sent_at: status === 'sent' ? new Date().toISOString() : null
    }, 'return=minimal');
  } catch (error) {
    console.error('Recruitment email log gagal dicatat:', error && error.message ? error.message : 'unknown');
  }
}

async function sendRecruitmentEmail(req, application, event, publicToken) {
  const apiKey = String(process.env.RESEND_API_KEY || '').trim();
  const from = String(process.env.RECRUITMENT_FROM_EMAIL || '').trim();
  const appId = String(application.id || '');
  const isReceipt = event === 'application_received';
  const finalStatus = String(application.status || '');
  const label = finalStatus === 'approved' ? 'Disetujui' : finalStatus === 'rejected' ? 'Ditolak' : 'Ditinjau';
  let idempotencyKey = isReceipt ? 'depo-recruitment-received-' + appId : (application._manualEmailKey || ('depo-recruitment-decision-' + appId + '-' + finalStatus));
  let subject = '';
  let bodyHtml = '';
  let bodyText = '';

  if (isReceipt) {
    const statusUrl = recruitmentPublicUrl(req, publicToken || '');
    subject = 'Lamaran Recruitment Depo Kereta berhasil diterima';
    bodyHtml = '<h2>Lamaran berhasil diterima</h2><p>Halo ' + escapeRecruitmentHtml(application.full_name) + ',</p><p>Terima kasih telah mengirimkan lamaran untuk bergabung sebagai admin Depo Kereta.</p><p>Lamaran kamu sudah tersimpan dengan status <strong>Pending</strong>. Kamu dapat memeriksa status melalui tautan aman berikut:</p><p><a href="' + escapeRecruitmentHtml(statusUrl) + '">Lihat status lamaran</a></p><p>Simpan email ini untuk mengakses kembali status pendaftaran.</p><p>Salam,<br>Tim Depo Kereta</p>';
    bodyText = 'Halo ' + application.full_name + ', lamaran kamu telah diterima dengan status Pending. Periksa status: ' + statusUrl + '. Salam, Tim Depo Kereta.';
  } else {
    subject = finalStatus === 'approved' ? 'Selamat! Lamaran Admin Depo Kereta disetujui' : 'Pembaruan hasil lamaran Admin Depo Kereta';
    const explanation = finalStatus === 'approved'
      ? 'Selamat! Lamaran kamu telah disetujui. Tim Depo Kereta akan menghubungi kamu melalui kontak yang diberikan untuk informasi tahapan berikutnya.'
      : 'Terima kasih atas minat dan waktu yang telah kamu berikan. Setelah melalui peninjauan, lamaran kali ini belum dapat kami setujui.';
    const note = application.admin_note ? '<p><strong>Catatan dari tim:</strong><br>' + escapeRecruitmentHtml(application.admin_note).replace(/\n/g, '<br>') + '</p>' : '';
    bodyHtml = '<h2>' + (finalStatus === 'approved' ? 'Lamaran disetujui' : 'Hasil peninjauan lamaran') + '</h2><p>Halo ' + escapeRecruitmentHtml(application.full_name) + ',</p><p>' + explanation + '</p><p>Status lamaran: <strong>' + label + '</strong>.</p>' + note + '<p>Terima kasih,<br>Tim Depo Kereta</p>';
    bodyText = 'Halo ' + application.full_name + ', status lamaran kamu: ' + label + '. ' + explanation + (application.admin_note ? '\nCatatan: ' + application.admin_note : '') + '\nTim Depo Kereta.';
  }

  let sent = false;
  let providerId = null;
  let errorMessage = '';
  if (!apiKey || !from) {
    errorMessage = 'Email belum dikonfigurasi. Tambahkan RESEND_API_KEY dan RECRUITMENT_FROM_EMAIL di Vercel Environment Variables.';
  } else {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + apiKey,
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey
        },
        body: JSON.stringify({ from, to: [application.email], subject, html: bodyHtml, text: bodyText }),
        signal: AbortSignal.timeout(12000)
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        errorMessage = String(result.message || result.error || 'Provider email menolak permintaan (HTTP ' + response.status + ').').slice(0, 500);
      } else {
        sent = true;
        providerId = result.id || null;
      }
    } catch (error) {
      errorMessage = String(error && error.message ? error.message : 'Pengiriman email gagal.').slice(0, 500);
    }
  }

  await logRecruitmentEmail(appId, event, sent ? 'sent' : 'failed', providerId, errorMessage, idempotencyKey);
  try {
    const update = isReceipt
      ? { receipt_email_status: sent ? 'sent' : 'failed', receipt_email_sent_at: sent ? new Date().toISOString() : null }
      : { decision_email_status: sent ? 'sent' : 'failed', decision_email_sent_at: sent ? new Date().toISOString() : null, decision_email_error: sent ? null : errorMessage, decision_email_key: idempotencyKey };
    await supabaseRequest('recruitment_applications?id=eq.' + encodeURIComponent(appId), 'PATCH', update, 'return=minimal');
  } catch (error) {
    console.error('Status email Recruitment gagal diperbarui:', error && error.message ? error.message : 'unknown');
  }
  return { sent, providerId, error: errorMessage || null };
}

function validateRecruitmentApplication(body) {
  const fullName = String(body.fullName || '').trim();
  const phone = normalizeRecruitmentPhone(body.phone || '');
  const email = String(body.email || '').trim().toLowerCase();
  const reason = String(body.reason || '').trim();
  const experience = String(body.channelExperience || '').trim();
  const channelUrl = String(body.channelUrl || '').trim();
  if (fullName.length < 2 || fullName.length > 100) { const error = new Error('Nama harus berisi 2–100 karakter.'); error.statusCode = 400; throw error; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) { const error = new Error('Alamat email tidak valid.'); error.statusCode = 400; throw error; }
  if (reason.length < 10 || reason.length > 3000) { const error = new Error('Alasan bergabung wajib diisi (10–3.000 karakter).'); error.statusCode = 400; throw error; }
  if (experience.length > 1500) { const error = new Error('Pengalaman maksimal 1.500 karakter.'); error.statusCode = 400; throw error; }
  if (experience && !channelUrl) { const error = new Error('Link saluran WhatsApp wajib diisi jika pengalaman saluran lain dicantumkan.'); error.statusCode = 400; throw error; }
  if (channelUrl) {
    try {
      const parsed = new URL(channelUrl);
      const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
      if (parsed.protocol !== 'https:' || host !== 'whatsapp.com' || !parsed.pathname.toLowerCase().startsWith('/channel/')) throw new Error('invalid');
    } catch (_) {
      const error = new Error('Link harus berupa tautan saluran WhatsApp yang valid (https://whatsapp.com/channel/...).');
      error.statusCode = 400;
      throw error;
    }
  }
  return { fullName, phone, phoneNormalized: phone.replace(/\D/g, ''), email, reason, experience, channelUrl };
}

async function submitRecruitmentApplication(req, body) {
  if (String(body.website || '').trim()) {
    // Honeypot field: return a neutral result to automated form fillers.
    return { submitted: true, status: 'pending', emailSent: false };
  }
  enforceRecruitmentRateLimit(req);
  const settings = await getRecruitmentSettings();
  const publicSettings = publicRecruitmentSettings(settings);
  if (!publicSettings.enabled || !publicSettings.isOpen) {
    const error = new Error(publicSettings.enabled ? 'Pendaftaran belum dibuka. Silakan tunggu countdown selesai.' : 'Recruitment sedang ditutup oleh Direktur.');
    error.statusCode = 403;
    throw error;
  }
  const clean = validateRecruitmentApplication(body);
  const emailRows = await supabaseRequest('recruitment_applications?select=id&email_normalized=eq.' + encodeURIComponent(clean.email) + '&limit=1', 'GET');
  if (Array.isArray(emailRows) && emailRows.length) { const error = new Error('Email ini sudah pernah digunakan untuk mengirim lamaran.'); error.statusCode = 409; throw error; }
  const phoneRows = await supabaseRequest('recruitment_applications?select=id&phone_normalized=eq.' + encodeURIComponent(clean.phoneNormalized) + '&limit=1', 'GET');
  if (Array.isArray(phoneRows) && phoneRows.length) { const error = new Error('Nomor WhatsApp ini sudah memiliki lamaran. Satu orang hanya dapat mengirim satu lamaran.'); error.statusCode = 409; throw error; }

  const publicToken = crypto.randomBytes(32).toString('base64url');
  const payload = {
    full_name: clean.fullName,
    phone: clean.phone,
    phone_normalized: clean.phoneNormalized,
    email: clean.email,
    email_normalized: clean.email,
    reason: clean.reason,
    channel_experience: clean.experience || null,
    channel_url: clean.channelUrl || null,
    status: 'pending',
    admin_note: null,
    public_token_hash: recruitmentSha256(publicToken),
    receipt_email_status: 'pending',
    decision_email_status: 'not_required'
  };
  let inserted;
  try {
    inserted = await supabaseRequest('recruitment_applications', 'POST', payload, 'return=representation');
  } catch (error) {
    if (/23505|duplicate key|unique constraint/i.test(String(error.message || ''))) {
      const conflict = new Error('Email atau nomor WhatsApp ini sudah pernah digunakan untuk mendaftar.');
      conflict.statusCode = 409;
      throw conflict;
    }
    throw error;
  }
  const application = Array.isArray(inserted) ? inserted[0] : inserted;
  if (!application || !application.id) throw new Error('Lamaran tersimpan tetapi server tidak menerima ID pendaftaran. Hubungi Direktur.');
  const emailResult = await sendRecruitmentEmail(req, application, 'application_received', publicToken);
  return {
    submitted: true,
    applicationId: application.id,
    status: 'pending',
    statusToken: publicToken,
    emailSent: emailResult.sent,
    emailMessage: emailResult.sent ? 'Konfirmasi telah dikirim ke email.' : 'Lamaran tersimpan, tetapi email konfirmasi belum terkirim. Status tetap dapat diperiksa pada perangkat ini.'
  };
}

async function getRecruitmentApplicationStatus(token) {
  const raw = String(token || '').trim();
  if (raw.length < 32 || raw.length > 128) { const error = new Error('Token status lamaran tidak valid.'); error.statusCode = 400; throw error; }
  const rows = await supabaseRequest('recruitment_applications?select=status,created_at,updated_at&public_token_hash=eq.' + encodeURIComponent(recruitmentSha256(raw)) + '&limit=1', 'GET');
  if (!Array.isArray(rows) || !rows[0]) { const error = new Error('Status lamaran tidak ditemukan. Periksa tautan email konfirmasi.'); error.statusCode = 404; throw error; }
  return { status: rows[0].status, createdAt: rows[0].created_at, updatedAt: rows[0].updated_at };
}

async function listRecruitmentApplications(query) {
  const limit = Math.max(1, Math.min(100, Number(query.limit) || 50));
  const offset = Math.max(0, Math.min(10000, Number(query.offset) || 0));
  const status = String(query.status || 'ALL');
  if (status !== 'ALL' && !RECRUITMENT_STATUSES.has(status)) { const error = new Error('Filter status Recruitment tidak valid.'); error.statusCode = 400; throw error; }
  const select = 'id,full_name,phone,email,reason,channel_experience,channel_url,status,admin_note,receipt_email_status,receipt_email_sent_at,decision_email_status,decision_email_sent_at,decision_email_error,created_at,updated_at';
  let path = 'recruitment_applications?select=' + select + '&order=created_at.desc&limit=' + limit + '&offset=' + offset;
  if (status !== 'ALL') path += '&status=eq.' + encodeURIComponent(status);
  const rows = await supabaseRequest(path, 'GET');
  const counts = {};
  for (const value of RECRUITMENT_STATUSES) {
    const countRows = await supabaseRequest('recruitment_applications?select=id&status=eq.' + encodeURIComponent(value) + '&limit=10000', 'GET');
    counts[value] = Array.isArray(countRows) ? countRows.length : 0;
  }
  const filteredTotal = status === 'ALL' ? Object.values(counts).reduce((sum, count) => sum + count, 0) : (counts[status] || 0);
  return { items: Array.isArray(rows) ? rows : [], counts, limit, offset, total: filteredTotal };
}

async function sendRecruitmentEmailById(req, applicationId, event) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(applicationId || ''))) { const error = new Error('ID lamaran tidak valid.'); error.statusCode = 400; throw error; }
  const rows = await supabaseRequest('recruitment_applications?select=id,full_name,email,status,admin_note,public_token_hash&id=eq.' + encodeURIComponent(applicationId) + '&limit=1', 'GET');
  const application = Array.isArray(rows) ? rows[0] : null;
  if (!application) { const error = new Error('Lamaran tidak ditemukan.'); error.statusCode = 404; throw error; }
  let token = null;
  if (event === 'application_received') {
    const error = new Error('Email konfirmasi awal hanya dapat dikirim otomatis saat lamaran baru dibuat.');
    error.statusCode = 400;
    throw error;
  }
  if (!['approved', 'rejected'].includes(application.status)) { const error = new Error('Email keputusan hanya dapat dikirim untuk status Disetujui atau Ditolak.'); error.statusCode = 400; throw error; }
  // For deliberate manual resend, use a fresh key to avoid provider dedupe for a prior failed attempt.
  application._manualEmailKey = 'depo-recruitment-manual-' + application.id + '-' + application.status + '-' + crypto.randomUUID();
  return sendRecruitmentEmail(req, application, 'decision_manual');
}


module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method tidak diizinkan.' });
  let body;
  try { body = parseBody(req); }
  catch (_) { return json(res, 400, { error: 'JSON request tidak valid.' }); }

  try {
    const action = String(body.action || '');
    if (action === 'login') {
      enforceLoginRateLimit(req);
      const role = String(body.role || '');
      const stationId = body.stationId ? String(body.stationId) : null;
      const password = String(body.password || '');
      let expected = '';
      if (role === 'zero') expected = process.env.ADMIN_ZERO_PASSWORD || '';
      else if (role === 'master') expected = process.env.ADMIN_MASTER_PASSWORD || '';
      else if (role === 'station') {
        if (!stationId || !/^[a-z][a-z0-9]*$/.test(stationId)) throw new Error('ID stasiun tidak valid.');
        const account = await getStationAccount(stationId);
        const valid = account ? await verifyPassword(password, account.password_hash) : false;
        if (!valid) {
          recordFailedLogin(req);
          const error = new Error('Password admin stasiun salah. Periksa password atau hubungi Direktur.');
          error.statusCode = 401;
          throw error;
        }
        const token = issueToken({ role, stationId, exp: Math.floor(Date.now() / 1000) + 8 * 60 * 60 });
        return json(res, 200, { token, role, stationId, expiresIn: 28800 });
      } else throw new Error('Peran login tidak dikenal.');
      if (!expected) throw new Error('Password server belum dikonfigurasi di Vercel Environment Variables.');
      if (!safeEqual(password, expected)) {
        recordFailedLogin(req);
        const error = new Error('Password admin salah.');
        error.statusCode = 401;
        throw error;
      }
      const token = issueToken({ role, stationId, exp: Math.floor(Date.now() / 1000) + 8 * 60 * 60 });
      return json(res, 200, { token, role, stationId, expiresIn: 28800 });
    }

    if (action === 'getNativeAppTheme') {
      return json(res, 200, await getNativeAppTheme());
    }

    if (action === 'submitSupportReport') {
      const result = await submitSupportReport(req, body);
      return json(res, 201, result);
    }

    if (action === 'getRecruitmentPublicState') {
      const settings = await getRecruitmentSettings();
      return json(res, 200, publicRecruitmentSettings(settings));
    }
    if (action === 'submitRecruitmentApplication') {
      const result = await submitRecruitmentApplication(req, body);
      return json(res, 201, result);
    }
    if (action === 'getRecruitmentApplicationStatus') {
      const result = await getRecruitmentApplicationStatus(body.statusToken);
      return json(res, 200, result);
    }

    const session = verifyToken(req);
    if (action === 'getSupportReports') {
      authorizeGlobal(session);
      return json(res, 200, await listSupportReports(body));
    }
    if (action === 'updateSupportReport') {
      authorizeGlobal(session);
      return json(res, 200, await updateSupportReport(body, session));
    }
    if (action === 'getAuditLogs') {
      authorizeRecruitmentZero(session);
      return json(res, 200, await listAuditLogs(body));
    }
    if (action === 'getStationAdminData') {
      const stationId = String(body.stationId || '');
      if (session.role === 'station') authorizeStation(session, stationId);
      else authorizeGlobal(session);
      if (!/^[a-z][a-z0-9]*$/.test(stationId)) {
        const error = new Error('ID stasiun tidak valid.'); error.statusCode = 400; throw error;
      }
      const [stationRows, scheduleRows, bannerRows] = await Promise.all([
        supabaseRequest('stations?select=id,code,name,short_name,elevation,daop,corridor,metadata,default_banner,is_active,sort_order,last_updated&id=eq.' + encodeURIComponent(stationId) + '&limit=1', 'GET'),
        supabaseRequest('train_schedules?select=sort_order,is_active,schedule_data&station_id=eq.' + encodeURIComponent(stationId) + '&order=sort_order.asc&limit=10000', 'GET'),
        supabaseRequest('station_banners?select=banner&station_id=eq.' + encodeURIComponent(stationId) + '&limit=1', 'GET')
      ]);
      const station = Array.isArray(stationRows) ? stationRows[0] : null;
      if (!station) { const error = new Error('Stasiun tidak ditemukan.'); error.statusCode = 404; throw error; }
      return json(res, 200, {
        station,
        schedules: Array.isArray(scheduleRows) ? scheduleRows : [],
        banner: Array.isArray(bannerRows) && bannerRows[0] && bannerRows[0].banner
          ? bannerRows[0].banner
          : (station.default_banner || { active: false, tone: 'neutral', title: '', text: '' })
      });
    }
    if (action === 'getDirectorAdminData') {
      authorizeGlobal(session);
      const [stationRows, settingRows] = await Promise.all([
        supabaseRequest('stations?select=id,code,name,short_name,elevation,daop,corridor,metadata,default_banner,is_active,sort_order,last_updated&order=sort_order.asc&limit=1000', 'GET'),
        supabaseRequest('app_settings?select=key,value&key=in.(on_going_update,last_updated_map,native_app_theme)', 'GET')
      ]);
      const settings = {};
      (Array.isArray(settingRows) ? settingRows : []).forEach(row => { settings[row.key] = row.value; });
      return json(res, 200, { stations: Array.isArray(stationRows) ? stationRows : [], settings });
    }
    if (action === 'getRecruitmentAdminData') {
      authorizeRecruitmentZero(session);
      const settings = await getRecruitmentSettings();
      const list = await listRecruitmentApplications({ status: body.status || 'ALL', limit: body.limit || 50, offset: body.offset || 0 });
      return json(res, 200, { settings: publicRecruitmentSettings(settings), ...list });
    }
    if (action === 'saveRecruitmentSettings') {
      authorizeRecruitmentZero(session);
      const enabled = Boolean(body.enabled);
      const useCountdown = Boolean(body.useCountdown);
      let opensAt = null;
      if (useCountdown) {
        const parsed = new Date(String(body.opensAt || ''));
        if (!body.opensAt || !Number.isFinite(parsed.getTime())) {
          const error = new Error('Tanggal dan jam pembukaan Recruitment wajib diisi untuk mode countdown.');
          error.statusCode = 400;
          throw error;
        }
        opensAt = parsed.toISOString();
      }
      await supabaseRequest('recruitment_settings?on_conflict=id', 'POST', {
        id: 1,
        enabled,
        use_countdown: useCountdown,
        opens_at: opensAt,
        updated_at: new Date().toISOString()
      }, 'resolution=merge-duplicates,return=minimal');
      const saved = await getRecruitmentSettings();
      await writeAuditLog(session, 'save_recruitment_settings', 'recruitment_settings', '1', { enabled, useCountdown });
      return json(res, 200, { saved: true, settings: publicRecruitmentSettings(saved) });
    }
    if (action === 'listRecruitmentApplications') {
      authorizeRecruitmentZero(session);
      const result = await listRecruitmentApplications(body);
      return json(res, 200, result);
    }
    if (action === 'updateRecruitmentApplicationStatus') {
      authorizeRecruitmentZero(session);
      const applicationId = String(body.applicationId || '');
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(applicationId)) {
        const error = new Error('ID lamaran tidak valid.'); error.statusCode = 400; throw error;
      }
      const status = String(body.status || '');
      if (!RECRUITMENT_STATUSES.has(status)) { const error = new Error('Status lamaran tidak valid.'); error.statusCode = 400; throw error; }
      const existingRows = await supabaseRequest('recruitment_applications?select=id,full_name,email,status,decision_email_status,decision_email_key&id=eq.' + encodeURIComponent(applicationId) + '&limit=1', 'GET');
      const existing = Array.isArray(existingRows) ? existingRows[0] : null;
      if (!existing) { const error = new Error('Lamaran tidak ditemukan.'); error.statusCode = 404; throw error; }
      const adminNote = String(body.adminNote || '').trim().slice(0, 2000);
      const isFinalDecision = status === 'approved' || status === 'rejected';
      const statusChanged = existing.status !== status;
      const nextDecisionKey = isFinalDecision
        ? (statusChanged ? 'depo-recruitment-decision-' + applicationId + '-' + status + '-' + crypto.randomUUID() : (existing.decision_email_key || 'depo-recruitment-decision-' + applicationId + '-' + status))
        : null;
      await supabaseRequest('recruitment_applications?id=eq.' + encodeURIComponent(applicationId), 'PATCH', {
        status,
        admin_note: adminNote || null,
        decision_email_key: nextDecisionKey,
        decision_email_status: isFinalDecision ? (existing.decision_email_status === 'sent' && !statusChanged ? 'sent' : 'pending') : 'not_required',
        updated_at: new Date().toISOString()
      }, 'return=minimal');
      let emailResult = null;
      if (isFinalDecision) {
        const shouldSend = statusChanged || existing.decision_email_status !== 'sent';
        if (shouldSend) {
          emailResult = await sendRecruitmentEmail(req, Object.assign({}, existing, { status, admin_note: adminNote, _manualEmailKey: nextDecisionKey }), 'decision');
        }
      }
      await writeAuditLog(session, 'update_recruitment_status', 'recruitment_application', applicationId, { status });
      return json(res, 200, {
        saved: true,
        status,
        emailSent: emailResult ? emailResult.sent : null,
        emailError: emailResult && emailResult.error || null,
        message: emailResult && emailResult.sent ? 'Status diperbarui dan email keputusan terkirim.' : emailResult && !emailResult.sent ? 'Status diperbarui, tetapi email belum terkirim: ' + emailResult.error : 'Status lamaran berhasil diperbarui.'
      });
    }
    if (action === 'deleteRecruitmentApplication') {
      authorizeRecruitmentZero(session);
      const applicationId = String(body.applicationId || '');
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(applicationId)) {
        const error = new Error('ID lamaran tidak valid.'); error.statusCode = 400; throw error;
      }
      const existingRows = await supabaseRequest(
        'recruitment_applications?select=id,full_name,email,phone&id=eq.' + encodeURIComponent(applicationId) + '&limit=1',
        'GET'
      );
      const existing = Array.isArray(existingRows) ? existingRows[0] : null;
      if (!existing) { const error = new Error('Lamaran tidak ditemukan.'); error.statusCode = 404; throw error; }

      let deletedRows;
      try {
        deletedRows = await supabaseRequest(
          'recruitment_applications?id=eq.' + encodeURIComponent(applicationId),
          'DELETE', undefined, 'return=representation'
        );
      } catch (deleteError) {
        // Support schemas where email logs reference applications without ON DELETE CASCADE.
        if (!/23503|foreign key/i.test(String(deleteError && deleteError.message || ''))) throw deleteError;
        await supabaseRequest(
          'recruitment_email_logs?application_id=eq.' + encodeURIComponent(applicationId),
          'DELETE', undefined, 'return=minimal'
        );
        deletedRows = await supabaseRequest(
          'recruitment_applications?id=eq.' + encodeURIComponent(applicationId),
          'DELETE', undefined, 'return=representation'
        );
      }
      if (!Array.isArray(deletedRows) || !deletedRows.length) {
        const error = new Error('Lamaran tidak ditemukan atau sudah dihapus.'); error.statusCode = 404; throw error;
      }
      await writeAuditLog(session, 'delete_recruitment_application', 'recruitment_application', applicationId, {});
      return json(res, 200, {
        deleted: true,
        applicationId,
        message: 'Lamaran berhasil dihapus. Email dan nomor WhatsApp dapat digunakan kembali untuk mendaftar.'
      });
    }
    if (action === 'resendRecruitmentDecisionEmail') {
      authorizeRecruitmentZero(session);
      const applicationId = String(body.applicationId || '');
      const result = await sendRecruitmentEmailById(req, applicationId, 'decision');
      await writeAuditLog(session, 'resend_recruitment_decision_email', 'recruitment_application', applicationId, { sent: result.sent });
      return json(res, 200, { sent: result.sent, error: result.error, message: result.sent ? 'Email keputusan berhasil dikirim ulang.' : 'Email belum terkirim: ' + result.error });
    }
    if (action === 'migrate') {
      authorizeGlobal(session);
      const result = await migrateInitialData(body);
      return json(res, 200, result);
    }
    if (action === 'saveSchedules') {
      const stationId = String(body.stationId || '');
      authorizeStation(session, stationId);
      if (!Array.isArray(body.schedules)) {
        const error = new Error('Data jadwal harus dikirim sebagai array. Permintaan tanpa array tidak akan menghapus jadwal yang sudah ada.');
        error.statusCode = 400;
        throw error;
      }
      const stationMetadata = session.role === 'station' ? null : (body.station || null);
      await replaceSchedules(stationId, body.schedules, stationMetadata);
      await writeAuditLog(session, 'save_schedules', 'station', stationId, { count: body.schedules.length });
      const stationName = String(body.station && (body.station.name || body.station.short_name) || stationId);
      await queuePushSafely({
        title: "Jadwal " + stationName + " diperbarui",
        body: "Data jadwal GAPEKA stasiun " + stationName + " telah diperbarui.",
        category: "schedule",
        url: "/#" + stationId,
        tag: "schedule-" + stationId
      });
      return json(res, 200, { saved: true, stationId, count: body.schedules.length });
    }
    if (action === 'saveBanner') {
      const stationId = String(body.stationId || '');
      authorizeStation(session, stationId);
      if (session.role !== 'station' && body.station) await upsertStation(body.station);
      await saveBanner(stationId, body.banner);
      await writeAuditLog(session, 'save_banner', 'station', stationId, { active: Boolean(body.banner && body.banner.active) });
      if (body.banner && body.banner.active && String(body.banner.text || "").trim()) {
        await queuePushSafely({
          title: String(body.banner.title || "Info Stasiun") + " · " + stationId.toUpperCase(),
          body: String(body.banner.text || "").trim(),
          category: "announcements",
          url: "/#" + stationId,
          tag: "station-announcement-" + stationId
        });
      }
      return json(res, 200, { saved: true, stationId });
    }
    if (action === 'saveSetting') {
      authorizeGlobal(session);
      await saveSetting(String(body.key || ''), body.value);
      await writeAuditLog(session, 'save_setting', 'app_setting', String(body.key || ''), {});
      if (body.key === "on_going_update" && body.value && typeof body.value === "object") {
        const title = String(body.value.title || body.value.message || "Informasi layanan Depo Kereta").trim();
        const active = Boolean(body.value.active || body.value.publicCountdown && body.value.publicCountdown.active);
        if (active) await queuePushSafely({
          title: title.slice(0, 80),
          body: String(body.value.description || body.value.subtitle || "Informasi operasional website telah diperbarui.").slice(0, 220),
          category: "maintenance",
          url: "/#dashboard",
          tag: "service-announcement"
        });
      }
      return json(res, 200, { saved: true, key: body.key });
    }
    if (action === 'saveStation') {
      authorizeGlobal(session);
      await upsertStation(body.station);
      await writeAuditLog(session, 'save_station', 'station', body.station && body.station.id, { code: body.station && body.station.code });
      return json(res, 200, { saved: true });
    }
    if (action === 'createStation') {
      authorizeGlobal(session);
      const station = body.station;
      if (!station || !/^[a-z][a-z0-9]*$/.test(String(station.id || '')) || !/^[A-Z0-9]{2,5}$/.test(String(station.code || ''))) {
        throw new Error('ID atau kode stasiun tidak valid.');
      }
      const stationId = String(station.id);
      if (!Array.isArray(body.schedules)) {
        const error = new Error('Data jadwal stasiun baru harus dikirim sebagai array.');
        error.statusCode = 400;
        throw error;
      }
      const defaultPassword = defaultStationAdminPassword(station.code);
      const suppliedPassword = String(body.initialPassword || '').trim();
      const initialPassword = suppliedPassword || defaultPassword;
      if (!defaultPassword || (initialPassword !== defaultPassword && initialPassword.trim().length < 10) || initialPassword.length > 128) {
        const error = new Error('Password khusus admin stasiun harus 10–128 karakter. Kosongkan kolom untuk memakai password awal admin+kode stasiun.');
        error.statusCode = 400;
        throw error;
      }
      const passwordHash = await hashPassword(initialPassword, { expectedDefaultPassword: defaultPassword });
      await supabaseRequest('rpc/create_station_with_schedules', 'POST', {
        p_station: station,
        p_rows: body.schedules,
        p_banner: body.banner && typeof body.banner === 'object' ? body.banner : {},
        p_password_hash: passwordHash
      });
      await writeAuditLog(session, 'create_station', 'station', stationId, { code: station.code });
      await queuePushSafely({
        title: "Stasiun baru ditambahkan",
        body: String(station.name || station.code || stationId) + " kini tersedia di portal Depo Kereta.",
        category: "announcements",
        url: "/#dashboard",
        tag: "station-created-" + stationId
      });
      return json(res, 200, {
        saved: true,
        stationId,
        passwordConfigured: true,
        passwordMode: initialPassword === defaultPassword ? 'station_code_default' : 'custom'
      });
    }
    if (action === 'deleteStation') {
      authorizeGlobal(session);
      const stationId = String(body.stationId || '');
      if (!/^[a-z][a-z0-9]*$/.test(stationId)) throw new Error('ID stasiun tidak valid.');
      const protectedStations = new Set([
        'delanggu', 'klaten', 'lempuyangan', 'yogyakarta', 'maguwo', 'purwosari',
        'solobalapan', 'madiun', 'nganjuk', 'surabayagubeng', 'sidotopo', 'sidoarjo',
        'semarangtawang', 'cirebon', 'gambir', 'jatinegara'
      ]);
      if (protectedStations.has(stationId)) {
        const error = new Error('Stasiun inti bawaan tidak dapat dihapus.');
        error.statusCode = 403;
        throw error;
      }
      const station = await getStationRecord(stationId);
      if (!station) {
        const error = new Error('Stasiun tidak ditemukan di Supabase.');
        error.statusCode = 404;
        throw error;
      }
      // Foreign key ON DELETE CASCADE menghapus jadwal, banner, dan akun admin stasiun.
      await supabaseRequest('stations?id=eq.' + encodeURIComponent(stationId), 'DELETE', undefined, 'return=minimal');
      await writeAuditLog(session, 'delete_station', 'station', stationId, {});
      return json(res, 200, { deleted: true, stationId });
    }
    if (action === 'setStationPassword') {
      const stationId = String(body.stationId || '');
      if (!/^[a-z][a-z0-9]*$/.test(stationId)) throw new Error('ID stasiun tidak valid.');
      if (session.role === 'station') authorizeStation(session, stationId);
      else authorizeGlobal(session);
      const station = await getStationRecord(stationId);
      if (!station) { const error = new Error('Stasiun tidak ditemukan.'); error.statusCode = 404; throw error; }
      await saveStationAccountPassword(stationId, String(body.password || ''));
      await writeAuditLog(session, 'set_station_password', 'station_account', stationId, {});
      return json(res, 200, { saved: true, stationId });
    }
    return json(res, 400, { error: 'Aksi tidak dikenal.' });
  } catch (error) {
    const status = Number(error.statusCode) || (/belum diatur|SUPABASE_|ADMIN_|harus berupa|Format|tidak valid/i.test(error.message) ? 400 : 500);
    return json(res, status, { error: error.message || 'Terjadi kesalahan server.' });
  }
};
module.exports.__test = {
  supabaseRequest,
  replaceSchedules,
  ensureStationAdminAccounts,
  defaultStationAdminPassword,
  hashPassword,
  verifyPassword,
  submitSupportReport,
  listSupportReports,
  listAuditLogs,
  getNativeAppTheme,
  normalizeNativeAppTheme,
  writeAuditLog,
  enforceSupportReportLimit,
  validateRecruitmentApplication
};
