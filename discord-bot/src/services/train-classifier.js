"use strict";

function lower(value) {
  return String(value == null ? "" : value).toLocaleLowerCase("id-ID").trim();
}

function parseRgb(value) {
  const raw = lower(value).replace(/^0x/, "#").trim();
  if (!raw) return null;

  const named = {
    red: [255, 0, 0],
    blue: [0, 122, 255],
    yellow: [255, 210, 0],
    gold: [255, 190, 0],
    crimson: [220, 20, 60],
    cyan: [0, 190, 220],
    skyblue: [70, 155, 245]
  };
  if (named[raw.replace(/[\s_-]/g, "")]) return named[raw.replace(/[\s_-]/g, "")];

  let match = raw.match(/^#([0-9a-f]{3})$/i);
  if (match) return match[1].split("").map(function (part) { return parseInt(part + part, 16); });
  match = raw.match(/^#?([0-9a-f]{6})$/i);
  if (match) {
    return [0, 2, 4].map(function (offset) { return parseInt(match[1].slice(offset, offset + 2), 16); });
  }
  match = raw.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i);
  if (match) {
    const rgb = match.slice(1, 4).map(Number);
    return rgb.every(function (part) { return part >= 0 && part <= 255; }) ? rgb : null;
  }
  return null;
}

function colorCategory(value) {
  const rgb = parseRgb(value);
  if (!rgb) return null;
  const r = rgb[0] / 255;
  const g = rgb[1] / 255;
  const b = rgb[2] / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  if (delta < 0.12 || max < 0.25) return null;

  let hue = 0;
  if (max === r) hue = 60 * (((g - b) / delta) % 6);
  else if (max === g) hue = 60 * ((b - r) / delta + 2);
  else hue = 60 * ((r - g) / delta + 4);
  if (hue < 0) hue += 360;

  // The game UI uses the train accent color as its category marker:
  // red = KRL, blue = Intercity/KAJJ, yellow = Loco/Other.
  if (hue <= 20 || hue >= 345) return "KRL";
  if (hue >= 185 && hue <= 255) return "INTERCITY";
  if (hue >= 35 && hue <= 72) return "LOCO_OTHER";
  return null;
}

function classifyTrain(train) {
  const row = train && typeof train === "object" ? train : {};
  const color = row.raw_color || row.color || row.c || "";
  const byColor = colorCategory(color);
  if (byColor === "KRL") return { key: "KRL", label: "KRL", emoji: "🚈", isKajj: false, source: "color" };
  if (byColor === "INTERCITY") return { key: "INTERCITY", label: "Intercity · KAJJ", emoji: "🚆", isKajj: true, source: "color" };
  if (byColor === "LOCO_OTHER") return { key: "LOCO_OTHER", label: "Loco / Other", emoji: "🚂", isKajj: false, source: "color" };

  // Fallback only to explicit source metadata. Never classify by train name,
  // driver name, route, station, or a hard-coded list of service names.
  const rawType = [row.raw_type, row.category, row.kategori, row.type, row.train_type, row.service_type, row.kind]
    .filter(Boolean).join(" ").toLocaleLowerCase("id-ID");
  if (/\b(krl|commuter\s*line|commuterline|kci)\b/.test(rawType)) {
    return { key: "KRL", label: "KRL", emoji: "🚈", isKajj: false, source: "metadata" };
  }
  if (/\b(kajj|intercity|ka\s*jarak\s*jauh|jarak\s*jauh|antar\s*kota|antarkota)\b/.test(rawType)) {
    return { key: "INTERCITY", label: "Intercity · KAJJ", emoji: "🚆", isKajj: true, source: "metadata" };
  }
  return { key: "LOCO_OTHER", label: "Loco / Other", emoji: "🚂", isKajj: false, source: "fallback" };
}

function isAutoDriver(value) {
  const driver = lower(value);
  if (!driver) return true;
  return /^(auto(?:matic)?(?:\b|[ _-])|autopilot\b|ai\b|bot\b|system\b|npc\b|kosong\b|none\b|null\b|unknown\b|tidak diketahui\b|tanpa driver\b|no driver\b|-+$)/i.test(driver);
}

function groupTrains(trains) {
  const groups = {
    KRL: { key: "KRL", label: "KRL", emoji: "🚈", trains: [] },
    INTERCITY: { key: "INTERCITY", label: "Intercity", emoji: "🚆", trains: [] },
    LOCO_OTHER: { key: "LOCO_OTHER", label: "Loco / Other", emoji: "🚂", trains: [] }
  };
  for (const train of trains || []) {
    const category = classifyTrain(train);
    groups[category.key].trains.push(Object.assign({}, train, {
      category: category.label,
      category_key: category.key,
      is_kajj: category.isKajj,
      category_source: category.source
    }));
  }
  return Object.values(groups);
}

module.exports = {
  classifyTrain: classifyTrain,
  colorCategory: colorCategory,
  groupTrains: groupTrains,
  isAutoDriver: isAutoDriver
};
