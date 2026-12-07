package com.alckxyz.nutritrack;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;

/**
 * Suena cuando termina el descanso: tres pitidos con el volumen de Ajustes,
 * vibración si está activada y una notificación que lleva a la app.
 */
public class RestAlarmReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        final PendingResult pending = goAsync();
        final Context ctx = context.getApplicationContext();

        String title = intent.getStringExtra("title");
        String text = intent.getStringExtra("text");
        int volume = intent.getIntExtra("volume", 80);
        boolean vibrate = intent.getBooleanExtra("vibrate", true);

        WorkoutNotifications.showAlarmNotification(ctx,
                title != null ? title : "¡Descanso terminado!",
                text != null ? text : "Toca para volver a tu entrenamiento",
                vibrate);

        if (vibrate) vibrate(ctx);

        Handler handler = new Handler(Looper.getMainLooper());
        if (volume <= 0) {
            handler.postDelayed(pending::finish, 100);
            return;
        }

        ToneGenerator tone;
        try {
            // Canal de alarma: suena aunque el teléfono esté en modo vibración
            tone = new ToneGenerator(AudioManager.STREAM_ALARM, Math.min(100, volume));
        } catch (RuntimeException e) {
            pending.finish();
            return;
        }
        final ToneGenerator t = tone;
        long[] offsets = {0, 350, 700};
        for (long offset : offsets) {
            handler.postDelayed(() -> t.startTone(ToneGenerator.TONE_PROP_BEEP, 250), offset);
        }
        handler.postDelayed(() -> {
            t.release();
            pending.finish();
        }, 1500);
    }

    private void vibrate(Context ctx) {
        Vibrator vibrator;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            VibratorManager vm = ctx.getSystemService(VibratorManager.class);
            vibrator = vm != null ? vm.getDefaultVibrator() : null;
        } else {
            vibrator = ctx.getSystemService(Vibrator.class);
        }
        if (vibrator == null || !vibrator.hasVibrator()) return;
        VibrationEffect effect = VibrationEffect.createWaveform(WorkoutNotifications.VIBRATION_PATTERN, -1);
        // Marcada como "alarma": Android ignora las vibraciones normales de una app en segundo plano
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            vibrator.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM));
        } else {
            vibrator.vibrate(effect, new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build());
        }
    }
}
