#!/usr/bin/env python3
"""Static integrity checks for Depo Kereta native widget sources."""
from pathlib import Path
import plistlib
import re
import sys
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
errors: list[str] = []


def require(condition: bool, message: str) -> None:
    if not condition:
        errors.append(message)


ANDROID_NS = "{http://schemas.android.com/apk/res/android}"
android = ROOT / "widget-apps/android/app/src/main"
manifest = android / "AndroidManifest.xml"
info = android / "res/xml/train_widget_info.xml"
strings = android / "res/values/strings.xml"

# Android XML, manifest and layout IDs.
for path in android.rglob("*.xml"):
    try:
        ET.parse(path)
    except Exception as exc:
        errors.append(f"Invalid Android XML: {path.relative_to(ROOT)}: {exc}")

for path in (manifest, info, strings):
    require(path.exists(), f"Missing Android file: {path.relative_to(ROOT)}")

if info.exists():
    root = ET.parse(info).getroot()
    require(root.attrib.get(ANDROID_NS + "widgetCategory") == "home_screen|keyguard",
            "Android widgetCategory must declare home_screen|keyguard")
    require(root.attrib.get(ANDROID_NS + "initialKeyguardLayout") == "@layout/widget_lock_screen",
            "Android keyguard initial layout is not configured")

layout_files = ("widget_square.xml", "widget_rectangle.xml", "widget_tall.xml", "widget_lock_screen.xml")
for layout in layout_files:
    require((android / "res/layout" / layout).exists(), f"Missing responsive Android layout: {layout}")

required_android_ids = {
    "widgetRoot", "widgetStation", "widgetTrainNo", "widgetTrainName", "widgetRelation",
    "widgetEventLabel", "widgetEventTime", "widgetCountdown", "widgetUpdated"
}
for layout in layout_files:
    path = android / "res/layout" / layout
    if not path.exists():
        continue
    content = path.read_text(encoding="utf-8")
    ids = set(re.findall(r"@\+id/([A-Za-z0-9_]+)", content))
    require(required_android_ids.issubset(ids),
            f"Layout {layout} does not contain all required widget IDs")

# Android persistent themes and offline implementation.
expected_themes = [
    "midnight", "deep_navy", "ocean", "blue_current", "teal", "jade", "forest", "olive",
    "indigo", "cobalt", "violet", "plum", "rose", "burgundy", "ember", "terracotta",
    "amber", "cocoa", "graphite", "steel", "arctic", "aurora", "sakura"
]
for theme in expected_themes:
    require((android / f"res/drawable/widget_theme_{theme}.xml").exists(),
            f"Missing Android theme drawable: {theme}")

java_root = android / "java/id/depokereta/widget"
store_java = (java_root / "WidgetDataStore.java").read_text(encoding="utf-8")
config_java = (java_root / "WidgetConfigActivity.java").read_text(encoding="utf-8")
main_java = (java_root / "MainActivity.java").read_text(encoding="utf-8")
renderer_java = (java_root / "WidgetRenderer.java").read_text(encoding="utf-8")
boot_java = (java_root / "WidgetBootReceiver.java").read_text(encoding="utf-8")
require("downloadAllStations" in store_java and all(x in store_java for x in ('"next"', '"arrival"', '"departure"')),
        "Android full multi-station offline downloader is missing")
require("offline_stations" in config_java and "loadCachedStations" in config_java,
        "Android widget configuration must load station list from local cache")
admin_api_java = (java_root / "NativeAdminApi.java").read_text(encoding="utf-8")
management_java = (java_root / "NativeManagementScreen.java").read_text(encoding="utf-8")
recruitment_java = (java_root / "NativeRecruitmentScreen.java").read_text(encoding="utf-8")
manifest_text = manifest.read_text(encoding="utf-8")
require(all(label in main_java for label in ("Dashboard", "Stasiun", "Admin", "Direktur")),
        "Android native app must expose the four requested native navigation tabs")
require("WebView" not in main_java and "https://depo-kereta.vercel.app/" not in main_java,
        "Android main app must not be a website WebView wrapper")
require("NativeAdminApi.login" in main_java and "new NativeManagementScreen" in main_java,
        "Android native Admin/Director screens must use the native management workspace")
require("new NativeSupportReportScreen" in main_java and "Pusat Bantuan" in main_java,
        "Android native incident/feedback screen must be reachable from the dashboard")
