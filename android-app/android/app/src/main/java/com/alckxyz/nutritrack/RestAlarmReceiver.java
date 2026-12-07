package com.alckxyz.nutritrack;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;

/**
 * Suena cuando termina una fase del cronómetro:
 * - kind "rest": fin del descanso → pitido, vibración y notificación que lleva a la app.
 * - kind "phase": fin de la preparación o del tiempo de un ejercicio → pitido y vibración.
 * El pitido lo genera la app (tres pitidos como en la web) por el canal de alarma,
 * con el volumen de Ajustes. Así suena aunque la app esté en segundo plano.
 */
public class RestAlarmReceiver extends BroadcastReceiver {

    private static final long[] PHASE_PATTERN = {0, 350, 150, 350};

    @Override
    public void onReceive(Context context, Intent intent) {
        final PendingResult pending = goAsync();
        final Context ctx = context.getApplicationContext();

        String kind = intent.getStringExtra("kind");
        boolean isRest = !"phase".equals(kind);
        String title = intent.getStringExtra("title");
        String text = intent.getStringExtra("text");
        int volume = intent.getIntExtra("volume", 80);
        boolean vibrate = intent.getBooleanExtra("vibrate", true);
        // Aviso al terminar la preparación o el ejercicio: opcional (Ajustes), apagado por defecto
        boolean phaseNotify = intent.getBooleanExtra("phaseNotify", false);

        WorkoutNotifications.forgetAlarm(ctx, intent.getLongExtra("at", 0));

        // Primero el sonido, después la vibración y el aviso
        final AudioTrack track = volume > 0 ? playBeeps(volume) : null;

        if (vibrate) vibrate(ctx, isRest ? WorkoutNotifications.VIBRATION_PATTERN : PHASE_PATTERN);

        if (isRest) {
            WorkoutNotifications.showAlarmNotification(ctx,
                    title != null ? title : "¡Descanso terminado!",
                    text != null ? text : "Toca para volver a tu entrenamiento",
                    vibrate, true);
        } else if (phaseNotify) {
            WorkoutNotifications.showAlarmNotification(ctx,
                    title != null ? title : "Tiempo terminado",
                    text != null ? text : "Toca para volver a tu entrenamiento",
                    vibrate, false);
        }

        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            if (track != null) {
                try { track.stop(); } catch (IllegalStateException ignored) { }
                track.release();
            }
            pending.finish();
        }, 1500);
    }

    /** Tres pitidos cortos (1000 Hz, onda cuadrada), igual que el pitido de la web. */
    private AudioTrack playBeeps(int volume) {
        try {
            final int rate = 44100;
            final double[] starts = {0.0, 0.3, 0.6};
            final double beep = 0.2;
            int total = (int) (rate * 0.85);
            short[] pcm = new short[total];
            short amp = (short) (Short.MAX_VALUE * 0.7);
            int period = rate / 1000;
            for (double start : starts) {
                int from = (int) (start * rate);
                int to = Math.min(total, from + (int) (beep * rate));
                for (int i = from; i < to; i++) {
                    pcm[i] = ((i - from) % period) < period / 2 ? amp : (short) -amp;
                }
            }

            AudioTrack track = new AudioTrack.Builder()
                    .setAudioAttributes(new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ALARM)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build())
                    .setAudioFormat(new AudioFormat.Builder()
                            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                            .setSampleRate(rate)
                            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                            .build())
                    .setTransferMode(AudioTrack.MODE_STATIC)
                    .setBufferSizeInBytes(pcm.length * 2)
                    .build();
            track.write(pcm, 0, pcm.length);
            track.setVolume(Math.max(0f, Math.min(1f, volume / 100f)));
            track.play();
            return track;
        } catch (RuntimeException e) {
            return null;
        }
    }

    private void vibrate(Context ctx, long[] pattern) {
        Vibrator vibrator;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            VibratorManager vm = ctx.getSystemService(VibratorManager.class);
            vibrator = vm != null ? vm.getDefaultVibrator() : null;
        } else {
            vibrator = ctx.getSystemService(Vibrator.class);
        }
        if (vibrator == null || !vibrator.hasVibrator()) return;
        VibrationEffect effect = VibrationEffect.createWaveform(pattern, -1);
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
