package id.depokereta.widget;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DatePickerDialog;
import android.app.TimePickerDialog;
import android.content.Intent;
import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Locale;
import java.util.Calendar;
import java.util.TimeZone;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.function.Consumer;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Fully native, role-aware Admin and Director workspace. */
public final class NativeManagementScreen extends LinearLayout {
    private final Activity activity;
    private final boolean director;
    private final String role;
    private final String token;
    private final String lockedStationId;
    private final String[] stationIds;
    private final String[] stationLabels;
    private final Runnable onLogout;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final LinearLayout content;
    private final TextView notice;
    private String section;
    private String stationId;
    private String recruitmentFilter = "ALL";
    private JSONObject stationPayload = new JSONObject();
    private JSONObject directorPayload = new JSONObject();
    private JSONObject recruitmentPayload = new JSONObject();
    private JSONObject lastUpdatedMap = new JSONObject();
    private JSONObject monitoringPayload = new JSONObject();
    private JSONObject analyticsPayload = new JSONObject();
    private JSONArray pushHistory = new JSONArray();
    private EditText pushTitleField, pushBodyField, pushUrlField;
    private Spinner pushCategorySpinner;
    private final ArrayList<ScheduleRow> scheduleRows = new ArrayList<>();
    private final ArrayList<JSONObject> applications = new ArrayList<>();
    private final ArrayList<JSONObject> stations = new ArrayList<>();
    private final ArrayList<JSONObject> supportReports = new ArrayList<>();
    private final ArrayList<JSONObject> auditLogs = new ArrayList<>();
    private String supportFilter = "open";

    private static final int WHITE = 0xFFF7F7F7;
    private static final int MUTED = 0xBFFFFFFF;
    private static final int GLASS = 0x35101010;
    private static final int EDGE = 0x55FFFFFF;

    private static final class ScheduleRow {
        EditText number, relation, name, arrival, departure;
        Spinner status;
        CheckBox active;
        LinearLayout card;
    }

    public NativeManagementScreen(Activity activity, boolean director, String role, String stationId,
                                  String token, String[] stationIds, String[] stationLabels, Runnable onLogout) {
        super(activity);
        this.activity = activity;
        this.director = director;
        this.role = role == null ? "station" : role;
        this.token = token;
        this.lockedStationId = stationId == null ? "" : stationId;
        this.stationId = !this.lockedStationId.isEmpty() ? this.lockedStationId : "delanggu";
        this.stationIds = stationIds == null ? new String[]{this.stationId} : stationIds;
        this.stationLabels = stationLabels == null ? new String[]{this.stationId} : stationLabels;
        this.onLogout = onLogout;
        setOrientation(VERTICAL);
        setPadding(dp(2), dp(5), dp(2), dp(20));

        LinearLayout header = new LinearLayout(activity);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setOrientation(HORIZONTAL);
        TextView heading = label(director ? "Direktur" : "Admin", 26, WHITE, true);
        header.addView(heading, new LayoutParams(0, -2, 1));
        Button logout = ghostButton("Keluar");
        logout.setOnClickListener(v -> onLogout.run());
        header.addView(logout, new LayoutParams(dp(76), dp(40)));
        addView(header);
        addView(label(director ? "Pusat kendali Depo Kereta" : "Operasional dan pengelolaan stasiun", 11, MUTED, false), top(4));

        if (!director && "master".equals(this.role) && this.lockedStationId.isEmpty()) {
            Spinner stationPicker = new Spinner(activity);
            ArrayAdapter<String> adapter = new ArrayAdapter<>(activity, android.R.layout.simple_spinner_item, this.stationLabels);
            adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
            stationPicker.setAdapter(adapter);
            stationPicker.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener() {
                boolean initial = true;
                @Override public void onItemSelected(android.widget.AdapterView<?> parent, View view, int position, long id) {
                    if (!initial && position < NativeManagementScreen.this.stationIds.length) {
                        NativeManagementScreen.this.stationId = NativeManagementScreen.this.stationIds[position];
                        loadStationData();
                    }
                    initial = false;
                }
                @Override public void onNothingSelected(android.widget.AdapterView<?> parent) { }
            });
            addView(sectionLabel("STASIUN YANG DIKELOLA"), top(12));
            addView(stationPicker, top(4));
        }

