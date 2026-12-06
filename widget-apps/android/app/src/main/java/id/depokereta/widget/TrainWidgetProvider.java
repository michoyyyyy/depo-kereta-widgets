package id.depokereta.widget;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.os.Bundle;

public class TrainWidgetProvider extends AppWidgetProvider {
    @Override public void onEnabled(Context context) {
        WidgetRefreshWorker.schedulePeriodic(context);
        WidgetRefreshWorker.enqueueNow(context);
    }

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) updateOne(context, manager, id);
        WidgetRefreshWorker.enqueueNow(context);
        WidgetRefreshWorker.schedulePeriodic(context);
    }

    @Override public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        updateOne(context, manager, id);
    }

    @Override public void onDeleted(Context context, int[] ids) {
        android.content.SharedPreferences.Editor editor = context.getSharedPreferences(WidgetRefreshWorker.PREFS, Context.MODE_PRIVATE).edit();
        for (int id : ids) {
            editor.remove("station_" + id).remove("event_" + id).remove("payload_" + id)
                .remove(WidgetBoundaryReceiver.indexKey(id));
        }
        editor.apply();
        WidgetBoundaryReceiver.scheduleNext(context);
    }

    @Override public void onDisabled(Context context) {
        WidgetRefreshWorker.cancelPeriodic(context);
    }

    public static void updateOne(Context context, AppWidgetManager manager, int id) {
        WidgetRenderer.render(context, manager, id);
    }

    public static int[] allWidgetIds(Context context) {
        return AppWidgetManager.getInstance(context).getAppWidgetIds(new ComponentName(context, TrainWidgetProvider.class));
    }
}
