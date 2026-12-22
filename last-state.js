// App Android: al abrir se muestra al momento lo último que había en pantalla.
//
// Al salir de la app se guarda una copia de los datos visibles. Al abrir se pinta esa
// copia y, por detrás, llegan los datos de Firestore, que la reemplazan (son los que
// mandan). La copia solo sirve para pintar: nunca se envía a la cuenta.

import { state, _rawFoods, isUserDataReady } from './state.js';
import { createDefaultUserData } from './state-base.js';
import { isNativeApp } from './native-bridge.js';
import { isMarkedTrusted } from './device-security.js';

const KEY = 'nutritrack_last_state'; // index.html también la usa
const HEAVY = [[], ['foodList', 'foodConversions'], ['foodList', 'foodConversions', 'workoutLogs']];

function save() {
    if (!state.user || !isUserDataReady()) return;
    const { uid, displayName, photoURL } = state.user;
    const copy = { user: { uid, displayName, photoURL }, expandedRoutines: [...state.expandedRoutines] };
    [...Object.keys(createDefaultUserData()), 'foodList', 'foodConversions'].forEach(k => { copy[k] = state[k]; });
    // Si no cabe, se guarda sin lo más pesado
    for (const skip of HEAVY) {
        try {
            localStorage.setItem(KEY, JSON.stringify(copy, (k, v) => skip.includes(k) ? undefined : v));
            return;
        } catch (e) { /* no cabe: se prueba con menos */ }
    }
    clearLastState();
}

export function clearLastState() {
    try { localStorage.removeItem(KEY); } catch (e) { /* nada */ }
}

// Hasta que llegan los datos reales (un instante) no se puede tocar nada: un cambio
// hecho sobre la copia se perdería.
function setLocked(locked) {
    document.querySelectorAll('header, main, .fab-container').forEach(el => { el.inert = locked; });
}

export const unlockScreen = () => setLocked(false);

/** Carga la copia en el estado. Devuelve el uid al que pertenece, o null si no hay. */
export function restoreLastState() {
    if (!isNativeApp()) return null;
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') save();
    });
    window.addEventListener('pagehide', save);

    let copy = null;
    try { copy = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { copy = null; }
    if (!copy?.user?.uid || !isMarkedTrusted(copy.user.uid)) {
        clearLastState();
        return null;
    }
    const { expandedRoutines, ...data } = copy;
    Object.assign(state, data);
    state.expandedRoutines = new Set(expandedRoutines || []);
    // Cada lista se reemplaza por separado cuando llega la de Firestore
    _rawFoods.global = state.foodList.filter(f => f.source === 'global');
    _rawFoods.users = state.foodList.filter(f => f.source !== 'global');
    setLocked(true);
    return copy.user.uid;
}
