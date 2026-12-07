package com.alckxyz.nutritrack;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import androidx.core.app.NotificationCompat;

/**
 * Notificación del entrenamiento en curso (ejercicio, serie y cronómetro en vivo)
 * y alarma de fin de descanso. La usan el plugin y el receptor de la alarma.
 */
public class WorkoutNotifications {

    static final String CHANNEL_STATUS = "workout_status";
    static final String CHANNEL_ALARM = "rest_alarm";
    static final int ID_STATUS = 1001;
    static final int ID_ALARM = 1002;
    static final int REQUEST_ALARM = 2001;
    static final String PREFS = "workout_notify";

    static void createChannels(Context ctx) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return;

        // Estado del entrenamiento: silenciosa, solo informa
        NotificationChannel status = new NotificationChannel(
                CHANNEL_STATUS, "Entrenamiento en curso", NotificationManager.IMPORTANCE_LOW);
        status.setDescription("Ejercicio, serie y cronómetro del entrenamiento actual");
        status.setShowBadge(false);
        nm.createNotificationChannel(status);

        // Fin del descanso: aparece arriba. El sonido y la vibración los pone la app
        // (así se respeta el volumen y la opción de vibrar de Ajustes)
        NotificationChannel alarm = new NotificationChannel(
                CHANNEL_ALARM, "Fin del descanso", NotificationManager.IMPORTANCE_HIGH);
        alarm.setDescription("Aviso cuando termina el tiempo de descanso");
        alarm.setSound(null, null);
        alarm.enableVibration(false);
        nm.createNotificationChannel(alarm);
    }

    static PendingIntent openAppIntent(Context ctx) {
        Intent intent = new Intent(ctx, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(ctx, 0, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /**
     * Muestra o actualiza la notificación del entrenamiento.
     * @param countdownEndsAt hora (ms) en la que termina la cuenta atrás, o 0 si no hay
     */
    static void showStatus(Context ctx, String title, String text, String label, long countdownEndsAt) {
        createChannels(ctx);
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL_STATUS)
                .setSmallIcon(R.drawable.ic_stat_workout)
                .setContentTitle(title)
                .setContentText(text)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setCategory(NotificationCompat.CATEGORY_STATUS)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setContentIntent(openAppIntent(ctx));

        if (label != null && !label.isEmpty()) b.setSubText(label);

        if (countdownEndsAt > System.currentTimeMillis()) {
            // Android cuenta los segundos solo, aunque la app esté en segundo plano
            b.setWhen(countdownEndsAt)
             .setShowWhen(true)
             .setUsesChronometer(true)
             .setChronometerCountDown(true);
        } else {
            b.setShowWhen(false);
        }

        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm != null) nm.notify(ID_STATUS, b.build());

        // Se guarda para poder rehacerla sin cronómetro cuando suene la alarma
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putString("title", title)
                .putString("text", text)
                .apply();
    }

    static void cancelAll(Context ctx) {
        cancelAlarm(ctx);
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm != null) {
            nm.cancel(ID_STATUS);
            nm.cancel(ID_ALARM);
        }
    }

    static void cancelAlarmNotification(Context ctx) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm != null) nm.cancel(ID_ALARM);
    }

    static PendingIntent alarmPendingIntent(Context ctx, String title, String text, int volume, boolean vibrate) {
        Intent intent = new Intent(ctx, RestAlarmReceiver.class);
        intent.putExtra("title", title);
        intent.putExtra("text", text);
        intent.putExtra("volume", volume);
        intent.putExtra("vibrate", vibrate);
        return PendingIntent.getBroadcast(ctx, REQUEST_ALARM, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Programa la alarma de fin de descanso (suena aunque la app esté cerrada o la pantalla apagada). */
    static void scheduleAlarm(Context ctx, long at, String title, String text, int volume, boolean vibrate) {
        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        if (am == null) return;
        PendingIntent pi = alarmPendingIntent(ctx, title, text, volume, vibrate);
        am.cancel(pi);
        boolean exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms();
        try {
            if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        }
    }

    static void cancelAlarm(Context ctx) {
        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        if (am == null) return;
        am.cancel(alarmPendingIntent(ctx, "", "", 0, false));
    }

    /** Aviso de "descanso terminado" (lo llama el receptor de la alarma). */
    static void showAlarmNotification(Context ctx, String title, String text) {
        createChannels(ctx);
        Notification n = new NotificationCompat.Builder(ctx, CHANNEL_ALARM)
                .setSmallIcon(R.drawable.ic_stat_workout)
                .setContentTitle(title)
                .setContentText(text)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setSilent(true)
                .setTimeoutAfter(2 * 60 * 1000)
                .setContentIntent(openAppIntent(ctx))
                .build();
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm != null) nm.notify(ID_ALARM, n);

        // La notificación del entrenamiento sigue, pero sin cuenta atrás (si no, pasaría a negativo)
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String statusTitle = p.getString("title", null);
        if (statusTitle != null) {
            showStatus(ctx, statusTitle, p.getString("text", ""), "Descanso terminado", 0);
        }
    }
}
