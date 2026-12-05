package com.malek.prayertimes;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import androidx.core.content.ContextCompat;

/**
 * Fired by the exact adhan alarm. Hands off to the foreground service that
 * plays the adhan recording; if the system refuses the background service
 * start, falls back to a high-priority notification with the adhan sound.
 */
public class AdhanReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !AlarmScheduler.ACTION_ADHAN.equals(intent.getAction())) return;
        AutoSilent.maybeEngage(context); // no-op unless enabled + policy access granted
        Intent svc = new Intent(context, AdhanService.class);
        svc.setAction(AdhanService.ACTION_PLAY);
        svc.putExtras(intent);
        try {
            ContextCompat.startForegroundService(context, svc);
        } catch (RuntimeException e) {
            // Background-start restriction (should not happen for exact alarms,
            // but never lose the adhan because of it).
            AdhanNotifier.postFallback(context, intent);
        }
    }
}
