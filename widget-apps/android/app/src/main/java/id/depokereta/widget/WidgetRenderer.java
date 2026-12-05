package id.depokereta.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.SystemClock;
import android.widget.RemoteViews;

import org.json.JSONObject;

public final class WidgetRenderer {
    private WidgetRenderer() {}

    public static void render(Context context, AppWidgetManager manager, int widgetId) {
        JSONObject payload = null;
        String raw = context.getSharedPreferences(WidgetRefreshWorker.PREFS, Context.MODE_PRIVATE)
            .getString("payload_" + widgetId, null);
        if (raw != null) {
            try { payload = new JSONObject(raw); } catch (Exception ignored) { payload = null; }
        }

        int minWidth = manager.getAppWidgetOptions(widgetId).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 120);
        int maxWidth = manager.getAppWidgetOptions(widgetId).getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, minWidth);
        boolean rectangle = Math.max(minWidth, maxWidth) >= 210;
        RemoteViews views = new RemoteViews(context.getPackageName(), rectangle ? R.layout.widget_rectangle : R.layout.widget_square);

        JSONObject station = payload == null ? null : payload.optJSONObject("station");
        JSONObject train = payload == null ? null : payload.optJSONObject("train");
        JSONObject event = payload == null ? null : payload.optJSONObject("event");
        boolean available = payload != null && payload.optBoolean("available") && train != null && event != null;

        String stationName = station == null ? "DEPO KERETA" : station.optString("shortName", station.optString("name", "DEPO KERETA"));
        views.setTextViewText(R.id.widgetStation, stationName.toUpperCase());
        if (available) {
            views.setTextViewText(R.id.widgetTrainNo, train.optString("no", "-"));
            views.setTextViewText(R.id.widgetTrainName, train.optString("name", "Kereta berikutnya"));
            views.setTextViewText(R.id.widgetRelation, train.optString("relation", "-"));
            views.setTextViewText(R.id.widgetDirection, payload.optString("direction", "Arah perjalanan"));
            String stage = event.optString("label", "BERIKUTNYA");
            String time = event.optString("time", "-");
            String status = train.optString("status", "REGULER");
            views.setTextViewText(R.id.widgetEventTime, stage + " " + time + " WIB · " + status);
            long seconds = Math.max(0L, event.optLong("secondsRemaining", 0L));
            long base = SystemClock.elapsedRealtime() + seconds * 1000L;
            views.setChronometer(R.id.widgetCountdown, base, "%s", true);
            if (Build.VERSION.SDK_INT >= 24) views.setChronometerCountDown(R.id.widgetCountdown, true);
            if (rectangle) views.setTextViewText(R.id.widgetUpdated, "JADWAL GAPEKA · WIB");
        } else {
            views.setTextViewText(R.id.widgetTrainNo, "—");
            views.setTextViewText(R.id.widgetTrainName, "Tidak ada jadwal berikutnya");
            views.setTextViewText(R.id.widgetRelation, "Periksa kembali jadwal stasiun");
            views.setTextViewText(R.id.widgetDirection, "Data akan diperbarui otomatis");
            views.setTextViewText(R.id.widgetEventTime, "JADWAL BELUM TERSEDIA");
            views.setTextViewText(R.id.widgetCountdown, "--:--");
            if (rectangle) views.setTextViewText(R.id.widgetUpdated, "MENUNGGU DATA");
        }

        Intent open = new Intent(context, MainActivity.class);
        if (station != null) open.putExtra("station_id", station.optString("id", ""));
        PendingIntent pending = PendingIntent.getActivity(context, widgetId, open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widgetRoot, pending);
        manager.updateAppWidget(widgetId, views);
    }
}
