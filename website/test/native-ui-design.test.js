const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const iosRoot = 'widget-apps/ios/App/';
const androidRoot = 'widget-apps/android/app/src/main/java/id/depokereta/widget/';

test('iOS uses native iOS 26 Liquid Glass with a pre-iOS 26 material fallback', () => {
  const style = read(`${iosRoot}NativeGlassStyle.swift`);
  assert.match(style, /\.glassEffect\(\.regular, in: shape\)/);
  assert.match(style, /\.glassEffect\(\.regular\.interactive\(\), in: shape\)/);
  assert.match(style, /#available\(iOS 26\.0, \*\)/);
  assert.match(style, /\.ultraThinMaterial/);
});

test('iOS visual refresh keeps four native tabs and dashboard/station functions', () => {
  const app = read(`${iosRoot}NativeAppViews.swift`);
  for (const item of ['Dashboard', 'Stasiun', 'Admin', 'Direktur', 'NativeDashboardView', 'NativeStationsView', 'favoriteStationStrip', 'scheduleCard(at:', 'upcomingCard(at:']) {
    assert.ok(app.includes(item), `Missing preserved iOS UI feature: ${item}`);
  }
  assert.match(app, /depoGlassSurface/);
  assert.match(app, /NativeLiquidTabBar/);
  assert.doesNotMatch(app, /WKWebView/);
});

test('iOS Admin/Director section picker uses ViewBuilder for Liquid Glass and fallback branches', () => {
  const management = read(`${iosRoot}NativeManagementViews.swift`);
  assert.match(management, /@ViewBuilder\s+private var sectionPicker: some View\s*\{/);
  assert.match(management, /private var glassSectionPicker: some View/);
  assert.match(management, /private var fallbackSectionPicker: some View/);
});

test('iOS management and public forms retain the complete native modules', () => {
  const management = read(`${iosRoot}NativeManagementViews.swift`);
  const support = read(`${iosRoot}NativeSupportReportView.swift`);
  for (const item of ['Recruitment', 'Stasiun', 'Update', 'Global', 'Locotrack', 'Laporan', 'Audit', 'Sistem', 'schedulesSection', 'recruitmentSection', 'directorStationsSection', 'ongoingUpdateSection', 'globalControlSection', 'locotrackSection', 'supportReportsSection', 'auditSection', 'systemSection']) {
    assert.ok(management.includes(item), `Missing preserved iOS management feature: ${item}`);
  }
  assert.match(management, /nativeGlassPanel/);
  assert.match(support, /submitSupportReport/);
});

test('Android maintains live blur navigation and the native four-tab shell', () => {
  const main = read(`${androidRoot}MainActivity.java`);
  for (const item of ['BlurTarget', 'BlurView', 'ambientGlow', 'Dashboard', 'Stasiun', 'Admin', 'Direktur', 'setActiveTab', 'moveNavLensWithFinger']) {
    assert.ok(main.includes(item), `Missing preserved Android UI feature: ${item}`);
  }
  assert.doesNotMatch(main, /android\.webkit\.WebView/);
});

test('Android retains native Admin, Director, Recruitment, Locotrack and support tools', () => {
  const management = read(`${androidRoot}NativeManagementScreen.java`);
  const recruitment = read(`${androidRoot}NativeRecruitmentScreen.java`);
  const locotrack = read(`${androidRoot}NativeLocotrackPanel.java`);
  const support = read(`${androidRoot}NativeSupportReportScreen.java`);
  for (const item of ['renderRecruitment', 'renderDirectorStations', 'renderOngoingUpdate', 'renderGlobalControls', 'renderSupportReports', 'renderAuditLogs', 'renderSystemCenter', 'importSchedulesCsv']) {
    assert.ok(management.includes(item), `Missing preserved Android management feature: ${item}`);
  }
  assert.match(recruitment, /submitRecruitmentApplication/);
  assert.match(locotrack, /locotrackSnapshot/);
  assert.match(support, /submitSupportReport/);
});

test('Android and iOS release metadata is aligned to 0.6.4 build 26', () => {
  const gradle = read('widget-apps/android/app/build.gradle.kts');
  const project = read('widget-apps/ios/project.yml');
  const plist = read('widget-apps/ios/WidgetExtension/Info.plist');
  assert.match(gradle, /versionName = "0\.6\.4"/);
  assert.match(gradle, /versionCode = 26/);
  assert.match(project, /MARKETING_VERSION: "0\.6\.4"/);
  assert.match(project, /CURRENT_PROJECT_VERSION: "26"/);
  assert.match(plist, /<string>0\.6\.4<\/string>/);
  assert.match(plist, /<string>26<\/string>/);
});
