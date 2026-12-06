"use strict";

const { ActivityType } = require("discord.js");

function applyLocotrackPresence(user) {
  if (!user || typeof user.setPresence !== "function") {
    throw new TypeError("Discord user belum siap untuk mengatur Rich Presence.");
  }

  user.setPresence({
    status: "online",
    activities: [{
      name: "Locotrack",
      type: ActivityType.Watching
    }]
  });
}

module.exports = { applyLocotrackPresence: applyLocotrackPresence };
