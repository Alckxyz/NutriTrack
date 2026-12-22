// Volver a donde estabas si Android cerró la app mientras estabas fuera.
//
// Cuando sales de la app (botón Inicio, otra app, pantalla apagada), Android puede
// cerrarla por completo para ahorrar memoria. Al volver, la página se carga de cero.
// Para que no se note, al salir se guarda en qué pestaña estabas y por dónde ibas,
// y al abrir de nuevo (si pasó poco tiempo) se vuelve ahí.
// El entrenamiento en curso ya se guarda en Firebase y el descanso en exercise-timer.js.

import { isNativeApp } from './native-bridge.js';

const KEY = 'nutritrack_resume_view';
const MAX_AGE_MS = 30 * 60 * 1000; // en el navegador, pasado este rato se abre normal (pestaña Calorías)

function currentView() {
    const exView = document.getElementById('exercises-view');
    return exView && !exView.classList.contains('hidden') ? 'exercises' : 'calories';
}

function save() {
    try {
        const scroller = document.scrollingElement || document.documentElement;
        localStorage.setItem(KEY, JSON.stringify({
            view: currentView(),
            scrollY: scroller.scrollTop || 0,
            savedAt: Date.now()
        }));
    } catch (e) { /* nada */ }
}

/** Baja hasta donde estabas cuando ya haya cargado lo suficiente (los datos llegan después). */
function restoreScroll(y) {
    if (!y) return;
    const scroller = document.scrollingElement || document.documentElement;
    const until = Date.now() + 5000;
    let userMoved = false;
    const stop = () => { userMoved = true; };
    window.addEventListener('touchstart', stop, { once: true, passive: true });
    window.addEventListener('wheel', stop, { once: true, passive: true });

    const tryScroll = () => {
        if (userMoved) return;
        if (scroller.scrollHeight - window.innerHeight >= y) {
            scroller.scrollTop = y;
            return;
        }
        if (Date.now() < until) setTimeout(tryScroll, 150);
    };
    tryScroll();
}

export function initAppResume() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { saved = null; }

    // La app Android vuelve siempre a donde se quedó
    if (saved && (isNativeApp() || Date.now() - (saved.savedAt || 0) < MAX_AGE_MS)) {
        if (saved.view === 'exercises') document.getElementById('nav-exercises-btn')?.click();
        restoreScroll(saved.scrollY);
    }

    // Se guarda cada vez que la app pasa a segundo plano
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') save();
    });
    window.addEventListener('pagehide', save);
}
