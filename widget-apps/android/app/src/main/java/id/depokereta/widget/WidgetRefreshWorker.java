package id.depokereta.widget;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.SharedPreferences;

import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.BackoffPolicy;

import org.json.JSONObject;

import java.util.concurrent.TimeUnit;

public class WidgetRefreshWorker extends Worker {
    public static final String PREFS = "depo_widget_preferences";
    private static final String PERIODIC_NAME = "depo_widget_refresh_15m";
    private static final String BOUNDARY_NAME = "depo_widget_countdown_rollover";

    public WidgetRefreshWorker(@NonNull Context context, @NonNull WorkerParameters params) { super(context, params); }

    public static void schedulePeriodic(Context context) {
        Constraints constraints = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
        PeriodicWorkRequest request = new PeriodicWorkRequest.Builder(WidgetRefreshWorker.class, 15, TimeUnit.MINUTES)
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS).build();
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(PERIODIC_NAME, ExistingPeriodicWorkPolicy.UPDATE, request);
    }

    public static void enqueueNow(Context context) {
        Constraints constraints = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
        OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(WidgetRefreshWorker.class)
            .setConstraints(constraints).setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 20, TimeUnit.SECONDS).build();
        WorkManager.getInstance(context).enqueue(request);
    }

    /** Schedule a network-constrained refresh just after the displayed train reaches zero. */
    public static void scheduleBoundaryRefresh(Context context, long targetMillis) {
        long now = System.currentTimeMillis();
        if (targetMillis <= now) return;
        long delay = Math.max(1000L, targetMillis - now + 1200L);
        Constraints constraints = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
        OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(WidgetRefreshWorker.class)
            .setInitialDelay(delay, TimeUnit.MILLISECONDS)
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 20, TimeUnit.SECONDS)
            .build();
        WorkManager.getInstance(context).enqueueUniqueWork(BOUNDARY_NAME, ExistingWorkPolicy.REPLACE, request);
    }

    public static void cancelPeriodic(Context context) {
        WorkManager.getInstance(context).cancelUniqueWork(PERIODIC_NAME);
        WorkManager.getInstance(context).cancelUniqueWork(BOUNDARY_NAME);
    }

    @NonNull @Override public Result doWork() {
        Context context = getApplicationContext();
        int[] ids = TrainWidgetProvider.allWidgetIds(context);
        if (ids.length == 0) return Result.success();
        boolean hadError = false;
        long nextBoundaryMillis = Long.MAX_VALUE;
        for (int widgetId : ids) {
            SharedPreferences prefs = WidgetDataStore.prefs(context);
            String station = prefs.getString("station_" + widgetId, "delanggu");
            String eventType = prefs.getString("event_" + widgetId, "next");
            try {
                JSONObject payload = WidgetDataStore.fetch(station, eventType);
                WidgetDataStore.savePayload(context, station, eventType, payload);
            } catch (Exception error) {
                hadError = true; // Existing cache remains intact for offline display.
            }
            JSONObject current = WidgetDataStore.cachedPayload(context, station, eventType);
            long target = targetMillis(current);
            if (target > System.currentTimeMillis() && target < nextBoundaryMillis) nextBoundaryMillis = target;
            WidgetRenderer.render(context, AppWidgetManager.getInstance(context), widgetId);
        }
        if (nextBoundaryMillis != Long.MAX_VALUE) scheduleBoundaryRefresh(context, nextBoundaryMillis);
        return hadError ? Result.retry() : Result.success();
    }

    private static long targetMillis(JSONObject payload) {
        if (payload == null) return 0L;
        JSONObject event = payload.optJSONObject("event");
        if (event == null) return 0L;
        String targetAt = event.optString("targetAt", "");
        if (targetAt.isEmpty()) return 0L;
        try { return java.time.Instant.parse(targetAt).toEpochMilli(); }
        catch (Exception ignored) { return 0L; }
    }
}
