package id.depokereta.widget;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;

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

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.TimeUnit;

public class WidgetRefreshWorker extends Worker {
    public static final String PREFS = "depo_widget_preferences";
    private static final String PERIODIC_NAME = "depo_widget_refresh_15m";

    public WidgetRefreshWorker(@NonNull Context context, @NonNull WorkerParameters params) { super(context, params); }

    public static void schedulePeriodic(Context context) {
        Constraints constraints = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
        PeriodicWorkRequest request = new PeriodicWorkRequest.Builder(WidgetRefreshWorker.class, 15, TimeUnit.MINUTES)
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build();
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(PERIODIC_NAME, ExistingPeriodicWorkPolicy.UPDATE, request);
    }

    public static void enqueueNow(Context context) {
        Constraints constraints = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
        OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(WidgetRefreshWorker.class)
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 20, TimeUnit.SECONDS)
            .build();
        WorkManager.getInstance(context).enqueue(request);
    }

    public static void cancelPeriodic(Context context) {
        WorkManager.getInstance(context).cancelUniqueWork(PERIODIC_NAME);
    }

    @NonNull @Override public Result doWork() {
        Context context = getApplicationContext();
        int[] ids = TrainWidgetProvider.allWidgetIds(context);
        if (ids.length == 0) return Result.success();
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        boolean hadError = false;
        for (int widgetId : ids) {
            String station = prefs.getString("station_" + widgetId, "delanggu");
            String eventType = prefs.getString("event_" + widgetId, "next");
            try {
                JSONObject payload = fetch(station, eventType);
                prefs.edit().putString("payload_" + widgetId, payload.toString()).apply();
            } catch (Exception error) {
                hadError = true;
            }
            WidgetRenderer.render(context, AppWidgetManager.getInstance(context), widgetId);
        }
        return hadError ? Result.retry() : Result.success();
    }

    private JSONObject fetch(String station, String eventType) throws Exception {
        Uri uri = Uri.parse(BuildConfig.WIDGET_API_BASE).buildUpon()
            .appendQueryParameter("station", station)
            .appendQueryParameter("event", eventType)
            .build();
        HttpURLConnection connection = (HttpURLConnection) new URL(uri.toString()).openConnection();
        connection.setConnectTimeout(7000);
        connection.setReadTimeout(7000);
        connection.setRequestMethod("GET");
        try {
            int code = connection.getResponseCode();
            BufferedReader reader = new BufferedReader(new InputStreamReader(code >= 400 ? connection.getErrorStream() : connection.getInputStream()));
            StringBuilder raw = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) raw.append(line);
            reader.close();
            JSONObject result = new JSONObject(raw.toString());
            if (code < 200 || code >= 300 || !result.optBoolean("ok")) throw new IllegalStateException(result.optString("error", "Widget API error"));
            return result;
        } finally { connection.disconnect(); }
    }
}
