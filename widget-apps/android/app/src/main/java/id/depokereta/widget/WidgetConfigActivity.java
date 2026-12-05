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

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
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
        final String id;
        final String label;
        StationOption(String id, String label) { this.id = id; this.label = label; }
        @Override public String toString() { return label; }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setResult(RESULT_CANCELED);
        appWidgetId = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(24, 28, 24, 24);
        root.setBackgroundColor(0xFF0A1020);

        TextView title = new TextView(this);
        title.setText("Atur Widget Depo Kereta");
        title.setTextColor(0xFFF4F6FF);
        title.setTextSize(21);
        title.setTypeface(null, 1);
        root.addView(title);

        TextView stationLabel = label("Pilih stasiun");
        root.addView(stationLabel);
        stationSpinner = new Spinner(this);
        root.addView(stationSpinner);

        root.addView(label("Informasi yang ditampilkan"));
        eventGroup = new RadioGroup(this);
        addRadio(eventGroup, "Berikutnya", "next", true);
        addRadio(eventGroup, "Kedatangan", "arrival", false);
        addRadio(eventGroup, "Keberangkatan", "departure", false);
        root.addView(eventGroup);

        status = label("Memuat daftar stasiun…");
        root.addView(status);

        Button save = new Button(this);
        save.setText("Simpan Widget");
        root.addView(save);
        save.setOnClickListener(view -> saveConfiguration());
        setContentView(root);
        loadStations();
    }

    private TextView label(String value) {
        TextView text = new TextView(this);
        text.setText(value);
        text.setTextColor(0xFFB9C6E2);
        text.setTextSize(14);
        text.setPadding(0, 20, 0, 8);
        return text;
    }

    private void addRadio(RadioGroup group, String text, String tag, boolean checked) {
        RadioButton button = new RadioButton(this);
        button.setText(text);
        button.setTag(tag);
        button.setId(View.generateViewId());
        button.setTextColor(0xFFF4F6FF);
        button.setChecked(checked);
        group.addView(button);
    }

    private void loadStations() {
        executor.execute(() -> {
            try {
                HttpURLConnection connection = (HttpURLConnection) new URL(BuildConfig.WIDGET_API_BASE + "?mode=stations").openConnection();
                connection.setConnectTimeout(7000);
                connection.setReadTimeout(7000);
                connection.setRequestMethod("GET");
                StringBuilder raw = new StringBuilder();
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(connection.getInputStream()))) {
                    String line;
                    while ((line = reader.readLine()) != null) raw.append(line);
                } finally { connection.disconnect(); }
                JSONObject response = new JSONObject(raw.toString());
                JSONArray array = response.optJSONArray("stations");
                if (array == null) throw new IllegalStateException("Daftar stasiun tidak tersedia.");
                stations.clear();
                for (int i = 0; i < array.length(); i++) {
                    JSONObject item = array.getJSONObject(i);
                    stations.add(new StationOption(item.optString("id"), item.optString("name") + " (" + item.optString("code") + ")"));
                }
                runOnUiThread(() -> {
                    ArrayAdapter<StationOption> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, stations);
                    adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
                    stationSpinner.setAdapter(adapter);
                    status.setText(stations.size() + " stasiun tersedia.");
                });
            } catch (Exception error) {
                runOnUiThread(() -> status.setText("Gagal memuat stasiun. Periksa domain API di build.gradle.kts. " + error.getMessage()));
            }
        });
    }

    private void saveConfiguration() {
        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID || stations.isEmpty()) {
            status.setText("Pilih stasiun setelah daftar berhasil dimuat.");
            return;
        }
        StationOption selected = (StationOption) stationSpinner.getSelectedItem();
        if (selected == null) return;
        String event = "next";
        int checked = eventGroup.getCheckedRadioButtonId();
        if (checked != -1) {
            View button = eventGroup.findViewById(checked);
            if (button != null && button.getTag() != null) event = String.valueOf(button.getTag());
        }
        getSharedPreferences(WidgetRefreshWorker.PREFS, MODE_PRIVATE).edit()
            .putString("station_" + appWidgetId, selected.id)
            .putString("event_" + appWidgetId, event)
            .apply();

        Intent result = new Intent();
        result.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        setResult(RESULT_OK, result);
        AppWidgetManager manager = AppWidgetManager.getInstance(this);
        TrainWidgetProvider.updateOne(this, manager, appWidgetId);
        WidgetRefreshWorker.enqueueNow(this);
        finish();
    }

    @Override protected void onDestroy() {
        super.onDestroy();
        executor.shutdownNow();
    }
}
