"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");

test("Android widget exposes responsive Home Screen and Keyguard layouts", () => {
  const provider = read("widget-apps/android/app/src/main/res/xml/train_widget_info.xml");
  assert.match(provider, /android:configure="id\.depokereta\.widget\.WidgetConfigActivity"/);
  assert.match(provider, /android:targetCellWidth="2"/);
  assert.match(provider, /android:targetCellHeight="2"/);
  assert.match(provider, /android:resizeMode="horizontal\|vertical"/);
  assert.match(provider, /home_screen\|keyguard/);
});

test("Android widget configuration gives event radio buttons stable IDs", () => {
  const config = read("widget-apps/android/app/src/main/java/id/depokereta/widget/WidgetConfigActivity.java");
  assert.match(config, /button\.setId\(View\.generateViewId\(\)\)/);
  assert.match(config, /findViewById\(checked\)/);
});

test("iOS widget supports Home Screen and Lock Screen families", () => {
  const source = read("widget-apps/ios/WidgetExtension/DepoKeretaWidget.swift");
  assert.match(source, /case \.systemSmall/);
  assert.match(source, /case \.systemLarge/);
  assert.match(source, /case \.accessoryRectangular/);
  assert.match(source, /case \.accessoryCircular/);
  assert.match(source, /case \.accessoryInline/);
  assert.match(source, /\.systemSmall, \.systemMedium, \.systemLarge/);
});

test("native widgets use the public widget endpoint without embedding backend credentials", () => {
  const android = read("widget-apps/android/app/build.gradle.kts");
  const ios = read("widget-apps/ios/Shared/WidgetSharedStore.swift");
  const api = read("website/api/widget.js");
  assert.match(android, /https:\/\/depo-kereta\.vercel\.app\/api\/widget/);
  assert.match(ios, /https:\/\/depo-kereta\.vercel\.app\/api\/widget/);
  assert.match(api, /SUPABASE_SECRET_KEY/);
  assert.doesNotMatch(android + ios, /SUPABASE_SECRET_KEY|VAPID_PRIVATE_KEY|CRON_SECRET/);
});

test("Android APK is a native-first app with four tabs and a bundled widget", () => {
  const main = read("widget-apps/android/app/src/main/java/id/depokereta/widget/MainActivity.java");
  const adminApi = read("widget-apps/android/app/src/main/java/id/depokereta/widget/NativeAdminApi.java");
  const manifest = read("widget-apps/android/app/src/main/AndroidManifest.xml");
  assert.doesNotMatch(main, /WebView|https:\/\/depo-kereta\.vercel\.app\//);
  for (const label of ["Dashboard", "Stasiun", "Admin", "Direktur"]) assert.match(main, new RegExp(label));
  assert.match(main, /NativeAdminApi\.login/);
  assert.match(main, /requestExactAlarmAccess/);
  assert.match(manifest, /\.TrainWidgetProvider/);
  assert.match(manifest, /\.WidgetBoundaryReceiver/);
  assert.doesNotMatch(manifest, /WidgetControlActivity/);
  assert.match(adminApi, /Authorization/);
});

test("iOS IPA is a native-first app with four tabs, real Liquid Glass and bundled WidgetKit", () => {
  const app = read("widget-apps/ios/App/DepoKeretaWidgetApp.swift");
  const native = read("widget-apps/ios/App/NativeAppViews.swift");
  const management = read("widget-apps/ios/App/NativeManagementAPI.swift");
  const project = read("widget-apps/ios/project.yml");
  assert.match(app, /NativeRootView/);
  assert.doesNotMatch(app + native, /WKWebView|DepoPortalView|OfflineManagerView/);
  for (const label of ["Dashboard", "Stasiun", "Admin", "Direktur"]) assert.match(native, new RegExp(label));
  assert.match(native, /GlassEffectContainer/);
  assert.match(native, /\.glassEffect\(/);
  assert.match(native, /#available\(iOS 26\.0, \*\)/);
  assert.match(native, /\.ultraThinMaterial/);
  assert.match(management, /Authorization/);
  assert.match(project, /DepoKeretaWidgetExtension/);
});

test("iOS timeline starts from the latest snapshot already due", () => {
  const ios = read("widget-apps/ios/WidgetExtension/DepoKeretaWidget.swift");
  assert.match(ios, /let dueSnapshot = \(payload\.timeline \?\? \[\]\)/);
  assert.match(ios, /date <= now\.addingTimeInterval\(0\.25\)/);
  assert.match(ios, /\.max \{ \$0\.1 < \$1\.1 \}\?\.0/);
  assert.match(ios, /snapshot: dueSnapshot, entryDate: now/);
});

test("countdown expiry advances from a precomputed local timeline on both platforms", () => {
  const android = read("widget-apps/android/app/src/main/java/id/depokereta/widget/WidgetRefreshWorker.java");
  const androidBoundary = read("widget-apps/android/app/src/main/java/id/depokereta/widget/WidgetBoundaryReceiver.java");
  const androidManifest = read("widget-apps/android/app/src/main/AndroidManifest.xml");
  const ios = read("widget-apps/ios/WidgetExtension/DepoKeretaWidget.swift");
  const api = read("website/api/widget.js");
  assert.match(android, /WidgetBoundaryReceiver\.scheduleNext/);
  assert.match(androidBoundary, /AlarmManager\.RTC_WAKEUP/);
  assert.match(androidBoundary, /setExactAndAllowWhileIdle/);
  assert.match(androidBoundary, /renderDueStates/);
  assert.match(androidManifest, /SCHEDULE_EXACT_ALARM/);
  assert.match(androidManifest, /MY_PACKAGE_REPLACED/);
  assert.match(ios, /payload\.timeline/);
  assert.match(ios, /snapshot: snapshot/);
  assert.match(ios, /A nil train\/event in a snapshot is an intentional/);
  assert.match(api, /available: false, train: null, event: null/);
  assert.match(api, /buildTimeline/);
  assert.match(api, /WIDGET_TRANSITION_GRACE_MS/);
});
