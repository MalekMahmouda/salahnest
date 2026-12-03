package com.malek.prayertimes;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Home-screen widget: the next prayer's name and time. JS syncs the day's
 * prayer instants (today + tomorrow) into shared prefs; the provider renders
 * the first future instant and arms an exact alarm at it, so the card flips
 * to the following prayer the moment one passes without opening the app.
 */
public class PrayerWidgetProvider extends AppWidgetProvider {
    static final String PREFS = "prayer_widget";
    static final String KEY = "payload";
    static final String ACTION_TICK = "com.malek.prayertimes.WIDGET_TICK";

    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        refresh(context);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent != null && ACTION_TICK.equals(intent.getAction())) {
            refresh(context);
        }
    }

    /** Re-render every widget instance and re-arm the flip alarm. */
    static void refresh(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, PrayerWidgetProvider.class));
        if (ids.length == 0) return;
        long now = System.currentTimeMillis();
        JSONObject payload = payload(context);
        JSONObject next = nextPrayer(payload, now);
        for (int id : ids) {
            RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_prayer);
            if (next != null) {
                v.setTextViewText(R.id.widget_prayer_name, next.optString("label", ""));
                v.setTextViewText(R.id.widget_prayer_time, next.optString("time", ""));
            } else {
                v.setTextViewText(R.id.widget_prayer_name,
                    payload != null ? payload.optString("emptyTitle", "SalahNest") : "SalahNest");
                v.setTextViewText(R.id.widget_prayer_time,
                    payload != null ? payload.optString("emptyHint", "") : "");
            }
            Intent open = new Intent(context, MainActivity.class);
            PendingIntent pi = PendingIntent.getActivity(context, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            v.setOnClickPendingIntent(R.id.widget_root, pi);
            mgr.updateAppWidget(id, v);
        }
        armTick(context, next != null ? next.optLong("at", 0) : 0);
    }

    private static JSONObject payload(Context context) {
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String raw = prefs.getString(KEY, null);
            return raw != null ? new JSONObject(raw) : null;
        } catch (Exception e) {
            return null;
        }
    }

    private static JSONObject nextPrayer(JSONObject payload, long now) {
        if (payload == null) return null;
        try {
            JSONArray arr = payload.getJSONArray("prayers");
            JSONObject best = null;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject p = arr.getJSONObject(i);
                long at = p.optLong("at", 0);
                if (at > now && (best == null || at < best.optLong("at", 0))) best = p;
            }
            return best;
        } catch (Exception e) {
            return null;
        }
    }

    /** Exact alarm at the next prayer instant so the card flips on time. */
    private static void armTick(Context context, long at) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent tick = new Intent(context, PrayerWidgetProvider.class).setAction(ACTION_TICK);
        PendingIntent pi = PendingIntent.getBroadcast(context, 0, tick,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        am.cancel(pi);
        if (at > System.currentTimeMillis()) {
            // USE_EXACT_ALARM is declared for the adhan layer, so no grant prompt here.
            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at + 1000, pi);
        }
    }
}
