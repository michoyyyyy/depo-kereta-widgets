"use strict";

const fs = require("fs");
const path = require("path");

const webRoot = path.resolve(__dirname, "..");
const indexPath = path.join(webRoot, "index.html");
let html = fs.readFileSync(indexPath, "utf8");

const sources = {
  SUPABASE_API_SOURCE: "api/supabase.js",
  ANALYTICS_API_SOURCE: "api/analytics.js",
  LOCOTRACK_API_SOURCE: "api/locotrack.js",
  LOCOTRACK_DISCORD_API_SOURCE: "api/locotrack-discord.js",
  LOCOTRACK_LOGGER_API_SOURCE: "api/locotrack-logger.js",
  HEALTH_API_SOURCE: "api/health.js",
  DEPLOY_API_SOURCE: "api/deploy.js",
  DEPLOY_STATUS_API_SOURCE: "api/deploy-status.js",
  PUSH_API_SOURCE: "api/push.js",
  MONITORING_API_SOURCE: "api/monitoring.js",
  WIDGET_API_SOURCE: "api/widget.js",
  PUSH_SERVICE_SOURCE: "api/_lib/push-service.js",
  PUSH_CLIENT_SOURCE: "push-client.js",
  SERVICE_WORKER_SOURCE: "sw.js",
  NOTIFICATIONS_HTML_SOURCE: "notifications.html",
  STATUS_HTML_SOURCE: "status.html",
  MONITORING_HTML_SOURCE: "monitoring.html",
  PACKAGE_JSON_SOURCE: "package.json",
  PUSH_WORKER_API_SOURCE: "api/push-worker.js",
  VERCEL_CONFIG_SOURCE: "vercel.json"
};

function replaceDeclaration(source, name, replacement) {
  const marker = "const " + name + " = ";
  const markerIndex = source.indexOf(marker);
  if (markerIndex < 0) return null;
  const valueStart = markerIndex + marker.length;
  if (source[valueStart] !== "\"") throw new Error("Embedded declaration is not a JSON string: " + name);
  let cursor = valueStart + 1;
  let escaped = false;
  while (cursor < source.length) {
    const character = source[cursor];
    if (escaped) { escaped = false; cursor += 1; continue; }
    if (character === "\\") { escaped = true; cursor += 1; continue; }
    if (character === "\"") break;
    cursor += 1;
  }
  if (cursor >= source.length) throw new Error("Unterminated embedded source: " + name);
  const safeJson = JSON.stringify(replacement).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
  return source.slice(0, valueStart) + safeJson + source.slice(cursor + 1);
}

const insertionMarker = "      function buildUpdatedIndexHtmlContent";
for (const [name, relativePath] of Object.entries(sources)) {
  const content = fs.readFileSync(path.join(webRoot, relativePath), "utf8");
  const replaced = replaceDeclaration(html, name, content);
  if (replaced !== null) { html = replaced; continue; }
  const insertionIndex = html.indexOf(insertionMarker);
  if (insertionIndex < 0) throw new Error("Cannot locate embedded source section for " + name);
  const safeJson = JSON.stringify(content).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
  html = html.slice(0, insertionIndex) + "      const " + name + " = " + safeJson + ";\n\n" + html.slice(insertionIndex);
}

fs.writeFileSync(indexPath, html, "utf8");
console.log("Embedded deploy sources synchronized from website/ API, PWA and support pages");
