package com.malek.prayertimes;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * Schedules the adhan as exact AlarmManager alarms and persists them so the
 * boot receiver can re-arm them after a restart. Times are computed in JS by
 * the shared prayer-time engine and passed down as absolute instants; this
 * class only stores and fires them, so times cannot drift between layers.
 */
public class AlarmScheduler {
    static final String ACTION_ADHAN = "com.malek.prayertimes.ADHAN_ALARM";
    private static final String PREFS = "adhan_alarms";
    private static final String KEY = "alarms";

    private final Context context;

    AlarmScheduler(Context context) {
        this.context = context.getApplicationContext();
    }

    static class Entry {
        int id;
        long at;
        String prayer;
        String title;
        String body;
        String sound;
        float vol;
        String stopLabel;
    }

    void schedule(int id, long at, String prayer, String title, String body, String sound, float vol, String stopLabel) {
        Entry e = new Entry();
        e.id = id;
        e.at = at;
        e.prayer = prayer;
        e.title = title;
        e.body = body;
        e.sound = sound;
        e.vol = vol;
        e.stopLabel = stopLabel;
        List<Entry> all = load();
        for (int i = all.size() - 1; i >= 0; i--) {
            if (all.get(i).id == id) all.remove(i);
        }
        all.add(e);
        save(all);
        setAlarm(e);
    }

    void cancel(int id) {
        List<Entry> all = load();
        for (int i = all.size() - 1; i >= 0; i--) {
            if (all.get(i).id == id) all.remove(i);
        }
        save(all);
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pi = pendingIntent(id, null, PendingIntent.FLAG_NO_CREATE);
        if (am != null && pi != null) {
            am.cancel(pi);
            pi.cancel();
        }
    }

    void cancelAll() {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        for (Entry e : load()) {
            PendingIntent pi = pendingIntent(e.id, null, PendingIntent.FLAG_NO_CREATE);
            if (am != null && pi != null) {
                am.cancel(pi);
                pi.cancel();
            }
        }
        save(new ArrayList<Entry>());
    }

    /** Re-arm alarms still in the future after BOOT_COMPLETED / app update. */
    void rearmFuture() {
        long now = System.currentTimeMillis();
        List<Entry> kept = new ArrayList<>();
        for (Entry e : load()) {
            if (e.at > now) {
                kept.add(e);
                setAlarm(e);
            }
        }
        save(kept);
    }

    private void setAlarm(Entry e) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = pendingIntent(e.id, e, PendingIntent.FLAG_UPDATE_CURRENT);
        boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
        if (exact) {
            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, e.at, pi);
        } else {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, e.at, pi);
        }
    }

    private PendingIntent pendingIntent(int id, Entry e, int flags) {
        Intent i = new Intent(context, AdhanReceiver.class);
        i.setAction(ACTION_ADHAN);
        i.setData(Uri.parse("adhan://" + id));
        if (e != null) {
            i.putExtra("id", e.id);
            i.putExtra("prayer", e.prayer);
            i.putExtra("title", e.title);
            i.putExtra("body", e.body);
            i.putExtra("sound", e.sound);
            i.putExtra("vol", e.vol);
            i.putExtra("stopLabel", e.stopLabel);
        }
        return PendingIntent.getBroadcast(context, id, i, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    List<Entry> load() {
        List<Entry> out = new ArrayList<>();
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY, "[]");
        try {
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.getJSONObject(i);
                Entry e = new Entry();
                e.id = o.getInt("id");
                e.at = o.getLong("at");
                e.prayer = o.optString("prayer", "");
                e.title = o.optString("title", "SalahNest");
                e.body = o.optString("body", "");
                e.sound = o.optString("sound", "alafasy");
                e.vol = (float) o.optDouble("vol", 1.0);
                e.stopLabel = o.optString("stopLabel", "Stop");
                out.add(e);
            }
        } catch (JSONException ignored) {
            // Corrupt store: start clean rather than crash the boot receiver.
        }
        return out;
    }

    private void save(List<Entry> all) {
        JSONArray arr = new JSONArray();
        for (Entry e : all) {
            JSONObject o = new JSONObject();
            try {
                o.put("id", e.id);
                o.put("at", e.at);
                o.put("prayer", e.prayer);
                o.put("title", e.title);
                o.put("body", e.body);
                o.put("sound", e.sound);
                o.put("vol", e.vol);
                o.put("stopLabel", e.stopLabel);
                arr.put(o);
            } catch (JSONException ignored) {
            }
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY, arr.toString())
            .apply();
    }
}
