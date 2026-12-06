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
import androidx.work.BackoffPolicy;

import org.json.JSONObject;

import java.util.concurrent.TimeUnit;

public class WidgetRefreshWorker extends Worker {
    public static final String PREFS = "depo_widget_preferences";
    private static final String PERIODIC_NAME = "depo_widget_refresh_15m";
    private static final String LEGACY_BOUNDARY_NAME = "depo_widget_countdown_rollover";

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

    public static void cancelPeriodic(Context context) {
        WorkManager.getInstance(context).cancelUniqueWork(PERIODIC_NAME);
        WorkManager.getInstance(context).cancelUniqueWork(LEGACY_BOUNDARY_NAME);
        WidgetBoundaryReceiver.cancel(context);
    }

    @NonNull @Override public Result doWork() {
        Context context = getApplicationContext();
        int[] ids = TrainWidgetProvider.allWidgetIds(context);
        if (ids.length == 0) return Result.success();
        boolean hadError = false;
        for (int widgetId : ids) {
            SharedPreferences prefs = WidgetDataStore.prefs(context);
            String station = prefs.getString("station_" + widgetId, "delanggu");
            String eventType = prefs.getString("event_" + widgetId, "next");
            try {
                JSONObject payload = WidgetDataStore.fetch(station, eventType);
                WidgetDataStore.savePayload(context, station, eventType, payload);
                // timeline[0] is the state currently shown; the alarm receiver
                // advances from timeline[1] at the next precomputed boundary.
                prefs.edit().putInt(WidgetBoundaryReceiver.indexKey(widgetId), 1).apply();
            } catch (Exception error) {
                hadError = true; // Existing cache remains intact for offline display.
            }
            WidgetRenderer.render(context, AppWidgetManager.getInstance(context), widgetId);
        }
        // A just-fetched payload can already contain later states if the request
        // crossed a train boundary or the CDN returned a still-valid cached copy.
        WidgetBoundaryReceiver.renderDueStates(context);
        WidgetBoundaryReceiver.scheduleNext(context);
        return hadError ? Result.retry() : Result.success();
    }
}
