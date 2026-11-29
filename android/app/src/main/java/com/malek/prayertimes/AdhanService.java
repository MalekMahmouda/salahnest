package com.malek.prayertimes;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

/**
 * Plays the adhan recording as a foreground service (mediaPlayback type), the
 * same pattern standalone prayer apps use: the audio comes from MediaPlayer
 * on the alarm stream, so it plays in full at the scheduled time even when
 * the app is closed or the device is idle, and is not capped by notification
 * channel behavior. Tapping the notification opens the app; the Stop action
 * silences it.
 */
public class AdhanService extends Service {
    public static final String ACTION_PLAY = "com.malek.prayertimes.ADHAN_PLAY";
    public static final String ACTION_STOP = "com.malek.prayertimes.ADHAN_STOP";
    private static final int FG_ID = 41001;
    private static final String CHANNEL = "adhan-fgs";
    private static final long WAKELOCK_TIMEOUT_MS = 6 * 60 * 1000L;

    private MediaPlayer player;
    private PowerManager.WakeLock wakeLock;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopSelf();
            return START_NOT_STICKY;
        }
        String title = intent != null ? intent.getStringExtra("title") : null;
        String body = intent != null ? intent.getStringExtra("body") : null;
        String sound = intent != null ? intent.getStringExtra("sound") : null;
        String stopLabel = intent != null ? intent.getStringExtra("stopLabel") : null;
        float vol = intent != null ? intent.getFloatExtra("vol", 1f) : 1f;
        if (title == null) title = "SalahNest";
        if (body == null) body = "";
        if (sound == null || sound.isEmpty()) sound = "alafasy";
        if (stopLabel == null || stopLabel.isEmpty()) stopLabel = "Stop";

        startForegroundWithNotification(title, body, stopLabel);
        play(sound, vol);
        return START_NOT_STICKY;
    }

    private void startForegroundWithNotification(String title, String body, String stopLabel) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null && Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Adhan playback", NotificationManager.IMPORTANCE_HIGH);
            ch.setSound(null, null); // the service itself plays the audio
            nm.createNotificationChannel(ch);
        }

        Intent open = new Intent(this, MainActivity.class);
        open.setAction(Intent.ACTION_MAIN);
        open.addCategory(Intent.CATEGORY_LAUNCHER);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent content = PendingIntent.getActivity(this, FG_ID, open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Intent stopI = new Intent(this, AdhanService.class).setAction(ACTION_STOP);
        PendingIntent stopPi = PendingIntent.getService(this, FG_ID, stopI,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification n = new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(getApplicationInfo().icon)
            .setContentTitle(title)
            .setContentText(body)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setOngoing(true)
            .setContentIntent(content)
            .setFullScreenIntent(content, true)
            .addAction(0, stopLabel, stopPi)
            .build();
        ServiceCompat.startForeground(this, FG_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
    }

    private void play(String sound, float vol) {
        int resId = getResources().getIdentifier(sound, "raw", getPackageName());
        if (resId == 0) resId = getResources().getIdentifier("alafasy", "raw", getPackageName());
        if (resId == 0) {
            stopSelf();
            return;
        }
        try {
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "salahnest:adhan");
                wakeLock.acquire(WAKELOCK_TIMEOUT_MS);
            }
            // Manual construct: setAudioAttributes is only valid before
            // setDataSource, so MediaPlayer.create() (already prepared) cannot
            // be retargeted to the alarm stream.
            player = new MediaPlayer();
            player.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                .build());
            player.setDataSource(this, android.net.Uri.parse(
                "android.resource://" + getPackageName() + "/" + resId));
            player.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK);
            player.setOnCompletionListener(mp -> stopSelf());
            player.setOnErrorListener((mp, what, extra) -> {
                stopSelf();
                return true;
            });
            player.prepare();
            float v = Math.min(1f, Math.max(0f, vol));
            player.setVolume(v, v);
            player.start();
        } catch (Exception e) {
            stopSelf();
        }
    }

    @Override
    public void onDestroy() {
        if (player != null) {
            try {
                player.stop();
            } catch (RuntimeException ignored) {
            }
            player.release();
            player = null;
        }
        if (wakeLock != null && wakeLock.isHeld()) {
            wakeLock.release();
            wakeLock = null;
        }
        super.onDestroy();
    }
}
