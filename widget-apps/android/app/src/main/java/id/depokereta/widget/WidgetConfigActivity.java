package id.depokereta.widget;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.Spinner;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class WidgetConfigActivity extends Activity {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final ArrayList<StationOption> stations = new ArrayList<>();
    private Spinner stationSpinner;
    private RadioGroup eventGroup;
    private TextView status;
    private int appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID;

    private static final class StationOption {
        final String id, label;
        StationOption(String id, String label) { this.id = id; this.label = label; }
        @Override public String toString() { return label; }
    }

    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setResult(RESULT_CANCELED);
        appWidgetId = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL); root.setPadding(24, 28, 24, 24); root.setBackgroundColor(0xFF0A1020);
        TextView title = new TextView(this); title.setText("Atur Widget Depo Kereta"); title.setTextColor(0xFFF4F6FF); title.setTextSize(21); title.setTypeface(null, 1); root.addView(title);
        TextView stationLabel = label("Pilih stasiun (tersimpan offline juga)"); root.addView(stationLabel);
        stationSpinner = new Spinner(this); root.addView(stationSpinner);
        root.addView(label("Informasi yang ditampilkan"));
        eventGroup = new RadioGroup(this);
        addRadio(eventGroup, "Berikutnya", "next", true); addRadio(eventGroup, "Kedatangan", "arrival", false); addRadio(eventGroup, "Keberangkatan", "departure", false); root.addView(eventGroup);
        status = label("Memeriksa daftar stasiun tersimpan…"); root.addView(status);
        Button save = new Button(this); save.setText("Simpan Widget"); root.addView(save); save.setOnClickListener(view -> saveConfiguration());
        setContentView(root);
        loadCachedStations();
        refreshStationsOnline();
    }

    private TextView label(String value) { TextView text = new TextView(this); text.setText(value); text.setTextColor(0xFFB9C6E2); text.setTextSize(14); text.setPadding(0, 18, 0, 8); return text; }
    private void addRadio(RadioGroup group, String text, String tag, boolean checked) {
        RadioButton button = new RadioButton(this); button.setText(text); button.setTag(tag); button.setId(View.generateViewId()); button.setTextColor(0xFFF4F6FF); button.setChecked(checked); group.addView(button);
    }

    private void loadCachedStations() {
        String raw = WidgetDataStore.prefs(this).getString("offline_stations", null);
        if (raw == null) { status.setText("Belum ada daftar offline. Sambungkan internet atau buka Offline Manager."); return; }
        try {
            JSONArray array = new JSONArray(raw); stations.clear();
            for (int i=0; i<array.length(); i++) {
                JSONObject item = array.getJSONObject(i);
                stations.add(new StationOption(item.optString("id"), item.optString("shortName", item.optString("name")) + " (" + item.optString("code") + ")"));
            }
            showStations("Daftar lokal tersedia: " + stations.size() + " stasiun. Bisa dipilih offline.");
        } catch (Exception error) { status.setText("Cache daftar stasiun tidak terbaca."); }
    }

    private void refreshStationsOnline() {
        executor.execute(() -> {
            try {
                JSONObject response = WidgetDataStore.fetchStations();
                JSONArray array = response.getJSONArray("stations");
                WidgetDataStore.prefs(this).edit().putString("offline_stations", array.toString()).putLong("offline_station_list_at", System.currentTimeMillis()).apply();
                ArrayList<StationOption> latest = new ArrayList<>();
                for (int i=0; i<array.length(); i++) {
                    JSONObject item = array.getJSONObject(i);
                    latest.add(new StationOption(item.optString("id"), item.optString("shortName", item.optString("name")) + " (" + item.optString("code") + ")"));
                }
                runOnUiThread(() -> { stations.clear(); stations.addAll(latest); showStations("Daftar stasiun diperbarui dari server: " + stations.size() + " stasiun."); });
            } catch (Exception ignored) {
                runOnUiThread(() -> { if (stations.isEmpty()) status.setText("Offline: unduh daftar stasiun lebih dahulu saat internet tersedia."); });
            }
        });
    }

    private void showStations(String message) {
        ArrayAdapter<StationOption> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, stations);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item); stationSpinner.setAdapter(adapter); status.setText(message);
        String preferred = getIntent().getStringExtra("station_id");
        if (preferred != null) for (int i=0; i<stations.size(); i++) if (preferred.equals(stations.get(i).id)) stationSpinner.setSelection(i);
    }

    private void saveConfiguration() {
        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID || stations.isEmpty()) { status.setText("Daftar stasiun belum tersedia."); return; }
        StationOption selected = (StationOption) stationSpinner.getSelectedItem(); if (selected == null) return;
        String event = "next"; int checked = eventGroup.getCheckedRadioButtonId();
        if (checked != -1) { View button = eventGroup.findViewById(checked); if (button != null && button.getTag() != null) event = String.valueOf(button.getTag()); }
        WidgetDataStore.prefs(this).edit().putString("station_" + appWidgetId, selected.id).putString("station_name_" + appWidgetId, selected.label).putString("event_" + appWidgetId, event).apply();
        Intent result = new Intent(); result.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId); setResult(RESULT_OK, result);
        AppWidgetManager manager = AppWidgetManager.getInstance(this); TrainWidgetProvider.updateOne(this, manager, appWidgetId);
        WidgetRefreshWorker.enqueueNow(this); finish();
    }

    @Override protected void onDestroy() { super.onDestroy(); executor.shutdownNow(); }
}