        addView(sectionTabs(), top(13));
        ScrollView scroll = new ScrollView(activity);
        scroll.setFillViewport(false);
        content = new LinearLayout(activity);
        content.setOrientation(VERTICAL);
        content.setPadding(0, dp(12), 0, dp(18));
        scroll.addView(content);
        addView(scroll, new LayoutParams(-1, 0, 1));
        notice = label("Memuat data…", 10, MUTED, false);
        notice.setPadding(dp(4), dp(8), dp(4), dp(3));
        addView(notice);
        section = director ? "Recruitment" : "Jadwal";
        renderSection();
        if (director) { loadDirectorData(); loadRecruitment(recruitmentFilter); loadSystemData(); }
        else { loadStationData(); if ("master".equals(this.role)) loadSystemData(); }
    }

    private View sectionTabs() {
        String[] names = director
            ? new String[]{"Recruitment", "Stasiun", "Update", "Global", "Locotrack", "Laporan", "Audit", "Sistem"}
            : ("master".equals(role) ? new String[]{"Jadwal", "Banner", "Password", "Laporan", "Sistem"} : new String[]{"Jadwal", "Banner", "Password"});
        FrameLayout outer = new FrameLayout(activity);
        outer.setPadding(dp(5), dp(5), dp(5), dp(5));
        outer.setMinimumHeight(dp(50));
        outer.setBackground(round(0x25101010, 0x55FFFFFF, 28));
        LinearLayout labels = new LinearLayout(activity);
        labels.setOrientation(HORIZONTAL);
        labels.setGravity(Gravity.CENTER);
        View lens = new View(activity);
        GradientDrawable lensShape = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
            new int[]{0x3EFFFFFF, 0x20101010, 0x2B101010});
        lensShape.setCornerRadius(dp(23));
        lensShape.setStroke(dp(1), 0x72FFFFFF);
        lens.setBackground(lensShape);
        outer.addView(lens, new FrameLayout.LayoutParams(0, -1, Gravity.TOP | Gravity.LEFT));
        for (String name : names) {
            TextView item = label(name, 10, WHITE, name.equals(section));
            item.setGravity(Gravity.CENTER);
            item.setPadding(dp(4), 0, dp(4), 0);
            labels.addView(item, new LinearLayout.LayoutParams(0, -1, 1f));
        }
        outer.addView(labels, new FrameLayout.LayoutParams(-1, -1));
        Runnable placeLens = () -> {
            int index = 0;
            for (int i = 0; i < names.length; i++) if (names[i].equals(section)) index = i;
            int itemWidth = Math.max(1, (outer.getWidth() - dp(10)) / names.length);
            FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) lens.getLayoutParams();
            lp.width = itemWidth; lp.height = Math.max(1, outer.getHeight() - dp(10)); lp.leftMargin = dp(5);
            lens.setLayoutParams(lp);
            lens.setTranslationX(index * itemWidth);
            for (int i = 0; i < labels.getChildCount(); i++) {
                TextView text = (TextView) labels.getChildAt(i);
                text.setTypeface(Typeface.DEFAULT, i == index ? Typeface.BOLD : Typeface.NORMAL);
                text.setTextColor(i == index ? WHITE : 0xBFFFFFFF);
            }
        };
        outer.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob) -> placeLens.run());
        final float[] lastTouchX = {0f};
        outer.setOnTouchListener((view, event) -> {
            int itemWidth = Math.max(1, (outer.getWidth() - dp(10)) / names.length);
            float x = Math.max(0f, Math.min(event.getX() - dp(5), outer.getWidth() - dp(10)));
            int index = Math.max(0, Math.min(names.length - 1, (int)(x / itemWidth)));
            switch (event.getAction()) {
                case android.view.MotionEvent.ACTION_DOWN:
                    lastTouchX[0] = x;
                    lens.animate().cancel();
                    lens.setScaleX(1.025f); lens.setScaleY(0.975f);
                    lens.setTranslationX(Math.max(0f, Math.min(itemWidth * (names.length - 1), x - itemWidth / 2f)));
                    return true;
                case android.view.MotionEvent.ACTION_MOVE:
                    float delta = Math.abs(x - lastTouchX[0]); lastTouchX[0] = x;
                    float stretch = 1.015f + Math.min(0.11f, delta / Math.max(1f, dp(80)) * 0.11f);
                    lens.setScaleX(stretch); lens.setScaleY(0.975f);
                    lens.setTranslationX(Math.max(0f, Math.min(itemWidth * (names.length - 1), x - itemWidth / 2f)));
                    for (int i = 0; i < labels.getChildCount(); i++) {
                        TextView text = (TextView) labels.getChildAt(i);
                        text.setTypeface(Typeface.DEFAULT, i == index ? Typeface.BOLD : Typeface.NORMAL);
                        text.setTextColor(i == index ? WHITE : 0xBFFFFFFF);
                    }
                    return true;
                case android.view.MotionEvent.ACTION_UP:
                    String next = names[index];
                    if (!next.equals(section)) { section = next; renderSection(); }
                    lens.animate().translationX(index * itemWidth).scaleX(1f).scaleY(1f).setDuration(440)
                        .setInterpolator(new android.view.animation.OvershootInterpolator(0.76f)).start();
                    view.performClick();
                    return true;
                case android.view.MotionEvent.ACTION_CANCEL:
                    placeLens.run();
                    lens.animate().scaleX(1f).scaleY(1f).setDuration(260).start();
                    return true;
                default: return true;
            }
        });
        outer.setContentDescription("Navigasi panel administrasi. Geser untuk berpindah bagian.");
        return outer;
    }

    private void renderSection() {
        content.removeAllViews();
        if ("Sistem".equals(section) && (director || "master".equals(role))) { renderSystemCenter(); return; }
        if (director) {
            if ("Stasiun".equals(section)) renderDirectorStations();
            else if ("Update".equals(section)) renderOngoingUpdate();
            else if ("Global".equals(section)) renderGlobalControls();
            else if ("Locotrack".equals(section)) content.addView(new NativeLocotrackPanel(activity, token, message -> notice.setText(message)));
            else if ("Laporan".equals(section)) renderSupportReports();
            else if ("Audit".equals(section)) renderAuditLogs();
            else renderRecruitment();
        } else {
            if ("Banner".equals(section)) renderBanner();
            else if ("Password".equals(section)) renderPassword();
            else renderSchedules();
        }
    }

    // ---------------- Admin: timetable, banner, credentials ----------------
    private void renderSchedules() {
        cardTitle("Jadwal kereta", "Ubah data perjalanan untuk " + stationId.toUpperCase(Locale.ROOT) + ". Jadwal lama tetap aman sampai tombol simpan ditekan.");
        Button add = actionButton("+ Tambah perjalanan"); add.setOnClickListener(v -> { ScheduleRow row = createScheduleRow(null); scheduleRows.add(row); content.addView(row.card, top(9)); });
        content.addView(add, top(10));
        LinearLayout backupRow = new LinearLayout(activity); backupRow.setOrientation(HORIZONTAL);
        Button backup = ghostButton("Backup jadwal"); backup.setOnClickListener(v -> exportScheduleBackup());
        Button restore = ghostButton("Restore JSON"); restore.setOnClickListener(v -> {
            if (activity instanceof MainActivity) ((MainActivity) activity).pickScheduleBackupFile();
            else notice.setText("Pemilih file hanya tersedia dari aplikasi utama.");
        });
        backupRow.addView(backup, new LayoutParams(0, dp(42), 1f)); backupRow.addView(restore, new LayoutParams(0, dp(42), 1f));
        content.addView(backupRow, top(7));
        Button importCsv = ghostButton("Import CSV · nomor, relasi, nama, datang, berangkat, status, active");
        importCsv.setOnClickListener(v -> { if (activity instanceof MainActivity) ((MainActivity) activity).pickScheduleCsvFile(); else notice.setText("Pemilih file hanya tersedia dari aplikasi utama."); });
        content.addView(importCsv, top(6));
        LinearLayout bulkRow = new LinearLayout(activity); bulkRow.setOrientation(HORIZONTAL);
        Button activateAll = ghostButton("Aktifkan semua"); activateAll.setOnClickListener(v -> { for (ScheduleRow row : scheduleRows) row.active.setChecked(true); notice.setText("Semua jadwal ditandai aktif. Tekan Simpan semua jadwal untuk menerapkan."); });
        Button sortRows = ghostButton("Urutkan waktu"); sortRows.setOnClickListener(v -> { sortScheduleRows(); notice.setText("Jadwal diurutkan di perangkat. Tekan Simpan semua jadwal untuk menerapkan."); });
        bulkRow.addView(activateAll, new LayoutParams(0, dp(42), 1f)); bulkRow.addView(sortRows, new LayoutParams(0, dp(42), 1f));
        content.addView(bulkRow, top(6));
        if (scheduleRows.isEmpty()) content.addView(info("Belum ada jadwal atau data masih dimuat."), top(10));
        for (ScheduleRow row : scheduleRows) content.addView(row.card, top(9));
        Button save = actionButton("Simpan semua jadwal"); save.setOnClickListener(v -> saveSchedules()); content.addView(save, top(12));
        Button reload = ghostButton("Muat ulang jadwal"); reload.setOnClickListener(v -> loadStationData()); content.addView(reload, top(7));
    }

    public void importSchedulesCsv(String raw) {
        try {
            ArrayList<ArrayList<String>> rows = parseCsv(raw);
            if (rows.size() < 2 || rows.size() > 10001) throw new IllegalArgumentException("CSV harus memiliki header dan 1–10.000 baris jadwal.");
            ArrayList<String> headers = rows.get(0);
            java.util.HashMap<String,Integer> columns = new java.util.HashMap<>();
            for (int i=0;i<headers.size();i++) columns.put(headers.get(i).trim().replace("\uFEFF", "").toLowerCase(Locale.ROOT), i);
            int no = csvColumn(columns, "no", "nomor", "nomor_ka");
            int relation = csvColumn(columns, "relasi", "relation");
            int name = csvColumn(columns, "nama", "name", "nama_kereta");
            int arrival = csvColumn(columns, "datang", "arrival");
            int departure = csvColumn(columns, "berangkat", "departure");
            int status = csvColumn(columns, "status");
            int active = csvColumn(columns, "active", "aktif", "is_active");
            if (no < 0 || name < 0 || arrival < 0 || departure < 0) throw new IllegalArgumentException("Header CSV wajib memuat no/nomor, nama, datang, dan berangkat.");
            JSONArray imported = new JSONArray();
            for (int i=1;i<rows.size();i++) {
                ArrayList<String> row = rows.get(i);
                if (row.size()==1 && row.get(0).trim().isEmpty()) continue;
                String trainNo = csvValue(row,no), trainName = csvValue(row,name);
                if (trainNo.isEmpty() || trainName.isEmpty()) throw new IllegalArgumentException("Nomor dan nama kereta wajib di baris CSV " + (i+1) + ".");
                JSONObject item = obj("no",trainNo,"relasi",csvValue(row,relation),"nama",trainName,
                    "datang",csvValue(row,arrival).isEmpty()?"Ls":csvValue(row,arrival),
                    "berangkat",csvValue(row,departure),"status",csvValue(row,status).isEmpty()?"REGULER":csvValue(row,status).toUpperCase(Locale.ROOT),
                    "active",active<0 || !csvValue(row,active).equalsIgnoreCase("false") && !csvValue(row,active).equals("0"));
                imported.put(item);
            }
            importSchedulesJson(imported.toString());
        } catch (Exception error) { notice.setText("Import CSV gagal: " + error.getMessage()); }
    }

    private int csvColumn(java.util.Map<String,Integer> columns, String... names) {
        for (String name : names) if (columns.containsKey(name)) return columns.get(name);
        return -1;
    }

    private String csvValue(ArrayList<String> row, int index) {
        return index < 0 || index >= row.size() ? "" : row.get(index).trim();
    }

    private ArrayList<ArrayList<String>> parseCsv(String source) {
        ArrayList<ArrayList<String>> result = new ArrayList<>();
        ArrayList<String> row = new ArrayList<>(); StringBuilder cell = new StringBuilder();
        boolean quoted = false;
        String raw = source == null ? "" : source.replace("\uFEFF", "");
        for (int i=0;i<raw.length();i++) {
            char c = raw.charAt(i);
            if (c == '"') {
                if (quoted && i+1<raw.length() && raw.charAt(i+1)=='"') { cell.append('"'); i++; }
                else quoted = !quoted;
            } else if (c==',' && !quoted) { row.add(cell.toString()); cell.setLength(0); }
            else if ((c=='\n' || c=='\r') && !quoted) {
                if (c=='\r' && i+1<raw.length() && raw.charAt(i+1)=='\n') i++;
                row.add(cell.toString()); cell.setLength(0); result.add(row); row = new ArrayList<>();
            } else cell.append(c);
        }
        if (quoted) throw new IllegalArgumentException("CSV memiliki tanda kutip yang tidak berpasangan.");
        if (cell.length()>0 || !row.isEmpty()) { row.add(cell.toString()); result.add(row); }
        if (result.size()>10001) throw new IllegalArgumentException("CSV melebihi batas 10.000 baris.");
        return result;
    }

    private ScheduleRow createScheduleRow(JSONObject raw) {
        ScheduleRow row = new ScheduleRow();
        row.card = new LinearLayout(activity); row.card.setOrientation(VERTICAL); row.card.setPadding(dp(13), dp(12), dp(13), dp(12)); row.card.setBackground(round(GLASS, EDGE, 20));
        LinearLayout topLine = new LinearLayout(activity); topLine.setGravity(Gravity.CENTER_VERTICAL);
        topLine.addView(label("PERJALANAN KA", 9, MUTED, true), new LayoutParams(0, -2, 1));
        row.active = new CheckBox(activity); row.active.setText("Aktif"); row.active.setTextColor(WHITE); row.active.setButtonTintList(android.content.res.ColorStateList.valueOf(0xCCFFFFFF)); row.active.setChecked(raw == null || raw.optBoolean("active", true)); topLine.addView(row.active);
        Button remove = ghostButton("Hapus"); remove.setOnClickListener(v -> { scheduleRows.remove(row); renderSection(); }); topLine.addView(remove);
        row.card.addView(topLine);
        row.number = field("Nomor KA", raw == null ? "" : raw.optString("no", ""));
        row.relation = field("Relasi", raw == null ? "" : raw.optString("relasi", ""));
        row.name = field("Nama kereta", raw == null ? "" : raw.optString("nama", ""));
        row.arrival = field("Datang (jam atau Ls)", raw == null ? "Ls" : raw.optString("datang", "Ls"));
        row.departure = field("Berangkat", raw == null ? "" : raw.optString("berangkat", ""));
        row.card.addView(row.number, top(8)); row.card.addView(row.relation, top(7)); row.card.addView(row.name, top(7));
        LinearLayout times = new LinearLayout(activity); times.setOrientation(HORIZONTAL);
        times.addView(row.arrival, new LayoutParams(0, dp(48), 1));
        times.addView(row.departure, new LayoutParams(0, dp(48), 1));
        row.card.addView(times, top(7));
        row.status = new Spinner(activity);
        ArrayAdapter<String> statusAdapter = new ArrayAdapter<>(activity, android.R.layout.simple_spinner_item, new String[]{"REGULER", "FAKULTATIF", "KLB", "DINAS"});
        statusAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item); row.status.setAdapter(statusAdapter);
        String selectedStatus = raw == null ? "REGULER" : raw.optString("status", "REGULER");
        for (int i=0;i<row.status.getCount();i++) if (row.status.getItemAtPosition(i).equals(selectedStatus)) row.status.setSelection(i);
        row.card.addView(row.status, top(7));
        return row;
    }

    private void renderBanner() {
        JSONObject banner = stationPayload.optJSONObject("banner"); if (banner == null) banner = new JSONObject();
        cardTitle("Pengumuman stasiun", "Atur banner informasi yang ditampilkan kepada pengguna.");
        CheckBox active = new CheckBox(activity); active.setText("Aktifkan banner"); active.setTextColor(WHITE); active.setButtonTintList(android.content.res.ColorStateList.valueOf(0xCCFFFFFF)); active.setChecked(banner.optBoolean("active", false));
        EditText title = field("Judul pengumuman", banner.optString("title", ""));
        EditText body = field("Isi pengumuman", banner.optString("text", "")); body.setMinLines(4); body.setGravity(Gravity.TOP|Gravity.START);
        Spinner tone = new Spinner(activity); ArrayAdapter<String> tones = new ArrayAdapter<>(activity, android.R.layout.simple_spinner_item, new String[]{"neutral", "amber", "cyan", "rose"}); tone.setAdapter(tones);
        String toneValue = banner.optString("tone", "neutral"); for (int i=0;i<tone.getCount();i++) if (tone.getItemAtPosition(i).equals(toneValue)) tone.setSelection(i);
        LinearLayout card = panel(); card.addView(active); card.addView(title, top(8)); card.addView(body, top(8)); card.addView(sectionLabel("GAYA BANNER"), top(8)); card.addView(tone, top(3));
        Button save = actionButton("Simpan pengumuman"); save.setOnClickListener(v -> api("saveBanner", obj("stationId",stationId,"banner",obj("active",active.isChecked(),"title",value(title),"text",value(body),"tone",String.valueOf(tone.getSelectedItem()))), response -> notice.setText("Pengumuman berhasil disimpan.")));
        content.addView(card); content.addView(save, top(12));
    }

    private void renderPassword() {
        cardTitle("Keamanan akun", "Ganti password admin untuk stasiun yang sedang dikelola.");
        EditText password = field("Password baru (minimal 10 karakter)", ""); password.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
        Button save = actionButton("Perbarui password"); save.setOnClickListener(v -> {
            if (value(password).length() < 10) { notice.setText("Password minimal 10 karakter."); return; }
            api("setStationPassword", obj("stationId",stationId,"password",value(password)), response -> { password.setText(""); notice.setText("Password berhasil diperbarui."); });
        });
        LinearLayout card = panel(); card.addView(label("PASSWORD TIDAK DISIMPAN DI PERANGKAT",9,MUTED,true)); card.addView(password, top(10)); content.addView(card); content.addView(save, top(12));
    }

    private void loadStationData() {
        api("getStationAdminData", obj("stationId", stationId), response -> {
            stationPayload = response;
            scheduleRows.clear(); JSONArray rows = response.optJSONArray("schedules");
            if (rows != null) for (int i=0;i<rows.length();i++) {
                JSONObject record = rows.optJSONObject(i); if (record == null) continue;
                JSONObject data = record.optJSONObject("schedule_data"); if (data == null) data = new JSONObject();
                data = cloneJson(data); try { data.put("active", record.optBoolean("is_active", true)); } catch (Exception ignored) {}
                scheduleRows.add(createScheduleRow(data));
            }
            renderSection(); notice.setText("Data stasiun dimuat · " + scheduleRows.size() + " perjalanan.");
        });
    }

    private void exportScheduleBackup() {
        JSONArray backup = new JSONArray();
        try {
            for (ScheduleRow row : scheduleRows) {
                backup.put(obj("no", value(row.number), "relasi", value(row.relation), "nama", value(row.name),
                    "datang", value(row.arrival), "berangkat", value(row.departure),
                    "status", String.valueOf(row.status.getSelectedItem()), "active", row.active.isChecked()));
            }
            if (backup.length() == 0) { notice.setText("Tidak ada jadwal untuk dibackup."); return; }
            Intent share = new Intent(Intent.ACTION_SEND);
            share.setType("application/json");
            share.putExtra(Intent.EXTRA_SUBJECT, "Backup jadwal " + stationId.toUpperCase(Locale.ROOT));
            share.putExtra(Intent.EXTRA_TEXT, backup.toString(2));
            activity.startActivity(Intent.createChooser(share, "Simpan atau bagikan backup jadwal"));
        } catch (Exception error) { notice.setText("Backup gagal: " + error.getMessage()); }
    }

    public void importSchedulesJson(String raw) {
        try {
            JSONArray imported = new JSONArray(raw);
            if (imported.length() == 0 || imported.length() > 10000) throw new IllegalArgumentException("Backup harus berisi 1–10.000 jadwal.");
            ArrayList<ScheduleRow> next = new ArrayList<>();
            for (int i = 0; i < imported.length(); i++) {
                JSONObject item = imported.optJSONObject(i);
                if (item == null) throw new IllegalArgumentException("Baris " + (i + 1) + " bukan objek jadwal.");
                if (item.optString("no", "").length() > 24 || item.optString("nama", "").length() > 120 || item.optString("relasi", "").length() > 80) {
                    throw new IllegalArgumentException("Data baris " + (i + 1) + " terlalu panjang.");
                }
                next.add(createScheduleRow(item));
            }
            scheduleRows.clear(); scheduleRows.addAll(next);
            if ("Jadwal".equals(section)) renderSection();
            notice.setText("Backup dimuat: " + imported.length() + " jadwal. Periksa datanya, lalu tekan Simpan semua jadwal untuk menerapkan.");
        } catch (Exception error) { notice.setText("Restore gagal: " + error.getMessage()); }
    }

    private void sortScheduleRows() {
        java.util.Collections.sort(scheduleRows, (left, right) -> Integer.compare(
            parseMinutes(value(left.arrival), value(left.departure)),
            parseMinutes(value(right.arrival), value(right.departure))));
        renderSection();
    }

    private void saveSchedules() {
        if (scheduleRows.isEmpty()) { notice.setText("Tambahkan minimal satu jadwal sebelum menyimpan."); return; }
        JSONArray rows = new JSONArray();
        for (int i=0;i<scheduleRows.size();i++) {
            ScheduleRow r=scheduleRows.get(i); JSONObject data=obj("no",value(r.number),"relasi",value(r.relation),"nama",value(r.name),"datang",value(r.arrival),"berangkat",value(r.departure),"status",String.valueOf(r.status.getSelectedItem()),"active",r.active.isChecked());
            int minutes=parseMinutes(value(r.arrival), value(r.departure));
            rows.put(obj("sort_order",i,"sort_minutes",minutes,"is_active",r.active.isChecked(),"schedule_data",data));
        }
        api("saveSchedules", obj("stationId",stationId,"schedules",rows), response -> { notice.setText("Jadwal berhasil disimpan · " + response.optInt("count",rows.length()) + " perjalanan."); });
    }

    // ---------------- Director: recruitment, stations, global update ----------------
    private void renderRecruitment() {
        cardTitle("Recruitment", "Buka pendaftaran, atur waktu pembukaan, tinjau pelamar dan kirim keputusan.");
        JSONObject settings = recruitmentPayload.optJSONObject("settings"); if (settings == null) settings = new JSONObject();
        CheckBox enabled = new CheckBox(activity); enabled.setText("Aktifkan halaman Recruitment"); enabled.setTextColor(WHITE); enabled.setChecked(settings.optBoolean("enabled", false));
        CheckBox countdown = new CheckBox(activity); countdown.setText("Gunakan countdown pembukaan"); countdown.setTextColor(WHITE); countdown.setChecked(settings.optBoolean("useCountdown", false));
        DateTimeField opensAt = dateTimeField("Waktu pembukaan Recruitment", settings.optString("opensAt", ""));
        LinearLayout config = panel(); config.addView(enabled); config.addView(countdown); config.addView(opensAt.view, top(6));
        Button saveConfig = actionButton("Simpan pengaturan Recruitment"); saveConfig.setOnClickListener(v -> api("saveRecruitmentSettings", obj("enabled",enabled.isChecked(),"useCountdown",countdown.isChecked(),"opensAt",opensAt.iso()), response -> { notice.setText("Pengaturan Recruitment disimpan."); loadRecruitment(recruitmentFilter); }));
        content.addView(config); content.addView(saveConfig, top(8));

        LinearLayout heading = new LinearLayout(activity); heading.setGravity(Gravity.CENTER_VERTICAL);
        heading.addView(label("LAMARAN MASUK",11,WHITE,true),new LayoutParams(0,-2,1));
        Button refresh=ghostButton("Muat ulang"); refresh.setOnClickListener(v->loadRecruitment(recruitmentFilter)); heading.addView(refresh);
        content.addView(heading, top(16));
        Spinner filter = new Spinner(activity);
        String[] filterLabels = {"Semua status", "Pending", "Ditinjau", "Disetujui", "Ditolak"};
        String[] filterValues = {"ALL", "pending", "reviewing", "approved", "rejected"};
        filter.setAdapter(new ArrayAdapter<>(activity, android.R.layout.simple_spinner_item, filterLabels));
        int selectedFilter = 0; for (int i = 0; i < filterValues.length; i++) if (filterValues[i].equals(recruitmentFilter)) selectedFilter = i;
        filter.setSelection(selectedFilter);
        filter.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener() {
            boolean first = true;
            @Override public void onItemSelected(android.widget.AdapterView<?> parent, View view, int position, long id) {
                if (!first && position >= 0 && position < filterValues.length && !filterValues[position].equals(recruitmentFilter)) {
                    recruitmentFilter = filterValues[position]; loadRecruitment(recruitmentFilter);
                }
                first = false;
            }
            @Override public void onNothingSelected(android.widget.AdapterView<?> parent) { }
        });
        content.addView(filter, top(7));
        if (applications.isEmpty()) content.addView(info("Belum ada lamaran masuk pada filter ini."), top(8));
        for (JSONObject item : applications) content.addView(applicationCard(item), top(9));
    }

    private View applicationCard(JSONObject app) {
        LinearLayout card = panel();
        card.addView(label(app.optString("full_name","Tanpa nama"),15,WHITE,true));
        card.addView(label(app.optString("email","") + " · " + app.optString("phone",""),10,MUTED,false), top(3));
        card.addView(label("Dikirim: " + app.optString("created_at","-"),9,MUTED,false), top(3));
        TextView reason=label(app.optString("reason",""),11,WHITE,false); reason.setPadding(0,dp(8),0,dp(4)); card.addView(reason);
        String experience=app.optString("channel_experience","");
        if (!experience.isEmpty()) card.addView(label("Pengalaman: "+experience,10,MUTED,false), top(3));
        String url=app.optString("channel_url",""); if(!url.isEmpty()){ Button open=ghostButton("Buka saluran WhatsApp"); open.setOnClickListener(v->{try{activity.startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW,android.net.Uri.parse(url)));}catch(Exception ignored){}}); card.addView(open,top(6)); }
        Spinner status=new Spinner(activity); String[] values={"pending","reviewing","approved","rejected"}; String[] statusLabels={"Menunggu peninjauan","Sedang ditinjau","Disetujui","Ditolak"}; ArrayAdapter<String> adapter=new ArrayAdapter<>(activity,android.R.layout.simple_spinner_item,statusLabels); status.setAdapter(adapter); for(int i=0;i<values.length;i++) if(values[i].equals(app.optString("status","pending"))) status.setSelection(i);
        EditText note=field("Catatan Direktur",app.optString("admin_note","")); note.setMinLines(2); note.setGravity(Gravity.TOP|Gravity.START);
        TextView email=label("Email pendaftaran: "+app.optString("receipt_email_status","unknown")+" · Email keputusan: "+app.optString("decision_email_status","unknown"),9,MUTED,false);
        card.addView(sectionLabel("STATUS LAMARAN"),top(8));card.addView(status,top(4));card.addView(note,top(7));card.addView(email,top(7));
        String id=app.optString("id","");
        Button save=actionButton("Simpan status dan catatan"); save.setOnClickListener(v->{int selected=Math.max(0,Math.min(values.length-1,status.getSelectedItemPosition()));api("updateRecruitmentApplicationStatus",obj("applicationId",id,"status",values[selected],"adminNote",value(note)),response->{notice.setText(response.optString("message","Status lamaran diperbarui."));loadRecruitment(recruitmentFilter);});});card.addView(save,top(8));
        LinearLayout actions=new LinearLayout(activity); actions.setOrientation(HORIZONTAL);
        Button resend=ghostButton("Kirim ulang email"); resend.setOnClickListener(v->api("resendRecruitmentDecisionEmail",obj("applicationId",id),response->notice.setText(response.optString("message","Email diproses."))));
        Button delete=ghostButton("Hapus lamaran"); delete.setOnClickListener(v->new AlertDialog.Builder(activity).setTitle("Hapus lamaran?").setMessage("Data lamaran ini akan dihapus dan email/nomor dapat digunakan kembali.").setNegativeButton("Batal",null).setPositiveButton("Hapus",(d,w)->api("deleteRecruitmentApplication",obj("applicationId",id),response->{notice.setText("Lamaran dihapus.");loadRecruitment(recruitmentFilter);})).show());
        actions.addView(resend,new LayoutParams(0,dp(43),1));actions.addView(delete,new LayoutParams(0,dp(43),1));card.addView(actions,top(7));
        return card;
    }

    private void renderSupportReports() {
        cardTitle("Pusat Laporan", "Tinjau laporan insiden, maintenance, dan saran dari aplikasi native.");
        Spinner filter = new Spinner(activity);
        String[] labels = {"Terbuka", "Ditinjau", "Selesai", "Ditolak", "Semua"};
        String[] values = {"open", "triaged", "resolved", "rejected", "ALL"};
        filter.setAdapter(new ArrayAdapter<>(activity, android.R.layout.simple_spinner_dropdown_item, labels));
        for (int i=0;i<values.length;i++) if (values[i].equals(supportFilter)) filter.setSelection(i);
        filter.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener() {
            boolean first = true;
            @Override public void onItemSelected(android.widget.AdapterView<?> parent, View view, int position, long id) {
                if (!first && position >= 0 && position < values.length && !supportFilter.equals(values[position])) {
                    supportFilter = values[position]; loadSupportReports();
                }
                first = false;
            }
            @Override public void onNothingSelected(android.widget.AdapterView<?> parent) { }
        });
        content.addView(filter, top(6));
        Button refresh = ghostButton("Muat ulang laporan"); refresh.setOnClickListener(v -> loadSupportReports()); content.addView(refresh, top(7));
        if (supportReports.isEmpty()) content.addView(info("Belum ada laporan dimuat. Tekan Muat ulang laporan. Pastikan migrasi Operations Center sudah dijalankan."), top(8));
        for (JSONObject report : supportReports) {
            LinearLayout card = panel();
            card.addView(label(report.optString("category", "feedback").toUpperCase(Locale.ROOT) + " · " + report.optString("status", "open").toUpperCase(Locale.ROOT), 9, MUTED, true));
            card.addView(label(report.optString("title", "Laporan"), 14, WHITE, true), top(5));
            TextView description = label(report.optString("description", ""), 10, MUTED, false); description.setTextIsSelectable(true); card.addView(description, top(5));
            card.addView(label("Stasiun: " + report.optString("station_id", "—") + " · " + report.optString("created_at", ""), 8, MUTED, false), top(5));
            if (!report.optString("contact", "").isEmpty()) card.addView(label("Kontak: " + report.optString("contact"), 9, MUTED, false), top(4));
            String reportId = report.optString("id", "");
            LinearLayout actions = new LinearLayout(activity); actions.setOrientation(HORIZONTAL);
            Button triage = ghostButton("Tinjau"); triage.setOnClickListener(v -> updateSupportReport(reportId, "triaged"));
            Button done = ghostButton("Selesai"); done.setOnClickListener(v -> updateSupportReport(reportId, "resolved"));
            Button reject = ghostButton("Tolak"); reject.setOnClickListener(v -> updateSupportReport(reportId, "rejected"));
            actions.addView(triage, new LayoutParams(0, dp(40), 1)); actions.addView(done, new LayoutParams(0, dp(40), 1)); actions.addView(reject, new LayoutParams(0, dp(40), 1));
            card.addView(actions, top(8)); content.addView(card, top(8));
        }
    }

    private void loadSupportReports() {
        notice.setText("Memuat laporan…");
        api("getSupportReports", obj("status", supportFilter, "limit", 75), response -> {
            supportReports.clear(); JSONArray items = response.optJSONArray("items");
            if (items != null) for (int i=0;i<items.length();i++) if (items.optJSONObject(i) != null) supportReports.add(items.optJSONObject(i));
            notice.setText("Laporan dimuat: " + supportReports.size());
            if ("Laporan".equals(section)) renderSection();
        });
    }

    private void updateSupportReport(String id, String status) {
        if (id == null || id.isEmpty()) return;
        api("updateSupportReport", obj("reportId", id, "status", status), response -> {
            notice.setText("Status laporan diperbarui: " + status);
            loadSupportReports();
        });
    }

    private void renderAuditLogs() {
        cardTitle("Audit Trail", "Riwayat tindakan administrasi yang tercatat di server. Hanya Direktur yang dapat membaca.");
        Button refresh = ghostButton("Muat ulang audit"); refresh.setOnClickListener(v -> loadAuditLogs()); content.addView(refresh, top(7));
        if (auditLogs.isEmpty()) content.addView(info("Belum ada log atau migrasi Operations Center belum dijalankan. Tekan Muat ulang audit."), top(8));
        for (JSONObject item : auditLogs) {
            LinearLayout card = panel();
            card.addView(label(item.optString("action", "aksi").replace('_', ' ').toUpperCase(Locale.ROOT), 9, WHITE, true));
            card.addView(label(item.optString("entity", "") + " · " + item.optString("entity_id", "—"), 10, MUTED, false), top(4));
            card.addView(label(item.optString("actor_role", "-").toUpperCase(Locale.ROOT) + " · " + item.optString("created_at", ""), 8, MUTED, false), top(4));
            content.addView(card, top(7));
        }
    }

    private void loadAuditLogs() {
        notice.setText("Memuat audit trail…");
        api("getAuditLogs", obj("limit", 75), response -> {
            auditLogs.clear(); JSONArray items = response.optJSONArray("items");
            if (items != null) for (int i=0;i<items.length();i++) if (items.optJSONObject(i) != null) auditLogs.add(items.optJSONObject(i));
            notice.setText("Audit trail dimuat: " + auditLogs.size() + " aktivitas.");
            if ("Audit".equals(section)) renderSection();
        });
    }

    private void renderDirectorStations() {
        cardTitle("Manajemen stasiun", "Tambahkan stasiun baru atau hapus stasiun non-inti.");
        EditText id=field("ID stasiun, huruf kecil", ""); EditText code=field("Kode stasiun", ""); EditText name=field("Nama stasiun", "");
        EditText shortName=field("Nama pendek", ""); EditText elevation=field("Elevasi (opsional)", ""); EditText daop=field("DAOP", "DAOP 6 Yogyakarta"); EditText corridor=field("Koridor (opsional)", ""); EditText initialPassword=field("Password awal admin (opsional, min. 10 karakter)", ""); initialPassword.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
        LinearLayout form=panel(); form.addView(id); form.addView(code,top(7)); form.addView(name,top(7)); form.addView(shortName,top(7)); form.addView(elevation,top(7)); form.addView(daop,top(7)); form.addView(corridor,top(7)); form.addView(initialPassword,top(7));
        Button create=actionButton("Buat stasiun"); create.setOnClickListener(v->{
            JSONObject station=obj("id",value(id).toLowerCase(Locale.ROOT),"code",value(code).toUpperCase(Locale.ROOT),"name",value(name),"short_name",value(shortName).isEmpty()?value(name):value(shortName),"elevation",value(elevation),"daop",value(daop),"corridor",value(corridor),"is_active",true);
            JSONObject banner=obj("active",false,"tone","neutral","title","","text","");
            api("createStation",obj("station",station,"schedules",new JSONArray(),"banner",banner,"initialPassword",value(initialPassword)),response->{notice.setText("Stasiun berhasil dibuat: "+response.optString("stationId"));loadDirectorData();});
        }); form.addView(create,top(10)); content.addView(form);
        content.addView(label("DAFTAR STASIUN",10,WHITE,true),top(16));
        if(stations.isEmpty()) content.addView(info("Daftar stasiun sedang dimuat."),top(8));
        for(JSONObject st:stations){
            LinearLayout row=panel();row.setOrientation(HORIZONTAL);row.setGravity(Gravity.CENTER_VERTICAL);
            LinearLayout info=new LinearLayout(activity);info.setOrientation(VERTICAL);info.addView(label(st.optString("name","Stasiun"),13,WHITE,true));info.addView(label(st.optString("code","")+" · "+st.optString("id",""),9,MUTED,false),top(3));row.addView(info,new LayoutParams(0,-2,1));
            Button edit=ghostButton("Edit");edit.setOnClickListener(v->showEditStationDialog(st));row.addView(edit,new LayoutParams(dp(62),dp(42)));
            Button delete=ghostButton("Hapus");delete.setOnClickListener(v->new AlertDialog.Builder(activity).setTitle("Hapus stasiun?").setMessage("Stasiun inti bawaan tidak dapat dihapus. Jadwal dan akun admin stasiun ikut terhapus.").setNegativeButton("Batal",null).setPositiveButton("Hapus",(d,w)->api("deleteStation",obj("stationId",st.optString("id")),response->{notice.setText("Stasiun dihapus.");loadDirectorData();})).show());row.addView(delete,new LayoutParams(dp(72),dp(42)));content.addView(row,top(8));
        }
    }

    private void showEditStationDialog(JSONObject station) {
        LinearLayout form = new LinearLayout(activity);
        form.setOrientation(VERTICAL);
        form.setPadding(dp(18), dp(8), dp(18), dp(4));
        EditText code = field("Kode stasiun", station.optString("code", ""));
        EditText name = field("Nama stasiun", station.optString("name", ""));
        EditText shortName = field("Nama pendek", station.optString("short_name", station.optString("name", "")));
        EditText elevation = field("Elevasi", station.optString("elevation", ""));
        EditText daop = field("DAOP", station.optString("daop", ""));
        EditText corridor = field("Koridor", station.optString("corridor", ""));
        form.addView(label("ID: " + station.optString("id", ""), 10, MUTED, true));
        form.addView(code, top(7)); form.addView(name, top(7)); form.addView(shortName, top(7));
        form.addView(elevation, top(7)); form.addView(daop, top(7)); form.addView(corridor, top(7));
        new AlertDialog.Builder(activity).setTitle("Edit metadata stasiun").setView(form)
            .setNegativeButton("Batal", null)
            .setPositiveButton("Simpan", (dialog, which) -> {
                String codeValue = value(code).toUpperCase(Locale.ROOT);
                if (!codeValue.matches("[A-Z0-9]{2,5}") || value(name).isEmpty()) { notice.setText("Kode 2–5 karakter dan nama stasiun wajib diisi."); return; }
                JSONObject metadata = obj("id", station.optString("id"), "code", codeValue, "name", value(name), "shortName", value(shortName).isEmpty() ? value(name) : value(shortName), "elev", value(elevation), "daop", value(daop), "corridor", value(corridor));
                JSONObject next = obj("id", station.optString("id"), "code", codeValue, "name", value(name), "short_name", value(shortName).isEmpty() ? value(name) : value(shortName), "elevation", value(elevation), "daop", value(daop), "corridor", value(corridor), "metadata", metadata, "is_active", station.optBoolean("is_active", true), "sort_order", station.optInt("sort_order", 0), "default_banner", station.optJSONObject("default_banner") == null ? new JSONObject() : station.optJSONObject("default_banner"));
                api("saveStation", obj("station", next), response -> { notice.setText("Metadata stasiun diperbarui."); loadDirectorData(); });
            }).show();
    }

    // ---------------- Director: global broadcast and timetable operations ----------------
    private void renderGlobalControls() {
        cardTitle("Kontrol global", "Terapkan pengumuman dan operasi jadwal lintas stasiun. Setiap perubahan disimpan melalui API server dengan validasi peran Direktur.");
        CheckBox active = new CheckBox(activity); active.setText("Aktifkan banner global"); active.setTextColor(WHITE); active.setChecked(true);
        EditText title = field("Judul pengumuman global", "Informasi Operasional Depo Kereta");
        EditText message = field("Isi pengumuman untuk seluruh stasiun", ""); message.setMinLines(3); message.setGravity(Gravity.TOP | Gravity.START);
        Spinner tone = new Spinner(activity); tone.setAdapter(new ArrayAdapter<>(activity, android.R.layout.simple_spinner_dropdown_item,
            new String[]{"Netral", "Operasional", "Peringatan"}));
        String[] toneValues = {"neutral", "amber", "rose"};
        LinearLayout broadcast = panel(); broadcast.addView(label("BROADCAST PENGUMUMAN", 10, WHITE, true));
        broadcast.addView(active, top(6)); broadcast.addView(title, top(6)); broadcast.addView(message, top(6)); broadcast.addView(tone, top(6));
        Button apply = actionButton("Terapkan ke seluruh stasiun");
        apply.setOnClickListener(v -> {
            if (value(message).trim().isEmpty()) { notice.setText("Isi pengumuman tidak boleh kosong."); return; }
            int choice = Math.max(0, Math.min(toneValues.length - 1, tone.getSelectedItemPosition()));
            saveGlobalBanner(active.isChecked(), value(title), value(message), toneValues[choice]);
        });
        broadcast.addView(apply, top(8));
        Button disable = ghostButton("Matikan semua banner");
        disable.setOnClickListener(v -> new AlertDialog.Builder(activity).setTitle("Matikan semua banner?")
            .setMessage("Banner aktif di semua stasiun akan dinonaktifkan. Tindakan ini dapat dibatalkan dengan broadcast baru.")
            .setNegativeButton("Batal", null).setPositiveButton("Matikan", (d, w) -> saveGlobalBanner(false, "", "", "neutral")).show());
        broadcast.addView(disable, top(6)); content.addView(broadcast);

        LinearLayout bulk = panel(); bulk.addView(label("OPERASI JADWAL GLOBAL", 10, WHITE, true));
        bulk.addView(info("Operasi di bawah mempertahankan data jadwal non-KLB. Perubahan disimpan satu per satu per stasiun; bila satu stasiun gagal, laporan akan menunjukkan jumlah yang berhasil dan gagal."), top(5));
        Button enableKlb = actionButton("Aktifkan semua jadwal KLB"); enableKlb.setOnClickListener(v -> confirmGlobalScheduleOperation(true, false));
        Button disableKlb = ghostButton("Sembunyikan semua jadwal KLB"); disableKlb.setOnClickListener(v -> confirmGlobalScheduleOperation(false, false));
        Button sort = ghostButton("Urutkan jadwal semua stasiun"); sort.setOnClickListener(v -> confirmGlobalScheduleOperation(null, true));
        bulk.addView(enableKlb, top(8)); bulk.addView(disableKlb, top(6)); bulk.addView(sort, top(6));
        content.addView(bulk, top(10));

        JSONObject settings = directorPayload.optJSONObject("settings");
        if (settings == null) settings = new JSONObject();
        JSONObject globalTheme = settings.optJSONObject("native_app_theme");
        if (globalTheme == null) globalTheme = new JSONObject();
        EditText backgroundStart = field("Background awal HEX", globalTheme.optString("start", "#080808"));
        EditText backgroundEnd = field("Background akhir HEX", globalTheme.optString("end", "#202020"));
        LinearLayout theme = panel(); theme.addView(label("GLOBAL APP APPEARANCE", 10, WHITE, true));
        theme.addView(info("Tema ini menjadi background standar aplikasi native. Pengguna tetap dapat memilih background personal di perangkatnya. Permukaan Liquid Glass tetap netral."), top(5));
        theme.addView(backgroundStart, top(7)); theme.addView(backgroundEnd, top(7));
        Button saveTheme = actionButton("Simpan tema global aplikasi");
        saveTheme.setOnClickListener(v -> {
            String start = value(backgroundStart).trim().toUpperCase(Locale.ROOT);
            String end = value(backgroundEnd).trim().toUpperCase(Locale.ROOT);
            if (!start.matches("#[0-9A-F]{6}") || !end.matches("#[0-9A-F]{6}")) { notice.setText("Gunakan HEX #RRGGBB untuk kedua warna."); return; }
            api("saveSetting", obj("key", "native_app_theme", "value", obj("start", start, "end", end)), response -> notice.setText("Tema global tersimpan. Perangkat tanpa tema personal akan menerapkannya saat sinkronisasi."));
        });
        theme.addView(saveTheme, top(9)); content.addView(theme, top(10));
    }

    private ArrayList<String> managedStationIds() {
        ArrayList<String> ids = new ArrayList<>();
        for (JSONObject station : stations) {
            String id = station.optString("id", "").trim();
            if (!id.isEmpty() && !ids.contains(id)) ids.add(id);
        }
        if (ids.isEmpty()) for (String id : stationIds) if (id != null && !id.isEmpty() && !ids.contains(id)) ids.add(id);
        return ids;
    }

    private void saveGlobalBanner(boolean enabled, String title, String message, String tone) {
        ArrayList<String> ids = managedStationIds();
        if (ids.isEmpty()) { notice.setText("Daftar stasiun belum tersedia. Muat ulang data Direktur."); return; }
        notice.setText("Menyimpan banner untuk " + ids.size() + " stasiun…");
        io.execute(() -> {
            int success = 0; ArrayList<String> failures = new ArrayList<>();
            for (String id : ids) {
                try {
                    NativeAdminApi.runAction("saveBanner", obj("stationId", id, "banner", obj("active", enabled, "title", title, "text", message, "tone", tone)), token);
                    success++;
                } catch (Exception error) { failures.add(id + ": " + error.getMessage()); }
            }
            final int done = success; final ArrayList<String> errors = failures;
            activity.runOnUiThread(() -> notice.setText("Banner global: " + done + "/" + ids.size() + " stasiun berhasil disimpan." + (errors.isEmpty() ? "" : " Gagal: " + String.join("; ", errors.subList(0, Math.min(3, errors.size()))))));
        });
    }

    private void confirmGlobalScheduleOperation(Boolean enableKlb, boolean sort) {
        String action = sort ? "mengurutkan semua jadwal" : (enableKlb ? "mengaktifkan semua KLB" : "menyembunyikan semua KLB");
        new AlertDialog.Builder(activity).setTitle("Konfirmasi operasi global")
            .setMessage("Direktur akan " + action + " pada seluruh stasiun. Operasi menggunakan data terbaru dari server dan disimpan per stasiun.")
            .setNegativeButton("Batal", null).setPositiveButton("Lanjutkan", (d, w) -> runGlobalScheduleOperation(enableKlb, sort)).show();
    }

    private void runGlobalScheduleOperation(Boolean enableKlb, boolean sort) {
        ArrayList<String> ids = managedStationIds();
        if (ids.isEmpty()) { notice.setText("Daftar stasiun tidak tersedia."); return; }
        notice.setText("Memproses jadwal " + ids.size() + " stasiun…");
        io.execute(() -> {
            int completed = 0, changed = 0; ArrayList<String> failures = new ArrayList<>();
            for (String id : ids) {
                try {
                    JSONObject data = NativeAdminApi.runAction("getStationAdminData", obj("stationId", id), token);
                    JSONArray current = data.optJSONArray("schedules");
                    if (current == null) throw new IllegalStateException("Data jadwal " + id + " tidak lengkap; tidak ada perubahan yang dikirim.");
                    if (current.length() == 0) { completed++; continue; }
                    ArrayList<JSONObject> rows = new ArrayList<>();
                    for (int i = 0; i < current.length(); i++) {
                        JSONObject source = current.optJSONObject(i); if (source == null) continue;
                        JSONObject schedule = cloneJson(source.optJSONObject("schedule_data"));
                        boolean active = source.optBoolean("is_active", true);
                        boolean isKlb = "KLB".equalsIgnoreCase(schedule.optString("status", ""));
                        if (enableKlb != null && isKlb && active != enableKlb.booleanValue()) { active = enableKlb.booleanValue(); changed++; }
                        schedule.put("active", active);
                        rows.add(obj("sort_order", source.optInt("sort_order", i), "sort_minutes", parseMinutes(schedule.optString("datang", ""), schedule.optString("berangkat", "")), "is_active", active, "schedule_data", schedule));
                    }
                    if (sort) {
                        java.util.Collections.sort(rows, (a, b) -> Integer.compare(a.optInt("sort_minutes", 0), b.optInt("sort_minutes", 0)));
                    }
                    JSONArray output = new JSONArray();
                    for (int i = 0; i < rows.size(); i++) {
                        JSONObject row = rows.get(i); row.put("sort_order", i); output.put(row);
                    }
                    NativeAdminApi.runAction("saveSchedules", obj("stationId", id, "schedules", output), token);
                    completed++;
                } catch (Exception error) { failures.add(id + ": " + error.getMessage()); }
            }
            final int done = completed, changes = changed; final ArrayList<String> errors = failures;
            activity.runOnUiThread(() -> {
                String result = (sort ? "Urut jadwal" : (enableKlb ? "Aktivasi KLB" : "Penonaktifan KLB")) + ": " + done + "/" + ids.size() + " stasiun berhasil. " + changes + " perubahan KLB.";
                if (!errors.isEmpty()) result += " Gagal: " + String.join("; ", errors.subList(0, Math.min(3, errors.size())));
                notice.setText(result); loadDirectorData();
            });
        });
    }

    private void renderOngoingUpdate() {
        JSONObject settings=directorPayload.optJSONObject("settings");if(settings==null)settings=new JSONObject();
        JSONObject current=settings.optJSONObject("on_going_update");if(current==null)current=new JSONObject();
        cardTitle("Informasi update", "Kelola informasi operasional, maintenance, estimasi selesai, dan pembaruan peta.");
        CheckBox active=new CheckBox(activity);active.setText("Aktifkan informasi update");active.setTextColor(WHITE);active.setChecked(current.optBoolean("active",false));
        EditText title=field("Judul",current.optString("title",""));
        EditText subtitle=field("Deskripsi",current.optString("subtitle",""));subtitle.setMinLines(3);subtitle.setGravity(Gravity.TOP|Gravity.START);
        Spinner mode=new Spinner(activity);String[] modes={"Teks manual","Countdown otomatis"};mode.setAdapter(new ArrayAdapter<>(activity,android.R.layout.simple_spinner_item,modes));mode.setSelection("timer".equals(current.optString("etaMode","text"))?1:0);
        DateTimeField etaTarget=dateTimeField("Target estimasi selesai",current.optString("etaTargetAt",""));
        EditText etaText=field("Estimasi teks manual",current.optString("eta",""));
        CheckBox publicActive=new CheckBox(activity);publicActive.setText("Tampilkan countdown publik");publicActive.setTextColor(WHITE);
        JSONObject pub=current.optJSONObject("publicCountdown");if(pub!=null)publicActive.setChecked(pub.optBoolean("active",false));
        EditText pubTitle=field("Judul countdown publik",pub==null?"":pub.optString("title",""));
        EditText pubSubtitle=field("Deskripsi countdown publik",pub==null?"":pub.optString("subtitle",""));
        DateTimeField pubTarget=dateTimeField("Target countdown publik",pub==null?"":pub.optString("targetAt",""));
        ArrayList<String> mapLabels=new ArrayList<>();ArrayList<String> mapIds=new ArrayList<>();
        for(JSONObject st:stations){mapIds.add(st.optString("id",""));mapLabels.add(st.optString("name",st.optString("id"))+" · "+st.optString("code",""));}
        if(mapIds.isEmpty()){mapIds.add("delanggu");mapLabels.add("Stasiun Delanggu · DL");}
        Spinner mapStation=new Spinner(activity);mapStation.setAdapter(new ArrayAdapter<>(activity,android.R.layout.simple_spinner_item,mapLabels));
        int initialMapIndex=Math.max(0,mapIds.indexOf("delanggu"));mapStation.setSelection(initialMapIndex);
        EditText mapText=field("Keterangan pembaruan (contoh: 6 Des 2026, 09.30 WIB)",lastUpdatedMap.optString(mapIds.get(initialMapIndex),""));
        mapStation.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener(){@Override public void onItemSelected(android.widget.AdapterView<?> parent,View view,int position,long id){if(position>=0&&position<mapIds.size())mapText.setText(lastUpdatedMap.optString(mapIds.get(position),""));}@Override public void onNothingSelected(android.widget.AdapterView<?> parent){}});

        LinearLayout form=panel();
        form.addView(active);form.addView(title,top(7));form.addView(subtitle,top(7));
        form.addView(sectionLabel("MODE ESTIMASI"),top(10));form.addView(mode,top(4));form.addView(etaText,top(7));form.addView(etaTarget.view,top(7));
        form.addView(sectionLabel("COUNTDOWN PUBLIK"),top(12));form.addView(publicActive);form.addView(pubTitle,top(5));form.addView(pubSubtitle,top(5));form.addView(pubTarget.view,top(5));
        form.addView(sectionLabel("PEMBARUAN PETA STASIUN"),top(12));form.addView(mapStation,top(4));form.addView(mapText,top(6));
        Button saveMap=actionButton("Simpan waktu pembaruan peta");
        saveMap.setOnClickListener(v->{int position=mapStation.getSelectedItemPosition();if(position<0||position>=mapIds.size())return;JSONObject next=cloneJson(lastUpdatedMap);try{next.put(mapIds.get(position),value(mapText));}catch(Exception ignored){}api("saveSetting",obj("key","last_updated_map","value",next),response->{lastUpdatedMap=next;notice.setText("Waktu pembaruan peta berhasil disimpan.");});});
        form.addView(saveMap,top(8));
        Button save=actionButton("Simpan informasi update");
        save.setOnClickListener(v->{
            boolean timer=mode.getSelectedItemPosition()==1;
            JSONObject publicCountdown=obj("active",publicActive.isChecked(),"eyebrow","INFORMASI OPERASIONAL","title",value(pubTitle),"subtitle",value(pubSubtitle),"note","","targetAt",pubTarget.iso(),"durationSeconds",0);
            JSONObject update=obj("active",active.isChecked(),"scope","WEBSITE","lockDashboard",true,"title",value(title),"subtitle",value(subtitle),"eta",timer?"":value(etaText),"etaMode",timer?"timer":"text","etaTargetAt",timer?etaTarget.iso():"","etaDurationSeconds",0,"publicCountdown",publicCountdown,"updatedBy","Direktur","startedAt",Instant.now().toString(),"items",new JSONArray().put(value(subtitle)));
            api("saveSetting",obj("key","on_going_update","value",update),response->notice.setText("Informasi update berhasil disimpan."));
        });
        form.addView(save,top(10));content.addView(form);
    }

    private void loadRecruitment(String status) {
        api("getRecruitmentAdminData",obj("status",status,"limit",50,"offset",0),response->{recruitmentPayload=response;applications.clear();JSONArray list=response.optJSONArray("items");if(list!=null)for(int i=0;i<list.length();i++)if(list.optJSONObject(i)!=null)applications.add(list.optJSONObject(i));if("Recruitment".equals(section))renderSection();JSONObject counts=response.optJSONObject("counts");notice.setText("Recruitment dimuat · "+(counts==null?applications.size():counts.optInt("pending")) + " lamaran pending.");});
    }

    private void loadDirectorData() {
        api("getDirectorAdminData",new JSONObject(),response->{directorPayload=response;stations.clear();JSONArray list=response.optJSONArray("stations");if(list!=null)for(int i=0;i<list.length();i++)if(list.optJSONObject(i)!=null)stations.add(list.optJSONObject(i));JSONObject settings=response.optJSONObject("settings");if(settings!=null){JSONObject map=settings.optJSONObject("last_updated_map");if(map!=null)lastUpdatedMap=cloneJson(map);}if("Stasiun".equals(section)||"Update".equals(section)||"Global".equals(section))renderSection();});
    }

    private final class DateTimeField {
        final LinearLayout view;
        final Calendar calendar;
        final TextView display;
        DateTimeField(String title, String initialIso) {
            calendar = Calendar.getInstance(TimeZone.getTimeZone("Asia/Jakarta"));
            calendar.add(Calendar.HOUR_OF_DAY, 1);
            try { if (initialIso != null && !initialIso.isEmpty()) calendar.setTimeInMillis(Instant.parse(initialIso).toEpochMilli()); } catch (Exception ignored) { }
            view = new LinearLayout(activity); view.setOrientation(VERTICAL);
            display = label(format(), 11, WHITE, true);
            display.setPadding(dp(11), dp(10), dp(11), dp(10));
            display.setBackground(round(0x22101010, 0x44FFFFFF, 13));
            Button choose = ghostButton("Pilih tanggal dan waktu");
            choose.setOnClickListener(v -> chooseDateTime());
            view.addView(sectionLabel(title), top(2)); view.addView(display, top(4)); view.addView(choose, top(5));
        }
        String iso() { return Instant.ofEpochMilli(calendar.getTimeInMillis()).toString(); }
        String format() {
            return DateTimeFormatter.ofPattern("dd MMM yyyy · HH:mm 'WIB'", new Locale("id", "ID"))
                .withZone(ZoneId.of("Asia/Jakarta")).format(Instant.ofEpochMilli(calendar.getTimeInMillis()));
        }
        void chooseDateTime() {
            DatePickerDialog date = new DatePickerDialog(activity, (picker, year, month, day) -> {
                TimePickerDialog time = new TimePickerDialog(activity, (timePicker, hour, minute) -> {
                    calendar.set(Calendar.YEAR, year); calendar.set(Calendar.MONTH, month); calendar.set(Calendar.DAY_OF_MONTH, day);
                    calendar.set(Calendar.HOUR_OF_DAY, hour); calendar.set(Calendar.MINUTE, minute); calendar.set(Calendar.SECOND, 0); calendar.set(Calendar.MILLISECOND, 0);
                    display.setText(format());
                }, calendar.get(Calendar.HOUR_OF_DAY), calendar.get(Calendar.MINUTE), true);
                time.show();
            }, calendar.get(Calendar.YEAR), calendar.get(Calendar.MONTH), calendar.get(Calendar.DAY_OF_MONTH));
            date.show();
        }
    }

    private DateTimeField dateTimeField(String title, String initialIso) {
        return new DateTimeField(title, initialIso);
    }

    // ---------------- System monitoring and Web Push ----------------
    private void renderSystemCenter() {
        JSONObject checks = monitoringPayload.optJSONObject("checks");
        cardTitle("Sistem & notifikasi", "Status layanan dan pengiriman Web Push. Pemeriksaan hanya menampilkan status aman, bukan secret server.");
        Button refresh = ghostButton("Muat ulang status sistem");
        refresh.setOnClickListener(v -> loadSystemData());
        content.addView(refresh, top(10));
        LinearLayout analyticsCard = panel();
        analyticsCard.addView(label("ANALITIK PENGUNJUNG WEBSITE", 10, WHITE, true));
        JSONObject analyticsMetrics = analyticsPayload.optJSONObject("data");
        JSONObject last24 = analyticsMetrics == null ? null : analyticsMetrics.optJSONObject("last24Hours");
        JSONObject last7 = analyticsMetrics == null ? null : analyticsMetrics.optJSONObject("last7Days");
        JSONObject allTime = analyticsMetrics == null ? null : analyticsMetrics.optJSONObject("allTime");
        analyticsCard.addView(label("24 jam · " + (last24 == null ? "—" : last24.optInt("visitors") + " pengunjung / " + last24.optInt("pageviews") + " halaman"), 10, MUTED, false), top(6));
        analyticsCard.addView(label("7 hari · " + (last7 == null ? "—" : last7.optInt("visitors") + " pengunjung / " + last7.optInt("pageviews") + " halaman"), 10, MUTED, false), top(4));
        analyticsCard.addView(label("Total · " + (allTime == null ? "—" : allTime.optInt("pageviews") + " pageviews"), 10, MUTED, false), top(4));
        if (!analyticsPayload.optBoolean("ok", false)) analyticsCard.addView(info(analyticsPayload.optString("error", "Statistik belum dimuat atau konfigurasi Vercel Analytics belum tersedia.")), top(6));
        content.addView(analyticsCard, top(10));
        if (checks == null) {
            content.addView(info("Status sistem belum dimuat. Tekan Muat ulang status sistem."), top(8));
        } else {
            JSONObject website = checks.optJSONObject("website_api");
            JSONObject supabase = checks.optJSONObject("supabase");
            JSONObject webPush = checks.optJSONObject("web_push");
            JSONObject worker = checks.optJSONObject("push_worker");
            JSONObject deploy = checks.optJSONObject("vercel_deploy");
            JSONObject email = checks.optJSONObject("recruitment_email");
            JSONObject discord = checks.optJSONObject("discord_webhook");
            JSONObject loco = checks.optJSONObject("locotrack_logger_webhook");
            LinearLayout grid = new LinearLayout(activity); grid.setOrientation(VERTICAL);
            addStatusRow(grid, "Website API", website == null ? "unknown" : website.optString("status", "unknown"));
            addStatusRow(grid, "Supabase", supabase == null ? "unknown" : supabase.optString("status", "unknown"));
            addStatusRow(grid, "Web Push", webPush == null ? "unknown" : webPush.optString("status", "unknown"));
            addStatusRow(grid, "Push worker", worker == null ? "unknown" : worker.optString("status", "unknown"));
            addStatusRow(grid, "Vercel deploy integration", deploy == null ? "unknown" : deploy.optString("status", "unknown"));
            addStatusRow(grid, "Email Recruitment", email == null ? "unknown" : email.optString("status", "unknown"));
            addStatusRow(grid, "Discord webhook", discord == null ? "unknown" : discord.optString("status", "unknown"));
            addStatusRow(grid, "Locotrack logger", loco == null ? "unknown" : loco.optString("status", "unknown"));
            if (supabase != null) {
                String supabaseMetricsText = "Latency " + supabase.optInt("latency_ms", -1) + " ms · "
                    + "Stasiun " + (supabase.isNull("station_count") ? "—" : supabase.optString("station_count")) + " · "
                    + "Jadwal " + (supabase.isNull("schedule_count") ? "—" : supabase.optString("schedule_count"));
                grid.addView(label(supabaseMetricsText, 9, MUTED, false), top(7));
            }
            JSONObject queue = supabase == null ? null : supabase.optJSONObject("push_queue");
            if (queue != null) grid.addView(label("Antrean Push: " + queue.optString("status", "unknown") + " · terbuka " + (queue.isNull("open_count") ? "—" : queue.optString("open_count")), 9, MUTED, false), top(5));
            grid.setPadding(dp(12), dp(12), dp(12), dp(12)); grid.setBackground(round(GLASS, EDGE, 18));
            content.addView(grid, top(9));
        }

        content.addView(label("KIRIM NOTIFIKASI WEB PUSH", 10, WHITE, true), top(16));
        content.addView(info("Notifikasi ini dikirim ke browser/perangkat yang sudah berlangganan Web Push. Ini belum merupakan push native FCM/APNs untuk APK/IPA."), top(6));
        LinearLayout composer = panel();
        pushTitleField = field("Judul notifikasi (maks. 80 karakter)", "");
        pushBodyField = field("Isi notifikasi (maks. 220 karakter)", ""); pushBodyField.setMinLines(3); pushBodyField.setGravity(Gravity.TOP | Gravity.START);
        pushUrlField = field("URL tujuan (opsional, contoh /#dashboard)", "/");
        pushCategorySpinner = new Spinner(activity);
        pushCategorySpinner.setAdapter(new ArrayAdapter<>(activity, android.R.layout.simple_spinner_item,
            new String[]{"Pengumuman", "Pembaruan jadwal", "Pemeliharaan"}));
        composer.addView(pushTitleField); composer.addView(pushBodyField, top(7));
        composer.addView(sectionLabel("KATEGORI NOTIFIKASI"), top(8)); composer.addView(pushCategorySpinner, top(3));
        composer.addView(pushUrlField, top(7));
        Button send = actionButton("Kirim notifikasi ke antrean"); send.setOnClickListener(v -> sendNativePush()); composer.addView(send, top(10));
        content.addView(composer, top(8));

        LinearLayout historyHeading = new LinearLayout(activity); historyHeading.setGravity(Gravity.CENTER_VERTICAL);
        historyHeading.addView(label("RIWAYAT NOTIFIKASI", 10, WHITE, true), new LayoutParams(0, -2, 1));
        Button historyRefresh = ghostButton("Refresh"); historyRefresh.setOnClickListener(v -> loadSystemData()); historyHeading.addView(historyRefresh);
        content.addView(historyHeading, top(16));
        if (pushHistory.length() == 0) content.addView(info("Belum ada riwayat atau tabel riwayat belum tersedia."), top(7));
        for (int i = 0; i < Math.min(pushHistory.length(), 10); i++) {
            JSONObject item = pushHistory.optJSONObject(i); if (item == null) continue;
            LinearLayout row = panel();
            row.addView(label(item.optString("title", "Notifikasi"), 12, WHITE, true));
            row.addView(label(item.optString("body", ""), 10, MUTED, false), top(3));
            row.addView(label(item.optString("category", "info") + " · " + item.optString("created_at", ""), 8, MUTED, false), top(5));
            content.addView(row, top(7));
        }
    }

    private void addStatusRow(LinearLayout parent, String title, String value) {
        LinearLayout row = new LinearLayout(activity); row.setGravity(Gravity.CENTER_VERTICAL);
        row.addView(label(title, 10, WHITE, false), new LayoutParams(0, dp(30), 1));
        TextView badge = label(value.replace('_', ' ').toUpperCase(Locale.ROOT), 8, WHITE, true);
        badge.setGravity(Gravity.CENTER); badge.setPadding(dp(8), dp(5), dp(8), dp(5));
        badge.setBackground(round(0x33101010, 0x66FFFFFF, 14));
        row.addView(badge); parent.addView(row);
    }

    private void loadSystemData() {
        if (!(director || "master".equals(role)) || token == null || token.isEmpty()) return;
        notice.setText("Memeriksa layanan sistem dan riwayat notifikasi…");
        io.execute(() -> {
            JSONObject monitoring = null, push = null, analytics = null; Exception failure = null;
            try { monitoring = NativeAdminApi.monitoring(token); } catch (Exception error) { failure = error; }
            try { push = NativeAdminApi.pushHistory(); } catch (Exception error) { if (failure == null) failure = error; }
            try { analytics = NativeAdminApi.analytics(); } catch (Exception error) { if (failure == null) failure = error; }
            JSONObject finalMonitoring = monitoring; JSONObject finalPush = push; JSONObject finalAnalytics = analytics; Exception finalFailure = failure;
            activity.runOnUiThread(() -> {
                if (finalMonitoring != null) monitoringPayload = finalMonitoring;
                if (finalPush != null) pushHistory = finalPush.optJSONArray("history") == null ? new JSONArray() : finalPush.optJSONArray("history");
                if (finalAnalytics != null) analyticsPayload = finalAnalytics;
                if ("Sistem".equals(section)) renderSection();
                notice.setText(finalFailure == null ? "Status sistem diperbarui." : "Sebagian data sistem tidak tersedia: " + finalFailure.getMessage());
            });
        });
    }

    private void sendNativePush() {
        if (pushTitleField == null || pushBodyField == null) return;
        String title = value(pushTitleField), body = value(pushBodyField), url = value(pushUrlField);
        if (title.isEmpty() || body.isEmpty()) { notice.setText("Judul dan isi notifikasi wajib diisi."); return; }
        if (title.length() > 80 || body.length() > 220) { notice.setText("Judul maksimal 80 dan isi maksimal 220 karakter."); return; }
        String[] categories = {"announcements", "schedule", "maintenance"};
        int selected = pushCategorySpinner == null ? 0 : pushCategorySpinner.getSelectedItemPosition();
        JSONObject notification = obj("title", title, "body", body, "category", categories[Math.max(0, Math.min(categories.length - 1, selected))], "url", url.isEmpty() ? "/" : url);
        notice.setText("Memasukkan notifikasi ke antrean…");
        io.execute(() -> {
            try {
                JSONObject result = NativeAdminApi.sendPush(notification, token);
                activity.runOnUiThread(() -> {
                    notice.setText(result.optString("message", "Notifikasi masuk antrean."));
                    if (pushTitleField != null) pushTitleField.setText("");
                    if (pushBodyField != null) pushBodyField.setText("");
                    loadSystemData();
                });
            } catch (Exception error) { activity.runOnUiThread(() -> notice.setText("Notifikasi gagal dikirim: " + error.getMessage())); }
        });
    }

    // ---------------- API helpers and neutral glass controls ----------------
    private interface ApiSuccess { void accept(JSONObject response); }
    private void api(String action, JSONObject body, ApiSuccess success) {
        notice.setText("Memproses " + action + "…");
        io.execute(() -> {
            try { JSONObject result=NativeAdminApi.runAction(action,body,token); activity.runOnUiThread(()->{ if(success!=null)success.accept(result); else notice.setText("Berhasil."); }); }
            catch(Exception error){ activity.runOnUiThread(()->notice.setText("Gagal: "+error.getMessage())); }
        });
    }
    private JSONObject obj(Object... pairs) { JSONObject out=new JSONObject();try{for(int i=0;i+1<pairs.length;i+=2)out.put(String.valueOf(pairs[i]),pairs[i+1]);}catch(Exception ignored){}return out; }
    private JSONObject cloneJson(JSONObject raw) { try{return new JSONObject(raw.toString());}catch(Exception ignored){return new JSONObject();} }
    private String value(EditText e) { return e.getText().toString().trim(); }
    private int parseMinutes(String arrival,String departure){String v=(arrival.equalsIgnoreCase("Ls")||arrival.trim().isEmpty()||arrival.equals("-"))?departure:arrival;try{String[] p=v.split(":");return Integer.parseInt(p[0])*60+Integer.parseInt(p[1]);}catch(Exception ignored){return 0;}}
    private void cardTitle(String title,String subtitle){content.addView(label(title,19,WHITE,true));content.addView(label(subtitle,10,MUTED,false),top(4));}
    private LinearLayout panel(){LinearLayout box=new LinearLayout(activity);box.setOrientation(VERTICAL);box.setPadding(dp(14),dp(13),dp(14),dp(13));box.setBackground(round(GLASS,EDGE,20));return box;}
    private TextView info(String value){TextView t=label(value,10,MUTED,false);t.setPadding(dp(13),dp(12),dp(13),dp(12));t.setBackground(round(0x22101010,0x33FFFFFF,16));return t;}
    private TextView sectionLabel(String value){return label(value.toUpperCase(Locale.ROOT),9,MUTED,true);}
    private TextView label(String value,int size,int color,boolean bold){TextView t=new TextView(activity);t.setText(value);t.setTextColor(color);t.setTextSize(size);if(bold)t.setTypeface(Typeface.DEFAULT,Typeface.BOLD);t.setGravity(Gravity.CENTER_VERTICAL);return t;}
    private EditText field(String hint,String value){EditText e=new EditText(activity);e.setSingleLine(false);e.setText(value);e.setHint(hint);e.setTextColor(WHITE);e.setHintTextColor(0x99FFFFFF);e.setTextSize(12);e.setPadding(dp(12),dp(10),dp(12),dp(10));e.setBackground(round(0x22101010,0x44FFFFFF,13));return e;}
    private Button actionButton(String title){Button b=new Button(activity);b.setText(title);b.setTextColor(WHITE);b.setTextSize(12);b.setAllCaps(false);b.setTypeface(Typeface.DEFAULT,Typeface.BOLD);b.setBackground(round(0x55202020,0x77FFFFFF,22));return b;}
    private Button ghostButton(String title){Button b=new Button(activity);b.setText(title);b.setTextColor(0xDDFFFFFF);b.setTextSize(10);b.setAllCaps(false);b.setBackground(round(0x22101010,0x44FFFFFF,18));return b;}
    private LayoutParams top(int value){LayoutParams p=new LayoutParams(-1,-2);p.topMargin=dp(value);return p;}
    private GradientDrawable round(int fill,int stroke,int radius){GradientDrawable d=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{fill|0x08000000,fill});d.setCornerRadius(dp(radius));d.setStroke(dp(1),stroke);return d;}
    @Override protected void onDetachedFromWindow() {
        io.shutdownNow();
        super.onDetachedFromWindow();
    }

    private int dp(int value){return Math.round(value*activity.getResources().getDisplayMetrics().density);}
}
