package id.depokereta.widget;

import android.app.Activity;
import android.app.AlarmManager;
import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.animation.OvershootInterpolator;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewOutlineProvider;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;

import eightbitlab.com.blurview.BlurTarget;
import eightbitlab.com.blurview.BlurView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Date;
import java.util.Locale;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {
    private static final int TEXT = 0xFFF5F7FF;
    private static final int MUTED = 0xCCFFFFFF;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final ExecutorService executor = Executors.newFixedThreadPool(3);
    private final ArrayList<StationItem> stations = new ArrayList<>();
    private FrameLayout root, content, navBar;
    private LinearLayout navItems;
    private BlurTarget appBlurTarget;
    private BlurView navLens;
    private BlurView navGlassBar;
    private String subPage = "";
    private TextView trainTitle, trainMeta, countdown, eventLabel, dataState;
    private int activeTab = 0;
    private String selectedStation = "delanggu";
    private JSONObject payload;
    private String lastSnapshotKey = "";
    private String adminToken = "";
    private String adminRole = "";
    private String adminStationId = "";
    private boolean fetching = false;
    private float lastNavTouchX = 0f;
    private NativeManagementScreen activeManagementScreen;
    private static final int REQUEST_RESTORE_SCHEDULE_BACKUP = 9462;
    private static final int REQUEST_IMPORT_SCHEDULE_CSV = 9463;

    private static final class StationItem {
        final String id, name, code;
        StationItem(String id, String name, String code) { this.id=id; this.name=name; this.code=code; }
        @Override public String toString() { return name + " · " + code; }
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 29) getWindow().setNavigationBarContrastEnforced(false);
        selectedStation = WidgetDataStore.prefs(this).getString("app_selected_station", "delanggu");
        WidgetRefreshWorker.schedulePeriodic(this);
        buildShell();
        renderCurrentTab();
        loadInitialData();
        loadGlobalAppTheme();
        handler.post(tick);
    }

    private void buildShell() {
        // A BlurTarget captures the native content. The floating BlurView is its
        // sibling, so the navigation glass blurs the moving screen behind it.
        root = new FrameLayout(this);
        root.setBackground(neutralBackground());
        // Very soft neutral light blooms sit behind the app content so translucent
        // surfaces feel layered and warm without adding a blue/purple accent.
        View upperGlow = ambientGlow(0x18FFFFFF, 0x00FFFFFF);
        FrameLayout.LayoutParams upperGlowParams = new FrameLayout.LayoutParams(dp(330), dp(330), Gravity.TOP | Gravity.RIGHT);
        upperGlowParams.topMargin = -dp(105);
        upperGlowParams.rightMargin = -dp(110);
        root.addView(upperGlow, upperGlowParams);
        View lowerGlow = ambientGlow(0x0CFFFFFF, 0x00FFFFFF);
        FrameLayout.LayoutParams lowerGlowParams = new FrameLayout.LayoutParams(dp(290), dp(290), Gravity.BOTTOM | Gravity.LEFT);
        lowerGlowParams.bottomMargin = dp(115);
        lowerGlowParams.leftMargin = -dp(135);
        root.addView(lowerGlow, lowerGlowParams);

        appBlurTarget = new BlurTarget(this);
        LinearLayout base = new LinearLayout(this);
        base.setOrientation(LinearLayout.VERTICAL);
        base.setPadding(dp(16), dp(8), dp(16), dp(8));
        base.setBackgroundColor(Color.TRANSPARENT);

        LinearLayout top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(dp(10), dp(8), dp(8), dp(8));
        top.setBackground(roundBackground(0x1EFFFFFF, 0x3DFFFFFF, 23));
        top.setElevation(dp(5));
        ImageView brandMark = new ImageView(this);
        brandMark.setImageResource(R.mipmap.ic_launcher);
        brandMark.setScaleType(ImageView.ScaleType.CENTER_CROP);
        brandMark.setBackground(roundBackground(0x33202020, 0x66FFFFFF, 13));
        brandMark.setClipToOutline(true);
        LinearLayout.LayoutParams brandMarkParams = new LinearLayout.LayoutParams(dp(38), dp(38));
        brandMarkParams.rightMargin = dp(10);
        top.addView(brandMark, brandMarkParams);
        LinearLayout brandInfo = new LinearLayout(this);
        brandInfo.setOrientation(LinearLayout.VERTICAL);
        brandInfo.setGravity(Gravity.CENTER_VERTICAL);
        TextView brand = text("DEPO KERETA", 15, TEXT, true);
        brand.setLetterSpacing(.075f);
        brandInfo.addView(brand);
        TextView version = text("ONE APP · NATIVE 0.6.4", 8, 0xBFFFFFFF, true);
        version.setLetterSpacing(.06f);
        brandInfo.addView(version);
        top.addView(brandInfo, new LinearLayout.LayoutParams(0, dp(42), 1f));
        ImageView appearanceButton = new ImageView(this);
        appearanceButton.setImageResource(R.drawable.ic_nav_appearance);
        appearanceButton.setColorFilter(Color.WHITE);
        appearanceButton.setContentDescription("Pilih background aplikasi");
        appearanceButton.setPadding(dp(10), dp(10), dp(10), dp(10));
        appearanceButton.setBackground(roundBackground(0x30101010, 0x66FFFFFF, 20));
        LinearLayout.LayoutParams appearanceParams = new LinearLayout.LayoutParams(dp(40), dp(40));
        appearanceParams.rightMargin = dp(8);
        top.addView(appearanceButton, appearanceParams);
        appearanceButton.setOnClickListener(v -> showBackgroundSettings());

        ImageView refreshButton = new ImageView(this);
        refreshButton.setImageResource(android.R.drawable.ic_popup_sync);
        refreshButton.setColorFilter(Color.WHITE);
        refreshButton.setContentDescription("Perbarui jadwal");
        refreshButton.setPadding(dp(10), dp(10), dp(10), dp(10));
        refreshButton.setBackground(roundBackground(0x30101010, 0x66FFFFFF, 20));
        top.addView(refreshButton, new LinearLayout.LayoutParams(dp(40), dp(40)));
        refreshButton.setOnClickListener(v -> refreshSelectedStation());
        base.addView(top);

        content = new FrameLayout(this);
        base.addView(content, new LinearLayout.LayoutParams(-1, 0, 1f));
        appBlurTarget.addView(base, new FrameLayout.LayoutParams(-1, -1));
        root.addView(appBlurTarget, new FrameLayout.LayoutParams(-1, -1));

        navBar = buildNavBar();
        FrameLayout.LayoutParams navParams = new FrameLayout.LayoutParams(-1, dp(84), Gravity.BOTTOM);
        navParams.setMargins(dp(14), 0, dp(14), dp(10));
        root.addView(navBar, navParams);
        setContentView(root);
    }

    private FrameLayout buildNavBar() {
        BlurView bar = new BlurView(this);
        navGlassBar = bar;
        // Android adaptation of the reference: the whole floating pill blurs the
        // live screen behind it. A darker inset glass lens marks the selected tab.
        // Keep the tint neutral charcoal so custom app backgrounds remain visible.
        GradientDrawable glass = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
            new int[]{0x70474747, 0x5B303030, 0x70202020});
        glass.setCornerRadius(dp(46));
        glass.setStroke(dp(1), 0x72FFFFFF);
        bar.setBackground(glass);
        bar.setOutlineProvider(ViewOutlineProvider.BACKGROUND);
        bar.setClipToOutline(true);
        bar.setupWith(appBlurTarget, 0.90f, true)
            .setFrameClearDrawable(root.getBackground())
            .setBlurRadius(30f)
            .setOverlayColor(0x3F101010);
        bar.setElevation(dp(22));

        // The selected capsule is another live blur surface. Unlike the previous
        // bright/white lens, this is a smoky dark lens like the supplied reference.
        // It stretches under the finger and settles with a soft spring on release.
        navLens = new BlurView(this);
        GradientDrawable lens = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
            new int[]{0x78404040, 0x681F1F1F, 0x78262626});
        lens.setCornerRadius(dp(40));
        lens.setStroke(dp(1), 0x86FFFFFF);
        navLens.setBackground(lens);
        navLens.setOutlineProvider(ViewOutlineProvider.BACKGROUND);
        navLens.setClipToOutline(true);
        navLens.setupWith(appBlurTarget, 0.98f, true)
            .setFrameClearDrawable(root.getBackground())
            .setBlurRadius(36f)
            .setOverlayColor(0x48101010);
        navLens.setElevation(dp(5));
        FrameLayout.LayoutParams lensParams = new FrameLayout.LayoutParams(0, -1, Gravity.TOP|Gravity.LEFT);
        lensParams.setMargins(dp(6), dp(6), 0, dp(6));
        bar.addView(navLens, lensParams);

        navItems = new LinearLayout(this);
        navItems.setOrientation(LinearLayout.HORIZONTAL);
        navItems.setGravity(Gravity.CENTER);
        navItems.setPadding(dp(6), dp(6), dp(6), dp(6));
        navItems.setBackgroundColor(Color.TRANSPARENT);
        navItems.setClickable(true);
        navItems.setOnClickListener(v -> setActiveTab(activeTab));
        String[] labels = {"Dashboard", "Stasiun", "Admin", "Direktur"};
        int[] icons = {R.drawable.ic_nav_dashboard, R.drawable.ic_nav_station, R.drawable.ic_nav_admin, R.drawable.ic_nav_director};
        for (int i = 0; i < labels.length; i++) {
            final int tab = i;
            LinearLayout item = new LinearLayout(this);
            item.setOrientation(LinearLayout.VERTICAL); item.setGravity(Gravity.CENTER);
            item.setPadding(dp(3), dp(4), dp(3), dp(4)); item.setFocusable(false); item.setClickable(false);
            updateNavItem(item, i, icons[i], labels[i]);
            navItems.addView(item, new LinearLayout.LayoutParams(0, -1, 1f));
        }
        bar.addView(navItems, new FrameLayout.LayoutParams(-1, -1));
        navItems.setOnTouchListener((view, event) -> {
            float contentX = Math.max(0, Math.min(event.getX() - navItems.getPaddingLeft(),
                navItems.getWidth() - navItems.getPaddingLeft() - navItems.getPaddingRight()));
            float itemWidth = Math.max(1f, (navItems.getWidth() - navItems.getPaddingLeft() - navItems.getPaddingRight()) / 4f);
            int index = Math.max(0, Math.min(3, (int)(contentX / itemWidth)));
            switch (event.getAction()) {
                case android.view.MotionEvent.ACTION_DOWN:
                    lastNavTouchX = contentX;
                    navLens.setPivotX(navLens.getWidth() / 2f);
                    navLens.setScaleX(0.985f);
                    navLens.setScaleY(0.955f);
                    moveNavLensWithFinger(contentX, itemWidth);
                    return true;
                case android.view.MotionEvent.ACTION_MOVE:
                    float delta = Math.abs(contentX - lastNavTouchX);
                    lastNavTouchX = contentX;
                    float stretch = 1.025f + Math.min(0.13f, delta / Math.max(1f, dp(76)) * 0.13f);
                    navLens.setPivotX(navLens.getWidth() / 2f);
                    navLens.setScaleX(stretch);
                    navLens.setScaleY(0.955f);
                    moveNavLensWithFinger(contentX, itemWidth);
                    updateNavPreview(index);
                    return true;
                case android.view.MotionEvent.ACTION_UP:
                    setActiveTab(index);
                    navLens.animate().scaleX(1f).scaleY(1f).setDuration(420)
                        .setInterpolator(new OvershootInterpolator(0.92f)).start();
                    view.performClick();
                    return true;
                case android.view.MotionEvent.ACTION_CANCEL:
                    updateNavPreview(activeTab);
                    moveNavLensTo(activeTab, true);
                    navLens.animate().scaleX(1f).scaleY(1f).setDuration(250).start();
                    return true;
                default: return true;
            }
        });
        bar.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob) -> moveNavLensTo(activeTab,false));
        return bar;
    }

    private void setActiveTab(int tab) {
        activeTab = Math.max(0, Math.min(3, tab));
        subPage = "";
        renderCurrentTab();
        moveNavLensTo(activeTab, true);
    }

    private void moveNavLensTo(int tab, boolean animate) {
        if (navBar == null || navLens == null || navBar.getWidth() <= 0) return;
        int innerWidth = navBar.getWidth() - dp(12);
        int itemWidth = innerWidth / 4;
        FrameLayout.LayoutParams params = (FrameLayout.LayoutParams) navLens.getLayoutParams();
        if (params.width != itemWidth) { params.width = itemWidth; params.height = navBar.getHeight() - dp(12); navLens.setLayoutParams(params); }
        float target = itemWidth * Math.max(0, Math.min(3, tab));
        navLens.animate().cancel();
        if (animate) navLens.animate().translationX(target).setDuration(430).setInterpolator(new OvershootInterpolator(0.72f)).start();
        else navLens.setTranslationX(target);
    }

    private void moveNavLensWithFinger(float contentX, float itemWidth) {
        if (navBar == null || navLens == null || navBar.getWidth() <= 0) return;
        int width = Math.max(1, Math.round(itemWidth));
        FrameLayout.LayoutParams params = (FrameLayout.LayoutParams) navLens.getLayoutParams();
        if (params.width != width) { params.width = width; params.height = navBar.getHeight() - dp(12); navLens.setLayoutParams(params); }
        float target = Math.max(0f, Math.min(width * 3f, contentX - itemWidth / 2f));
        navLens.animate().cancel();
        navLens.setTranslationX(target);
    }

    private void updateNavPreview(int selected) {
        if (navItems == null) return;
        for (int i = 0; i < navItems.getChildCount(); i++) {
            LinearLayout item = (LinearLayout) navItems.getChildAt(i);
            boolean active = i == selected;
            if (item.getChildCount() > 0 && item.getChildAt(0) instanceof ImageView) {
                ((ImageView) item.getChildAt(0)).setColorFilter(active ? Color.WHITE : 0xCCFFFFFF);
            }
            if (item.getChildCount() > 1 && item.getChildAt(1) instanceof TextView) {
                TextView caption = (TextView) item.getChildAt(1);
                caption.setTextColor(active ? Color.WHITE : 0xBFFFFFFF);
                caption.setTypeface(Typeface.DEFAULT, active ? Typeface.BOLD : Typeface.NORMAL);
            }
            item.setAlpha(active ? 1f : 0.84f);
        }
    }

    private void updateNavItem(LinearLayout item, int index, int iconResource, String label) {
        boolean active = index == activeTab;
        item.setBackgroundColor(Color.TRANSPARENT);
        item.setContentDescription(label + (active ? ", dipilih" : ""));
        item.removeAllViews();
        ImageView glyph = new ImageView(this);
        glyph.setImageResource(iconResource);
        glyph.setColorFilter(active ? Color.WHITE : 0xCCFFFFFF);
        glyph.setContentDescription(null);
        LinearLayout.LayoutParams iconParams = new LinearLayout.LayoutParams(dp(23), dp(23));
        iconParams.bottomMargin = dp(4);
        TextView caption = text(label, 11, active ? Color.WHITE : 0xD6FFFFFF, active);
        caption.setGravity(Gravity.CENTER);
        caption.setLetterSpacing(.015f);
        item.addView(glyph, iconParams); item.addView(caption);
    }

    private void renderCurrentTab() {
        if (content == null) return;
        content.removeAllViews();
        if ("recruitment".equals(subPage)) {
            content.addView(new NativeRecruitmentScreen(this, () -> { subPage = ""; renderCurrentTab(); }));
            return;
        }
        if ("support".equals(subPage)) {
            String[] ids = new String[stations.size()]; String[] labels = new String[stations.size()];
            for (int i=0;i<stations.size();i++) { ids[i]=stations.get(i).id; labels[i]=stations.get(i).name + " · " + stations.get(i).code; }
            content.addView(new NativeSupportReportScreen(this, ids, labels, () -> { subPage = ""; renderCurrentTab(); }));
            return;
        }
        if (activeTab == 0) renderDashboard();
        else if (activeTab == 1) renderStations();
        else if (activeTab == 2) renderAdminConsole(false);
        else renderAdminConsole(true);
        if (navItems != null) {
            String[] labels = {"Dashboard", "Stasiun", "Admin", "Direktur"};
            int[] icons = {R.drawable.ic_nav_dashboard, R.drawable.ic_nav_station, R.drawable.ic_nav_admin, R.drawable.ic_nav_director};
            for (int i = 0; i < navItems.getChildCount(); i++) updateNavItem((LinearLayout) navItems.getChildAt(i), i, icons[i], labels[i]);
            moveNavLensTo(activeTab, false);
        }
    }

    private void renderDashboard() {
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(false);
        LinearLayout page = pageColumn();
        page.addView(text("Perjalanan hari ini", 27, TEXT, true));
        page.addView(text("Pantau jadwal kereta dan pergantian countdown secara langsung.", 12, MUTED, false));

        Spinner stationPicker = new Spinner(this);
        ArrayList<StationItem> options = new ArrayList<>(stations);
        if (options.isEmpty()) options.add(new StationItem("delanggu", "Stasiun Delanggu", "DL"));
        ArrayAdapter<StationItem> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, options);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        stationPicker.setAdapter(adapter);
        for (int i=0;i<options.size();i++) if (options.get(i).id.equals(selectedStation)) stationPicker.setSelection(i);
        stationPicker.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener() {
            boolean first = true;
            @Override public void onItemSelected(android.widget.AdapterView<?> parent, View view, int position, long id) {
                StationItem selected = options.get(position);
                if (!selected.id.equals(selectedStation)) {
                    selectedStation = selected.id;
                    WidgetDataStore.prefs(MainActivity.this).edit().putString("app_selected_station", selectedStation).apply();
                    payload = null;
                    renderCurrentTab();
                    refreshSelectedStation();
                } else if (first) first = false;
            }
            @Override public void onNothingSelected(android.widget.AdapterView<?> parent) {}
        });
        page.addView(sectionLabel("STASIUN YANG DIPANTAU"));
        page.addView(stationPicker, new LinearLayout.LayoutParams(-1, dp(48)));
        addFavoriteStations(page);

        LinearLayout schedule = glassCard();
        schedule.setPadding(dp(18), dp(18), dp(18), dp(18));
        eventLabel = text("MENUNGGU JADWAL", 10, 0xDDFFFFFF, true);
        trainTitle = text("Memuat jadwal kereta…", 21, TEXT, true);
        trainMeta = text("Sinkronisasi dengan API Depo Kereta", 12, MUTED, false);
        countdown = text("--:--", 42, TEXT, true);
        countdown.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        dataState = text("Menyiapkan data…", 10, MUTED, false);
        schedule.addView(eventLabel);
        schedule.addView(trainTitle, marginTop(10));
        schedule.addView(trainMeta, marginTop(5));
        LinearLayout timerPanel = new LinearLayout(this);
        timerPanel.setOrientation(LinearLayout.VERTICAL);
        timerPanel.setPadding(dp(16), dp(14), dp(16), dp(14));
        timerPanel.setBackground(roundBackground(0x35101010, 0x55FFFFFF, 22));
        timerPanel.addView(text("HITUNG MUNDUR", 10, MUTED, true));
        timerPanel.addView(countdown, marginTop(4));
        timerPanel.addView(dataState, marginTop(5));
        schedule.addView(timerPanel, marginTop(16));
        page.addView(schedule, marginTop(16));

        page.addView(sectionLabel("TRANSISI JADWAL BERIKUTNYA"), marginTop(20));
        JSONArray timeline = payload == null ? null : payload.optJSONArray("timeline");
        if (timeline != null && timeline.length() > 0) {
            JSONObject current = currentSnapshot();
            String key = current == null ? "" : current.optString("displayAt", "");
            int start = 0;
            for (int i=0;i<timeline.length();i++) {
                JSONObject item=timeline.optJSONObject(i);
                if (item != null && item.optString("displayAt", "").equals(key)) { start=i+1; break; }
            }
            int shown=0;
            for (int i=start;i<timeline.length() && shown<5;i++) {
                JSONObject item=timeline.optJSONObject(i);
                if(item==null) continue;
                JSONObject tr=item.optJSONObject("train"), ev=item.optJSONObject("event");
                if(tr==null || ev==null) continue;
                page.addView(timelineRow(tr, ev), marginTop(8));
                shown++;
            }
            if(shown==0) page.addView(infoCard("Semua transisi di cache telah terlewati. Sinkronisasi ulang sedang disiapkan."), marginTop(8));
        } else {
            page.addView(infoCard("Timeline akan tampil setelah API berhasil dimuat. Widget Home Screen tetap terpasang sebagai bagian dari aplikasi ini."), marginTop(8));
        }
        page.addView(text("Data disimpan lokal untuk membantu widget tetap menampilkan jadwal saat koneksi terputus.", 11, MUTED, false), marginTop(16));

        LinearLayout automation = glassCard();
        automation.setPadding(dp(14), dp(13), dp(14), dp(13));
        automation.addView(text("OTOMATISASI WIDGET", 10, 0xDDFFFFFF, true));
        automation.addView(text("Widget bawaan aplikasi memakai timeline lokal dan alarm sistem untuk berpindah pada batas jadwal tanpa membuka aplikasi.", 11, MUTED, false), marginTop(6));
        Button alarmButton = primaryButton(exactAlarmAllowed() ? "✓ Alarm jadwal presisi aktif" : "Aktifkan alarm jadwal presisi");
        alarmButton.setEnabled(!exactAlarmAllowed() || Build.VERSION.SDK_INT < 31);
        alarmButton.setOnClickListener(v -> requestExactAlarmAccess());
        automation.addView(alarmButton, marginTop(10));
        page.addView(automation, marginTop(16));

        Button recruitment = primaryButton("Recruitment Admin · Pendaftaran");
        recruitment.setOnClickListener(v -> { subPage = "recruitment"; renderCurrentTab(); });
        page.addView(recruitment, marginTop(12));
        Button support = ghostButton("Pusat Bantuan · Laporan Insiden & Saran");
        support.setOnClickListener(v -> { subPage = "support"; renderCurrentTab(); });
        page.addView(support, marginTop(8));

        scroll.addView(page);
        content.addView(scroll);
        updateDashboardValues();
    }

    private java.util.LinkedHashSet<String> favoriteStationIds() {
        java.util.LinkedHashSet<String> result = new java.util.LinkedHashSet<>();
        String raw = WidgetDataStore.prefs(this).getString("app_favorite_stations", "[]");
        try { JSONArray values = new JSONArray(raw); for (int i=0;i<values.length();i++) { String id=values.optString(i, ""); if (!id.isEmpty()) result.add(id); } }
        catch (Exception ignored) { }
        return result;
    }

    private boolean isFavoriteStation(String id) { return favoriteStationIds().contains(id); }

    private void toggleFavoriteStation(String id) {
        java.util.LinkedHashSet<String> values = favoriteStationIds();
        if (values.contains(id)) values.remove(id); else { if (values.size() >= 6) { new AlertDialog.Builder(this).setMessage("Maksimal 6 stasiun favorit agar dashboard tetap ringan.").setPositiveButton("OK", null).show(); return; } values.add(id); }
        JSONArray json = new JSONArray(); for (String value : values) json.put(value);
        WidgetDataStore.prefs(this).edit().putString("app_favorite_stations", json.toString()).apply();
        if (activeTab == 0) addFavoriteStationsToDashboardIfVisible();
    }

    private void addFavoriteStations(LinearLayout page) {
        page.addView(sectionLabel("STASIUN FAVORIT · PANTAU CEPAT"), marginTop(14));
        LinearLayout favorites = new LinearLayout(this); favorites.setOrientation(LinearLayout.HORIZONTAL);
        HorizontalScrollView horizontal = new HorizontalScrollView(this); horizontal.setHorizontalScrollBarEnabled(false); horizontal.setFillViewport(false);
        for (StationItem station : stations) {
            if (!isFavoriteStation(station.id)) continue;
            Button chip = ghostButton(station.code + "  ·  " + station.name);
            chip.setSingleLine(true); chip.setOnClickListener(v -> { selectedStation=station.id; WidgetDataStore.prefs(this).edit().putString("app_selected_station",selectedStation).apply(); renderCurrentTab(); refreshSelectedStation(); });
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-2, dp(42)); lp.rightMargin=dp(7); favorites.addView(chip,lp);
        }
        if (favorites.getChildCount()==0) favorites.addView(text("Belum ada favorit. Buka tab Stasiun lalu tekan ☆ untuk menyimpan hingga 6 stasiun.",10,MUTED,false));
        horizontal.addView(favorites); page.addView(horizontal, marginTop(6));
    }

    private void addFavoriteStationsToDashboardIfVisible() {
        // Re-rendering is deferred to the next ordinary tab update to avoid tearing a live form.
        if (activeTab == 0 && "".equals(subPage)) renderCurrentTab();
    }

    private void renderStations() {
        ScrollView scroll = new ScrollView(this);
        LinearLayout page = pageColumn();
        page.addView(text("Stasiun", 27, TEXT, true));
        page.addView(text("Pilih stasiun untuk melihat jadwal dan countdown.", 12, MUTED, false));
        EditText search = new EditText(this);
        search.setSingleLine(true);
        search.setHint("Cari nama atau kode stasiun");
        search.setTextColor(TEXT);
        search.setHintTextColor(MUTED);
        search.setBackground(roundBackground(0x33202020, 0x55FFFFFF, 16));
        search.setPadding(dp(14), dp(10), dp(14), dp(10));
        page.addView(search, marginTop(16));
        LinearLayout list = new LinearLayout(this); list.setOrientation(LinearLayout.VERTICAL);
        page.addView(list, marginTop(10));
        Runnable populate = () -> {
            list.removeAllViews();
            String query = search.getText().toString().toLowerCase(Locale.ROOT).trim();
            for (StationItem station : stations) {
                if (!query.isEmpty() && !(station.name.toLowerCase(Locale.ROOT).contains(query) || station.code.toLowerCase(Locale.ROOT).contains(query))) continue;
                LinearLayout row = glassCard(); row.setOrientation(LinearLayout.HORIZONTAL); row.setGravity(Gravity.CENTER_VERTICAL); row.setPadding(dp(14),dp(12),dp(14),dp(12));
                TextView code = text(station.code, 13, 0xFFFFFFFF, true); code.setGravity(Gravity.CENTER); code.setBackground(roundBackground(0x44303030,0x66FFFFFF,12)); code.setWidth(dp(54)); code.setHeight(dp(48));
                LinearLayout copy = new LinearLayout(this); copy.setOrientation(LinearLayout.VERTICAL); copy.setPadding(dp(12),0,0,0);
                copy.addView(text(station.name, 15, TEXT, true)); copy.addView(text(station.id.equals(selectedStation) ? "Sedang dipantau" : "Ketuk untuk melihat jadwal", 10, MUTED, false));
                row.addView(code); row.addView(copy, new LinearLayout.LayoutParams(0,-2,1f));
                TextView favorite = text(isFavoriteStation(station.id) ? "★" : "☆", 23, 0xFFF7F7F7, true);
                favorite.setGravity(Gravity.CENTER); favorite.setContentDescription(isFavoriteStation(station.id) ? "Hapus dari favorit" : "Tambahkan ke favorit");
                favorite.setPadding(dp(8), dp(4), dp(8), dp(4));
                favorite.setOnClickListener(v -> { toggleFavoriteStation(station.id); favorite.setText(isFavoriteStation(station.id) ? "★" : "☆"); favorite.setContentDescription(isFavoriteStation(station.id) ? "Hapus dari favorit" : "Tambahkan ke favorit"); });
                row.addView(favorite, new LinearLayout.LayoutParams(dp(42), dp(48)));
                if (station.id.equals(selectedStation)) row.addView(text("✓",18,0xFFFFFFFF,true));
                row.setOnClickListener(v -> { selectedStation=station.id; WidgetDataStore.prefs(this).edit().putString("app_selected_station",selectedStation).apply(); activeTab=0; renderCurrentTab(); refreshSelectedStation(); });
                list.addView(row, marginTop(8));
            }
            if (list.getChildCount()==0) list.addView(text("Stasiun tidak ditemukan.",12,MUTED,false));
        };
        search.addTextChangedListener(new android.text.TextWatcher(){public void beforeTextChanged(CharSequence s,int st,int c,int a){} public void onTextChanged(CharSequence s,int start,int before,int count){populate.run();} public void afterTextChanged(android.text.Editable e){}});
        populate.run();
        Button refresh = primaryButton("Perbarui daftar stasiun"); refresh.setOnClickListener(v -> refreshStations()); page.addView(refresh, marginTop(14));
        scroll.addView(page); content.addView(scroll);
    }

    private void renderAdminConsole(boolean director) {
        if (!adminToken.isEmpty() && ((director && "zero".equals(adminRole)) || (!director && !"zero".equals(adminRole)))) {
            String[] ids = new String[stations.size()]; String[] labels = new String[stations.size()];
            for (int i=0;i<stations.size();i++) { ids[i]=stations.get(i).id; labels[i]=stations.get(i).toString(); }
            if (ids.length == 0) { ids = new String[]{selectedStation}; labels = new String[]{selectedStation.toUpperCase(Locale.ROOT)}; }
            NativeManagementScreen management = new NativeManagementScreen(this, director, adminRole,
                adminStationId, adminToken, ids, labels, () -> { adminToken=""; adminRole=""; adminStationId=""; activeManagementScreen = null; renderCurrentTab(); });
            activeManagementScreen = management;
            content.addView(management, new FrameLayout.LayoutParams(-1, -1));
            return;
        }
        ScrollView scroll = new ScrollView(this);
        LinearLayout page = pageColumn();
        page.addView(text(director ? "Direktur" : "Admin", 27, TEXT, true));
        page.addView(text(director ? "Ruang kendali Direktur Depo Kereta." : "Pengelolaan operasional stasiun.", 12, MUTED, false));
        renderLoginForm(page, director);
        scroll.addView(page); content.addView(scroll);
    }

    public void pickScheduleBackupFile() {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        try { startActivityForResult(intent, REQUEST_RESTORE_SCHEDULE_BACKUP); }
        catch (Exception error) { if (activeManagementScreen != null) activeManagementScreen.importSchedulesJson(""); }
    }

    public void pickScheduleCsvFile() {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("text/*");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        try { startActivityForResult(intent, REQUEST_IMPORT_SCHEDULE_CSV); }
        catch (Exception error) { if (activeManagementScreen != null) activeManagementScreen.importSchedulesCsv(""); }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if ((requestCode != REQUEST_RESTORE_SCHEDULE_BACKUP && requestCode != REQUEST_IMPORT_SCHEDULE_CSV) || resultCode != RESULT_OK || data == null || data.getData() == null) return;
        if (activeManagementScreen == null) return;
        try (InputStream input = getContentResolver().openInputStream(data.getData()); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            if (input == null) throw new IllegalStateException("File tidak dapat dibaca.");
            byte[] buffer = new byte[8192]; int count;
            while ((count = input.read(buffer)) > 0) {
                if (output.size() + count > 5 * 1024 * 1024) throw new IllegalArgumentException("File backup melebihi 5 MB.");
                output.write(buffer, 0, count);
            }
            String raw = output.toString("UTF-8");
            if (requestCode == REQUEST_IMPORT_SCHEDULE_CSV) activeManagementScreen.importSchedulesCsv(raw);
            else activeManagementScreen.importSchedulesJson(raw);
        } catch (Exception error) {
            if (requestCode == REQUEST_IMPORT_SCHEDULE_CSV) activeManagementScreen.importSchedulesCsv("invalid");
            else activeManagementScreen.importSchedulesJson("invalid");
        }
    }

    private void renderLoginForm(LinearLayout page, boolean director) {
        LinearLayout card = glassCard(); card.setPadding(dp(16),dp(16),dp(16),dp(16));
        card.addView(text("AUTENTIKASI",10,0xDDFFFFFF,true));
        Spinner rolePicker = new Spinner(this);
        String[] roleNames = director ? new String[]{"Direktur"} : new String[]{"Admin Stasiun", "Admin Master"};
        String[] roleValues = director ? new String[]{"zero"} : new String[]{"station", "master"};
        ArrayAdapter<String> roleAdapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, roleNames);
        roleAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item); rolePicker.setAdapter(roleAdapter);
        if (!director) { card.addView(text("Jenis akun",11,MUTED,true), marginTop(12)); card.addView(rolePicker); }
        Spinner stationPicker = new Spinner(this);
        ArrayAdapter<StationItem> stationAdapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, stations);
        stationAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item); stationPicker.setAdapter(stationAdapter);
        if (!director) { card.addView(text("Stasiun",11,MUTED,true), marginTop(12)); card.addView(stationPicker); }
        EditText password = new EditText(this); password.setSingleLine(true); password.setHint("Password"); password.setInputType(129); styleInput(password);
        card.addView(password, marginTop(12));
        TextView status = text("Sesi login hanya disimpan selama aplikasi terbuka.",10,MUTED,false); card.addView(status, marginTop(6));
        Button login = primaryButton("Masuk"); card.addView(login, marginTop(14));
        login.setOnClickListener(v -> {
            login.setEnabled(false); status.setText("Memverifikasi akun…");
            String role = roleValues[director ? 0 : rolePicker.getSelectedItemPosition()];
            StationItem station = !director && stationPicker.getSelectedItem() instanceof StationItem ? (StationItem)stationPicker.getSelectedItem() : null;
            String stationId = role.equals("station") && station != null ? station.id : null;
            executor.execute(() -> {
                try {
                    JSONObject result = NativeAdminApi.login(role, stationId, password.getText().toString());
                    String token = result.optString("token", "");
                    if (token.isEmpty()) throw new IllegalStateException("Server tidak mengembalikan token sesi.");
                    runOnUiThread(() -> { adminToken=token; adminRole=role; adminStationId=stationId==null?"":stationId; password.setText(""); renderCurrentTab(); });
                } catch (Exception error) {
                    runOnUiThread(() -> { status.setText(error.getMessage()); login.setEnabled(true); });
                }
            });
        });
        page.addView(card, marginTop(18));
        if (!director) page.addView(infoCard("Admin Stasiun hanya dapat mengelola stasiunnya sendiri. Admin Master memiliki akses pengelolaan global sesuai izin server."), marginTop(12));
        else page.addView(infoCard("Akses Direktur diverifikasi oleh server. Password tidak ditanam di APK."), marginTop(12));
    }

    private boolean exactAlarmAllowed() {
        if (Build.VERSION.SDK_INT < 31) return true;
        AlarmManager alarm = (AlarmManager) getSystemService(ALARM_SERVICE);
        return alarm != null && alarm.canScheduleExactAlarms();
    }

    private void requestExactAlarmAccess() {
        if (Build.VERSION.SDK_INT < 31) {
            new AlertDialog.Builder(this).setTitle("Otomatisasi widget aktif")
                .setMessage("Android versi ini tidak memerlukan izin Alarm & pengingat khusus.")
                .setPositiveButton("Mengerti", null).show();
            return;
        }
        if (exactAlarmAllowed()) {
            WidgetBoundaryReceiver.scheduleNext(this);
            WidgetRefreshWorker.enqueueNow(this);
            new AlertDialog.Builder(this).setTitle("Alarm presisi aktif")
                .setMessage("Widget akan memakai alarm presisi saat memproses transisi yang sudah tersimpan.")
                .setPositiveButton("Tutup", null).show();
            return;
        }
        try {
            startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                Uri.parse("package:" + getPackageName())));
        } catch (Exception error) {
            new AlertDialog.Builder(this).setTitle("Izin diperlukan")
                .setMessage("Buka Pengaturan → Aplikasi → Akses aplikasi khusus → Alarm & pengingat, lalu izinkan Depo Kereta.")
                .setPositiveButton("Tutup", null).show();
        }
    }

    private void loadInitialData() { refreshStations(); refreshSelectedStation(); }

    private void refreshStations() {
        executor.execute(() -> {
            try {
                JSONObject response = WidgetDataStore.fetchStations();
                JSONArray array = response.getJSONArray("stations");
                ArrayList<StationItem> fresh = new ArrayList<>();
                for (int i=0;i<array.length();i++) { JSONObject item=array.optJSONObject(i); if(item==null)continue; String id=item.optString("id",""); if(id.isEmpty())continue; fresh.add(new StationItem(id,item.optString("name",id),item.optString("code",""))); }
                runOnUiThread(() -> { stations.clear(); stations.addAll(fresh); if(!stations.isEmpty() && stations.stream().noneMatch(s->s.id.equals(selectedStation))) selectedStation=stations.get(0).id; if(activeTab==1 || activeTab==0) renderCurrentTab(); });
            } catch (Exception ignored) { /* Use the already cached station list. */ }
        });
    }

    private void refreshSelectedStation() {
        if (fetching) return;
        fetching = true;
        executor.execute(() -> {
            try {
                JSONObject result = WidgetDataStore.fetch(selectedStation, "next");
                WidgetDataStore.savePayload(this, selectedStation, "next", result);
                WidgetBoundaryReceiver.scheduleNext(this);
                runOnUiThread(() -> { payload=result; fetching=false; updateWidgets(); if(activeTab==0) renderDashboard(); });
            } catch (Exception error) {
                JSONObject cached = WidgetDataStore.cachedPayload(this, selectedStation, "next");
                runOnUiThread(() -> { if(cached!=null) payload=cached; fetching=false; if(activeTab==0) renderDashboard(); });
            }
        });
    }

    private void updateWidgets() {
        AppWidgetManager manager = AppWidgetManager.getInstance(this);
        for (int id : TrainWidgetProvider.allWidgetIds(this)) TrainWidgetProvider.updateOne(this, manager, id);
    }

    private JSONObject currentSnapshot() {
        if (payload == null) return null;
        JSONArray timeline = payload.optJSONArray("timeline");
        if (timeline == null || timeline.length()==0) return payload;
        long now=System.currentTimeMillis(); JSONObject latest=null; long latestAt=Long.MIN_VALUE;
        for(int i=0;i<timeline.length();i++) {
            JSONObject item=timeline.optJSONObject(i); if(item==null)continue;
            long at=parseIso(item.optString("displayAt",""));
            if(at>0 && at<=now+250 && at>=latestAt){latest=item;latestAt=at;}
        }
        return latest==null ? payload : latest;
    }

    private void updateDashboardValues() {
        if (activeTab != 0 || trainTitle == null) return;
        JSONObject snap=currentSnapshot();
        if(snap==null)return;
        JSONObject train=snap.optJSONObject("train"), event=snap.optJSONObject("event");
        String key=snap.optString("displayAt","");
        if(!key.equals(lastSnapshotKey)) {
            lastSnapshotKey=key;
            if(train!=null) trainTitle.setText(train.optString("no","") + " · " + train.optString("name","Kereta berikutnya"));
            if(train!=null) trainMeta.setText(train.optString("relation","") + "  ·  " + train.optString("status","REGULER"));
            if(event!=null) eventLabel.setText(event.optString("label","BERIKUTNYA") + "  ·  " + event.optString("time","—") + " WIB");
        }
        if(event!=null) {
            long target=parseIso(event.optString("targetAt",""));
            long seconds=target<=0?0:Math.max(0,(target-System.currentTimeMillis()+999)/1000);
            countdown.setText(formatCountdown(seconds));
            dataState.setText("TARGET " + event.optString("time","—") + " WIB  ·  "+(payload.optBoolean("available",true)?"DATA ONLINE/CACHE":"JADWAL TIDAK TERSEDIA"));
            if(target>0 && target<=System.currentTimeMillis()+250) {
                JSONObject due=currentSnapshot();
                if(due!=null && !due.optString("displayAt","").equals(key)) { lastSnapshotKey=""; updateDashboardValues(); }
            }
        }
    }

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if(activeTab==0) updateDashboardValues();
            handler.postDelayed(this,1000L);
        }
    };

    private View timelineRow(JSONObject train, JSONObject event) {
        LinearLayout row=glassCard(); row.setPadding(dp(13),dp(10),dp(13),dp(10));
        TextView time=text(event.optString("time","—"),13,0xFFEDEDED,true); row.addView(time);
        row.addView(text(train.optString("no","")+" · "+train.optString("name","Kereta"),14,TEXT,true),marginTop(4));
        row.addView(text(event.optString("label","BERIKUTNYA")+" · "+train.optString("relation",""),10,MUTED,false),marginTop(3));
        return row;
    }

    private LinearLayout pageColumn() { LinearLayout box=new LinearLayout(this); box.setOrientation(LinearLayout.VERTICAL); box.setPadding(dp(2),dp(10),dp(2),dp(26)); return box; }
    private LinearLayout glassCard() { LinearLayout box=new LinearLayout(this); box.setOrientation(LinearLayout.VERTICAL); box.setBackground(roundBackground(0x3A252525,0x68FFFFFF,24)); box.setElevation(dp(5)); return box; }
    private TextView infoCard(String value) { TextView text=text(value,11,MUTED,false); text.setPadding(dp(14),dp(13),dp(14),dp(13)); text.setBackground(roundBackground(0x22101010,0x44FFFFFF,18)); return text; }
    private TextView sectionLabel(String value) { TextView t=text(value,10,0xDDFFFFFF,true); t.setLetterSpacing(.10f); return t; }
    private TextView text(String value,int size,int color,boolean bold) { TextView t=new TextView(this); t.setText(value); t.setTextSize(size); t.setTextColor(color); if(bold)t.setTypeface(Typeface.DEFAULT,Typeface.BOLD); t.setGravity(Gravity.CENTER_VERTICAL); return t; }
    private Button smallButton(String label) { Button b=new Button(this); b.setText(label); b.setTextColor(TEXT); b.setTextSize(18); b.setAllCaps(false); b.setBackground(roundBackground(0x33202020,0x77FFFFFF,15)); return b; }
    private Button primaryButton(String label) { Button b=new Button(this); b.setText(label); b.setTextColor(Color.WHITE); b.setTextSize(13); b.setAllCaps(false); b.setTypeface(Typeface.DEFAULT,Typeface.BOLD); b.setBackground(roundBackground(0xCC202020,0x88FFFFFF,15)); return b; }
    private Button ghostButton(String label) { Button b=new Button(this); b.setText(label); b.setTextColor(0xFFFFFFFF); b.setAllCaps(false); b.setBackground(roundBackground(0x22101010,0x44FFFFFF,14)); return b; }
    private void styleInput(EditText input) { input.setTextColor(TEXT); input.setHintTextColor(0xFFB8B8B8); input.setPadding(dp(13),dp(10),dp(13),dp(10)); input.setBackground(roundBackground(0x22101010,0x55FFFFFF,14)); }
    private LinearLayout.LayoutParams marginTop(int top) { LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2); p.topMargin=dp(top); return p; }
    private GradientDrawable roundBackground(int fill,int stroke,int radius) {
        int top = liftColor(fill, 0.075f);
        GradientDrawable d = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[]{top, fill});
        d.setDither(true);
        d.setCornerRadius(dp(radius));
        d.setStroke(dp(1), stroke);
        return d;
    }
    private int liftColor(int color, float amount) {
        int add = Math.round(255f * amount);
        return Color.argb(Color.alpha(color), Math.min(255, Color.red(color) + add),
            Math.min(255, Color.green(color) + add), Math.min(255, Color.blue(color) + add));
    }
    private View ambientGlow(int centerColor, int edgeColor) {
        View glow = new View(this);
        GradientDrawable drawable = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[]{centerColor, edgeColor});
        drawable.setGradientType(GradientDrawable.RADIAL_GRADIENT);
        drawable.setGradientRadius(dp(210));
        drawable.setDither(true);
        glow.setBackground(drawable);
        glow.setClickable(false);
        glow.setFocusable(false);
        return glow;
    }
    private GradientDrawable neutralBackground() {
        android.content.SharedPreferences prefs = WidgetDataStore.prefs(this);
        int start = safeColor(prefs.getString("app_background_start", "#080808"), 0xFF080808);
        int end = safeColor(prefs.getString("app_background_end", "#202020"), 0xFF202020);
        int middle = blendColor(start, end, 0.46f);
        GradientDrawable drawable = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
            new int[]{start, middle, end});
        drawable.setGradientType(GradientDrawable.LINEAR_GRADIENT);
        return drawable;
    }

    private int safeColor(String value, int fallback) {
        try { return Color.parseColor(value); } catch (Exception ignored) { return fallback; }
    }

    private int blendColor(int first, int second, float ratio) {
        float inverse = 1f - ratio;
        return Color.rgb(
            Math.round(Color.red(first) * inverse + Color.red(second) * ratio),
            Math.round(Color.green(first) * inverse + Color.green(second) * ratio),
            Math.round(Color.blue(first) * inverse + Color.blue(second) * ratio));
    }

    private static final String[][] BACKGROUND_PRESETS = {
        {"Obsidian", "#080808", "#202020"},
        {"Midnight", "#101827", "#2D4566"}, {"Deep Navy", "#101A3B", "#293F78"},
        {"Ocean", "#082B3B", "#176B84"}, {"Blue Current", "#0B2937", "#237D8B"},
        {"Teal", "#0B302B", "#1C6A61"}, {"Jade", "#102B32", "#286B65"},
        {"Forest", "#10291F", "#3B6040"}, {"Olive", "#252D1B", "#66663C"},
        {"Indigo", "#171C43", "#45417D"}, {"Cobalt", "#10294B", "#2A5FA0"},
        {"Violet", "#281B42", "#624582"}, {"Plum", "#32192F", "#7C426B"},
        {"Rose", "#351E30", "#8D4964"}, {"Burgundy", "#2C1724", "#713449"},
        {"Ember", "#3A1D17", "#A05231"}, {"Terracotta", "#3C241B", "#8F5B3E"},
        {"Amber", "#392813", "#89622D"}, {"Cocoa", "#302018", "#76533C"},
        {"Graphite", "#171F2B", "#4D5A6B"}, {"Steel", "#172A3A", "#456780"},
        {"Arctic", "#153147", "#477B95"}, {"Aurora", "#102B36", "#37656B"},
        {"Sakura", "#382033", "#805878"}
    };

    private void applyAppBackground(String startHex, String endHex) {
        applyAppBackgroundInternal(startHex, endHex, true);
    }

    private void applyGlobalAppBackground(String startHex, String endHex) {
        applyAppBackgroundInternal(startHex, endHex, false);
    }

    private void applyAppBackgroundInternal(String startHex, String endHex, boolean personalOverride) {
        int start = safeColor(startHex, 0xFF080808);
        int end = safeColor(endHex, 0xFF202020);
        android.content.SharedPreferences.Editor editor = WidgetDataStore.prefs(this).edit();
        editor.putString("app_background_start", String.format(Locale.US, "#%06X", start & 0xFFFFFF));
        editor.putString("app_background_end", String.format(Locale.US, "#%06X", end & 0xFFFFFF));
        editor.putBoolean("app_background_custom", personalOverride);
        editor.apply();
        root.setBackground(neutralBackground());
        if (navGlassBar != null) {
            navGlassBar.setupWith(appBlurTarget, 0.8f, true)
                .setFrameClearDrawable(root.getBackground()).setBlurRadius(30f).setOverlayColor(0x3F101010);
        }
        if (navLens != null) {
            navLens.setupWith(appBlurTarget, 0.96f, true)
                .setFrameClearDrawable(root.getBackground()).setBlurRadius(36f).setOverlayColor(0x48101010);
        }
        if (navBar != null) navBar.invalidate();
    }

    private void loadGlobalAppTheme() {
        android.content.SharedPreferences prefs = WidgetDataStore.prefs(this);
        boolean hasOverrideFlag = prefs.contains("app_background_custom");
        boolean hasLegacyPersonalTheme = prefs.contains("app_background_start") || prefs.contains("app_background_end");
        if (!hasOverrideFlag && hasLegacyPersonalTheme) {
            prefs.edit().putBoolean("app_background_custom", true).apply();
        }
        if (prefs.getBoolean("app_background_custom", false)) return;
        executor.execute(() -> {
            try {
                JSONObject result = NativeAdminApi.runPublicAction("getNativeAppTheme", new JSONObject());
                JSONObject theme = result.optJSONObject("theme");
                if (theme == null) return;
                String start = theme.optString("start", "#080808");
                String end = theme.optString("end", "#202020");
                runOnUiThread(() -> {
                    if (!WidgetDataStore.prefs(this).getBoolean("app_background_custom", false)) applyGlobalAppBackground(start, end);
                });
            } catch (Exception ignored) {
                // Keep the last cached appearance while offline or before the global theme is configured.
            }
        });
    }

    private void showBackgroundSettings() {
        android.content.SharedPreferences prefs = WidgetDataStore.prefs(this);
        String initialStart = prefs.getString("app_background_start", "#080808");
        String initialEnd = prefs.getString("app_background_end", "#202020");
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(dp(18), dp(8), dp(18), dp(8));
        ScrollView scroll = new ScrollView(this);
        LinearLayout all = new LinearLayout(this);
        all.setOrientation(LinearLayout.VERTICAL);
        TextView description = text("Pilih background aplikasi. Material Liquid Glass tetap netral dan transparan.", 12, MUTED, false);
        all.addView(description, marginTop(3));
        TextView section = sectionLabel("PRESET BACKGROUND");
        section.setPadding(0, dp(16), 0, dp(8));
        all.addView(section);
        final EditText startInput = new EditText(this);
        startInput.setSingleLine(true); startInput.setText(initialStart); startInput.setHint("#080808"); styleInput(startInput);
        final EditText endInput = new EditText(this);
        endInput.setSingleLine(true); endInput.setText(initialEnd); endInput.setHint("#202020"); styleInput(endInput);
        for (int i = 0; i < BACKGROUND_PRESETS.length; i += 2) {
            LinearLayout row = new LinearLayout(this);
            row.setOrientation(LinearLayout.HORIZONTAL);
            for (int j = i; j < Math.min(i + 2, BACKGROUND_PRESETS.length); j++) {
                final String[] preset = BACKGROUND_PRESETS[j];
                TextView choice = text(preset[0], 12, TEXT, true);
                choice.setGravity(Gravity.CENTER);
                choice.setPadding(dp(8), dp(12), dp(8), dp(12));
                GradientDrawable swatch = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                    new int[]{safeColor(preset[1], 0xFF080808), safeColor(preset[2], 0xFF202020)});
                swatch.setCornerRadius(dp(14)); swatch.setStroke(dp(1), 0x66FFFFFF);
                choice.setBackground(swatch);
                LinearLayout.LayoutParams choiceParams = new LinearLayout.LayoutParams(0, dp(54), 1f);
                if (j > i) choiceParams.leftMargin = dp(8);
                if (j == i + 1) choiceParams.rightMargin = 0;
                choice.setOnClickListener(v -> {
                    applyAppBackground(preset[1], preset[2]);
                    startInput.setText(preset[1]);
                    endInput.setText(preset[2]);
                });
                row.addView(choice, choiceParams);
            }
            LinearLayout.LayoutParams rowParams = new LinearLayout.LayoutParams(-1, -2);
            rowParams.bottomMargin = dp(8);
            all.addView(row, rowParams);
        }
        TextView custom = sectionLabel("WARNA CUSTOM · HEX");
        custom.setPadding(0, dp(12), 0, dp(7));
        all.addView(custom);
        all.addView(startInput, marginTop(4));
        all.addView(endInput, marginTop(8));
        Button useGlobal = ghostButton("Gunakan tema global Direktur");
        useGlobal.setOnClickListener(v -> { WidgetDataStore.prefs(this).edit().putBoolean("app_background_custom", false).apply(); loadGlobalAppTheme(); });
        all.addView(useGlobal, marginTop(12));
        scroll.addView(all);
        panel.addView(scroll, new LinearLayout.LayoutParams(-1, dp(430)));
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle("Pengaturan tampilan")
            .setView(panel)
            .setNegativeButton("Tutup", null)
            .setPositiveButton("Terapkan warna custom", null)
            .create();
        dialog.setOnShowListener(ignored -> dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            String start = startInput.getText().toString().trim();
            String end = endInput.getText().toString().trim();
            try {
                if (!start.matches("#?[0-9A-Fa-f]{6}") || !end.matches("#?[0-9A-Fa-f]{6}")) {
                    throw new IllegalArgumentException("Gunakan format HEX, misalnya #080808.");
                }
                if (!start.startsWith("#")) start = "#" + start;
                if (!end.startsWith("#")) end = "#" + end;
                applyAppBackground(start, end);
                dialog.dismiss();
            } catch (Exception error) {
                new AlertDialog.Builder(this).setMessage(error.getMessage()).setPositiveButton("OK", null).show();
            }
        }));
        dialog.show();
    }

    private int dp(int value) { return Math.round(value*getResources().getDisplayMetrics().density); }
    private long parseIso(String value) { try{return Instant.parse(value).toEpochMilli();}catch(Exception ignored){return -1L;} }
    private String formatCountdown(long sec) { long h=sec/3600,m=(sec%3600)/60,s=sec%60; return h>0?String.format(Locale.US,"%02d:%02d:%02d",h,m,s):String.format(Locale.US,"%02d:%02d",m,s); }

    @Override protected void onResume() {
        super.onResume();
        WidgetBoundaryReceiver.scheduleNext(this);
        WidgetRefreshWorker.enqueueNow(this);
        refreshSelectedStation();
        if (root != null && activeTab == 0 && exactAlarmAllowed()) renderCurrentTab();
    }
    @Override protected void onPause() { super.onPause(); }
    @Override public void onBackPressed() { if(!subPage.isEmpty()){subPage="";renderCurrentTab();}else if(activeTab!=0){setActiveTab(0);}else super.onBackPressed(); }
    @Override protected void onDestroy() { handler.removeCallbacks(tick); executor.shutdownNow(); super.onDestroy(); }
}
