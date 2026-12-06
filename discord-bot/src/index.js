"use strict";

const { Client, GatewayIntentBits, Events, MessageFlags } = require("discord.js");
const { config, validateRuntimeConfig } = require("./config");
const { handleInteraction } = require("./handlers");
const { startLocotrackMonitor, stopLocotrackMonitor } = require("./services/locotrack-monitor");
const { applyLocotrackPresence } = require("./services/presence");
const { registerCommands } = require("./services/command-registration");
const reports = require("./services/reports");

validateRuntimeConfig();

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

client.once(Events.ClientReady, async function (readyClient) {
  console.log("Discord bot siap sebagai " + readyClient.user.tag + ".");

  try {
    applyLocotrackPresence(readyClient.user);
    console.log("Rich Presence aktif: Watching Locotrack.");
  } catch (error) {
    console.error("Gagal mengatur Rich Presence:", error.message || error);
  }

  if (config.autoDeployCommands) {
    try {
      const result = await registerCommands();
      console.log("Berhasil mendaftarkan " + result.count + " slash command (" + result.scope + ").");
      if (result.scope === "global") {
        console.warn("DISCORD_GUILD_ID kosong; command didaftarkan secara global dan dapat memerlukan waktu propagasi.");
      }
    } catch (error) {
      console.error("Pendaftaran slash command otomatis gagal:", error.message || error);
    }
  }

  try {
    await startLocotrackMonitor(readyClient);
    reports.startDailyReports(readyClient);
  } catch (error) {
    console.error("Monitor Locotrack gagal dimulai:", error.message || error);
  }
});

client.on(Events.InteractionCreate, function (interaction) {
  handleInteraction(interaction, client).catch(async function (error) {
    if (error && (error.code === 10062 || error.code === 40060)) {
      console.warn("Interaction tidak dapat dibalas lagi: sudah kedaluwarsa atau sudah di-ack.");
      return;
    }
    console.error("Interaction error:", error);
    const age = Date.now() - Number(interaction.createdTimestamp || Date.now());
    if (!interaction.deferred && !interaction.replied && age > 2500) return;
    const message = { content: "Terjadi kesalahan saat memproses perintah: " + String(error.message || "unknown").slice(0, 800), flags: MessageFlags.Ephemeral };
    try {
      if (interaction.deferred || interaction.replied) await interaction.followUp(message);
      else await interaction.reply(message);
    } catch (responseError) {
      if (!responseError || (responseError.code !== 10062 && responseError.code !== 40060)) console.error("Gagal mengirim interaction error:", responseError && responseError.message);
    }
  });
});

client.on(Events.Error, function (error) {
  console.error("Discord client error:", error);
});

async function shutdown(signal) {
  console.log("Menerima " + signal + ", menghentikan bot...");
  stopLocotrackMonitor();
  reports.stopDailyReports();
  try { await client.destroy(); } catch (_) {}
  process.exit(0);
}

process.once("SIGINT", function () { shutdown("SIGINT"); });
process.once("SIGTERM", function () { shutdown("SIGTERM"); });

client.login(config.discordToken).catch(function (error) {
  console.error("Login Discord gagal:", error);
  process.exit(1);
});
