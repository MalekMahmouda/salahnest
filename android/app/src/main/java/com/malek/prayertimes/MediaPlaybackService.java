package com.malek.prayertimes;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;

import androidx.core.app.ServiceCompat;

/**
 * Foreground service shown while Quran or radio audio plays. It does not play
 * audio; it keeps the app process alive and gives lock-screen controls.
 */
public class MediaPlaybackService extends Service {
    public static final String ACTION_START = "com.malek.prayertimes.MEDIA_START";
    public static final String ACTION_TOGGLE = "com.malek.prayertimes.MEDIA_TOGGLE";
    public static final String ACTION_STOP = "com.malek.prayertimes.MEDIA_STOP";
    private static final int FG_ID = 41002;
    private static final String CHANNEL = "media-playback";

    private MediaSession session;
    private boolean playing = true;
    private String title = "SalahNest";
    private String text = "";
    private String pauseLabel = "Pause";
    private String playLabel = "Play";
    private String stopLabel = "Stop";

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String a = intent != null ? intent.getAction() : null;
        if (ACTION_STOP.equals(a)) {
            BgAudioPlugin.emit("stop");
            BgAudioPlugin.active = false;
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_TOGGLE.equals(a)) {
            // JS decides; it will call start() again with the new state.
            BgAudioPlugin.emit(playing ? "pause" : "play");
            return START_NOT_STICKY;
        }
        if (intent != null) {
            title = orDefault(intent.getStringExtra("title"), title);
            text = orDefault(intent.getStringExtra("text"), text);
            pauseLabel = orDefault(intent.getStringExtra("pauseLabel"), pauseLabel);
            playLabel = orDefault(intent.getStringExtra("playLabel"), playLabel);
            stopLabel = orDefault(intent.getStringExtra("stopLabel"), stopLabel);
            playing = intent.getBooleanExtra("playing", true);
        }
        ensureSession();
        Notification n = buildNotification();
        if (n == null) {
            stopSelf();
            return START_NOT_STICKY;
        }
        ServiceCompat.startForeground(this, FG_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        return START_NOT_STICKY;
    }

    private static String orDefault(String v, String d) {
        return v == null || v.isEmpty() ? d : v;
    }

    private void ensureSession() {
        if (session == null) {
            session = new MediaSession(this, "SalahNestAudio");
            session.setCallback(new MediaSession.Callback() {
                @Override public void onPlay() { BgAudioPlugin.emit("play"); }
                @Override public void onPause() { BgAudioPlugin.emit("pause"); }
                @Override public void onStop() { BgAudioPlugin.emit("stop"); }
            });
            session.setActive(true);
        }
        session.setMetadata(new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, text)
            .build());
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_STOP)
            .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f)
            .build());
    }

    private Notification buildNotification() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm != null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Quran and radio playback",
                NotificationManager.IMPORTANCE_LOW);
            ch.setSound(null, null);
            nm.createNotificationChannel(ch);
        }
        Intent open = new Intent(this, MainActivity.class)
            .setAction(Intent.ACTION_MAIN)
            .addCategory(Intent.CATEGORY_LAUNCHER)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent content = PendingIntent.getActivity(this, FG_ID, open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        PendingIntent toggle = PendingIntent.getService(this, FG_ID + 1,
            new Intent(this, MediaPlaybackService.class).setAction(ACTION_TOGGLE),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getService(this, FG_ID + 2,
            new Intent(this, MediaPlaybackService.class).setAction(ACTION_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification.Builder b = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(this, CHANNEL)
            : new Notification.Builder(this);
        Notification.Action toggleAction = new Notification.Action.Builder(
            Icon.createWithResource(this, playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play),
            playing ? pauseLabel : playLabel, toggle).build();
        Notification.Action stopAction = new Notification.Action.Builder(
            Icon.createWithResource(this, android.R.drawable.ic_menu_close_clear_cancel),
            stopLabel, stop).build();
        b.setSmallIcon(getApplicationInfo().icon)
            .setContentTitle(title)
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentIntent(content)
            .addAction(toggleAction)
            .addAction(stopAction)
            .setStyle(new Notification.MediaStyle()
                .setMediaSession(session.getSessionToken())
                .setShowActionsInCompactView(0, 1));
        return b.build();
    }

    @Override
    public void onDestroy() {
        BgAudioPlugin.active = false;
        if (session != null) {
            session.setActive(false);
            session.release();
            session = null;
        }
        super.onDestroy();
    }
}
