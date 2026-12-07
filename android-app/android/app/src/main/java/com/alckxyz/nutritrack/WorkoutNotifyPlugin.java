package com.alckxyz.nutritrack;

import android.content.Context;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Puente para la web: window.Capacitor.Plugins.WorkoutNotify
 *
 * update({ title, text, label, countdownEndsAt, alarmAt, alarmTitle, alarmText, volume, vibrate })
 *   - countdownEndsAt: hora (ms) en que termina la cuenta atrás que se ve en la notificación (0 = sin cronómetro)
 *   - alarmAt: hora (ms) en que debe sonar la alarma de fin de descanso (0 = sin alarma)
 * stop()
 * testAlarm({ volume, vibrate })
 */
@CapacitorPlugin(name = "WorkoutNotify")
public class WorkoutNotifyPlugin extends Plugin {

    @Override
    public void load() {
        WorkoutNotifications.createChannels(getContext());
    }

    @PluginMethod
    public void update(PluginCall call) {
        Context ctx = getContext();
        String title = call.getString("title", "Entrenamiento en curso");
        String text = call.getString("text", "");
        String label = call.getString("label", "");
        long countdownEndsAt = getLong(call, "countdownEndsAt");
        long alarmAt = getLong(call, "alarmAt");
        int volume = call.getInt("volume", 80);
        boolean vibrate = Boolean.TRUE.equals(call.getBoolean("vibrate", true));

        WorkoutNotifications.cancelAlarmNotification(ctx);
        WorkoutNotifications.showStatus(ctx, title, text, label, countdownEndsAt);

        if (alarmAt > System.currentTimeMillis()) {
            WorkoutNotifications.scheduleAlarm(ctx, alarmAt,
                    call.getString("alarmTitle", "¡Descanso terminado!"),
                    call.getString("alarmText", title),
                    volume, vibrate);
        } else {
            WorkoutNotifications.cancelAlarm(ctx);
        }
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        WorkoutNotifications.cancelAll(getContext());
        call.resolve();
    }

    /** Prueba el sonido y la vibración de la alarma (botón "Probar" de Ajustes). */
    @PluginMethod
    public void testAlarm(PluginCall call) {
        int volume = call.getInt("volume", 80);
        boolean vibrate = Boolean.TRUE.equals(call.getBoolean("vibrate", true));
        WorkoutNotifications.scheduleAlarm(getContext(), System.currentTimeMillis() + 300,
                "Prueba de alarma", "Así sonará el fin del descanso", volume, vibrate);
        call.resolve();
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("available", true);
        call.resolve(ret);
    }

    /** Los números de JavaScript llegan como Double o Long según su tamaño. */
    private long getLong(PluginCall call, String key) {
        Object v = call.getData().opt(key);
        if (v instanceof Number) return ((Number) v).longValue();
        return 0;
    }
}