require("importSchedulesCsv" in management_java and "parseCsv" in management_java,
        "Android native schedule bulk CSV import is missing")
require("renderSupportReports" in management_java and "renderAuditLogs" in management_java and '"Laporan"' in management_java,
        "Android Director/Admin Master support inbox or audit log screens are missing")
require("GLOBAL APP APPEARANCE" in management_java and "native_app_theme" in management_java,
        "Android Director Global Theme Manager is missing")
require("favoriteStationIds" in main_java and "toggleFavoriteStation" in main_java,
        "Android station favorites and quick-switch are missing")
require(all(x in management_java for x in ("getStationAdminData", "saveSchedules", "saveBanner", "setStationPassword", "getRecruitmentAdminData", "saveRecruitmentSettings", "updateRecruitmentApplicationStatus", "createStation", "saveStation", "deleteStation", "last_updated_map", "showEditStationDialog", "recruitmentFilter")),
        "Android native Admin/Director workspace is missing one or more structured management forms")
require("Payload JSON" not in main_java + management_java and "Jalankan operasi" not in main_java + management_java,
        "Android management UI must not expose a generic raw JSON action console")
require(all(x in recruitment_java for x in ("getRecruitmentPublicState", "submitRecruitmentApplication", "getRecruitmentApplicationStatus", "recruitmentOpen = enabled && open", "submitButton.setEnabled(recruitmentOpen)", "countdownTicker")),
        "Android public Recruitment application/status/countdown screens are incomplete")
require("requestExactAlarmAccess" in main_java and "canScheduleExactAlarms" in main_java,
        "Android native dashboard must provide exact-alarm setup without a separate widget center")
require("WidgetControlActivity" not in manifest_text and not (java_root / "WidgetControlActivity.java").exists(),
        "The separate Widget & Offline Center activity must be removed from the standalone app")
require(all((android / f"res/drawable/ic_nav_{name}.xml").exists() for name in ("dashboard", "station", "admin", "director")),
        "Android native navigation must include its four vector icons")
require("ImageView glyph" in main_java and "R.drawable.ic_nav_dashboard" in main_java,
        "Android native navigation should use vector icon resources, not text glyphs")
android_gradle = (ROOT / "widget-apps/android/app/build.gradle.kts").read_text(encoding="utf-8")
android_settings = (ROOT / "widget-apps/android/settings.gradle.kts").read_text(encoding="utf-8")
require("eightbitlab.com.blurview.BlurView" in main_java and "eightbitlab.com.blurview.BlurTarget" in main_java,
        "Android native navigation must use a real blur view/target, not only a translucent solid fill")
require(main_java.count("setupWith(appBlurTarget") >= 3 and "setBlurRadius(30f)" in main_java and "setBlurRadius(36f)" in main_java and "setOverlayColor(0x48101010)" in main_java,
        "Android active navigation lens must blur live content independently from the outer glass bar")
require("showBackgroundSettings()" in main_java and "BACKGROUND_PRESETS" in main_java and "app_background_start" in main_java,
        "Android native background picker/presets/custom HEX controls are missing")
require("getNativeAppTheme" in main_java and "app_background_custom" in main_java,
        "Android native app must apply global theme by default and preserve personal overrides")
require("private BlurView navLens" in main_java and "navLens = new BlurView(this)" in main_java,
        "Android selected navigation lens must blur the live screen rather than use a solid tab fill")
require("new int[]{0x70474747, 0x5B303030, 0x70202020}" in main_java and "new int[]{0x78404040, 0x681F1F1F, 0x78262626}" in main_java,
        "Android bottom navigation must use the updated neutral smoky-glass shell and selected lens")
require("new FrameLayout.LayoutParams(-1, dp(84), Gravity.BOTTOM)" in main_java and "setBlurRadius(30f)" in main_java,
        "Android floating pill must retain live blur with the updated ergonomic height")
require("com.github.Dimezis:BlurView:version-3.2.0" in android_gradle and "https://jitpack.io" in android_settings,
        "Android BlurView dependency/repository is missing")
require('versionName = "0.6.4"' in android_gradle and 'versionCode = 26' in android_gradle,
        "Android app version must match the native operations-center release")
require("NativeManagementScreen.this.stationId = NativeManagementScreen.this.stationIds[position];" in management_java,
        "Android station picker must update the enclosing screen field, not capture the constructor parameter")
