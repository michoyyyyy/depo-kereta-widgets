package id.depokereta.widget;

import android.app.Activity;
import android.app.AlarmManager;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.provider.Settings;
import android.view.Gravity;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ImageView;
import android.widget.ScrollView;
import android.widget.TextView;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class WidgetControlActivity extends Activity {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private TextView status, cacheSummary;
    private Button downloadButton;
    private Button automationButton;
    private LinearLayout themeGrid;
    private String selectedTheme = "midnight";
    private boolean downloading = false;

    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WidgetRefreshWorker.schedulePeriodic(this);
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setClipToPadding(false);
        scroll.setBackgroundResource(R.drawable.app_background);
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setPadding(22, 28, 22, 28); root.setBackgroundColor(Color.TRANSPARENT);
        LinearLayout brandRow = new LinearLayout(this); brandRow.setOrientation(LinearLayout.HORIZONTAL); brandRow.setGravity(Gravity.CENTER_VERTICAL);
        ImageView brandIcon = new ImageView(this); brandIcon.setImageResource(R.mipmap.ic_launcher); brandIcon.setScaleType(ImageView.ScaleType.FIT_CENTER);
        LinearLayout.LayoutParams iconParams = new LinearLayout.LayoutParams(dp(64), dp(64)); iconParams.setMargins(0, 0, dp(14), 0); brandRow.addView(brandIcon, iconParams);
        LinearLayout brandText = new LinearLayout(this); brandText.setOrientation(LinearLayout.VERTICAL);
        brandText.addView(text("DEPO KERETA · WIDGET & OFFLINE CENTER", 10, 0xFF9DEBD8, true));
        TextView title = text("Depo Kereta", 23, 0xFFF5F7FC, true); title.setPadding(0, dp(4), 0, dp(3)); brandText.addView(title);
        brandText.addView(text("Atur widget, tema, dan data offline multi-stasiun.", 12, 0xFFB7C2D8, false));
        brandRow.addView(brandText, new LinearLayout.LayoutParams(0, -2, 1f)); root.addView(brandRow);

        root.addView(section("TEMA TAMPILAN"));
        TextView themeInfo = text("Pilih gradasi seperti di portal Depo Kereta. Pilihan disimpan otomatis di perangkat.", 13, 0xFFB7C2D8, false);
        root.addView(themeInfo);
        selectedTheme = WidgetDataStore.prefs(this).getString("theme", "midnight");
        themeGrid = new LinearLayout(this); themeGrid.setOrientation(LinearLayout.VERTICAL); themeGrid.setPadding(0, dp(8), 0, dp(2));
        root.addView(themeGrid);
        renderThemeGrid();

        root.addView(section("OFFLINE MANAGER"));
        TextView explanation = text("Unduh data stasiun dan jadwal Berikutnya, Kedatangan, serta Keberangkatan saat online. Setelah tersimpan, kamu dapat berpindah stasiun ketika offline. Data akan tetap ada setelah HP restart.", 13, 0xFFB7C2D8, false); root.addView(explanation);
        cacheSummary = text(cacheSummaryText(), 14, 0xFF9DEBD8, true); cacheSummary.setPadding(0, 12, 0, 6); root.addView(cacheSummary);
        downloadButton = new Button(this); downloadButton.setText("Unduh Semua Stasiun untuk Offline"); root.addView(downloadButton); downloadButton.setOnClickListener(v -> beginOfflineDownload());
        Button refresh = new Button(this); refresh.setText("Perbarui Widget Sekarang"); root.addView(refresh); refresh.setOnClickListener(v -> { WidgetRefreshWorker.enqueueNow(this); status.setText("Pembaruan dijadwalkan saat koneksi tersedia. Cache lama tetap aman."); });
        TextView automationInfo = text("Widget menyiapkan perpindahan jadwal dari cache sebelum countdown selesai. Agar Android dapat mengganti kartu dengan lebih presisi saat layar utama tidak dibuka, izinkan akses Alarm & pengingat di pengaturan sistem. Tanpa izin ini, Android tetap memakai alarm perkiraan dan dapat menunda pembaruan saat hemat baterai.", 12, 0xFFB7C2D8, false);
        automationInfo.setPadding(0, dp(14), 0, dp(5)); root.addView(automationInfo);
        automationButton = new Button(this); root.addView(automationButton);
        automationButton.setOnClickListener(v -> requestExactAlarmAccess());
        updateAutomationPermissionUi();
        status = text("Data dan tema disimpan di perangkat.", 12, 0xFFBBC6DA, false); status.setPadding(0, 10, 0, 6); root.addView(status);
        TextView compatibility = text("Android Lock Screen: tampil jika versi Android dan launcher perangkat mendukung third-party keyguard widgets. Jika tidak tersedia, widget tetap bisa dipasang di Home Screen.", 11, 0xFF8290AA, false); compatibility.setPadding(0, 14, 0, 0); root.addView(compatibility);
        scroll.addView(root); setContentView(scroll);
        String preferred = getIntent().getStringExtra("station_id");
        if (preferred != null) status.setText("Widget stasiun " + preferred + " dibuka. Gunakan menu edit widget untuk mengganti stasiun.");
    }

    private void requestExactAlarmAccess() {
        if (Build.VERSION.SDK_INT < 31) {
            status.setText("Android versi ini tidak memerlukan izin Alarm & pengingat khusus.");
            return;
        }
        AlarmManager alarm = (AlarmManager) getSystemService(ALARM_SERVICE);
        if (alarm != null && alarm.canScheduleExactAlarms()) {
            status.setText("Alarm presisi sudah aktif. Menjadwalkan ulang pergantian widget…");
            WidgetRefreshWorker.enqueueNow(this);
            WidgetBoundaryReceiver.scheduleNext(this);
            updateAutomationPermissionUi();
            return;
        }
        try {
            startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                Uri.parse("package:" + getPackageName())));
        } catch (Exception error) {
            status.setText("Buka Pengaturan > Aplikasi > Akses aplikasi khusus > Alarm & pengingat, lalu izinkan Depo Kereta.");
        }
    }

    private void updateAutomationPermissionUi() {
        if (automationButton == null) return;
        if (Build.VERSION.SDK_INT < 31) {
            automationButton.setText("Otomatisasi jadwal aktif di perangkat ini");
            automationButton.setEnabled(false);
            return;
        }
        AlarmManager alarm = (AlarmManager) getSystemService(ALARM_SERVICE);
        boolean allowed = alarm != null && alarm.canScheduleExactAlarms();
        automationButton.setText(allowed
            ? "✓ Alarm presisi aktif — jadwal otomatis"
            : "Aktifkan pergantian jadwal lebih presisi");
        automationButton.setEnabled(!allowed);
    }

    @Override protected void onResume() {
        super.onResume();
        updateAutomationPermissionUi();
        WidgetBoundaryReceiver.scheduleNext(this);
        WidgetRefreshWorker.enqueueNow(this);
    }

    private void renderThemeGrid() {
        if (themeGrid == null) return;
        themeGrid.removeAllViews();
        for (int start = 0; start < WidgetDataStore.THEME_KEYS.length; start += 3) {
            LinearLayout row = new LinearLayout(this);
            row.setOrientation(LinearLayout.HORIZONTAL);
            for (int column = start; column < Math.min(start + 3, WidgetDataStore.THEME_KEYS.length); column++) {
                final int index = column;
                String key = WidgetDataStore.THEME_KEYS[index];
                int[] colors = themeColors(key);
                TextView swatch = new TextView(this);
                swatch.setText(WidgetDataStore.THEME_LABELS[index] + (key.equals(selectedTheme) ? "  ✓" : ""));
                swatch.setTextColor(Color.WHITE);
                swatch.setTextSize(11);
                swatch.setTypeface(null, 1);
                swatch.setGravity(Gravity.BOTTOM | Gravity.START);
                swatch.setPadding(dp(10), dp(8), dp(8), dp(10));
                GradientDrawable background = new GradientDrawable(GradientDrawable.Orientation.TL_BR, colors);
                background.setCornerRadius(dp(14));
                background.setStroke(key.equals(selectedTheme) ? dp(2) : dp(1), key.equals(selectedTheme) ? 0xFFB8F5E8 : 0x665E6B83);
                swatch.setBackground(background);
                LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(0, dp(66), 1f);
                params.setMargins(dp(3), dp(3), dp(3), dp(3));
                row.addView(swatch, params);
                swatch.setOnClickListener(v -> {
                    selectedTheme = key;
                    WidgetDataStore.prefs(this).edit().putString("theme", key).apply();
                    refreshAllWidgets();
                    renderThemeGrid();
                    status.setText("Tema " + WidgetDataStore.THEME_LABELS[index] + " tersimpan permanen di perangkat.");
                });
            }
            while (row.getChildCount() < 3) {
                View spacer = new View(this);
                LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(0, dp(66), 1f);
                params.setMargins(dp(3), dp(3), dp(3), dp(3));
                row.addView(spacer, params);
            }
            themeGrid.addView(row);
        }
    }

    private int[] themeColors(String key) {
        switch (key) {
            case "deep_navy": return new int[]{0xFF101B38, 0xFF263E7A};
            case "ocean": return new int[]{0xFF103340, 0xFF087A8A};
            case "blue_current": return new int[]{0xFF103C4C, 0xFF117F91};
            case "teal": return new int[]{0xFF10433F, 0xFF187C72};
            case "jade": return new int[]{0xFF174A48, 0xFF2D8177};
            case "forest": return new int[]{0xFF233A2B, 0xFF466A43};
            case "olive": return new int[]{0xFF3A3D25, 0xFF777746};
            case "indigo": return new int[]{0xFF28234E, 0xFF51468B};
            case "cobalt": return new int[]{0xFF17385D, 0xFF2767A5};
            case "violet": return new int[]{0xFF292145, 0xFF694579};
            case "plum": return new int[]{0xFF3D2439, 0xFF7E4168};
            case "rose": return new int[]{0xFF482C40, 0xFFA05270};
            case "burgundy": return new int[]{0xFF431F31, 0xFF772D48};
            case "ember": return new int[]{0xFF4A2A20, 0xFFA4512E};
            case "terracotta": return new int[]{0xFF503324, 0xFF986344};
            case "amber": return new int[]{0xFF4B351B, 0xFF9C7135};
            case "cocoa": return new int[]{0xFF3D2D26, 0xFF77553E};
            case "graphite": return new int[]{0xFF202833, 0xFF566373};
            case "steel": return new int[]{0xFF213847, 0xFF456D86};
            case "arctic": return new int[]{0xFF193C4A, 0xFF4C8B9F};
            case "aurora": return new int[]{0xFF1C3C3D, 0xFF4A817B};
            case "sakura": return new int[]{0xFF4A3047, 0xFF986080};
            default: return new int[]{0xFF152033, 0xFF2E4566};
        }
    }

    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }

    private TextView text(String value, int size, int color, boolean bold) {
        TextView t = new TextView(this); t.setText(value); t.setTextSize(size); t.setTextColor(color); if (bold) t.setTypeface(null, 1); t.setPadding(0, 3, 0, 3); return t;
    }
    private TextView section(String title) {
        TextView t = text(title, 11, 0xFF9DEBD8, true); t.setPadding(0, 24, 0, 8); return t;
    }

    private void beginOfflineDownload() {
        if (downloading) return;
        downloading = true; downloadButton.setEnabled(false); downloadButton.setText("Mengunduh…"); status.setText("Mengambil daftar stasiun…");
        executor.execute(() -> {
            try {
                int count = WidgetDataStore.downloadAllStations(this, (completed, total, cached, stationName) -> runOnUiThread(() -> {
                    status.setText("Mengunduh " + stationName + " · " + completed + "/" + total + " permintaan · " + cached + " cache berhasil");
                    cacheSummary.setText("Progres offline: " + Math.round(completed * 100f / Math.max(1,total)) + "% · " + WidgetDataStore.cachedPayloadCount(this) + "/" + total + " kartu jadwal");
                }));
                runOnUiThread(() -> status.setText("Selesai. " + count + " data jadwal tersimpan untuk penggunaan offline."));
            } catch (Exception error) {
                runOnUiThread(() -> status.setText("Unduhan tidak selesai: " + error.getMessage() + ". Cache lama tidak dihapus."));
            } finally {
                runOnUiThread(() -> { downloading = false; downloadButton.setEnabled(true); downloadButton.setText("Unduh / Perbarui Semua Stasiun"); cacheSummary.setText(cacheSummaryText() + " · " + lastDownloadLabel()); refreshAllWidgets(); });
            }
        });
    }

    private String cacheSummaryText() {
        int stationCount = WidgetDataStore.cachedStationCount(this);
        int payloadCount = WidgetDataStore.cachedPayloadCount(this);
        return "Cache siap: " + stationCount + " stasiun · " + payloadCount + " kartu jadwal";
    }

    private String lastDownloadLabel() {
        long when = WidgetDataStore.prefs(this).getLong("offline_download_at", 0L);
        return when == 0 ? "belum pernah diunduh" : "update " + new SimpleDateFormat("dd/MM HH:mm", Locale.getDefault()).format(new Date(when));
    }

    private void refreshAllWidgets() {
        AppWidgetManager manager = AppWidgetManager.getInstance(this);
        for (int id : TrainWidgetProvider.allWidgetIds(this)) TrainWidgetProvider.updateOne(this, manager, id);
    }

    @Override protected void onDestroy() { super.onDestroy(); executor.shutdownNow(); }
}
