package com.malek.prayertimes;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Lifts an auto-silent window: on the restore alarm, and on boot/app-update
 * so a phone that restarted mid-window never stays silenced.
 */
public class AutoSilentRestoreReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent != null ? intent.getAction() : null;
        if (AutoSilent.ACTION_RESTORE.equals(action)
            || Intent.ACTION_BOOT_COMPLETED.equals(action)
            || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            AutoSilent.restore(context);
        }
    }
}
