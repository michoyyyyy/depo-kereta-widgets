package id.depokereta.widget;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

public final class WidgetDataStore {
    public static final String[] EVENTS = {"next", "arrival", "departure"};
    public static final String[] THEME_KEYS = {
        "midnight", "deep_navy", "ocean", "blue_current", "teal", "jade", "forest", "olive",
        "indigo", "cobalt", "violet", "plum", "rose", "burgundy", "ember", "terracotta",
        "amber", "cocoa", "graphite", "steel", "arctic", "aurora", "sakura"
    };
    public static final String[] THEME_LABELS = {
        "Midnight", "Deep Navy", "Ocean", "Blue Current", "Teal", "Jade", "Forest", "Olive",
        "Indigo", "Cobalt", "Violet", "Plum", "Rose", "Burgundy", "Ember", "Terracotta",
        "Amber", "Cocoa", "Graphite", "Steel", "Arctic", "Aurora", "Sakura"
    };

    private WidgetDataStore() {}

    public static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(WidgetRefreshWorker.PREFS, Context.MODE_PRIVATE);
    }

    public static String cacheKey(String station, String event) {
        return "cache_" + station + "_" + event;
    }

    public static void savePayload(Context context, String station, String event, JSONObject payload) {
        prefs(context).edit()
            .putString(cacheKey(station, event), payload.toString())
            .putLong("cached_at_" + station + "_" + event, System.currentTimeMillis())
            .apply();
    }

    public static JSONObject cachedPayload(Context context, String station, String event) {
        String raw = prefs(context).getString(cacheKey(station, event), null);
        if (raw == null) return null;
        try { return new JSONObject(raw); } catch (Exception ignored) { return null; }
    }

    public static long cachedAt(Context context, String station, String event) {
        return prefs(context).getLong("cached_at_" + station + "_" + event, 0L);
    }

    public static JSONObject fetch(String station, String event) throws Exception {
        Uri uri = Uri.parse(BuildConfig.WIDGET_API_BASE).buildUpon()
            .appendQueryParameter("station", station)
            .appendQueryParameter("event", event)
            .build();
        return request(uri.toString());
    }

    public static JSONObject fetchStations() throws Exception {
        Uri uri = Uri.parse(BuildConfig.WIDGET_API_BASE).buildUpon()
            .appendQueryParameter("mode", "stations").build();
        JSONObject result = request(uri.toString());
        if (result.optJSONArray("stations") == null) throw new IllegalStateException("API tidak mengembalikan daftar stasiun.");
        return result;
    }

    private static JSONObject request(String address) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(address).openConnection();
        connection.setConnectTimeout(9000);
        connection.setReadTimeout(9000);
        connection.setRequestMethod("GET");
        connection.setRequestProperty("Accept", "application/json");
        try {
            int code = connection.getResponseCode();
            java.io.InputStream stream = code >= 400 ? connection.getErrorStream() : connection.getInputStream();
            if (stream == null) throw new IllegalStateException("API mengembalikan HTTP " + code);
            StringBuilder raw = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) raw.append(line);
            }
            JSONObject result = new JSONObject(raw.toString());
            if (code < 200 || code >= 300 || !result.optBoolean("ok")) {
                throw new IllegalStateException(result.optString("error", "Widget API HTTP " + code));
            }
            return result;
        } finally { connection.disconnect(); }
    }

    public interface ProgressListener {
        void onProgress(int completed, int total, int cached, String stationName);
    }

    public static int downloadAllStations(Context context, ProgressListener listener) throws Exception {
        JSONObject stationResponse = fetchStations();
        JSONArray stations = stationResponse.getJSONArray("stations");
        prefs(context).edit().putString("offline_stations", stations.toString())
            .putLong("offline_station_list_at", System.currentTimeMillis()).apply();
        int total = stations.length() * EVENTS.length;
        int completed = 0;
        int cached = 0;
        for (int i = 0; i < stations.length(); i++) {
            JSONObject station = stations.getJSONObject(i);
            String id = station.optString("id", "").trim();
            String name = station.optString("shortName", station.optString("name", id));
            if (id.isEmpty()) { completed += EVENTS.length; continue; }
            for (String event : EVENTS) {
                try {
                    JSONObject payload = fetch(id, event);
                    savePayload(context, id, event, payload);
                    cached++;
                } catch (Exception ignored) {
                    // Keep older cache; never erase offline data when a refresh fails.
                }
                completed++;
                if (listener != null) listener.onProgress(completed, total, cached, name);
                try { Thread.sleep(120L); } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt(); throw new InterruptedException("Unduhan offline dibatalkan.");
                }
            }
        }
        prefs(context).edit().putLong("offline_download_at", System.currentTimeMillis()).apply();
        return cached;
    }

    public static int cachedPayloadCount(Context context) {
        String raw = prefs(context).getString("offline_stations", null);
        if (raw == null) return 0;
        try {
            JSONArray stations = new JSONArray(raw);
            int count = 0;
            for (int i=0; i<stations.length(); i++) {
                JSONObject item = stations.optJSONObject(i);
                if (item == null) continue;
                String id = item.optString("id", "");
                if (id.isEmpty()) continue;
                for (String event : EVENTS) if (cachedPayload(context, id, event) != null) count++;
            }
            return count;
        } catch (Exception ignored) { return 0; }
    }

    public static int cachedStationCount(Context context) {
        String raw = prefs(context).getString("offline_stations", null);
        if (raw == null) return 0;
        try {
            JSONArray stations = new JSONArray(raw);
            int count = 0;
            for (int i=0; i<stations.length(); i++) {
                String id = stations.optJSONObject(i) == null ? "" : stations.optJSONObject(i).optString("id", "");
                if (!id.isEmpty() && cachedPayload(context, id, "next") != null) count++;
            }
            return count;
        } catch (Exception ignored) { return 0; }
    }

    public static int themeResource(Context context, String key) {
        String safe = key == null ? "midnight" : key;
        int id = context.getResources().getIdentifier("widget_theme_" + safe, "drawable", context.getPackageName());
        return id == 0 ? R.drawable.widget_theme_midnight : id;
    }
}