require(re.search(r"(?<!\.)\bstationId\s*=\s*NativeManagementScreen\.this\.stationIds\[position\]", management_java) is None,
        "Android station picker still assigns to a captured constructor parameter")
management_screen_java = (java_root / "NativeManagementScreen.java").read_text(encoding="utf-8")
require("String supabaseMetricsText" in management_screen_java and "JSONObject analyticsMetrics" in management_screen_java,
        "Android System Center must use distinct analytics and Supabase metrics variable names")
require("String metrics = \"Latency \"" not in management_screen_java,
        "Android System Center still contains the duplicate metrics local declaration")
android_root_gradle = (ROOT / "widget-apps/android/build.gradle.kts").read_text(encoding="utf-8")
workflow_text = (ROOT / ".github/workflows/build-one-app.yml").read_text(encoding="utf-8")
require("version \"8.9.1\"" in android_root_gradle and "compileSdk = 36" in android_gradle,
        "Android Gradle toolchain must support BlurView's API 36 build target")
require("gradle-version: \"8.11.1\"" in workflow_text and "platforms;android-36" in workflow_text,
        "GitHub Actions must install the compatible Gradle version and Android SDK Platform 36")
require(".TrainWidgetProvider" in manifest_text and ".WidgetBoundaryReceiver" in manifest_text,
        "Android APK must bundle its native Home Screen widget and local boundary alarm receiver")
require((android / "res/drawable/app_background.xml").exists(),
        "Android full-screen app background drawable is missing")
require((android / "res/mipmap-xxxhdpi/ic_launcher.png").exists() and (ROOT / "assets/logo/depo-kereta-logo-1024.png").exists(),
        "Android launcher/app logo is missing")
require((android / "res/mipmap-anydpi-v26/ic_launcher.xml").exists(), "Android adaptive launcher icon is missing")
require("WIDGET_CATEGORY_KEYGUARD" in renderer_java and "widget_lock_screen" in renderer_java,
        "Android lock-screen layout selection is missing")
require("BOOT_COMPLETED" in boot_java and "MY_PACKAGE_REPLACED" in boot_java and "schedulePeriodic" in boot_java,
        "Android boot/app-update restore and refresh handler is missing")

# iOS Info.plist and App Group entitlement parity.
ios = ROOT / "widget-apps/ios"
plist_paths = (
    ios / "WidgetExtension/Info.plist",
    ios / "App/DepoKeretaWidget.entitlements",
    ios / "WidgetExtension/DepoKeretaWidgetExtension.entitlements",
)
for plist in plist_paths:
    require(plist.exists(), f"Missing iOS plist/entitlement: {plist.relative_to(ROOT)}")
    if plist.exists():
        try:
            with plist.open("rb") as stream:
                data = plistlib.load(stream)
            if plist.name.endswith("entitlements"):
                groups = data.get("com.apple.security.application-groups", [])
                require("group.id.depokereta.widget" in groups,
                        f"App Group missing from {plist.relative_to(ROOT)}")
        except Exception as exc:
            errors.append(f"Invalid plist: {plist.relative_to(ROOT)}: {exc}")

swift_widget = (ios / "WidgetExtension/DepoKeretaWidget.swift").read_text(encoding="utf-8")
swift_shared = (ios / "Shared/WidgetSharedStore.swift").read_text(encoding="utf-8")
swift_app = (ios / "App/DepoKeretaWidgetApp.swift").read_text(encoding="utf-8")
swift_native = (ios / "App/NativeAppViews.swift").read_text(encoding="utf-8")
swift_management = (ios / "App/NativeManagementAPI.swift").read_text(encoding="utf-8")
swift_management_views = (ios / "App/NativeManagementViews.swift").read_text(encoding="utf-8")
require(re.search(r"@ViewBuilder\s+private var sectionPicker: some View", swift_management_views) is not None,
        "iOS Admin/Director section picker must use ViewBuilder for Liquid Glass and fallback branches")
require("private func makeScheduleDraft(from row: [String: Any]) -> NativeScheduleDraft?" in swift_management_views,
        "iOS schedule parsing should use a typed helper to avoid Swift expression type-check timeout")
require("var parsedSchedules: [NativeScheduleDraft] = []" in swift_management_views,
        "iOS schedule parsing should build a typed result array before assigning scheduleRows")
require(all(x in swift_widget for x in (".accessoryRectangular", ".accessoryCircular", ".accessoryInline")),
        "iOS Lock Screen accessory families are incomplete")
