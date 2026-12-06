"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const archive = require("./archive");
const { config } = require("../config");

const STATE_FILE = path.resolve(config.dailyReportStateFile);
let timer = null;
let client = null;
let lastDay = "";
let sending = false;
let stateLoaded = false;
let stateLoadPromise = null;
let tempSequence = 0;

function dayWib(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date || new Date());
  const values = Object.fromEntries(parts.map(function (part) { return [part.type, part.value]; }));
  return values.year + "-" + values.month + "-" + values.day;
}

function wibDayStartUtc(day) {
  const pieces = String(day).split("-").map(Number);
  return Date.UTC(pieces[0], pieces[1] - 1, pieces[2]) - 7 * 60 * 60 * 1000;
}

async function loadState() {
  if (stateLoaded) return;
  if (stateLoadPromise) return stateLoadPromise;
  stateLoadPromise = (async function () {
    try {
      const parsed = JSON.parse(await fs.readFile(STATE_FILE, "utf8"));
      lastDay = String(parsed && parsed.last_day || "");
    } catch (error) {
      if (!error || error.code !== "ENOENT") throw new Error("Daily report state tidak dapat dibaca; file asli dipertahankan. " + String(error && error.message || error));
    }
    stateLoaded = true;
  })();
  try {
    await stateLoadPromise;
  } catch (error) {
    stateLoadPromise = null;
    throw error;
  }
}

async function saveState(day, messageId) {
  await fs.mkdir(path.dirname(STATE_FILE), { recursive: true });
  tempSequence += 1;
  const temporary = STATE_FILE + "." + process.pid + "." + tempSequence + ".tmp";
  await fs.writeFile(temporary, JSON.stringify({ last_day: day, last_message_id: messageId || null, saved_at: new Date().toISOString() }, null, 2), { encoding: "utf8", mode: 0o600 });
  await fs.rename(temporary, STATE_FILE);
  lastDay = day;
}

async function sendDaily() {
  if (!client || !config.reportChannelId || sending) return false;
  await loadState();
  if (sending) return false;
  const now = new Date();
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jakarta", hour: "2-digit", hourCycle: "h23" }).format(now));
  const minute = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jakarta", minute: "2-digit" }).format(now));
  const day = dayWib(now);
  if (hour * 60 + minute < config.reportHourWib * 60 + config.reportMinuteWib || day === lastDay) return false;
  sending = true;
  try {
    const start = wibDayStartUtc(day);
    const report = await archive.reportBetween(start, now);
    const lines = Object.entries(report.counts).map(function (entry) { return "• " + entry[0] + ": **" + entry[1] + "**"; }).join("\n") || "Tidak ada event penting pada hari ini.";
    const channel = await client.channels.fetch(config.reportChannelId);
    if (!channel || !channel.isTextBased() || typeof channel.send !== "function") throw new Error("Channel Daily Report tidak ditemukan atau tidak mendukung pesan.");
    const message = await channel.send({
      embeds: [{
        title: "📊 DEPO KERETA · DAILY LOCOTRACK REPORT",
        description: "Tanggal: " + day + " WIB\nEvent terarsip: **" + report.count + "**\n\n" + lines,
        color: 0x3d72df,
        timestamp: now.toISOString(),
        footer: { text: "Berdasarkan seluruh event yang tercatat pada tanggal WIB ini; bukan data sebelum bot aktif." }
      }],
      allowedMentions: { parse: [] }
    });
    await saveState(day, message && message.id);
    return true;
  } finally {
    sending = false;
  }
}

function startDailyReports(discordClient) {
  client = discordClient;
  if (timer) clearInterval(timer);
  stateLoaded = false;
  stateLoadPromise = null;
  loadState().catch(function (error) { console.error("Gagal memuat daily report state:", error.message); });
  timer = setInterval(function () {
    sendDaily().catch(function (error) { console.error("Daily report:", error.message); });
  }, 60000);
}

function stopDailyReports() {
  if (timer) clearInterval(timer);
  timer = null;
  client = null;
}

module.exports = { startDailyReports: startDailyReports, stopDailyReports: stopDailyReports, sendDaily: sendDaily, dayWib: dayWib, wibDayStartUtc: wibDayStartUtc };
