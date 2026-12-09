package com.alckxyz.nutritrack;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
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
 * - kind "marker": llegaste al tiempo de la serie anterior → dos tonos agudos que suben (sonido distinto).
 * El pitido lo genera la app (tres pitidos como en la web) con el volumen de Ajustes.
 * Así suena aunque la app esté en segundo plano.
 * - Con auriculares conectados: como sonido multimedia, para que suene solo por ellos
 *   (las alarmas de Android suenan también por el altavoz aunque haya auriculares).
 * - Sin auriculares: como alarma, para que se oiga fuerte por el altavoz.
 */
public class RestAlarmReceiver extends BroadcastReceiver {

    private static final long[] PHASE_PATTERN = {0, 350, 150, 350};
    private static final long[] MARKER_PATTERN = {0, 120, 80, 120};

    @Override
    public void onReceive(Context context, Intent intent) {
        final PendingResult pending = goAsync();
        final Context ctx = context.getApplicationContext();

        String kind = intent.getStringExtra("kind");
        boolean isMarker = "marker".equals(kind);
        boolean isRest = !isMarker && !"phase".equals(kind);
        String title = intent.getStringExtra("title");
        String text = intent.getStringExtra("text");
        int volume = intent.getIntExtra("volume", 80);
        boolean vibrate = intent.getBooleanExtra("vibrate", true);
        // Aviso al terminar la preparación, el ejercicio o el descanso: opcional (Ajustes), apagado por defecto.
        // El sonido y la vibración suenan igual aunque esté apagado.
        boolean phaseNotify = intent.getBooleanExtra("phaseNotify", false);

        WorkoutNotifications.forgetAlarm(ctx, intent.getLongExtra("at", 0));

        // Primero el sonido, después la vibración y el aviso
        final AudioTrack track = volume <= 0 ? null : (isMarker ? playMarker(ctx, volume) : playBeeps(ctx, volume));

        if (vibrate) vibrate(ctx, isRest ? WorkoutNotifications.VIBRATION_PATTERN : (isMarker ? MARKER_PATTERN : PHASE_PATTERN));

        if (phaseNotify) {
            WorkoutNotifications.showAlarmNotification(ctx,
                    title != null ? title : (isRest ? "¡Descanso terminado!" : (isMarker ? "🎯 Llegaste a tu marca anterior" : "Tiempo terminado")),
                    text != null ? text : "Toca para volver a tu entrenamiento",
                    vibrate, isRest);
        }
        if (isRest) WorkoutNotifications.clearStatusCountdown(ctx);

        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            if (track != null) {
                try { track.stop(); } catch (IllegalStateException ignored) { }
                track.release();
            }
            pending.finish();
        }, 1500);
    }

    /** Tres pitidos cortos (1000 Hz, onda cuadrada), igual que el pitido de la web. */
    private AudioTrack playBeeps(Context ctx, int volume) {
        final int rate = 44100;
        int total = (int) (rate * 0.85);
        short[] pcm = new short[total];
        for (double start : new double[]{0.0, 0.3, 0.6}) addTone(pcm, rate, start, 0.2, 1000, true);
        return play(ctx, pcm, rate, volume);
    }

    /** Marca de la serie anterior: dos tonos cortos que suben (1200 → 1800 Hz). */
    private AudioTrack playMarker(Context ctx, int volume) {
        final int rate = 44100;
        short[] pcm = new short[(int) (rate * 0.4)];
        addTone(pcm, rate, 0.0, 0.12, 1200, false);
        addTone(pcm, rate, 0.16, 0.12, 1800, false);
        return play(ctx, pcm, rate, volume);
    }

    /** Escribe un tono en el búfer: onda cuadrada (más fuerte) o triangular (más suave y distinta). */
    private void addTone(short[] pcm, int rate, double start, double length, int freq, boolean square) {
        short amp = (short) (Short.MAX_VALUE * 0.7);
        int period = Math.max(2, rate / freq);
        int from = (int) (start * rate);
        int to = Math.min(pcm.length, from + (int) (length * rate));
        for (int i = from; i < to; i++) {
            int pos = (i - from) % period;
            if (square) {
                pcm[i] = pos < period / 2 ? amp : (short) -amp;
            } else {
                double phase = (double) pos / period; // 0..1
                double tri = phase < 0.5 ? (4 * phase - 1) : (3 - 4 * phase);
                pcm[i] = (short) (amp * tri);
            }
        }
    }

    /** ¿Hay auriculares conectados (con cable, USB, Bluetooth o audífonos)? */
    private boolean headphonesConnected(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return false;
        AudioManager am = ctx.getSystemService(AudioManager.class);
        if (am == null) return false;
        for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
            switch (d.getType()) {
                case AudioDeviceInfo.TYPE_WIRED_HEADSET:
                case AudioDeviceInfo.TYPE_WIRED_HEADPHONES:
                case AudioDeviceInfo.TYPE_BLUETOOTH_A2DP:
                case AudioDeviceInfo.TYPE_USB_HEADSET:
                case AudioDeviceInfo.TYPE_HEARING_AID:
                case AudioDeviceInfo.TYPE_BLE_HEADSET:
                    return true;
                default:
                    break;
            }
        }
        return false;
    }

    private AudioTrack play(Context ctx, short[] pcm, int rate, int volume) {
        try {
            // Con auriculares, multimedia (solo por ellos); sin auriculares, alarma (altavoz)
            boolean headphones = headphonesConnected(ctx);
            AudioTrack track = new AudioTrack.Builder()
                    .setAudioAttributes(new AudioAttributes.Builder()
                            .setUsage(headphones ? AudioAttributes.USAGE_MEDIA : AudioAttributes.USAGE_ALARM)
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
