// App Android: franja que avisa cuando no hay internet y cuando se envían los cambios guardados.

import * as FB from './firebase-config.js';
import { isNativeApp } from './native-bridge.js';
import { PENDING_EVENT, REJECTED_EVENT } from './offline-store.js';
import { showToast } from './utils.js';

let bar = null;
let hideTimer = null;
let run = 0; // solo cuenta la última comprobación

function show(text, kind, hideAfterMs) {
    clearTimeout(hideTimer);
    bar.textContent = text;
    bar.dataset.kind = kind;
    bar.hidden = false;
    if (hideAfterMs) hideTimer = setTimeout(() => { bar.hidden = true; }, hideAfterMs);
}

async function refresh() {
    const current = ++run;
    if (!navigator.onLine) {
        show('📴 Sin conexión · Tus cambios se guardan en el teléfono', 'offline');
        return;
    }
    // Si no hay nada por enviar termina enseguida y no se muestra nada
    let announced = false;
    const timer = setTimeout(() => {
        if (current !== run) return;
        announced = true;
        show('🔄 Enviando tus cambios a tu cuenta…', 'syncing');
    }, 800);
    try {
        await FB.waitForPendingWrites(FB.db);
        if (current !== run) return;
        if (announced) show('✅ Todo guardado en tu cuenta', 'done', 2500);
        else bar.hidden = true;
    } catch (e) {
        // Firestore cancela la espera al cambiar de usuario; onAuthStateChanged la repite
        if (current === run) bar.hidden = true;
    } finally {
        clearTimeout(timer);
    }
}

export function initOfflineStatus() {
    if (!isNativeApp()) return;
    bar = document.createElement('div');
    bar.id = 'offline-status';
    bar.className = 'offline-status';
    bar.setAttribute('role', 'status');
    bar.hidden = true;
    document.body.prepend(bar);

    window.addEventListener('online', refresh);
    window.addEventListener('offline', refresh);
    window.addEventListener(PENDING_EVENT, refresh);
    window.addEventListener(REJECTED_EVENT, (e) => {
        console.error('El servidor rechazó un cambio guardado sin conexión:', e.detail);
        showToast('⚠️ Un cambio hecho sin conexión no se pudo guardar en tu cuenta');
    });
    FB.onAuthStateChanged(FB.auth, refresh);
    refresh();
}
