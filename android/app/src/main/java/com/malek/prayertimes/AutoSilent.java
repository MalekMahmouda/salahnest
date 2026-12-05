package com.malek.prayertimes;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

/**
 * Auto-silent after the adhan: when the adhan alarm fires and the feature is
 * enabled, the interruption filter drops to NONE for a user-chosen number of
 * minutes, then restores the previous filter. The adhan itself plays through
 * the media stream (AdhanService), which DND does not touch.
 *
 * Requires Notification Policy Access; the JS side checks and sends the user
 * to the system settings page when it is missing. Without the grant every
 * method here is a no-op — the phone never gets stuck silenced by us.
 */
final class AutoSilent {
    static final String ACTION_RESTORE = "com.malek.prayertimes.AUTOSILENT_RESTORE";
    private static final String PREFS = "autosilent";
    private static final String K_ENABLED = "enabled";
    private static final String K_DURATION = "durationMin";
    private static final String K_PENDING = "pending";
    private static final String K_PREV_FILTER = "prevFilter";
    private static final int RESTORE_REQ = 4101;

    private AutoSilent() {}

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static void configure(Context c, boolean enabled, int durationMin) {
        int d = Math.max(1, Math.min(120, durationMin));
        prefs(c).edit().putBoolean(K_ENABLED, enabled).putInt(K_DURATION, d).apply();
        if (!enabled) restore(c); // turning it off lifts an active silence now
    }

    static boolean accessGranted(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        return nm != null && nm.isNotificationPolicyAccessGranted();
    }

    /** Called from AdhanReceiver when an adhan alarm fires. */
    static void maybeEngage(Context c) {
        SharedPreferences p = prefs(c);
        if (!p.getBoolean(K_ENABLED, false)) return;
        if (!accessGranted(c)) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return;
        int prev = nm.getCurrentInterruptionFilter();
        // Already silenced by the user: leave their setting alone and do not
        // "restore" our way out of it later.
        if (prev != NotificationManager.INTERRUPTION_FILTER_ALL) return;
        nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_NONE);
        long restoreAt = System.currentTimeMillis() + p.getInt(K_DURATION, 20) * 60_000L;
        p.edit().putBoolean(K_PENDING, true).putInt(K_PREV_FILTER, prev).apply();
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am == null) return;
        Intent i = new Intent(c, AutoSilentRestoreReceiver.class).setAction(ACTION_RESTORE);
        PendingIntent pi = PendingIntent.getBroadcast(c, RESTORE_REQ, i,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        // Inexact is fine: restoring a few seconds late is harmless, and this
        // alarm must work without the exact-alarm permission.
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, restoreAt, pi);
    }

    /** Restores the saved filter when a silence we started is still pending. */
    static void restore(Context c) {
        SharedPreferences p = prefs(c);
        if (!p.getBoolean(K_PENDING, false)) return;
        if (accessGranted(c)) {
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.setInterruptionFilter(p.getInt(K_PREV_FILTER, NotificationManager.INTERRUPTION_FILTER_ALL));
            }
        }
        p.edit().putBoolean(K_PENDING, false).apply();
    }
}
