"use strict";

try { require("dotenv").config(); } catch (_) { /* dependencies are installed with npm install before running the bot */ }

function csvIds(value) {
  return String(value || "").split(",").map(function (item) { return item.trim(); }).filter(Boolean);
}

function asBoolean(value, fallback) {
  if (value == null || String(value).trim() === "") return fallback;
  return ["1", "true", "yes", "on"].includes(String(value).trim().toLowerCase());
}

const config = Object.freeze({
  discordToken: String(process.env.DISCORD_TOKEN || "").trim(),
  discordClientId: String(process.env.DISCORD_CLIENT_ID || "").trim(),
  discordGuildId: String(process.env.DISCORD_GUILD_ID || "").trim(),
  loggerChannelId: String(process.env.DISCORD_LOGGER_CHANNEL_ID || "").trim(),
  loggerWebhookUrl: String(process.env.LOCOTRACK_LOGGER_WEBHOOK_URL || "").trim(),
  adminActivityChannelId: String(process.env.DISCORD_ADMIN_ACTIVITY_CHANNEL_ID || "").trim(),
  reportChannelId: String(process.env.DISCORD_REPORT_CHANNEL_ID || "").trim(),
  reportHourWib: Math.max(0, Math.min(23, Number(process.env.DAILY_REPORT_HOUR_WIB) || 21)),
  reportMinuteWib: Math.max(0, Math.min(59, Number(process.env.DAILY_REPORT_MINUTE_WIB) || 0)),
  appUrl: String(process.env.APP_URL || "https://depo-kereta.vercel.app").replace(/\/$/, ""),
  supabaseUrl: String(process.env.SUPABASE_URL || "https://rrraavfpybmpelnhpcjv.supabase.co").replace(/\/$/, ""),
  supabasePublishableKey: String(process.env.SUPABASE_PUBLISHABLE_KEY || "").trim(),
  firebaseUrl: String(process.env.LOCO_FIREBASE_URL || "https://rodabaja-tracker-default-rtdb.asia-southeast1.firebasedatabase.app/servers.json").trim(),
  heartbeatStaleMs: Math.max(15000, Number(process.env.LOCO_HEARTBEAT_STALE_MS) || 60000),
  pollIntervalMs: Math.max(3000, Number(process.env.LOCO_POLL_INTERVAL_MS) || 5000),
  firebaseTimeoutMs: Math.max(5000, Math.min(60000, Number(process.env.LOCO_FETCH_TIMEOUT_MS) || 15000)),
  firebaseRetryCount: Math.max(0, Math.min(3, Number(process.env.LOCO_FETCH_RETRIES) || 2)),
  firebaseCacheMs: Math.max(0, Math.min(5000, Number(process.env.LOCO_FETCH_CACHE_MS) || 2000)),
  cacheMs: Math.max(1000, Number(process.env.DATA_CACHE_MS) || 15000),
  maxScheduleRows: Math.max(500, Math.min(20000, Number(process.env.MAX_SCHEDULE_ROWS) || 10000)),
  adminRoleIds: csvIds(process.env.DISCORD_ADMIN_ROLE_IDS),
  adminUserIds: csvIds(process.env.DISCORD_ADMIN_USER_IDS),
  adminZeroPassword: String(process.env.BOT_ADMIN_ZERO_PASSWORD || "").trim(),
  kajjEveryoneMention: asBoolean(process.env.KAJJ_EVERYONE_MENTION, false),
  kajjMentionCooldownMs: Math.max(0, Number(process.env.KAJJ_EVERYONE_COOLDOWN_MS) || 900000),
  autoDeployCommands: asBoolean(process.env.AUTO_DEPLOY_COMMANDS, true),
  stateFile: String(process.env.LOCO_STATE_FILE || "./data/locotrack-state.json"),
  stateMaxAgeMs: Math.max(60000, Number(process.env.LOCO_STATE_MAX_AGE_MS) || 300000),
  eventConfirmPolls: Math.max(1, Math.min(5, Number(process.env.LOCO_EVENT_CONFIRM_POLLS) || 2)),
  outboxFile: String(process.env.LOCO_EVENT_OUTBOX_FILE || "./data/locotrack-outbox.json"),
  outboxMaxDeliveries: Math.max(100, Math.min(10000, Number(process.env.LOCO_OUTBOX_MAX_DELIVERIES) || 2000)),
  outboxMaxAttempts: Math.max(1, Math.min(20, Number(process.env.LOCO_OUTBOX_MAX_ATTEMPTS) || 8)),
  outboxRetryBaseMs: Math.max(5000, Number(process.env.LOCO_OUTBOX_RETRY_BASE_MS) || 15000),
  outboxMaxRetryMs: Math.max(60000, Number(process.env.LOCO_OUTBOX_MAX_RETRY_MS) || 900000),
  subscriberDmCooldownMs: Math.max(0, Number(process.env.SUBSCRIBER_DM_COOLDOWN_MS) || 60000),
  archiveFile: String(process.env.LOCO_EVENT_ARCHIVE_FILE || "./data/locotrack-events.json"),
  archiveMaxEvents: Math.max(500, Math.min(50000, Number(process.env.LOCO_EVENT_ARCHIVE_MAX) || 5000)),
  communityFile: String(process.env.LOCO_COMMUNITY_FILE || "./data/community.json"),
  dailyReportStateFile: String(process.env.DAILY_REPORT_STATE_FILE || "./data/daily-report-state.json"),
  gapekaTargetUtc: Date.UTC(2026, 10, 30, 17, 0, 0)
});

function validateRuntimeConfig() {
  const missing = [];
  if (!config.discordToken) missing.push("DISCORD_TOKEN");
  if (!config.discordClientId) missing.push("DISCORD_CLIENT_ID");
  if (!config.supabasePublishableKey) missing.push("SUPABASE_PUBLISHABLE_KEY");
  if (missing.length) throw new Error("Environment Variable belum diisi: " + missing.join(", "));
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(config.supabaseUrl)) throw new Error("SUPABASE_URL tidak valid.");
  if (!/^https:\/\//i.test(config.firebaseUrl)) throw new Error("LOCO_FIREBASE_URL harus memakai HTTPS.");
  if (config.loggerWebhookUrl) {
    let parsed;
    try { parsed = new URL(config.loggerWebhookUrl); } catch (_) { parsed = null; }
    if (!parsed || parsed.protocol !== "https:" || !["discord.com", "discordapp.com"].includes(parsed.hostname) || !/^\/api\/webhooks\/\d+\/[^/]+/.test(parsed.pathname)) {
      throw new Error("LOCOTRACK_LOGGER_WEBHOOK_URL tidak valid.");
    }
  }
  if (!config.loggerWebhookUrl && !config.loggerChannelId) {
    throw new Error("Isi salah satu DISCORD_LOGGER_CHANNEL_ID atau LOCOTRACK_LOGGER_WEBHOOK_URL.");
  }
}

function isAdmin(interaction) {
  if (config.adminUserIds.includes(interaction.user.id)) return true;
  const member = interaction.member;
  const roles = member && member.roles;
  const roleCache = roles && roles.cache;
  if (roleCache && typeof roleCache.has === "function") {
    return config.adminRoleIds.some(function (id) { return roleCache.has(id); });
  }
  if (Array.isArray(roles)) return config.adminRoleIds.some(function (id) { return roles.includes(id); });
  return false;
}

module.exports = { config: config, validateRuntimeConfig: validateRuntimeConfig, isAdmin: isAdmin };
