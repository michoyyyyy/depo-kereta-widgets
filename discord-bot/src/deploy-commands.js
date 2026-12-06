"use strict";

require("dotenv").config();
const { registerCommands } = require("./services/command-registration");

registerCommands().then(function (result) {
  console.log("Berhasil mendaftarkan " + result.count + " slash command." + (result.scope === "guild" ? " Mode guild." : " Mode global."));
}).catch(function (error) {
  console.error("Gagal deploy slash command:", error);
  process.exitCode = 1;
});
