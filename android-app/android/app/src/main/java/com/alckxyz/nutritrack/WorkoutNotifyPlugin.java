package com.alckxyz.nutritrack;

import android.content.Context;
import android.content.Intent;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * Puente para la web: window.Capacitor.Plugins.WorkoutNotify
 *
 * update({ title, text, label, countdownEndsAt, phase, setNum, totalSets, alarms, alarmTitle, alarmText, volume, vibrate })
 *   - phase: "rest" (descanso, tarjeta azul) o "exercise" (tarjeta verde)
 *   - setNum / totalSets: serie actual y total, para los círculos ●●○○
 *   - countdownEndsAt: hora (ms) en que termina la cuenta atrás que se ve en la notificación (0 = sin cronómetro)
 *   - alarms: [{ at, kind }] horas (ms) en que debe sonar: kind "rest" (fin del descanso, con aviso)
 *     o "phase" (fin de la preparación o del tiempo de un ejercicio)
 * stop()
 * testAlarm({ volume, vibrate })
 * celebrate({ volume }): sonido de festejo al terminar la rutina
 */
@CapacitorPlugin(name = "WorkoutNotify")
public class WorkoutNotifyPlugin extends Plugin {

    @Override
    public void load() {
        WorkoutNotifications.createChannels(getContext());
        // Al abrir la app se quita la notificación que haya quedado de antes;
        // si hay un entrenamiento en curso, la web la vuelve a mostrar enseguida
        WorkoutNotifications.cancelStatus(getContext());
    }

    @PluginMethod
    public void update(PluginCall call) {
        Context ctx = getContext();
        String title = call.getString("title", "Entrenamiento en curso");
        String text = call.getString("text", "");
        String label = call.getString("label", "");
        long countdownEndsAt = getLong(call, "countdownEndsAt");
        String phase = call.getString("phase", "exercise");
        int setNum = call.getInt("setNum", 0);
        int totalSets = call.getInt("totalSets", 0);
        int volume = call.getInt("volume", 80);
        boolean vibrate = Boolean.TRUE.equals(call.getBoolean("vibrate", true));
        boolean phaseNotify = Boolean.TRUE.equals(call.getBoolean("phaseNotify", false));

        // El aviso de fin de fase no se borra aquí: la web avanza de fase justo cuando aparece.
        // Se quita solo al tocarlo, a los 2 minutos o cuando llega el siguiente aviso.
        WorkoutNotifications.showStatus(ctx, title, text, label, countdownEndsAt, phase, setNum, totalSets);

        List<WorkoutNotifications.AlarmSpec> alarms = new ArrayList<>();
        JSArray list = call.getArray("alarms");
        if (list != null) {
            for (int i = 0; i < list.length(); i++) {
                JSONObject o = list.optJSONObject(i);
                if (o == null) continue;
                long at = o.optLong("at", 0);
                if (at > 0) alarms.add(new WorkoutNotifications.AlarmSpec(at, o.optString("kind", "rest"),
                        o.has("title") ? o.optString("title") : null,
                        o.has("text") ? o.optString("text") : null));
            }
        }
        // Versión anterior de la web (una sola alarma de descanso)
        long alarmAt = getLong(call, "alarmAt");
        if (alarmAt > 0) alarms.add(new WorkoutNotifications.AlarmSpec(alarmAt, "rest"));

        WorkoutNotifications.setAlarms(ctx, alarms,
                call.getString("alarmTitle", "¡Descanso terminado!"),
                call.getString("alarmText", title),
                volume, vibrate, phaseNotify);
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
        WorkoutNotifications.testAlarm(getContext(), volume, vibrate);
        call.resolve();
    }

    /** Sonido de festejo al terminar la rutina (sin vibración ni aviso). */
    @PluginMethod
    public void celebrate(PluginCall call) {
        Context ctx = getContext();
        Intent intent = new Intent(ctx, RestAlarmReceiver.class);
        intent.putExtra("kind", "celebrate");
        intent.putExtra("volume", call.getInt("volume", 80));
        ctx.sendBroadcast(intent);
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
