package com.alckxyz.nutritrack;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.os.Build;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

/**
 * Notificación del entrenamiento en curso (ejercicio, serie y cronómetro en vivo)
 * y alarma de fin de descanso. La usan el plugin y el receptor de la alarma.
 */
public class WorkoutNotifications {

    static final String CHANNEL_STATUS = "workout_status";
    // Dos canales para el fin del descanso: Android no deja cambiar la vibración
    // de un canal ya creado, así que hay uno con vibración y otro sin ella
    static final String CHANNEL_ALARM_VIBRATE = "rest_alarm_vibrate";
    static final String CHANNEL_ALARM_SILENT = "rest_alarm_novibrate";
    static final long[] VIBRATION_PATTERN = {0, 500, 250, 500, 250, 500};
    static final int ID_STATUS = 1001;
    static final int ID_ALARM = 1002;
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

        // Canal de la primera versión (sin vibración): ya no se usa
        nm.deleteNotificationChannel("rest_alarm");

        // Fin del descanso: aparece arriba. El sonido lo pone la app (con el volumen de Ajustes)
        NotificationChannel alarmVibrate = new NotificationChannel(
                CHANNEL_ALARM_VIBRATE, "Fin del descanso (con vibración)", NotificationManager.IMPORTANCE_HIGH);
        alarmVibrate.setDescription("Aviso con vibración cuando termina el descanso");
        alarmVibrate.setSound(null, null);
        alarmVibrate.enableVibration(true);
        alarmVibrate.setVibrationPattern(VIBRATION_PATTERN);
        alarmVibrate.setBypassDnd(false);
        nm.createNotificationChannel(alarmVibrate);

        NotificationChannel alarmSilent = new NotificationChannel(
                CHANNEL_ALARM_SILENT, "Fin del descanso (sin vibración)", NotificationManager.IMPORTANCE_HIGH);
        alarmSilent.setDescription("Aviso sin vibración cuando termina el descanso");
        alarmSilent.setSound(null, null);
        alarmSilent.enableVibration(false);
        nm.createNotificationChannel(alarmSilent);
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
     * @param phase "rest" (descanso: tarjeta azul) o "exercise" (tarjeta verde)
     * @param setNum serie actual (1, 2...) y totalSets el total, para los círculos (0 = sin círculos)
     */
    static void showStatus(Context ctx, String title, String text, String label, long countdownEndsAt,
                           String phase, int setNum, int totalSets) {
        Notification n = buildStatus(ctx, title, text, label, countdownEndsAt, phase, setNum, totalSets);
        lastStatus = n;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (WorkoutStatusService.running) {
            // El servicio ya está en primer plano: basta con actualizar su notificación
            if (nm != null) nm.notify(ID_STATUS, n);
        } else {
            try {
                // Servicio en primer plano = Android colorea la notificación entera
                ContextCompat.startForegroundService(ctx, new Intent(ctx, WorkoutStatusService.class));
            } catch (Exception e) {
                // Android no deja arrancarlo ahora (p. ej. desde segundo plano): notificación normal
                if (nm != null) nm.notify(ID_STATUS, n);
            }
        }

        // Se guarda para poder rehacerla sin cronómetro cuando suene la alarma
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putString("title", title)
                .putString("text", text)
                .putInt("setNum", setNum)
                .putInt("totalSets", totalSets)
                .apply();
    }

    /** Última notificación del entrenamiento (la usa el servicio al arrancar). */
    static volatile Notification lastStatus;

    static void stopStatusService(Context ctx) {
        lastStatus = null;
        ctx.stopService(new Intent(ctx, WorkoutStatusService.class));
    }