require("withFractionalSeconds" in swift_shared and "parseDate" in swift_shared,
        "iOS ISO-8601 parser must support fractional seconds from the widget API")
require("decodeIfPresent" in swift_shared,
        "iOS API decoding must tolerate nullable/missing optional fields")
require("cachedPayload" in swift_widget and "cachedPayload" in swift_shared,
        "iOS widget must provide an offline cached-payload path")
require("downloadAllStations" in swift_shared and "DownloadOfflineStationsIntent" in swift_widget,
        "iOS extension-side offline multi-station download action is missing")
require("Button(intent: DownloadOfflineStationsIntent())" in swift_widget,
        "iOS Home Screen widgets need a visible offline download action")
require("return UserDefaults.standard" in swift_shared,
        "iOS extension needs a persistent local fallback when App Group is unavailable")
require("hasSharedContainer" in swift_shared,
        "iOS app and WidgetKit must share the configured App Group store")
require(all(label in swift_native for label in ("Dashboard", "Stasiun", "Admin", "Direktur")),
        "iOS native app must expose the four requested native navigation tabs")
require("WKWebView" not in swift_app + swift_native and "DepoPortalView" not in swift_app + swift_native,
        "iOS main app must not embed the website in WKWebView")
require("NativeManagementConsoleView" in swift_native and "NativeManagementAPI.login" in swift_management_views and "NativeManagementAPI.run" in swift_management_views,
        "iOS native Admin/Director screens must use the structured server-backed management workspace")
require("NativeSupportReportView" in swift_native and "submitSupportReport" in (ios / "App/NativeSupportReportView.swift").read_text(encoding="utf-8"),
        "iOS native incident/feedback form is missing")
require("parseScheduleCSV" in swift_management_views and ".commaSeparatedText" in swift_management_views,
        "iOS native schedule bulk CSV import is missing")
require("supportReportsSection" in swift_management_views and "auditSection" in swift_management_views and '"Laporan"' in swift_management_views,
        "iOS Director/Admin Master support inbox or audit log screens are missing")
require("favoriteStationIDs" in swift_native and "favoriteStationStrip" in swift_native,
        "iOS station favorites and quick-switch are missing")
require(all(x in swift_management_views for x in ("NativeStationEditSheet", "saveStation(stationID:", "getDirectorAdminData", ".task(id: opensAt)")),
        "iOS native station editing, Director data loading, or Recruitment countdown auto-open is missing")
require(all(x in swift_management_views for x in ("schedulesSection", "bannerSection", "passwordSection", "recruitmentSection", "directorStationsSection", "ongoingUpdateSection", "NativeRecruitmentApplicantView", "saveMapUpdate")),
        "iOS native management and Recruitment forms are incomplete")
require("Payload JSON" not in swift_management_views and "TextEditor(text: $payload" not in swift_management_views,
        "iOS management UI must not expose a generic raw JSON action console")
require("GlassEffectContainer" in swift_native and ".glassEffect(" in swift_native and "#available(iOS 26.0, *)" in swift_native,
        "iOS 26 native navbar must use the real SwiftUI Liquid Glass API with availability gating")
require(".simultaneousGesture(DragGesture" in swift_native and ".safeAreaPadding(.bottom, 84)" in swift_native,
        "iOS glass navbar must support finger-driven drag and overlay moving content behind the glass")
require("NativeAppearancePickerView" in swift_native and "paintpalette" in swift_native,
        "iOS native background picker entry point is missing")
require("getNativeAppTheme" in swift_native and "personalOverride" in swift_native,
        "iOS native app must apply the global theme unless a personal background override is selected")
require("GLOBAL APP APPEARANCE" in swift_management_views and "native_app_theme" in swift_management_views,
        "Native Director Global Theme Manager is missing")
require((ios / "App/NativeAppearancePickerView.swift").exists(),
        "iOS native background picker and custom gradient color controls are missing")
if (ios / "App/NativeAppearancePickerView.swift").exists():
    appearance = (ios / "App/NativeAppearancePickerView.swift").read_text(encoding="utf-8")
    require("ColorPicker(\"Warna awal\"" in appearance and "ColorPicker(\"Warna akhir\"" in appearance,
            "iOS native background picker must include both custom gradient color controls")
    require("NativeBackgroundPreset.all" in appearance and "#080808" in appearance,
            "iOS native background picker must include the neutral default and preset gradients")
