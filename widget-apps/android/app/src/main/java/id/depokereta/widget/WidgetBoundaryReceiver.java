package id.depokereta.widget;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.Instant;

/**
 * Applies the next precomputed widget state from local cache at a train-time
 * boundary. This receiver does not need network access, so the visible widget
 * can advance even when the device is briefly offline.
 */
public class WidgetBoundaryReceiver extends BroadcastReceiver {
    public static final String ACTION_BOUNDARY = "id.depokereta.widget.ACTION_TRAIN_BOUNDARY";
    private static final int REQUEST_CODE = 74120;
    private static final long BOUNDARY_GRACE_MS = 300L;

    @Override public void onReceive(Context context, Intent intent) {
        if (intent == null || !ACTION_BOUNDARY.equals(intent.getAction())) return;

        renderDueStates(context);
        scheduleNext(context);
        // Refresh the remaining timeline from the server when connectivity allows.
        // The already-prepared local state has been rendered before this work starts.
        WidgetRefreshWorker.enqueueNow(context);
    }

    public static String indexKey(int widgetId) { return "timeline_index_" + widgetId; }

    /** Render the latest due item for each widget, including after a delayed alarm. */
    public static void renderDueStates(Context context) {
        long now = System.currentTimeMillis();
        int[] ids = TrainWidgetProvider.allWidgetIds(context);
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        for (int widgetId : ids) {
            String station = WidgetDataStore.prefs(context).getString("station_" + widgetId, "delanggu");
            String event = WidgetDataStore.prefs(context).getString("event_" + widgetId, "next");
            JSONObject payload = WidgetDataStore.cachedPayload(context, station, event);
            JSONArray timeline = payload == null ? null : payload.optJSONArray("timeline");
            if (timeline == null || timeline.length() == 0) continue;

            int index = WidgetDataStore.prefs(context).getInt(indexKey(widgetId), 1);
            JSONObject latestDue = null;
            while (index < timeline.length()) {
                JSONObject candidate = timeline.optJSONObject(index);
                if (candidate == null) { index++; continue; }
                long displayAt = parseDate(candidate.optString("displayAt", ""));
                if (displayAt <= 0L || displayAt > now + BOUNDARY_GRACE_MS) break;
                latestDue = candidate;
                index++;
            }

            WidgetDataStore.prefs(context).edit().putInt(indexKey(widgetId), index).apply();
            if (latestDue != null) WidgetRenderer.render(context, manager, widgetId, latestDue);
        }
    }

    public static void scheduleNext(Context context) {
        renderDueStates(context);
        long now = System.currentTimeMillis();
        long earliest = Long.MAX_VALUE;
        int[] ids = TrainWidgetProvider.allWidgetIds(context);
        for (int widgetId : ids) {
            String station = WidgetDataStore.prefs(context).getString("station_" + widgetId, "delanggu");
            String event = WidgetDataStore.prefs(context).getString("event_" + widgetId, "next");
            JSONObject payload = WidgetDataStore.cachedPayload(context, station, event);
            JSONArray timeline = payload == null ? null : payload.optJSONArray("timeline");
            if (timeline == null) continue;

            int index = WidgetDataStore.prefs(context).getInt(indexKey(widgetId), 1);
            while (index < timeline.length()) {
                JSONObject item = timeline.optJSONObject(index);
                if (item == null) { index++; continue; }
                long displayAt = parseDate(item.optString("displayAt", ""));
                if (displayAt <= now + 250L) { index++; continue; }
                if (displayAt < earliest) earliest = displayAt;
                break;
            }
            WidgetDataStore.prefs(context).edit().putInt(indexKey(widgetId), index).apply();
        }

        if (earliest == Long.MAX_VALUE) {
            cancel(context);
            return;
        }
        schedule(context, earliest);
    }

    public static void schedule(Context context, long triggerAtMillis) {
        if (triggerAtMillis <= 0L) return;
        AlarmManager alarm = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarm == null) return;
        PendingIntent operation = pendingIntent(context);
        long trigger = Math.max(System.currentTimeMillis() + 500L, triggerAtMillis);
        try {
            if (Build.VERSION.SDK_INT >= 31) {
                if (alarm.canScheduleExactAlarms()) {
                    // This variant also permits the boundary alarm to wake the device from Doze.
                    alarm.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, operation);
                } else {
                    // Android 12+ requires special access for exact alarms.
                    alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, operation);
                }
            } else if (Build.VERSION.SDK_INT >= 23) {
                // Android 6–11 does not require the Android 12+ special access.
                alarm.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, operation);
            } else {
                alarm.set(AlarmManager.RTC_WAKEUP, trigger, operation);
            }
        } catch (SecurityException denied) {
            if (Build.VERSION.SDK_INT >= 23) {
                alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, operation);
            } else {
                alarm.set(AlarmManager.RTC_WAKEUP, trigger, operation);
            }
        }
    }

    public static void cancel(Context context) {
        AlarmManager alarm = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarm != null) alarm.cancel(pendingIntent(context));
    }

    private static PendingIntent pendingIntent(Context context) {
        Intent intent = new Intent(context, WidgetBoundaryReceiver.class)
            .setAction(ACTION_BOUNDARY)
            .setData(Uri.parse("depo-widget://train-boundary"));
        return PendingIntent.getBroadcast(context, REQUEST_CODE, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static long parseDate(String value) {
        if (value == null || value.isEmpty()) return 0L;
        try { return Instant.parse(value).toEpochMilli(); }
        catch (Exception ignored) { return 0L; }
    }
}
