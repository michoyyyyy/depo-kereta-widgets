"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const { config } = require("../config");

const FILE = path.resolve(config.communityFile);
let operationQueue = Promise.resolve();
let tempSequence = 0;

function serialize(task) {
  const result = operationQueue.then(task, task);
  operationQueue = result.catch(function () {});
  return result;
}

async function load() {
  try {
    const value = JSON.parse(await fs.readFile(FILE, "utf8"));
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch (error) {
    if (error && error.code === "ENOENT") return {};
    throw new Error("File Community tidak dapat dibaca; file asli dipertahankan. " + String(error && error.message || error));
  }
}

async function save(data) {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  tempSequence += 1;
  const temporary = FILE + "." + process.pid + "." + tempSequence + ".tmp";
  await fs.writeFile(temporary, JSON.stringify(data, null, 2), { encoding: "utf8", mode: 0o600 });
  await fs.rename(temporary, FILE);
}

async function setSubscription(userId, category, enabled) {
  const allowed = ["kajjalert", "all", "errors", "all-clear"];
  if (!allowed.includes(category)) throw new Error("Kategori langganan tidak dikenal.");
  return serialize(async function () {
    const data = await load();
    data.subscriptions = data.subscriptions || {};
    const current = Array.isArray(data.subscriptions[userId]) ? data.subscriptions[userId] : [];
    const selected = new Set(current);
    if (category === "all-clear") selected.clear();
    else if (enabled) selected.add(category);
    else selected.delete(category);
    data.subscriptions[userId] = Array.from(selected);
    await save(data);
    return data.subscriptions[userId];
  });
}

async function subscriptions() {
  const data = await load();
  return data.subscriptions && typeof data.subscriptions === "object" ? data.subscriptions : {};
}

async function profile(userId) {
  const data = await load();
  data.profiles = data.profiles || {};
  return data.profiles[userId] || { contributions: [], joined_at: null };
}

async function addContribution(userId, detail) {
  return serialize(async function () {
    const data = await load();
    data.profiles = data.profiles || {};
    const profileData = data.profiles[userId] || { contributions: [], joined_at: new Date().toISOString() };
    profileData.contributions = Array.isArray(profileData.contributions) ? profileData.contributions : [];
    profileData.contributions.push({ detail: String(detail).slice(0, 300), at: new Date().toISOString() });
    profileData.contributions = profileData.contributions.slice(-100);
    data.profiles[userId] = profileData;
    await save(data);
    return profileData;
  });
}

module.exports = { setSubscription: setSubscription, subscriptions: subscriptions, profile: profile, addContribution: addContribution };
