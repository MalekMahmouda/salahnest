package com.malek.prayertimes;

import android.content.Context;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

/**
 * Receives the day's prayer times from JS and refreshes the home-screen
 * widget. Best-effort: the app keeps working unchanged when no widget is
 * placed on the home screen.
 */
@CapacitorPlugin(name = "PrayerWidget")
public class PrayerWidgetPlugin extends Plugin {
    @PluginMethod
    public void sync(PluginCall call) {
        try {
            JSONObject payload = new JSONObject();
            payload.put("prayers", call.getArray("prayers"));
            payload.put("emptyTitle", call.getString("emptyTitle", "SalahNest"));
            payload.put("emptyHint", call.getString("emptyHint", ""));
            getContext().getSharedPreferences(PrayerWidgetProvider.PREFS, Context.MODE_PRIVATE)
                .edit().putString(PrayerWidgetProvider.KEY, payload.toString()).apply();
            PrayerWidgetProvider.refresh(getContext());
            call.resolve();
        } catch (Exception e) {
            call.reject("widget sync failed", e);
        }
    }

    @PluginMethod
    public void clear(PluginCall call) {
        getContext().getSharedPreferences(PrayerWidgetProvider.PREFS, Context.MODE_PRIVATE)
            .edit().remove(PrayerWidgetProvider.KEY).apply();
        PrayerWidgetProvider.refresh(getContext());
        call.resolve();
    }
}
