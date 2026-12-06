"use strict";

const { config } = require("../config");

async function postApi(payload, token) {
  const headers = { "Content-Type": "application/json", Accept: "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  const response = await fetch(config.appUrl + "/api/supabase", {
    method: "POST",
    headers: headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000)
  });
  const result = await response.json().catch(function () { return {}; });
  if (!response.ok) throw new Error(result.error || "Website API menolak permintaan (HTTP " + response.status + ").");
  return result;
}

async function loginDirector() {
  if (!config.adminZeroPassword) throw new Error("BOT_ADMIN_ZERO_PASSWORD belum diisi pada environment bot.");
  const result = await postApi({ action: "login", role: "zero", stationId: null, password: config.adminZeroPassword });
  if (!result.token) throw new Error("Backend tidak memberikan token sesi Direktur.");
  return result.token;
}

async function directorRequest(payload) {
  const token = await loginDirector();
  return postApi(payload, token);
}

function parseScheduleMinutes(value) {
  const match = String(value || "").trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = Number(match[3] || 0);
  if (hour > 23 || minute > 59 || second > 59) return null;
  return hour * 60 + minute + second / 60;
}

async function addSchedule(station, fields, existingRows) {
  const rows = (existingRows || []).map(function (row) { return Object.assign({}, row); });
  const newRow = {
    no: String(fields.no || "").trim(),
    relasi: String(fields.relasi || "").trim(),
    nama: String(fields.nama || "").trim(),
    datang: String(fields.datang || "Ls").trim(),
    berangkat: String(fields.berangkat || "-").trim(),
    status: String(fields.status || "REGULER").trim().toUpperCase(),
    active: true
  };
  if (!newRow.no || !newRow.nama || !newRow.relasi) throw new Error("Nomor, nama kereta, dan relasi wajib diisi.");
  const allowedStatuses = ["REGULER", "FAKULTATIF", "KLB", "DINAS LOK", "DINAS RANGK", "DINAS LL"];
  if (!allowedStatuses.includes(newRow.status)) throw new Error("Status harus REGULER, FAKULTATIF, KLB, DINAS LOK, DINAS RANGK, atau DINAS LL.");
  [newRow.datang, newRow.berangkat].forEach(function (time) {
    if (time !== "Ls" && time !== "-" && parseScheduleMinutes(time) == null) throw new Error("Format jam harus HH:MM, HH:MM:SS, Ls, atau -.");
  });
  const duplicate = rows.some(function (row) {
    return String(row.no || row.nomor || "").trim().toLowerCase() === newRow.no.toLowerCase() &&
      String(row.nama || "").trim().toLowerCase() === newRow.nama.toLowerCase();
  });
  if (duplicate) throw new Error("Nomor dan nama kereta tersebut sudah ada di stasiun ini.");
  rows.push(newRow);
  rows.sort(function (a, b) {
    const aMin = parseScheduleMinutes(a.datang) ?? parseScheduleMinutes(a.berangkat) ?? 0;
    const bMin = parseScheduleMinutes(b.datang) ?? parseScheduleMinutes(b.berangkat) ?? 0;
    return aMin - bMin || String(a.no || "").localeCompare(String(b.no || ""), "id");
  });
  const records = rows.map(function (row, index) {
    return {
      sort_order: index,
      sort_minutes: parseScheduleMinutes(row.datang) ?? parseScheduleMinutes(row.berangkat) ?? 0,
      is_active: row.active !== false,
      schedule_data: row
    };
  });
  return directorRequest({ action: "saveSchedules", stationId: station.id, schedules: records, station: null });
}

async function listApplications(status, limit) {
  return directorRequest({ action: "listRecruitmentApplications", status: status || "ALL", limit: limit || 20, offset: 0 });
}

async function updateApplication(applicationId, status, adminNote) {
  return directorRequest({ action: "updateRecruitmentApplicationStatus", applicationId: applicationId, status: status, adminNote: adminNote || "Diperbarui melalui Discord Bot." });
}

async function deleteApplication(applicationId) {
  return directorRequest({ action: "deleteRecruitmentApplication", applicationId: applicationId });
}

module.exports = {
  directorRequest: directorRequest,
  addSchedule: addSchedule,
  listApplications: listApplications,
  updateApplication: updateApplication,
  deleteApplication: deleteApplication
};
