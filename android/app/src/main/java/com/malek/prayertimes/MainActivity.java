package com.malek.prayertimes;

import android.os.Bundle;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    // Native adhan alarm layer: must be registered before the bridge loads.
    registerPlugin(AdhanAlarmPlugin.class);
    // Background Quran / radio audio (foreground media service).
    registerPlugin(BgAudioPlugin.class);
    // Offline Quran audio downloads.
    registerPlugin(OfflineAudioPlugin.class);
    // Home-screen next-prayer widget.
    registerPlugin(PrayerWidgetPlugin.class);
    // Auto-silent after adhan (DND window); JS configures, native persists.
    registerPlugin(AutoSilentPlugin.class);
    // Live speech recognizer for the recitation check (تسميع).
    registerPlugin(ReciteASRPlugin.class);
    // In-app updater: checks GitHub releases, downloads and opens the installer.
    registerPlugin(AppUpdatePlugin.class);
    super.onCreate(savedInstanceState);
  }

  @Override
  public void onPause() {
    super.onPause();
    keepAudioRunning();
  }

  @Override
  public void onStop() {
    super.onStop();
    keepAudioRunning();
  }

  /** While Quran or radio is playing, do not let the WebView pause with the activity. */
  private void keepAudioRunning() {
    if (!BgAudioPlugin.active || getBridge() == null) return;
    WebView wv = getBridge().getWebView();
    if (wv != null) {
      wv.onResume();
      wv.resumeTimers();
    }
  }
}
