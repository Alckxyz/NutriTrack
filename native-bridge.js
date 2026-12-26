// Puente con la app Android de NutriTrack.
//
// En el navegador no hace nada. Dentro de la app (Capacitor) usa los plugins nativos:
// - WorkoutNotify: notificación con el ejercicio, la serie y un cronómetro en vivo,
//   y la alarma de fin de descanso (suena aunque la app esté en segundo plano).
// - NativeAuth: inicio de sesión con Google hecho por Android.
// - FileExport: guarda un archivo exportado en Descargas y abre el menú de compartir.

import { state } from './state.js';
import { downloadJSON, showToast } from './utils.js';

/** Client ID web de Google del proyecto Firebase (para el inicio de sesión nativo). */
export const GOOGLE_WEB_CLIENT_ID = '952573144282-mk6tt3j55j5opfdaj6tf9171g7kp58ve.apps.googleusercontent.com';

export function isNativeApp() {
    try {
        return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
    } catch (e) {
        return false;
    }
}

function plugin(name) {
    if (!isNativeApp()) return null;
    const cap = window.Capacitor;
    if (cap.Plugins && cap.Plugins[name]) return cap.Plugins[name];
    if (typeof cap.registerPlugin === 'function') return cap.registerPlugin(name);
    return null;
}

// ---- Cuenta atrás actual (la informa el cronómetro de la web) ----
// { kind: 'rest' | 'exercise', label, endsAt, paused, nextText, upcoming }
// upcoming: horas (ms) en que terminan las fases siguientes del mismo ejercicio
// (preparación del otro lado, segundo lado...), para que suenen aunque la app esté en segundo plano
let countdown = null;

/** El cronómetro empezó o cambió de fase. */
export function setCountdown(info) {
    countdown = info;
    refreshWorkoutNotification();
}

/** El cronómetro terminó, se saltó o se cerró. */
export function clearCountdown() {
    countdown = null;
    refreshWorkoutNotification();
}

/** Texto principal de la notificación según el entrenamiento en curso. */
function describeWorkout() {
    const w = state.activeWorkout;
    if (!w || !Array.isArray(w.exercises) || w.exercises.length === 0) return null;
    const exIdx = Math.min(w.currentExerciseIndex || 0, w.exercises.length - 1);
    const ex = w.exercises[exIdx];
    const totalSets = parseInt(ex?.targetSets) || 0;
    const setNum = Math.min((w.currentSetIndex || 0) + 1, totalSets || 1);
    // Series ya hechas de este ejercicio: son los círculos llenos de la notificación
    const setsDone = Math.min((ex?.sets || []).length, totalSets);
    return {
        // (el campo se llama setNum, pero la app Android llena tantos círculos como este número)
        setNum: totalSets ? setsDone : 0,
        totalSets,
        title: ex?.exerciseName || w.routineName || 'Entrenamiento',
        text: totalSets
            ? `Serie ${setNum} de ${totalSets} · Ejercicio ${exIdx + 1} de ${w.exercises.length}`
            : (w.routineName || '')
    };
}

let lastPayload = '';

/** Muestra, actualiza o quita la notificación según el estado actual. */
export function refreshWorkoutNotification(force = false) {
    const notify = plugin('WorkoutNotify');
    if (!notify) return;
    if (force) lastPayload = ''; // vuelve a enviar aunque no haya cambiado nada

    const info = describeWorkout();
    if (!info) {
        countdown = null;
        if (lastPayload !== 'stopped') {
            lastPayload = 'stopped';
            notify.stop().catch(() => {});
        }
        return;
    }

    const now = Date.now();
    const running = countdown && !countdown.paused && countdown.endsAt > now;
    const payload = {
        title: info.title,
        text: info.text,
        label: countdown ? (countdown.paused ? `${countdown.label} (en pausa)` : countdown.label) : '',
        // El cronómetro de Android corta los decimales (1,4 s → 00:01) y el de la app
        // redondea hacia arriba (1,4 s → 00:02). Se le suman 999 ms solo a la pantalla
        // de la notificación para que los dos marquen siempre el mismo segundo.
        // (Las alarmas siguen usando la hora exacta.)
        countdownEndsAt: running ? countdown.endsAt + 999 : 0,
        // Color de la tarjeta: azul en el descanso, verde al hacer el ejercicio
        phase: countdown?.kind === 'rest' ? 'rest' : 'exercise',
        // Círculos de las series (●●○○)
        setNum: info.setNum,
        totalSets: info.totalSets,
        // Pitido y vibración nativos al final de cada fase (descanso, preparación y ejercicio)
        alarms: running
            ? [countdown.kind === 'rest'
                ? { at: countdown.endsAt, kind: 'rest' }
                : { at: countdown.endsAt, kind: 'phase', title: countdown.title || '✅ ¡Tiempo terminado!', text: info.title },
               ...(countdown.upcoming || []).map(u => ({ at: u.at, kind: 'phase', title: u.title, text: info.title })),
               // Marca de la serie anterior: sonido distinto
               ...(countdown.markers || []).map(m => ({ at: m.at, kind: 'marker', title: m.title, text: info.title }))]
            : [],
        // Avisos al terminar la preparación, el ejercicio y el descanso (Ajustes, apagado por defecto)
        phaseNotify: state.timerPhaseNotify === true,
        alarmTitle: '⏱️ ¡Descanso terminado!',
        alarmText: countdown?.nextText || `Siguiente: ${info.title}`,
        volume: state.timerVolume ?? 80,
        vibrate: state.timerVibrate !== false
    };

    const key = JSON.stringify(payload);
    if (key === lastPayload) return;
    lastPayload = key;
    notify.update(payload).catch(err => console.warn('WorkoutNotify.update failed', err));
}

/** Botón "Probar" de Ajustes dentro de la app: suena como la alarma real. */
export function testNativeAlarm(volume, vibrate) {
    const notify = plugin('WorkoutNotify');
    if (!notify) return false;
    notify.testAlarm({ volume, vibrate }).catch(() => {});
    return true;
}

/**
 * Sonido de festejo nativo al terminar la rutina (con auriculares suena solo por ellos,
 * como el pitido). Devuelve false si no se pudo (navegador o app sin actualizar).
 */
export async function playNativeCelebration(volume) {
    const notify = plugin('WorkoutNotify');
    if (!notify || typeof notify.celebrate !== 'function') return false;
    try {
        await notify.celebrate({ volume });
        return true;
    } catch (e) {
        return false; // la app instalada es anterior y no tiene este sonido
    }
}

// ---- Inicio de sesión con Google dentro de la app ----

/** Devuelve el idToken de Google elegido en Android (o lanza error / 'cancelled'). */
export async function nativeGoogleSignIn() {
    const auth = plugin('NativeAuth');
    if (!auth) throw new Error('NativeAuth no disponible');
    const result = await auth.signIn({ webClientId: GOOGLE_WEB_CLIENT_ID });
    return result.idToken;
}

export async function nativeGoogleSignOut() {
    const auth = plugin('NativeAuth');
    if (auth) await auth.signOut().catch(() => {});
}

/** Exporta datos a un archivo: descarga en el navegador; Descargas y compartir en Android. */
export async function exportJSON(data, filename) {
    if (!isNativeApp()) return downloadJSON(data, filename);
    try {
        // La app Android no recoge las descargas de la web: lo hace su propio plugin
        const { saved } = await plugin('FileExport').exportText({ filename, text: JSON.stringify(data, null, 2) });
        if (saved) showToast("✅ Guardado en Descargas");
    } catch (err) {
        console.error('FileExport failed', err);
        showToast("❌ No se pudo exportar el archivo");
    }
}