    /** Círculos de las series: ●●○○ (llenos hasta la serie actual). Con muchas series, "2/12". */
    static String setDots(int setNum, int totalSets) {
        if (totalSets <= 0) return "";
        int done = Math.max(0, Math.min(setNum, totalSets));
        if (totalSets > 8) return done + "/" + totalSets;
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < totalSets; i++) sb.append(i < done ? '\u25CF' : '\u25CB');
        return sb.toString();
    }

    static Notification buildStatus(Context ctx, String title, String text, String label, long countdownEndsAt,
                                    String phase, int setNum, int totalSets) {
        createChannels(ctx);
        boolean rest = "rest".equals(phase);
        // Colores de la fase: verde al hacer el ejercicio, azul en el descanso
        int card = ContextCompat.getColor(ctx, rest ? R.color.nt_rest_card : R.color.nt_ex_card);
        int accent = ContextCompat.getColor(ctx, rest ? R.color.nt_rest_accent : R.color.nt_ex_accent);
        int onAccent = ContextCompat.getColor(ctx, rest ? R.color.nt_rest_on_accent : R.color.nt_ex_on_accent);
        int line = ContextCompat.getColor(ctx, rest ? R.color.nt_rest_line : R.color.nt_ex_line);
        int body = ContextCompat.getColor(ctx, rest ? R.color.nt_rest_body : R.color.nt_ex_body);

        // Diseño propio estilo marcador (el cronómetro de Android es un texto pequeño)
        RemoteViews small = new RemoteViews(ctx.getPackageName(), R.layout.notification_workout_small);
        RemoteViews big = new RemoteViews(ctx.getPackageName(), R.layout.notification_workout_big);
        String dots = setDots(setNum, totalSets);
        for (RemoteViews v : new RemoteViews[]{small, big}) {
            v.setTextViewText(R.id.nt_title, title);
            v.setTextViewText(R.id.nt_dots, dots);
            v.setViewVisibility(R.id.nt_dots, dots.isEmpty() ? View.GONE : View.VISIBLE);
            v.setTextColor(R.id.nt_dots, accent);
            v.setTextColor(R.id.nt_chrono, accent);
        }
        small.setInt(R.id.nt_divider, "setBackgroundColor", line);

        big.setTextViewText(R.id.nt_text, text);
        big.setViewVisibility(R.id.nt_text, text == null || text.isEmpty() ? View.GONE : View.VISIBLE);
        big.setTextColor(R.id.nt_text, body);

        // Etiqueta de la fase (si la web no manda ninguna, se pone "Ejercicio" o "Descanso")
        boolean hasLabel = label != null && !label.isEmpty();
        String chip = hasLabel ? label : (rest ? "Descanso" : "Ejercicio");
        big.setTextViewText(R.id.nt_label, chip);
        big.setTextColor(R.id.nt_label, onAccent);
        big.setInt(R.id.nt_label, "setBackgroundResource", rest ? R.drawable.nt_chip_rest : R.drawable.nt_chip_exercise);

        long now = System.currentTimeMillis();
        boolean running = countdownEndsAt > now;
        if (running) {
            // Android cuenta los segundos solo, aunque la app esté en segundo plano
            long base = SystemClock.elapsedRealtime() + (countdownEndsAt - now);
            for (RemoteViews v : new RemoteViews[]{small, big}) {
                v.setViewVisibility(R.id.nt_chrono, View.VISIBLE);
                v.setChronometer(R.id.nt_chrono, base, null, true);
                v.setChronometerCountDown(R.id.nt_chrono, true);
            }
        } else {
            for (RemoteViews v : new RemoteViews[]{small, big}) {
                v.setChronometer(R.id.nt_chrono, SystemClock.elapsedRealtime(), null, false);
                v.setViewVisibility(R.id.nt_chrono, View.GONE);
            }
        }
        // Sin cronómetro, la línea separadora sobra
        small.setViewVisibility(R.id.nt_divider, running ? View.VISIBLE : View.GONE);

        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL_STATUS)
                .setSmallIcon(R.drawable.ic_stat_workout)
                // Con el servicio en primer plano, Android pinta toda la tarjeta de este color (cambia según la fase)
                .setColor(card)
                .setColorized(true)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
                .setCustomContentView(small)
                .setCustomBigContentView(big)
                .setCustomHeadsUpContentView(small)
                .setShowWhen(false)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setCategory(NotificationCompat.CATEGORY_STATUS)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setContentIntent(openAppIntent(ctx))
                // Que se vea al momento (Android 12+ retrasa 10 s las de servicios en primer plano)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }

    static void cancelAll(Context ctx) {
        cancelAlarms(ctx);
        stopStatusService(ctx);
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove("title").remove("text").remove("setNum").remove("totalSets").apply();
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm != null) {
            nm.cancel(ID_STATUS);
            nm.cancel(ID_ALARM);
        }
    }

    /** Quita solo la notificación del entrenamiento (ejercicio, serie y cronómetro). */
    static void cancelStatus(Context ctx) {
        stopStatusService(ctx);
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm != null) nm.cancel(ID_STATUS);
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove("title").remove("text").remove("setNum").remove("totalSets").apply();
    }

    static boolean isStatusVisible(Context ctx) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return false;
        for (android.service.notification.StatusBarNotification n : nm.getActiveNotifications()) {
            if (n.getId() == ID_STATUS) return true;
        }
        return false;
    }

    static void cancelAlarmNotification(Context ctx) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm != null) nm.cancel(ID_ALARM);
    }

    // ---- Alarmas (fin de preparación, de ejercicio y de descanso) ----

    /** Una alarma programada: hora, tipo ("rest" o "phase") y texto de su aviso (opcional). */
    static class AlarmSpec {
        final long at;
        final String kind;
        final String title;
        final String text;
        AlarmSpec(long at, String kind) { this(at, kind, null, null); }
        AlarmSpec(long at, String kind, String title, String text) {
            this.at = at; this.kind = kind; this.title = title; this.text = text;
        }
    }

    /** Código único por hora de la alarma (así se pueden tener varias a la vez). */
    private static int requestCode(long at) {
        return (int) ((at / 10) % 1_000_000_000L);
    }

    private static PendingIntent alarmIntent(Context ctx, long at, String kind, String title, String text,
                                             int volume, boolean vibrate, boolean phaseNotify, int flags) {
        Intent intent = new Intent(ctx, RestAlarmReceiver.class);
        intent.putExtra("at", at);
        intent.putExtra("kind", kind);
        intent.putExtra("title", title);
        intent.putExtra("text", text);
        intent.putExtra("volume", volume);
        intent.putExtra("vibrate", vibrate);
        intent.putExtra("phaseNotify", phaseNotify);
        return PendingIntent.getBroadcast(ctx, requestCode(at), intent, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    private static Set<String> storedAlarms(Context ctx) {
        return new HashSet<>(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .getStringSet("alarms", new HashSet<>()));
    }

    private static void saveAlarms(Context ctx, Set<String> alarms) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putStringSet("alarms", alarms).apply();
    }

    private static void cancelOne(Context ctx, long at) {
        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        PendingIntent pi = alarmIntent(ctx, at, "", "", "", 0, false, false, PendingIntent.FLAG_NO_CREATE);
        if (am != null && pi != null) {
            am.cancel(pi);
            pi.cancel();
        }
    }

    /**
     * Deja programadas exactamente estas alarmas. Las que ya no hacen falta se
     * cancelan, salvo las que están a punto de sonar (para no cortar un pitido
     * justo cuando la web pasa a la siguiente fase).
     */
    static void setAlarms(Context ctx, List<AlarmSpec> alarms, String title, String text, int volume,
                          boolean vibrate, boolean phaseNotify) {
        long now = System.currentTimeMillis();
        Set<String> wanted = new HashSet<>();
        for (AlarmSpec a : alarms) if (a.at > now) wanted.add(String.valueOf(a.at));

        Set<String> keep = new HashSet<>();
        for (String s : storedAlarms(ctx)) {
            long at;
            try { at = Long.parseLong(s); } catch (NumberFormatException e) { continue; }
            if (wanted.contains(s)) continue;
            if (at > now + 1500) cancelOne(ctx, at);
            else if (at > now - 5000) keep.add(s); // va a sonar ya
        }

        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        if (am != null) {
            for (AlarmSpec a : alarms) {
                if (a.at <= now) continue;
                PendingIntent pi = alarmIntent(ctx, a.at, a.kind,
                        a.title != null ? a.title : title,
                        a.text != null ? a.text : text,
                        volume, vibrate, phaseNotify, PendingIntent.FLAG_UPDATE_CURRENT);
                try {
                    // Alarma de reloj: Android la respeta al segundo aunque el teléfono esté en reposo
                    am.setAlarmClock(new AlarmManager.AlarmClockInfo(a.at, openAppIntent(ctx)), pi);
                } catch (SecurityException e) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, a.at, pi);
                }
            }
        }
        keep.addAll(wanted);
        saveAlarms(ctx, keep);
    }

    /** Cancela todas las alarmas pendientes. */
    static void cancelAlarms(Context ctx) {
        for (String s : storedAlarms(ctx)) {
            try { cancelOne(ctx, Long.parseLong(s)); } catch (NumberFormatException ignored) { }
        }
        saveAlarms(ctx, new HashSet<>());
    }

    /** La alarma ya sonó: se quita de la lista. */
    static void forgetAlarm(Context ctx, long at) {
        Set<String> alarms = storedAlarms(ctx);
        if (alarms.remove(String.valueOf(at))) saveAlarms(ctx, alarms);
    }

    /** Alarma de prueba (botón "Probar" de Ajustes): suena al momento como el fin del descanso. */
    static void testAlarm(Context ctx, int volume, boolean vibrate) {
        Intent intent = new Intent(ctx, RestAlarmReceiver.class);
        intent.putExtra("kind", "rest");
        intent.putExtra("title", "Prueba de alarma");
        intent.putExtra("text", "Así sonará el fin del descanso");
        intent.putExtra("volume", volume);
        intent.putExtra("vibrate", vibrate);
        ctx.sendBroadcast(intent);
    }

    // Emoji al principio del título del aviso ("🎯 Llegaste...", "⏱️ ¡Descanso terminado!")
    private static final Pattern LEADING_EMOJI = Pattern.compile("^([^\\p{L}\\p{N}¡!¿\\s]+)\\s*");

    /**
     * Aviso de "descanso terminado", fin de fase o marca anterior (lo llama el receptor de la alarma).
     * Estilo "acento verde": la tarjeta es la de Android, con un círculo verde con el icono
     * a la derecha y el título en verde. (Android no deja pintar entera la tarjeta de un aviso).
     */
    static void showAlarmNotification(Context ctx, String title, String text, boolean vibrate, boolean isRest) {
        createChannels(ctx);
        String emoji = null;
        String cleanTitle = title != null ? title : "";
        Matcher m = LEADING_EMOJI.matcher(cleanTitle);
        if (m.find()) {
            emoji = m.group(1);
            cleanTitle = cleanTitle.substring(m.end());
        }
        SpannableString coloredTitle = new SpannableString(cleanTitle);
        coloredTitle.setSpan(new ForegroundColorSpan(ContextCompat.getColor(ctx, R.color.nt_alert_title)),
                0, cleanTitle.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);

        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, vibrate ? CHANNEL_ALARM_VIBRATE : CHANNEL_ALARM_SILENT)
                .setSmallIcon(R.drawable.ic_stat_workout)
                .setColor(ContextCompat.getColor(ctx, R.color.nutritrack_primary))
                .setContentTitle(coloredTitle)
                .setContentText(text)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setVibrate(vibrate ? VIBRATION_PATTERN : null)
                .setTimeoutAfter(5000) // se borra sola a los 5 segundos
                .setContentIntent(openAppIntent(ctx));
        try {
            b.setLargeIcon(alertCircle(ctx, emoji));
        } catch (Exception ignored) { } // si falla el dibujo, el aviso sale sin círculo
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm != null) nm.notify(ID_ALARM, b.build());
    }

    /** Círculo verde de los avisos con el emoji del título dentro (o el icono del cronómetro). */
    private static Bitmap alertCircle(Context ctx, String emoji) {
        int size = Math.round(48 * ctx.getResources().getDisplayMetrics().density);
        Bitmap bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bmp);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(ContextCompat.getColor(ctx, R.color.nt_alert_circle));
        c.drawCircle(size / 2f, size / 2f, size / 2f, p);
        if (emoji != null && !emoji.isEmpty()) {
            Paint t = new Paint(Paint.ANTI_ALIAS_FLAG);
            t.setTextSize(size * 0.5f);
            t.setTextAlign(Paint.Align.CENTER);
            t.setTypeface(Typeface.DEFAULT);
            Paint.FontMetrics fm = t.getFontMetrics();
            c.drawText(emoji, size / 2f, size / 2f - (fm.ascent + fm.descent) / 2f, t);
        } else {
            Drawable d = ContextCompat.getDrawable(ctx, R.drawable.ic_stat_workout);
            if (d != null) {
                d = d.mutate();
                d.setTint(ContextCompat.getColor(ctx, R.color.nt_ex_accent));
                int pad = Math.round(size * 0.25f);
                d.setBounds(pad, pad, size - pad, size - pad);
                d.draw(c);
            }
        }
        return bmp;
    }

    /** Tras el descanso, la notificación del entrenamiento sigue pero sin cuenta atrás (si no, pasaría a negativo). */
    static void clearStatusCountdown(Context ctx) {
        // Solo si la notificación del entrenamiento sigue visible (si el entreno ya terminó, no se vuelve a mostrar)
        if (!isStatusVisible(ctx)) return;
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String statusTitle = p.getString("title", null);
        if (statusTitle != null) {
            // Tras el descanso toca hacer el ejercicio: la tarjeta vuelve al verde
            showStatus(ctx, statusTitle, p.getString("text", ""), "Descanso terminado", 0,
                    "exercise", p.getInt("setNum", 0), p.getInt("totalSets", 0));
        }
    }
}
