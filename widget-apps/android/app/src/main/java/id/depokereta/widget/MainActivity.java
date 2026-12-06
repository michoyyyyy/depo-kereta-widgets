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
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {
    private static final int TEXT = 0xFFF5F7FF;
    private static final int MUTED = 0xFFB1BBD0;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final ExecutorService executor = Executors.newFixedThreadPool(3);
    private final ArrayList<StationItem> stations = new ArrayList<>();
    private LinearLayout root, navBar;
    private FrameLayout content;
    private TextView trainTitle, trainMeta, countdown, eventLabel, dataState;
    private int activeTab = 0;
    private String selectedStation = "delanggu";
    private String selectedTheme = "violet";
    private JSONObject payload;
    private String lastSnapshotKey = "";
    private String adminToken = "";
    private String adminRole = "";
    private String adminStationId = "";
    private boolean fetching = false;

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
        selectedTheme = WidgetDataStore.prefs(this).getString("theme", "midnight");
        selectedStation = WidgetDataStore.prefs(this).getString("app_selected_station", "delanggu");
        WidgetRefreshWorker.schedulePeriodic(this);
        buildShell();
        renderCurrentTab();
        loadInitialData();
        handler.post(tick);
    }

    private void buildShell() {
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(16), dp(8), dp(16), dp(8));
        root.setBackground(gradientBackground(selectedTheme));

        LinearLayout top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(dp(2), dp(8), dp(2), dp(12));
        TextView brand = text("DEPO KERETA", 17, TEXT, true);
        brand.setLetterSpacing(.09f);
        top.addView(brand, new LinearLayout.LayoutParams(0, dp(42), 1f));
        TextView version = text("ONE APP · NATIVE 0.5.0", 9, 0xFFC8C1E6, true);
        version.setPadding(dp(10), 0, dp(10), 0);
        top.addView(version);
        Button appearance = smallButton("◈");
        appearance.setOnClickListener(v -> showAppearancePicker());
        top.addView(appearance, new LinearLayout.LayoutParams(dp(42), dp(40)));
        root.addView(top);

        content = new FrameLayout(this);
        root.addView(content, new LinearLayout.LayoutParams(-1, 0, 1f));
        navBar = buildNavBar();
        LinearLayout.LayoutParams navParams = new LinearLayout.LayoutParams(-1, dp(76));
        navParams.setMargins(0, dp(8), 0, dp(2));
        root.addView(navBar, navParams);
        setContentView(root);
    }

    private LinearLayout buildNavBar() {
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER);
        bar.setPadding(dp(6), dp(6), dp(6), dp(6));
        // Native translucent capsule with a light-catching rim and a selected glass lens.
        GradientDrawable glass = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
            new int[]{0x995A5B91, 0x883B426C, 0xAA17233E});
        glass.setCornerRadius(dp(34));
        glass.setStroke(dp(1), 0x99FFFFFF);
        bar.setBackground(glass);
        if (Build.VERSION.SDK_INT >= 23) {
            GradientDrawable rim = new GradientDrawable();
            rim.setColor(0x00FFFFFF);
            rim.setCornerRadius(dp(34));
            rim.setStroke(dp(1), 0x66FFFFFF);
            bar.setForeground(rim);
        }
        bar.setElevation(dp(16));
        String[] labels = {"Dashboard", "Stasiun", "Admin", "Direktur"};
        int[] icons = {R.drawable.ic_nav_dashboard, R.drawable.ic_nav_station, R.drawable.ic_nav_admin, R.drawable.ic_nav_director};
        for (int i = 0; i < labels.length; i++) {
            final int tab = i;
            LinearLayout item = new LinearLayout(this);
            item.setOrientation(LinearLayout.VERTICAL);
            item.setGravity(Gravity.CENTER);
            item.setPadding(dp(4), dp(4), dp(4), dp(4));
            item.setFocusable(true);
            item.setClickable(true);
            updateNavItem(item, i, icons[i], labels[i]);
            item.setOnClickListener(v -> {
                activeTab = tab;
                renderCurrentTab();
            });
            bar.addView(item, new LinearLayout.LayoutParams(0, -1, 1f));
        }
        return bar;
    }

    private void updateNavItem(LinearLayout item, int index, int iconResource, String label) {
        boolean active = index == activeTab;
        GradientDrawable fill = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
            active ? new int[]{0x775C4BA0, 0x66514495} : new int[]{0x00FFFFFF, 0x00FFFFFF});
        fill.setCornerRadius(dp(25));
        if (active) fill.setStroke(dp(1), 0x55FFFFFF);
        item.setBackground(fill);
        item.setContentDescription(label + (active ? ", dipilih" : ""));
        item.removeAllViews();
        ImageView glyph = new ImageView(this);
        glyph.setImageResource(iconResource);
        glyph.setColorFilter(active ? Color.WHITE : 0xFFC2B9DD);
        glyph.setContentDescription(null);
        LinearLayout.LayoutParams iconParams = new LinearLayout.LayoutParams(dp(22), dp(22));
        iconParams.bottomMargin = dp(3);
        TextView caption = text(label, 10, active ? Color.WHITE : 0xFFC2B9DD, active);
        caption.setGravity(Gravity.CENTER);
        item.addView(glyph, iconParams);
        item.addView(caption);
    }

    private void renderCurrentTab() {
        if (content == null) return;
        content.removeAllViews();
        if (activeTab == 0) renderDashboard();
        else if (activeTab == 1) renderStations();
        else if (activeTab == 2) renderAdminConsole(false);
        else renderAdminConsole(true);
        for (int i = 0; i < navBar.getChildCount(); i++) {
            LinearLayout item = (LinearLayout) navBar.getChildAt(i);
            String[] labels = {"Dashboard", "Stasiun", "Admin", "Direktur"};
            int[] icons = {R.drawable.ic_nav_dashboard, R.drawable.ic_nav_station, R.drawable.ic_nav_admin, R.drawable.ic_nav_director};
            updateNavItem(item, i, icons[i], labels[i]);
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

        LinearLayout schedule = glassCard();
        schedule.setPadding(dp(18), dp(18), dp(18), dp(18));
        eventLabel = text("MENUNGGU JADWAL", 10, 0xFFD2C2FF, true);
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
        timerPanel.setBackground(roundBackground(0xB20B1025, 0x55FFFFFF, 22));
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
        automation.addView(text("OTOMATISASI WIDGET", 10, 0xFFD2C2FF, true));
        automation.addView(text("Widget bawaan aplikasi memakai timeline lokal dan alarm sistem untuk berpindah pada batas jadwal tanpa membuka aplikasi.", 11, MUTED, false), marginTop(6));
        Button alarmButton = primaryButton(exactAlarmAllowed() ? "✓ Alarm jadwal presisi aktif" : "Aktifkan alarm jadwal presisi");
        alarmButton.setEnabled(!exactAlarmAllowed() || Build.VERSION.SDK_INT < 31);
        alarmButton.setOnClickListener(v -> requestExactAlarmAccess());
        automation.addView(alarmButton, marginTop(10));
        page.addView(automation, marginTop(16));

        scroll.addView(page);
        content.addView(scroll);
        updateDashboardValues();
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
        search.setBackground(roundBackground(0x552D3550, 0x55FFFFFF, 16));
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
                TextView code = text(station.code, 13, 0xFFE2D8FF, true); code.setGravity(Gravity.CENTER); code.setBackground(roundBackground(0x665B4B90,0x66FFFFFF,12)); code.setWidth(dp(54)); code.setHeight(dp(48));
                LinearLayout copy = new LinearLayout(this); copy.setOrientation(LinearLayout.VERTICAL); copy.setPadding(dp(12),0,0,0);
                copy.addView(text(station.name, 15, TEXT, true)); copy.addView(text(station.id.equals(selectedStation) ? "Sedang dipantau" : "Ketuk untuk melihat jadwal", 10, MUTED, false));
                row.addView(code); row.addView(copy, new LinearLayout.LayoutParams(0,-2,1f));
                if (station.id.equals(selectedStation)) row.addView(text("✓",18,0xFFB7F6DE,true));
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
        ScrollView scroll = new ScrollView(this);
        LinearLayout page = pageColumn();
        page.addView(text(director ? "Direktur" : "Admin", 27, TEXT, true));
        page.addView(text(director ? "Ruang kendali Direktur Depo Kereta." : "Pengelolaan operasional stasiun.", 12, MUTED, false));
        if (!adminToken.isEmpty() && ((director && "zero".equals(adminRole)) || (!director && !"zero".equals(adminRole)))) {
            renderActionConsole(page, director);
        } else {
            renderLoginForm(page, director);
        }
        scroll.addView(page); content.addView(scroll);
    }

    private void renderLoginForm(LinearLayout page, boolean director) {
        LinearLayout card = glassCard(); card.setPadding(dp(16),dp(16),dp(16),dp(16));
        card.addView(text("AUTENTIKASI",10,0xFFD2C2FF,true));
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
        else page.addView(infoCard("Akses Direktur memakai role zero dan diverifikasi oleh server. Password tidak ditanam di APK."), marginTop(12));
    }

    private void renderActionConsole(LinearLayout page, boolean director) {
        LinearLayout card = glassCard(); card.setPadding(dp(16),dp(16),dp(16),dp(16));
        card.addView(text("SESI AKTIF · " + (director ? "DIREKTUR" : adminRole.toUpperCase(Locale.ROOT)),10,0xFFB7F6DE,true));
        card.addView(text(director ? "Aksi global dan Recruitment" : "Aksi operasional admin", 18, TEXT, true), marginTop(6));
        String[] actions = director
            ? new String[]{"getRecruitmentAdminData", "saveRecruitmentSettings", "listRecruitmentApplications", "updateRecruitmentApplicationStatus", "deleteRecruitmentApplication", "resendRecruitmentDecisionEmail", "saveSetting", "saveStation", "createStation", "deleteStation", "setStationPassword"}
            : new String[]{"saveSchedules", "saveBanner", "setStationPassword"};
        Spinner actionPicker = new Spinner(this);
        ArrayAdapter<String> actionAdapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, actions);
        actionAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item); actionPicker.setAdapter(actionAdapter);
        card.addView(text("Operasi native",11,MUTED,true), marginTop(14)); card.addView(actionPicker);
        EditText payloadInput = new EditText(this); payloadInput.setGravity(Gravity.TOP|Gravity.START); payloadInput.setMinLines(5); payloadInput.setMaxLines(10); payloadInput.setHint("Payload JSON untuk operasi yang dipilih…"); payloadInput.setInputType(147457); styleInput(payloadInput);
        card.addView(payloadInput, marginTop(10));
        TextView status = text("Payload diproses oleh API dengan pemeriksaan role dan izin di server.",10,MUTED,false); card.addView(status, marginTop(7));
        Button run = primaryButton("Jalankan operasi"); card.addView(run, marginTop(12));
        run.setOnClickListener(v -> {
            JSONObject data;
            try { data = payloadInput.getText().length()==0 ? new JSONObject() : new JSONObject(payloadInput.getText().toString()); }
            catch (Exception invalid) { status.setText("JSON tidak valid: " + invalid.getMessage()); return; }
            String action = String.valueOf(actionPicker.getSelectedItem());
            if (action.equals("saveSchedules") && data.optJSONArray("schedules") == null) { status.setText("Ditolak: saveSchedules wajib mengirim array schedules. Tidak ada jadwal yang diubah."); return; }
            if (adminRole.equals("station") && data.has("stationId") && !adminStationId.equals(data.optString("stationId"))) { status.setText("Ditolak: sesi Admin Stasiun hanya boleh mengelola " + adminStationId + "."); return; }
            run.setEnabled(false); status.setText("Mengirim operasi…");
            executor.execute(() -> {
                try { JSONObject response = NativeAdminApi.runAction(action, data, adminToken); runOnUiThread(() -> { status.setText("Berhasil: " + response.toString()); run.setEnabled(true); }); }
                catch (Exception error) { runOnUiThread(() -> { status.setText("Gagal: " + error.getMessage()); run.setEnabled(true); }); }
            });
        });
        Button logout = ghostButton("Keluar dari sesi"); card.addView(logout, marginTop(8));
        logout.setOnClickListener(v -> { adminToken=""; adminRole=""; adminStationId=""; renderCurrentTab(); });
        page.addView(card, marginTop(18));
        page.addView(infoCard("Aplikasi ini tidak memuat website. Operasi admin dikirim langsung dari komponen native ke API server, yang tetap memvalidasi sesi dan hak akses."), marginTop(12));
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
        TextView time=text(event.optString("time","—"),13,0xFFE5DFFF,true); row.addView(time);
        row.addView(text(train.optString("no","")+" · "+train.optString("name","Kereta"),14,TEXT,true),marginTop(4));
        row.addView(text(event.optString("label","BERIKUTNYA")+" · "+train.optString("relation",""),10,MUTED,false),marginTop(3));
        return row;
    }

    private LinearLayout pageColumn() { LinearLayout box=new LinearLayout(this); box.setOrientation(LinearLayout.VERTICAL); box.setPadding(dp(2),dp(8),dp(2),dp(22)); return box; }
    private LinearLayout glassCard() { LinearLayout box=new LinearLayout(this); box.setOrientation(LinearLayout.VERTICAL); box.setBackground(roundBackground(0x7F26324C,0x55FFFFFF,24)); box.setElevation(dp(2)); return box; }
    private TextView infoCard(String value) { TextView text=text(value,11,MUTED,false); text.setPadding(dp(14),dp(13),dp(14),dp(13)); text.setBackground(roundBackground(0x55313B58,0x44FFFFFF,18)); return text; }
    private TextView sectionLabel(String value) { TextView t=text(value,10,0xFFD2C2FF,true); t.setLetterSpacing(.10f); return t; }
    private TextView text(String value,int size,int color,boolean bold) { TextView t=new TextView(this); t.setText(value); t.setTextSize(size); t.setTextColor(color); if(bold)t.setTypeface(Typeface.DEFAULT,Typeface.BOLD); t.setGravity(Gravity.CENTER_VERTICAL); return t; }
    private Button smallButton(String label) { Button b=new Button(this); b.setText(label); b.setTextColor(TEXT); b.setTextSize(18); b.setAllCaps(false); b.setBackground(roundBackground(0x553D3B66,0x77FFFFFF,15)); return b; }
    private Button primaryButton(String label) { Button b=new Button(this); b.setText(label); b.setTextColor(Color.WHITE); b.setTextSize(13); b.setAllCaps(false); b.setTypeface(Typeface.DEFAULT,Typeface.BOLD); b.setBackground(roundBackground(0xFF6451A5,0x88FFFFFF,15)); return b; }
    private Button ghostButton(String label) { Button b=new Button(this); b.setText(label); b.setTextColor(0xFFE6DFFF); b.setAllCaps(false); b.setBackground(roundBackground(0x333D3B66,0x44FFFFFF,14)); return b; }
    private void styleInput(EditText input) { input.setTextColor(TEXT); input.setHintTextColor(0xFF8F9AB5); input.setPadding(dp(13),dp(10),dp(13),dp(10)); input.setBackground(roundBackground(0x55303A55,0x55FFFFFF,14)); }
    private LinearLayout.LayoutParams marginTop(int top) { LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2); p.topMargin=dp(top); return p; }
    private GradientDrawable roundBackground(int fill,int stroke,int radius) { GradientDrawable d=new GradientDrawable(); d.setColor(fill); d.setCornerRadius(dp(radius)); d.setStroke(dp(1),stroke); return d; }
    private GradientDrawable gradientBackground(String key) { int[] c=themeColors(key); return new GradientDrawable(GradientDrawable.Orientation.TL_BR,new int[]{c[0],c[1],blend(c[0],c[1],0.5f)}); }
    private int blend(int a,int b,float f) { return Color.rgb((int)(Color.red(a)*(1-f)+Color.red(b)*f),(int)(Color.green(a)*(1-f)+Color.green(b)*f),(int)(Color.blue(a)*(1-f)+Color.blue(b)*f)); }
    private int dp(int value) { return Math.round(value*getResources().getDisplayMetrics().density); }
    private long parseIso(String value) { try{return Instant.parse(value).toEpochMilli();}catch(Exception ignored){return -1L;} }
    private String formatCountdown(long sec) { long h=sec/3600,m=(sec%3600)/60,s=sec%60; return h>0?String.format(Locale.US,"%02d:%02d:%02d",h,m,s):String.format(Locale.US,"%02d:%02d",m,s); }

    private void showAppearancePicker() {
        new AlertDialog.Builder(this).setTitle("Warna latar aplikasi")
            .setItems(WidgetDataStore.THEME_LABELS,(dialog,which)->{
                selectedTheme=WidgetDataStore.THEME_KEYS[which];
                WidgetDataStore.prefs(this).edit().putString("theme",selectedTheme).apply();
                root.setBackground(gradientBackground(selectedTheme));
                updateWidgets();
            }).setNegativeButton("Tutup",null).show();
    }

    private int[] themeColors(String key) {
        switch(key) {
            case "midnight": return new int[]{0xFF101827,0xFF2D4566};
            case "deep_navy": return new int[]{0xFF101A3B,0xFF293F78};
            case "ocean": return new int[]{0xFF082B3B,0xFF176B84};
            case "blue_current": return new int[]{0xFF0B2937,0xFF237D8B};
            case "teal": return new int[]{0xFF0B302B,0xFF1C6A61};
            case "jade": return new int[]{0xFF102B32,0xFF286B65};
            case "forest": return new int[]{0xFF10291F,0xFF3B6040};
            case "olive": return new int[]{0xFF252D1B,0xFF66663C};
            case "indigo": return new int[]{0xFF171C43,0xFF45417D};
            case "cobalt": return new int[]{0xFF10294B,0xFF2A5FA0};
            case "violet": return new int[]{0xFF281B42,0xFF624582};
            case "plum": return new int[]{0xFF32192F,0xFF7C426B};
            case "rose": return new int[]{0xFF351E30,0xFF8D4964};
            case "burgundy": return new int[]{0xFF2C1724,0xFF713449};
            case "ember": return new int[]{0xFF3A1D17,0xFFA05231};
            case "terracotta": return new int[]{0xFF3C241B,0xFF8F5B3E};
            case "amber": return new int[]{0xFF392813,0xFF89622D};
            case "cocoa": return new int[]{0xFF302018,0xFF76533C};
            case "graphite": return new int[]{0xFF171F2B,0xFF4D5A6B};
            case "steel": return new int[]{0xFF172A3A,0xFF456780};
            case "arctic": return new int[]{0xFF153147,0xFF477B95};
            case "aurora": return new int[]{0xFF102B36,0xFF37656B};
            case "sakura": return new int[]{0xFF382033,0xFF805878};
            default: return new int[]{0xFF101827,0xFF2D4566};
        }
    }

    @Override protected void onResume() {
        super.onResume();
        WidgetBoundaryReceiver.scheduleNext(this);
        WidgetRefreshWorker.enqueueNow(this);
        refreshSelectedStation();
        if (root != null && activeTab == 0 && exactAlarmAllowed()) renderCurrentTab();
    }
    @Override protected void onPause() { super.onPause(); }
    @Override public void onBackPressed() { if(activeTab!=0){activeTab=0;renderCurrentTab();}else super.onBackPressed(); }
    @Override protected void onDestroy() { handler.removeCallbacks(tick); executor.shutdownNow(); super.onDestroy(); }
}
