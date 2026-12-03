package com.malek.prayertimes;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Re-arms persisted adhan alarms after a reboot or app update (exact alarms
 * do not survive either). Only future alarms are re-armed; a prayer time that
 * passed while the phone was off stays silent rather than bursting.
 */
public class AdhanBootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent != null ? intent.getAction() : null;
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
            || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
            || "android.intent.action.QUICKBOOT_POWERON".equals(action)) {
            new AlarmScheduler(context).rearmFuture();
            // Widget flip alarms do not survive a reboot either; re-render
            // from the persisted payload and re-arm the next tick.
            PrayerWidgetProvider.refresh(context);
        }
    }
}
