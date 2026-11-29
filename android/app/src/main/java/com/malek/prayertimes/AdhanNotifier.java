package com.malek.prayertimes;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

/**
 * Last-resort alert when the foreground service cannot start: a normal
 * heads-up notification whose channel carries the adhan recording as its
 * sound (the pre-1.7.0 behavior).
 */
class AdhanNotifier {
    private static final String FALLBACK_CHANNEL = "adhan-fallback";

    static void postFallback(Context context, Intent src) {
        try {
            int id = src.getIntExtra("id", 42001);
            String title = src.getStringExtra("title");
            String body = src.getStringExtra("body");
            String sound = src.getStringExtra("sound");
            if (title == null) title = "SalahNest";
            if (body == null) body = "";
            if (sound == null || sound.isEmpty()) sound = "alafasy";

            int resId = context.getResources().getIdentifier(sound, "raw", context.getPackageName());
            if (resId == 0) resId = context.getResources().getIdentifier("alafasy", "raw", context.getPackageName());

            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationChannel ch = new NotificationChannel(FALLBACK_CHANNEL, "Adhan", NotificationManager.IMPORTANCE_HIGH);
                if (resId != 0) {
                    Uri uri = Uri.parse("android.resource://" + context.getPackageName() + "/" + resId);
                    ch.setSound(uri, new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build());
                }
                nm.createNotificationChannel(ch);
            }

            Intent open = new Intent(context, MainActivity.class);
            open.setAction(Intent.ACTION_MAIN);
            open.addCategory(Intent.CATEGORY_LAUNCHER);
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent content = PendingIntent.getActivity(context, id, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

            Notification n = new NotificationCompat.Builder(context, FALLBACK_CHANNEL)
                .setSmallIcon(context.getApplicationInfo().icon)
                .setContentTitle(title)
                .setContentText(body)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setAutoCancel(true)
                .setContentIntent(content)
                .build();
            if (NotificationManagerCompat.from(context).areNotificationsEnabled()) {
                NotificationManagerCompat.from(context).notify(id, n);
            }
        } catch (RuntimeException ignored) {
            // Nothing else to fall back to; stay silent rather than crash on a prayer time.
        }
    }
}
