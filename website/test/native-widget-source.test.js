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
  const management = read("widget-apps/android/app/src/main/java/id/depokereta/widget/NativeManagementScreen.java");
  const recruitment = read("widget-apps/android/app/src/main/java/id/depokereta/widget/NativeRecruitmentScreen.java");
  const manifest = read("widget-apps/android/app/src/main/AndroidManifest.xml");
  assert.doesNotMatch(main, /WebView|https:\/\/depo-kereta\.vercel\.app\//);
  for (const label of ["Dashboard", "Stasiun", "Admin", "Direktur"]) assert.match(main, new RegExp(label));
  assert.match(main, /NativeAdminApi\.login/);
  assert.match(main, /new NativeManagementScreen/);
  assert.match(main, /requestExactAlarmAccess/);
  assert.match(main, /eightbitlab\.com\.blurview\.BlurView/);
  assert.match(main, /setupWith\(appBlurTarget/);
  assert.match(main, /setBlurRadius\(30f\)/);
  assert.match(main, /setBlurRadius\(36f\)/);
  assert.match(main, /navLens = new BlurView\(this\)/);
  assert.match(main, /showBackgroundSettings\(\)/);
  for (const action of ["getStationAdminData", "saveSchedules", "saveBanner", "setStationPassword", "getRecruitmentAdminData", "saveRecruitmentSettings", "updateRecruitmentApplicationStatus", "createStation", "saveStation", "deleteStation", "last_updated_map"]) assert.match(management, new RegExp(action));
  for (const action of ["getRecruitmentPublicState", "submitRecruitmentApplication", "getRecruitmentApplicationStatus"]) assert.match(recruitment, new RegExp(action));
  assert.match(recruitment, /recruitmentOpen = enabled && open/);
  assert.match(recruitment, /submitButton\.setEnabled\(recruitmentOpen\)/);
  assert.match(recruitment, /countdownTicker/);
  assert.match(management, /recruitmentFilter/);
  assert.match(management, /showEditStationDialog/);
  assert.doesNotMatch(main + management, /Payload JSON|Jalankan operasi/);
  assert.match(manifest, /\.TrainWidgetProvider/);
  assert.match(manifest, /\.WidgetBoundaryReceiver/);
  const androidGradle = read("widget-apps/android/app/build.gradle.kts");
  const androidSettings = read("widget-apps/android/settings.gradle.kts");
  assert.match(androidGradle, /com\.github\.Dimezis:BlurView:version-3\.2\.0/);
  assert.match(androidSettings, /https:\/\/jitpack\.io/);
  const androidRootGradle = read("widget-apps/android/build.gradle.kts");
  const workflow = read(".github/workflows/build-one-app.yml");
  assert.match(androidRootGradle, /id\(\"com\.android\.application\"\) version \"8\.9\.1\"/);
  assert.match(androidGradle, /compileSdk = 36/);
  assert.match(workflow, /gradle-version: \"8\.11\.1/);
  assert.match(workflow, /platforms;android-36/);
  assert.doesNotMatch(manifest, /WidgetControlActivity/);
  assert.match(adminApi, /Authorization/);
});

test("iOS IPA is a native-first app with four tabs, real Liquid Glass and bundled WidgetKit", () => {
  const app = read("widget-apps/ios/App/DepoKeretaWidgetApp.swift");
  const native = read("widget-apps/ios/App/NativeAppViews.swift");
  const management = read("widget-apps/ios/App/NativeManagementAPI.swift");
  const managementViews = read("widget-apps/ios/App/NativeManagementViews.swift");
  const project = read("widget-apps/ios/project.yml");
  assert.match(app, /NativeRootView/);
  assert.doesNotMatch(app + native, /WKWebView|DepoPortalView|OfflineManagerView/);
  for (const label of ["Dashboard", "Stasiun", "Admin", "Direktur"]) assert.match(native, new RegExp(label));
  assert.match(native, /GlassEffectContainer/);
  assert.match(native, /\.glassEffect\(/);
  assert.match(native, /#available\(iOS 26\.0, \*\)/);
  assert.match(native, /\.ultraThinMaterial/);
  assert.match(management, /Authorization/);
  assert.match(managementViews, /schedulesSection/);
  assert.match(managementViews, /recruitmentSection/);
  assert.match(managementViews, /NativeRecruitmentApplicantView/);
  assert.match(managementViews, /NativeStationEditSheet/);
  assert.match(managementViews, /saveStation\(stationID:/);
  assert.match(managementViews, /getDirectorAdminData/);
  assert.match(managementViews, /glassEffectID/);
  assert.match(managementViews, /\.task\(id: opensAt\)/);
  assert.doesNotMatch(managementViews, /Payload JSON/);
  assert.match(project, /DepoKeretaWidgetExtension/);
});

test("iOS support report uses its file-local input style helper", () => {
  const support = read("widget-apps/ios/App/NativeSupportReportView.swift");
  assert.match(support, /nativeSupportFieldStyle\(\)/);
  assert.doesNotMatch(support, /\.nativeFieldStyle\(\)/);
  assert.match(support, /private extension View \{\s*func nativeSupportFieldStyle\(/);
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


test("Director native workspace includes Global controls, Locotrack, Analytics, and safe bulk operations", () => {
  const android = read("widget-apps/android/app/src/main/java/id/depokereta/widget/NativeManagementScreen.java");
  const androidLoco = read("widget-apps/android/app/src/main/java/id/depokereta/widget/NativeLocotrackPanel.java");
  const androidApi = read("widget-apps/android/app/src/main/java/id/depokereta/widget/NativeAdminApi.java");
  const ios = read("widget-apps/ios/App/NativeManagementViews.swift");
  const iosApi = read("widget-apps/ios/App/NativeManagementAPI.swift");
  for (const feature of ["renderGlobalControls", "Aktifkan semua jadwal KLB", "saveGlobalBanner", "Data jadwal ", "analyticsPayload", "NativeAdminApi.analytics"]) assert.ok(android.includes(feature), `Android missing ${feature}`);
  for (const feature of ["Locotrack Live", "add-access", "set-access", "delete-access", "Tes Status Live", "Tes Event Logger"]) assert.ok(androidLoco.includes(feature), `Android Locotrack missing ${feature}`);
  assert.match(androidApi, /locotrackAccessMutation/);
  assert.match(androidApi, /locotrackSnapshot/);
  assert.match(androidApi, /\/analytics/);
  for (const feature of ["globalControlSection", "runGlobalScheduleOperation", "locotrackSection", "applyGlobalBanner", "loadLocotrackSnapshot", "analyticsPayload", "showScheduleImporter"]) assert.ok(ios.includes(feature), `iOS missing ${feature}`);
  assert.ok(ios.includes("Data jadwal \\(station.id) tidak lengkap"));
  assert.match(iosApi, /locotrackAccessMutation/);
  assert.match(iosApi, /locotrackSnapshot/);
  assert.match(iosApi, /appendingPathComponent\("analytics"\)/);
});

test("native schedule backup and restore use structured file pickers and safe validation", () => {
  const android = read("widget-apps/android/app/src/main/java/id/depokereta/widget/NativeManagementScreen.java");
  const androidMain = read("widget-apps/android/app/src/main/java/id/depokereta/widget/MainActivity.java");
  const ios = read("widget-apps/ios/App/NativeManagementViews.swift");
  assert.match(android, /exportScheduleBackup/);
  assert.match(android, /importSchedulesJson/);
  assert.match(android, /10000/);
  assert.match(androidMain, /ACTION_OPEN_DOCUMENT/);
  assert.match(androidMain, /REQUEST_RESTORE_SCHEDULE_BACKUP/);
  assert.match(ios, /fileImporter/);
  assert.match(ios, /allowsMultipleSelection: false/);
  assert.match(ios, /raw\.count <= 10000/);
});


test("native Liquid Glass overlays live content and native background picker is restored", () => {
  const android = read("widget-apps/android/app/src/main/java/id/depokereta/widget/MainActivity.java");
  const androidIcon = read("widget-apps/android/app/src/main/res/drawable/ic_nav_appearance.xml");
  const ios = read("widget-apps/ios/App/NativeAppViews.swift");
  const appearance = read("widget-apps/ios/App/NativeAppearancePickerView.swift");
  const gradle = read("widget-apps/android/app/build.gradle.kts");
  const project = read("widget-apps/ios/project.yml");
  const extensionInfo = read("widget-apps/ios/WidgetExtension/Info.plist");
  assert.match(android, /private BlurView navLens/);
  assert.match(android, /navLens\.setupWith\(appBlurTarget/);
  assert.match(android, /setBlurRadius\(36f\)/);
  assert.match(android, /setOverlayColor\(0x48101010\)/);
  assert.match(android, /new int\[\]\{0x70474747, 0x5B303030, 0x70202020\}/);
  assert.match(android, /new int\[\]\{0x78404040, 0x681F1F1F, 0x78262626\}/);
  assert.match(android, /new FrameLayout\.LayoutParams\(-1, dp\(84\), Gravity\.BOTTOM\)/);
  assert.match(android, /appearanceButton\.setOnClickListener\(v -> showBackgroundSettings\(\)\)/);
  assert.match(android, /app_background_start/);
  assert.match(android, /BACKGROUND_PRESETS/);
  assert.match(androidIcon, /pathData/);
  assert.match(ios, /NativeAppearancePickerView/);
  assert.match(ios, /paintpalette/);
  assert.match(ios, /ZStack\(alignment: \.bottom\)/);
  assert.match(ios, /NativeLiquidTabBar\(selection: \$selectedTab\)/);
  assert.match(ios, /\.simultaneousGesture\(DragGesture/);
  assert.match(ios, /model\.backgroundColors/);
  assert.match(appearance, /ColorPicker\("Warna awal"/);
  assert.match(appearance, /ColorPicker\("Warna akhir"/);
  assert.match(appearance, /NativeBackgroundPreset\.all/);
  assert.match(gradle, /versionName = "0\.6\.4"/);
  assert.match(project, /MARKETING_VERSION: "0\.6\.4"/);
  assert.match(extensionInfo, /<key>CFBundleVersion<\/key><string>26<\/string>/);
  assert.match(extensionInfo, /<key>CFBundleShortVersionString<\/key><string>0\.6\.4<\/string>/);
});


test("Director and Admin management section tabs scroll horizontally on narrow screens", () => {
  const android = read("widget-apps/android/app/src/main/java/id/depokereta/widget/NativeManagementScreen.java");
  const ios = read("widget-apps/ios/App/NativeManagementViews.swift");
  const workflow = read(".github/workflows/build-one-app.yml");
  assert.match(workflow, /npm run check/);
  assert.match(workflow, /find widget-apps\/ios -name/);
  assert.match(android, /HorizontalScrollView horizontal = new HorizontalScrollView\(activity\)/);
  assert.match(android, /setHorizontalScrollBarEnabled\(false\)/);
  assert.match(android, /Navigasi panel dapat digeser mendatar/);
  assert.match(ios, /ScrollView\(\.horizontal, showsIndicators: false\)/);
  assert.match(ios, /ForEach\(availableSections, id: \\.self\)/);
  assert.doesNotMatch(ios, /sectionDrag\(width:/);
});


test("release API configuration updates every native API client to one deployment host", () => {
  const config = read("scripts/configure_widget_api.py");
  const androidAdmin = read("widget-apps/android/app/src/main/java/id/depokereta/widget/NativeAdminApi.java");
  const iosAdmin = read("widget-apps/ios/App/NativeManagementAPI.swift");
  assert.match(config, /NativeManagementAPI\.swift/);
  assert.match(config, /NativeAdminApi\.java/);
  assert.match(config, /def verify\(/);
  assert.match(config, /--check/);
  const shared = read("widget-apps/ios/Shared/WidgetSharedStore.swift");
  const widgetHost = shared.match(/static let websiteURL = "https:\/\/([^"]+)"/)?.[1];
  assert.ok(widgetHost, "iOS shared website URL must be configured");
  const managementBase = `https://${widgetHost}/api`;
  assert.ok(androidAdmin.includes(`private static final String API_BASE = "${managementBase}";`));
  assert.ok(iosAdmin.includes(`static let baseURL = URL(string: "${managementBase}")!`));
});
