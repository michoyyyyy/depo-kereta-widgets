"use strict";

const { REST, Routes } = require("discord.js");
const { commands } = require("../commands");
const { config } = require("../config");

async function registerCommands() {
  if (!config.discordClientId || !config.discordToken) {
    throw new Error("DISCORD_TOKEN dan DISCORD_CLIENT_ID wajib diisi untuk mendaftarkan slash command.");
  }

  const rest = new REST({ version: "10" }).setToken(config.discordToken);
  const isGuildDeployment = Boolean(config.discordGuildId);
  const route = isGuildDeployment
    ? Routes.applicationGuildCommands(config.discordClientId, config.discordGuildId)
    : Routes.applicationCommands(config.discordClientId);

  const registered = await rest.put(route, { body: commands });
  return {
    count: Array.isArray(registered) ? registered.length : commands.length,
    scope: isGuildDeployment ? "guild" : "global"
  };
}

module.exports = { registerCommands: registerCommands };