require('MARKETING_VERSION: "0.6.4"' in (ios / "project.yml").read_text(encoding="utf-8"),
        "iOS marketing version must match v0.6.4")
require(".ultraThinMaterial" in swift_native,
        "iOS versions before iOS 26 must have a native material fallback for the glass navbar")
require("TimelineView(.periodic(from: .now, by: 1))" in swift_native and "scheduleCard(at: clock.date)" in swift_native,
        "iOS native dashboard must re-evaluate the full train card every second, not only the digits")
require(re.search(r"(?m)^\s*@main\s*$\n\s*struct\s+DepoKeretaWidgetApp\s*:\s*App\b", swift_app) is not None,
        "iOS companion app entry point @main is missing")
require("diagnostic" in swift_widget and "decodePayloadLenient" in swift_shared,
        "iOS widget API diagnostics/tolerant decoder are missing")
require("payload.timeline" in swift_widget and "snapshot: snapshot" in swift_widget,
        "iOS widget must include precomputed future train states in the WidgetKit timeline")
boundary_java = (java_root / "WidgetBoundaryReceiver.java").read_text(encoding="utf-8")
require("AlarmManager.RTC_WAKEUP" in boundary_java and "renderDueStates" in boundary_java,
        "Android widget must apply precomputed states from local cache at train-time boundaries")
require("SCHEDULE_EXACT_ALARM" in (android / "AndroidManifest.xml").read_text(encoding="utf-8"),
        "Android widget must declare optional exact-alarm permission for precise automatic transitions")
require("decodeStationsLenient" in swift_shared and "isTransient" in swift_shared,
        "iOS station decoding and transient network retry are missing")
require("diagnosticText(for: error)" in swift_widget,
        "iOS fallback should explain the likely API/network failure")
require((ios / "App/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png").exists(),
        "iOS application icon is missing")
require((ios / "App/Assets.xcassets/DepoKeretaLogo.imageset/depo-kereta-logo.png").exists(),
        "iOS companion app logo is missing")
require("entry.direction" not in swift_widget and "widgetDirection" not in renderer_java,
        "Direction label should not be rendered in widgets; route only is required")
tall_layout = (android / "res/layout/widget_tall.xml").read_text(encoding="utf-8")
require('android:layout_height="match_parent"' not in tall_layout.split('android:id="@+id/widgetCountdownPanel"')[1].split('</LinearLayout>')[0],
        "Tall countdown panel should not stretch to the full widget height")
require(len(list((android / "res/drawable").glob("widget_theme_*.xml"))) == 23,
        "Android must include all 23 gradient themes")

# Native UI polish regression checks: preserve feature surfaces while applying glass styling.
ui_style = ios / "App/NativeGlassStyle.swift"
require(ui_style.exists(), "Shared native Liquid Glass style helper is missing")
if ui_style.exists():
    glass_style_text = ui_style.read_text(encoding="utf-8")
    require(".glassEffect(.regular, in: shape)" in glass_style_text and ".ultraThinMaterial" in glass_style_text,
            "iOS shared glass surfaces must use native iOS 26 Liquid Glass with pre-iOS 26 material fallback")
    require(".glassEffect(.regular.interactive(), in: shape)" in glass_style_text,
            "iOS interactive controls must use interactive Liquid Glass when available")
require("depoGlassSurface" in swift_native and "depoInteractiveGlassSurface" in swift_native,
        "iOS dashboard/station UI must use the shared native glass design system")
require(all(action in swift_native for action in ("NativeDashboardView", "NativeStationsView", "NativeManagementConsoleView", "NativeRecruitmentApplicantView", "NativeSupportReportView")),
        "iOS redesign must retain Dashboard, Stations, Admin/Director, Recruitment and support screens")
require("glassEffect" in (ios / "App/NativeManagementViews.swift").read_text(encoding="utf-8") and "availableSections" in swift_management_views,
        "iOS Admin/Director section navigation must retain its horizontal glass controls")
require("ambientGlow" in main_java and "BlurTarget" in main_java and "BlurView" in main_java,
        "Android native app must retain live blur and ambient glass styling")
require("new NativeManagementScreen" in main_java and "new NativeRecruitmentScreen" in main_java and "new NativeSupportReportScreen" in main_java,
        "Android redesign must retain native management, recruitment and support screens")
