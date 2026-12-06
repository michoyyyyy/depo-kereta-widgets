package id.depokereta.widget;

import android.appwidget.AppWidgetManager;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;

public class WidgetBootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        boolean boot = Intent.ACTION_BOOT_COMPLETED.equals(action);
        boolean packageUpdated = Intent.ACTION_MY_PACKAGE_REPLACED.equals(action);
        boolean exactAlarmPermissionChanged = "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED".equals(action);
        if (!boot && !packageUpdated && !exactAlarmPermissionChanged) return;
        WidgetRefreshWorker.schedulePeriodic(context);
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, TrainWidgetProvider.class));
        for (int id : ids) TrainWidgetProvider.updateOne(context, manager, id);
        WidgetBoundaryReceiver.scheduleNext(context);
        WidgetRefreshWorker.enqueueNow(context);
    }
}
