package com.malek.prayertimes;

import android.app.AlarmManager;
import android.content.Context;
import android.os.Build;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;
import org.json.JSONObject;

/**
 * Bridge between the shared JS scheduler (www-build/mobile-scheduler.js) and
 * the native adhan alarms: the adhan itself fires from an exact AlarmManager
 * alarm into AdhanService (foreground, media playback), the same architecture
 * standalone prayer apps use, instead of relying on a notification channel
 * sound that OEM battery savers and inexact alarms can delay or silence.
 */
@CapacitorPlugin(name = "AdhanAlarm")
public class AdhanAlarmPlugin extends Plugin {

    @PluginMethod
    public void schedule(PluginCall call) {
        JSArray alarms = call.getArray("alarms");
        if (alarms == null) {
            call.reject("alarms array is required");
            return;
        }
        AlarmScheduler scheduler = new AlarmScheduler(getContext());
        try {
            for (int i = 0; i < alarms.length(); i++) {
                JSONObject a = alarms.getJSONObject(i);
                scheduler.schedule(
                    a.getInt("id"),
                    a.getLong("at"),
                    a.optString("prayer", ""),
                    a.optString("title", "SalahNest"),
                    a.optString("body", ""),
                    a.optString("sound", "alafasy"),
                    (float) a.optDouble("vol", 1.0),
                    a.optString("stopLabel", "Stop"));
            }
            call.resolve();
        } catch (JSONException e) {
            call.reject("invalid alarm entry", e);
        }
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        JSArray ids = call.getArray("ids");
        AlarmScheduler scheduler = new AlarmScheduler(getContext());
        if (ids != null) {
            try {
                for (int i = 0; i < ids.length(); i++) {
                    scheduler.cancel(ids.getInt(i));
                }
            } catch (JSONException e) {
                call.reject("invalid ids", e);
                return;
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void cancelAll(PluginCall call) {
        new AlarmScheduler(getContext()).cancelAll();
        call.resolve();
    }

    @PluginMethod
    public void canScheduleExact(PluginCall call) {
        AlarmManager am = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
        boolean granted = Build.VERSION.SDK_INT < 31 || (am != null && am.canScheduleExactAlarms());
        JSObject out = new JSObject();
        out.put("granted", granted);
        call.resolve(out);
    }
}