require(all(action in management_java for action in ("renderRecruitment", "renderDirectorStations", "renderOngoingUpdate", "renderGlobalControls", "renderSupportReports", "renderAuditLogs", "renderSystemCenter")),
        "Android Director management modules must remain present after the visual redesign")
require("versionName = \"0.6.4\"" in android_gradle and "versionCode = 26" in android_gradle,
        "Android native UI build metadata must match v0.6.4 / 26")
require('MARKETING_VERSION: "0.6.4"' in (ios / "project.yml").read_text(encoding="utf-8") and 'CURRENT_PROJECT_VERSION: "26"' in (ios / "project.yml").read_text(encoding="utf-8"),
        "iOS native UI build metadata must match v0.6.4 / 26")

# Native Operations Center API, migration and client entry points.
api_source = (ROOT / "website/api/supabase.js").read_text(encoding="utf-8")
operations_migration = ROOT / "website/supabase-operations-center-migration.sql"
require(operations_migration.exists(), "Supabase Operations Center migration is missing")
require(all(x in api_source for x in ("submitSupportReport", "getSupportReports", "updateSupportReport", "getAuditLogs", "writeAuditLog", "getNativeAppTheme", "normalizeNativeAppTheme")),
        "Server Operations Center actions/audit hooks are incomplete")
if operations_migration.exists():
    migration_text = operations_migration.read_text(encoding="utf-8")
    require("create table if not exists public.support_reports" in migration_text and "create table if not exists public.admin_audit_logs" in migration_text,
            "Supabase Operations Center migration must create support and audit tables")
    require("revoke all on public.support_reports from anon, authenticated" in migration_text and "revoke all on public.admin_audit_logs from anon, authenticated" in migration_text,
            "Operations Center tables must not grant direct anon/authenticated access")

# Build config and API setup.
require((ROOT / "scripts/configure_widget_api.py").exists(), "Missing widget API configuration script")
config_script = (ROOT / "scripts/configure_widget_api.py").read_text(encoding="utf-8")
android_admin_api = (java_root / "NativeAdminApi.java").read_text(encoding="utf-8")
ios_admin_api = (ios / "App/NativeManagementAPI.swift").read_text(encoding="utf-8")
shared_website_match = re.search(r'static let websiteURL = "(https://[^"]+)"', swift_shared)
android_admin_match = re.search(r'private static final String API_BASE = "(https://[^"]+)/api";', android_admin_api)
ios_admin_match = re.search(r'static let baseURL = URL\(string: "(https://[^"]+)/api"\)!', ios_admin_api)
require("NativeManagementAPI.swift" in config_script and "NativeAdminApi.java" in config_script,
        "Native API host configurator must update Android and iOS management endpoints")
require(shared_website_match is not None and android_admin_match is not None and ios_admin_match is not None,
        "Native API base URLs must be explicitly configured")
if shared_website_match and android_admin_match and ios_admin_match:
    expected_host = shared_website_match.group(1).rstrip("/")
    require(android_admin_match.group(1).rstrip("/") == expected_host and ios_admin_match.group(1).rstrip("/") == expected_host,
            "Widget and native Admin/Director APIs must use the same production host")
require("def verify(" in config_script and "--check" in config_script,
        "Native API host configurator must provide a read-only verification mode")
workflow = ROOT / ".github/workflows/build-one-app.yml"
require(workflow.exists(), "Missing GitHub Actions workflow")
project = ios / "project.yml"
require(project.exists(), "Missing XcodeGen project.yml")
if project.exists():
    project_text = project.read_text(encoding="utf-8")
    require("DepoKeretaWidgetExtension" in project_text and "Shared" in project_text,
            "XcodeGen project must compile shared store into app and widget extension")
    require("INFOPLIST_KEY_UILaunchScreen_Generation: YES" in project_text,
            "iOS app must generate a modern UILaunchScreen entry to avoid legacy display compatibility")

if errors:
    for error in errors:
        print(f"ERROR: {error}", file=sys.stderr)
    raise SystemExit(1)

print("Depo Kereta Widget source validation passed.")
print("Android: native four-tab shell, role-based Admin/Director forms, public Recruitment form, dynamic blurred monochrome Liquid Glass navigation, bundled Home Screen widget and exact-alarm setup.")
print("iOS: native four-tab SwiftUI shell, role-based Admin/Director and Recruitment forms, iOS 26 Liquid Glass with morphing section controls and fallback, bundled WidgetKit extension.")
