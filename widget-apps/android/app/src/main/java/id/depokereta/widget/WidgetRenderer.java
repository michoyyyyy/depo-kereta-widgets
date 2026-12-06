package id.depokereta.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.SystemClock;
import android.widget.RemoteViews;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;

import org.json.JSONObject;

import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

public final class WidgetRenderer {
    private WidgetRenderer() {}

    public static void render(Context context, AppWidgetManager manager, int widgetId) {
        android.content.SharedPreferences prefs = WidgetDataStore.prefs(context);
        String stationId = prefs.getString("station_" + widgetId, "delanggu");
        String eventType = prefs.getString("event_" + widgetId, "next");
        JSONObject payload = WidgetDataStore.cachedPayload(context, stationId, eventType);
        if (payload == null && !"next".equals(eventType)) payload = WidgetDataStore.cachedPayload(context, stationId, "next");
        render(context, manager, widgetId, payload);
    }

    public static void render(Context context, AppWidgetManager manager, int widgetId, JSONObject payload) {
        android.content.SharedPreferences prefs = WidgetDataStore.prefs(context);
        String stationId = prefs.getString("station_" + widgetId, "delanggu");
        String eventType = prefs.getString("event_" + widgetId, "next");

        android.os.Bundle options = manager.getAppWidgetOptions(widgetId);
        int minWidth = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 120);
        int maxWidth = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, minWidth);
        int minHeight = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 120);
        int maxHeight = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, minHeight);
        boolean tall = Math.max(minHeight, maxHeight) > Math.max(minWidth, maxWidth) * 1.18f;
        boolean rectangle = Math.max(minWidth, maxWidth) >= 205;
        int hostCategory = options.getInt(AppWidgetManager.OPTION_APPWIDGET_HOST_CATEGORY, AppWidgetProviderInfo.WIDGET_CATEGORY_HOME_SCREEN);
        boolean keyguard = (hostCategory & AppWidgetProviderInfo.WIDGET_CATEGORY_KEYGUARD) != 0;
        int layout = keyguard ? R.layout.widget_lock_screen : (tall ? R.layout.widget_tall : (rectangle ? R.layout.widget_rectangle : R.layout.widget_square));
        RemoteViews views = new RemoteViews(context.getPackageName(), layout);

        JSONObject station = payload == null ? null : payload.optJSONObject("station");
        JSONObject train = payload == null ? null : payload.optJSONObject("train");
        JSONObject event = payload == null ? null : payload.optJSONObject("event");
        boolean available = payload != null && payload.optBoolean("available") && train != null && event != null;
        String stationName = station == null ? prefs.getString("station_name_" + widgetId, "DEPO KERETA") : station.optString("shortName", station.optString("name", "DEPO KERETA"));
        String stationCode = station == null ? "" : station.optString("code", "");
        views.setTextViewText(R.id.widgetStation, (stationName + (stationCode.isEmpty() ? "" : " · " + stationCode)).toUpperCase(Locale.ROOT));
        if (available) {
            views.setTextViewText(R.id.widgetTrainNo, train.optString("no", "—"));
            views.setTextViewText(R.id.widgetTrainName, train.optString("name", "Kereta berikutnya"));
            views.setTextViewText(R.id.widgetRelation, train.optString("relation", "—"));
            String stage = event.optString("label", "BERIKUTNYA");
            String time = event.optString("time", "—");
            String status = train.optString("status", "REGULER");
            views.setTextViewText(R.id.widgetEventLabel, stage);
            views.setTextViewText(R.id.widgetEventTime, stage + " " + time + " WIB · " + status);
            long targetMillis = parseTargetMillis(event.optString("targetAt", ""));
            if (targetMillis <= 0L) targetMillis = System.currentTimeMillis() + Math.max(0L, event.optLong("secondsRemaining", 0L)) * 1000L;
            long delta = Math.max(0L, targetMillis - System.currentTimeMillis());
            long base = SystemClock.elapsedRealtime() + delta;
            views.setChronometer(R.id.widgetCountdown, base, "%s", true);
            if (Build.VERSION.SDK_INT >= 24) views.setChronometerCountDown(R.id.widgetCountdown, true);
            long cachedAt = WidgetDataStore.cachedAt(context, stationId, eventType);
            boolean connected = isNetworkConnected(context);
            String stamp = cachedAt > 0 ? new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date(cachedAt)) + " WIB" : "—";
            String freshness = !connected ? "OFFLINE · DATA " + stamp : "DATA " + stamp;
            if (connected && cachedAt > 0 && System.currentTimeMillis() - cachedAt > 20 * 60 * 1000L) freshness = "CACHE LAMA · " + freshness;
            if ((rectangle || tall) && !keyguard) {
                views.setTextViewText(R.id.widgetUpdated, freshness);
                views.setTextViewText(R.id.widgetCountdownCaption, "TARGET " + time + " WIB");
            } else {
                views.setTextViewText(R.id.widgetUpdated, freshness);
            }
        } else {
            views.setTextViewText(R.id.widgetTrainNo, "—");
            views.setTextViewText(R.id.widgetTrainName, "Data belum tersedia");
            views.setTextViewText(R.id.widgetRelation, "Unduh stasiun ini saat online");
            views.setTextViewText(R.id.widgetEventLabel, "OFFLINE");
            views.setTextViewText(R.id.widgetEventTime, "JADWAL BELUM TERSIMPAN");
            views.setTextViewText(R.id.widgetCountdown, "--:--");
            if ((rectangle || tall) && !keyguard) { views.setTextViewText(R.id.widgetUpdated, "PERIKSA OFFLINE MANAGER"); views.setTextViewText(R.id.widgetCountdownCaption, "BELUM ADA CACHE"); }
        }

        String theme = prefs.getString("theme", "midnight");
        int background = WidgetDataStore.themeResource(context, theme);
        views.setInt(R.id.widgetRoot, "setBackgroundResource", background);
        if ((rectangle || tall) && !keyguard) {
            int panelId = context.getResources().getIdentifier("widgetCountdownPanel", "id", context.getPackageName());
            if (panelId != 0) views.setInt(panelId, "setBackgroundResource", R.drawable.widget_countdown_panel);
        }

        Intent open = new Intent(context, MainActivity.class);
        open.putExtra("station_id", stationId);
        PendingIntent pending = PendingIntent.getActivity(context, widgetId, open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widgetRoot, pending);
        manager.updateAppWidget(widgetId, views);
    }

    private static boolean isNetworkConnected(Context context) {
        try {
            ConnectivityManager manager = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (manager == null) return false;
            Network network = manager.getActiveNetwork();
            NetworkCapabilities capabilities = network == null ? null : manager.getNetworkCapabilities(network);
            return capabilities != null && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (Exception ignored) { return false; }
    }

    private static long parseTargetMillis(String value) {
        if (value == null || value.isEmpty()) return 0L;
        try { return Instant.parse(value).toEpochMilli(); }
        catch (DateTimeParseException ignored) { return 0L; }
    }
}
