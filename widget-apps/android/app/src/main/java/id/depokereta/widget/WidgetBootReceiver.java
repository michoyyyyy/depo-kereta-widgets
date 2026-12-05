package id.depokereta.widget;

import android.appwidget.AppWidgetManager;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;

public class WidgetBootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (intent == null || !Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) return;
        WidgetRefreshWorker.schedulePeriodic(context);
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, TrainWidgetProvider.class));
        for (int id : ids) TrainWidgetProvider.updateOne(context, manager, id);
        WidgetRefreshWorker.enqueueNow(context);
    }
}
