package com.malek.prayertimes;

import android.content.Intent;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Keeps Quran and radio playback alive when the app is in the background or
 * the screen is locked. The audio itself still plays in the WebView; this
 * plugin runs a mediaPlayback foreground service (with a lock-screen media
 * notification) so Android keeps the process alive, and MainActivity keeps
 * the WebView running while it is active. Pause and Stop taps on the
 * notification are sent back to JS as "action" events.
 */
@CapacitorPlugin(name = "BgAudio")
public class BgAudioPlugin extends Plugin {
    /** True while a media session is shown; read by MainActivity. */
    public static volatile boolean active = false;
    private static BgAudioPlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    @PluginMethod
    public void start(PluginCall call) {
        Intent i = new Intent(getContext(), MediaPlaybackService.class)
            .setAction(MediaPlaybackService.ACTION_START)
            .putExtra("title", call.getString("title", "SalahNest"))
            .putExtra("text", call.getString("text", ""))
            .putExtra("playing", call.getBoolean("playing", true))
            .putExtra("pauseLabel", call.getString("pauseLabel", "Pause"))
            .putExtra("playLabel", call.getString("playLabel", "Play"))
            .putExtra("stopLabel", call.getString("stopLabel", "Stop"));
        try {
            active = true;
            androidx.core.content.ContextCompat.startForegroundService(getContext(), i);
            call.resolve();
        } catch (Exception e) {
            active = false;
            call.reject("could not start media service", e);
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        active = false;
        getContext().stopService(new Intent(getContext(), MediaPlaybackService.class));
        call.resolve();
    }

    /** Called by the service when a notification button is pressed. */
    static void emit(String action) {
        if (instance == null) return;
        JSObject o = new JSObject();
        o.put("action", action);
        instance.notifyListeners("action", o);
    }
}
