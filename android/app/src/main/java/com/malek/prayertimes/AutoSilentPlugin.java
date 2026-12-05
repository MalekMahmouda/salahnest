package com.malek.prayertimes;

import android.content.Intent;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Settings bridge for auto-silent after adhan. The shared JS config calls
 * configure() whenever the toggle or duration changes; the native side reads
 * its persisted copy when the adhan fires, so the feature works even when the
 * app process is dead at prayer time.
 */
@CapacitorPlugin(name = "AutoSilent")
public class AutoSilentPlugin extends Plugin {

    @PluginMethod
    public void configure(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled"));
        int durationMin = call.getInt("durationMin", 20);
        AutoSilent.configure(getContext(), enabled, durationMin);
        call.resolve();
    }

    @PluginMethod
    public void isAccessGranted(PluginCall call) {
        JSObject out = new JSObject();
        out.put("granted", AutoSilent.accessGranted(getContext()));
        call.resolve(out);
    }

    @PluginMethod
    public void requestAccess(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }
}
