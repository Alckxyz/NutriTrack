import { state } from './state.js';
import { t } from './i18n.js';
import * as Native from './native-bridge.js';

// Ejercicio por tiempo: fase actual y las que quedan después ({ sec, title, marker }).
// title es el texto del aviso cuando esa fase termina (en la app Android).
// marker: segundo de la fase en que paraste la serie anterior (aviso con sonido distinto).
let currentPhase = null;
let upcomingPhaseSeconds = [];
const MARKER_TITLE = (s) => `🎯 Llegaste a tu marca anterior (${s} s)`;

/** App Android: informa a la notificación de la cuenta atrás actual y de las fases siguientes. */
function reportCountdown() {
    if (!Native.isNativeApp() || !currentType) return;
    const label = document.getElementById('timer-type-label')?.textContent || '';
    // Hora real de fin (en pausa se calcula desde lo que queda)
    const endsAt = (!isPaused && phaseEndsAt) ? phaseEndsAt : Date.now() + Math.max(0, remainingSeconds) * 1000;
    const upcoming = [];
    const markers = [];
    if (currentType === 'exercise') {
        // Marca de la fase actual (el punto en que quedan "sec - marker" segundos)
        if (currentPhase?.marker) {
            const at = endsAt - (currentPhase.sec - currentPhase.marker) * 1000;
            if (at > Date.now() + 300) markers.push({ at, title: MARKER_TITLE(currentPhase.marker) });
        }
        let t0 = endsAt;
        upcomingPhaseSeconds.forEach(p => {
            if (p.marker) markers.push({ at: t0 + p.marker * 1000, title: MARKER_TITLE(p.marker) });
            t0 += p.sec * 1000;
            upcoming.push({ at: t0, title: p.title });
        });
    }
    Native.setCountdown({
        kind: currentType === 'exercise' ? 'exercise' : 'rest',
        label,
        endsAt,
        paused: isPaused,
        title: currentType === 'exercise' ? (currentPhase?.title || '') : '',
        upcoming,
        markers
    });
}

let timerInterval = null;
let remainingSeconds = 0;
let isPaused = false;
let onTimerComplete = null;
let skipResolver = null;
let hideTimeout = null;
// Cada temporizador nuevo incrementa este número; las secuencias antiguas lo
// comparan y se detienen (antes un "saltar" podía reactivar un temporizador cerrado)
let timerRunId = 0;
// Tipo del temporizador actual ('sets', 'exercises', 'exercise' o null)
let currentType = null;

// Descanso en curso guardado en el móvil: si Android cierra la app mientras estás
// fuera, al volver se recupera el descanso con el tiempo que le quede.
const REST_KEY = 'nutritrack_rest_timer';
const isRestType = (type) => type === 'sets' || type === 'exercises';

function clearSavedRest() {
    try { localStorage.removeItem(REST_KEY); } catch (e) { /* nada */ }
}

function saveRest() {
    if (!isRestType(currentType)) { clearSavedRest(); return; }
    const remainingMs = isPaused ? pausedRemainingMs : Math.max(0, phaseEndsAt - Date.now());
    try {
        localStorage.setItem(REST_KEY, JSON.stringify({
            type: currentType, endsAt: phaseEndsAt, paused: isPaused, remainingMs, savedAt: Date.now()
        }));
    } catch (e) { /* nada */ }
}

// El tiempo se calcula con la hora real (Date.now()) y no restando 1 cada segundo:
// cuando sales de la app, Android congela los intervalos y antes el cronómetro
// "perdía" ese rato. Ahora, al volver, se pone al día solo.
let phaseEndsAt = 0;       // hora (ms) en que termina la cuenta atrás actual
let pausedRemainingMs = 0; // lo que quedaba al pausar
let currentTick = null;    // revisión de la cuenta atrás actual (también al volver a la app)

/** Recalcula los segundos que quedan según la hora real. */
function syncRemaining() {
    if (isPaused || !phaseEndsAt) return;
    remainingSeconds = Math.max(0, Math.ceil((phaseEndsAt - Date.now()) / 1000));
}

// Al volver a la app, ponerse al día al instante (sin esperar al siguiente tic).
// Si el tiempo ya terminó (y sonó la alarma) mientras estabas fuera, el
// cronómetro se quita al momento en vez de verse un instante en 00:00.
document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (currentTick) currentTick();
    if (timerFinished) hideTimerNow();
});
window.addEventListener('focus', () => {
    if (currentTick) currentTick();
    if (timerFinished) hideTimerNow();
});

// true cuando el último temporizador ya terminó y solo falta ocultarlo
let timerFinished = false;

/** Oculta el cronómetro ya terminado sin esperar los 2 s. */
function hideTimerNow() {
    clearTimeout(hideTimeout);
    timerFinished = false;
    const timerUI = document.getElementById('rest-timer-ui');
    if (timerUI) timerUI.classList.add('hidden');
}

/** Muestra el descanso dentro de la ventana de datos de la serie (el flotante queda detrás). */
function updatePopupRest(finished = false) {
    const el = document.getElementById('set-log-rest-display');
    if (!el) return;
    const isRest = currentType === 'sets' || currentType === 'exercises';
    if (!isRest) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    if (finished) {
        el.textContent = '✅ ' + t('rest_finished');
        return;
    }
    const mins = Math.floor(Math.max(0, remainingSeconds) / 60);
    const secs = Math.max(0, remainingSeconds) % 60;
    el.textContent = `⏱️ ${t('rest_running')}: ${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}${isPaused ? ' ⏸' : ''}`;
}

let audioCtx = null;

/**
 * Aviso de "marca anterior": dos tonos cortos que suben (distinto del pitido normal),
 * para saber que llegaste al tiempo de la serie anterior.
 */
export function playMarkerBeep(volume) {
    const vol = Math.max(0, Math.min(100, volume ?? state.timerVolume ?? 80)) / 100;
    if (vol === 0) return;
    if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime;
    [[0, 1200], [0.16, 1800]].forEach(([offset, freq]) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + offset);
        gain.gain.setValueAtTime(0, now + offset);
        gain.gain.linearRampToValueAtTime(vol, now + offset + 0.01);
        gain.gain.setValueAtTime(vol, now + offset + 0.11);
        gain.gain.linearRampToValueAtTime(0, now + offset + 0.14);
        osc.start(now + offset);
        osc.stop(now + offset + 0.15);
    });
}

/**
 * Pitido del cronómetro: tres pitidos cortos y fuertes, con el volumen de Ajustes.
 * Antes era un solo tono suave (onda senoidal a medio volumen) que casi no se oía.
 * @param {number} volume 0-100; si no se indica, se usa el de Ajustes
 */
export function playBeep(volume) {
    const vol = Math.max(0, Math.min(100, volume ?? state.timerVolume ?? 80)) / 100;
    if (vol === 0) return;
    // Se crea al primer uso (tras una acción del usuario) para que el navegador permita el sonido
    if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const now = audioCtx.currentTime;
    // Onda cuadrada: se oye mucho más fuerte que la senoidal con el mismo volumen
    [0, 0.3, 0.6].forEach(offset => {
        const oscillator = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        oscillator.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        oscillator.type = 'square';
        oscillator.frequency.setValueAtTime(1000, now + offset);
        const start = now + offset;
        gainNode.gain.setValueAtTime(0, start);
        gainNode.gain.linearRampToValueAtTime(vol, start + 0.01);
        gainNode.gain.setValueAtTime(vol, start + 0.18);
        gainNode.gain.linearRampToValueAtTime(0, start + 0.22);
        oscillator.start(start);
        oscillator.stop(start + 0.25);
    });
}

/**
 * Sonido de festejo al terminar la rutina: arpegio que sube (Do-Mi-Sol-Do),
 * un acorde final y dos destellos agudos. Con el volumen de Ajustes.
 * En la app Android se usa el sonido nativo (respeta los auriculares como el pitido);
 * este es el del navegador y el de reserva si la app no tiene aún el sonido nativo.
 */
export function playCelebrationSound(volume) {
    const vol = Math.max(0, Math.min(100, volume ?? state.timerVolume ?? 80)) / 100;
    if (vol === 0) return;
    if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime + 0.02;
    // [inicio, duración, frecuencia, intensidad]
    const notes = [
        [0.00, 0.16, 523.25, 0.8], [0.12, 0.16, 659.25, 0.8], [0.24, 0.16, 783.99, 0.8],
        [0.36, 0.95, 1046.50, 0.9], [0.48, 0.80, 783.99, 0.5], [0.48, 0.80, 659.25, 0.5],
        [0.66, 0.14, 1318.51, 0.45], [0.78, 0.55, 1567.98, 0.45]
    ];
    notes.forEach(([offset, length, freq, level]) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.type = 'triangle';
        const start = now + offset;
        const peak = Math.max(0.0001, vol * level * 0.6);
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(peak, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
        osc.start(start);
        osc.stop(start + length + 0.05);
    });
}

/**
 * Starts a sequenced timer logic.
 * @param {number|object} config Seconds or object { duration, mode: 'single'|'unilateral' }
 */
export function startTimer(config, type = 'sets', onFinishCallback = null) {
    if (!state.timerEnabled && type !== 'exercise') return;
    // Ejercicio sin descanso: no hay nada que contar ni alarma que sonar
    if (type !== 'exercise' && config === 0) return cancelTimer();
    
    const timerUI = document.getElementById('rest-timer-ui');
    const display = document.getElementById('timer-display');
    const label = document.getElementById('timer-type-label');
    const toggleBtn = document.getElementById('timer-toggle-btn');

    if (!timerUI || !display || !label) return;

    stopTimer();
    timerFinished = false;
    const runId = timerRunId;
    currentType = type;
    isPaused = false;
    onTimerComplete = onFinishCallback;
    timerUI.classList.remove('hidden');
    toggleBtn.textContent = '⏸';

    if (type !== 'exercise') {
        // Standard rest timer logic
        remainingSeconds = typeof config === 'number' ? config : config.duration;
        label.textContent = type === 'sets' ? t('timer_set_rest') : t('timer_ex_rest');
        updateDisplay();
        startInternalInterval();
        reportCountdown();
        saveRest();
    } else {
        // Temporizador de ejercicio con preparación previa
        const duration = typeof config === 'number' ? config : config.duration;
        const mode = typeof config === 'object' ? config.mode : 'single';
        // Preparación configurable por ejercicio (antes fija en 10 s)
        const prepRaw = typeof config === 'object' ? Number(config.prep) : NaN;
        const prep = isNaN(prepRaw) ? 10 : Math.max(0, Math.round(prepRaw));
        // Segundo en que se paró la serie anterior (0 = sin marca)
        const markerRaw = typeof config === 'object' ? Number(config.marker) : 0;
        const marker = markerRaw > 0 && markerRaw < duration ? Math.round(markerRaw) : 0;

        // Descuento al parar antes: lo configura cada ejercicio (por defecto 3 s)
        const stopDelay = normalizeStopDelay(typeof config === 'object' ? config.stopDelay : null);

        runExerciseSequence(duration, mode, label, runId, prep, marker, stopDelay);
    }
}

/** Detiene el temporizador actual y cualquier secuencia pendiente. */
function stopTimer() {
    timerRunId++;
    clearInterval(timerInterval);
    clearTimeout(hideTimeout);
    skipResolver = null;
    onTimerComplete = null;
    currentType = null;
    upcomingPhaseSeconds = [];
    currentPhase = null;
    currentTick = null;
    phaseEndsAt = 0;
    clearSavedRest();
    updatePopupRest();
    if (Native.isNativeApp()) Native.clearCountdown();
}

/** Segundos que se restan al tiempo aguantado cuando se para el cronómetro antes (0-30). */
function normalizeStopDelay(raw) {
    const v = Number(raw);
    return raw != null && Number.isFinite(v) ? Math.max(0, Math.min(30, Math.round(v))) : 3;
}

async function runExerciseSequence(duration, mode, label, runId, prep = 10, marker = 0, stopDelay = 3) {
    const cancelled = () => runId !== timerRunId;

    // Fases del ejercicio, en orden (para avisar a la app de las que vienen)
    const uni = mode === 'unilateral';
    const phases = [];
    if (prep > 0) phases.push({ sec: prep, title: uni ? '▶️ ¡Empieza con el lado izquierdo!' : '▶️ ¡A empezar!' });
    phases.push({ sec: duration, work: true, marker, title: uni ? '✅ Lado izquierdo terminado' : '✅ ¡Tiempo terminado!' });
    if (uni) {
        if (prep > 0) phases.push({ sec: prep, title: '▶️ ¡Sigue con el lado derecho!' });
        phases.push({ sec: duration, work: true, marker, title: '✅ ¡Tiempo terminado!' });
    }
    let phaseIdx = 0;
    let lastSkipped = false;
    const worked = []; // segundos aguantados en cada fase de ejercicio
    // Si una fase terminó sola, la siguiente empieza justo a esa hora (aunque la app
    // estuviera en segundo plano); si se saltó, empieza ahora.
    let nextStart = Date.now();
    const nextPhase = async (seconds) => {
        currentPhase = phases[phaseIdx] || null;
        phaseIdx++;
        upcomingPhaseSeconds = phases.slice(phaseIdx);
        const phase = currentPhase;
        const elapsed = await countdown(seconds, phase?.work ? phase.marker : 0, nextStart);
        lastSkipped = elapsed < seconds;
        nextStart = lastSkipped ? Date.now() : phaseEndsAt;
        if (phase?.work) {
            // Si se paró antes de tiempo, se descuenta lo que se tarda en dejar el
            // ejercicio y tomar el móvil (se configura en cada ejercicio)
            worked.push(lastSkipped ? Math.max(0, elapsed - stopDelay) : elapsed);
        }
        return elapsed;
    };

    // 1. Preparación (si es 0, el ejercicio empieza directo)
    if (prep > 0) {
        label.textContent = `[1/1] ${t('prep_countdown')}`;
        if (mode === 'unilateral') label.textContent = `[1/2] ${t('prep_countdown')}`;
        await nextPhase(prep);
        if (cancelled()) return;
    }

    // 2. Primer lado / ejercicio
    label.textContent = mode === 'unilateral' ? t('limb_left') : t('timer_exercise');
    await nextPhase(duration);
    if (cancelled()) return;

    if (mode === 'unilateral') {
        // 3. Segunda preparación (mismo tiempo que la primera)
        if (prep > 0) {
            label.textContent = `[2/2] ${t('prep_countdown')}`;
            await nextPhase(prep);
            if (cancelled()) return;
        }

        // 4. Segundo lado
        label.textContent = t('limb_right');
        await nextPhase(duration);
        if (cancelled()) return;
    }

    // Tiempo real aguantado (si se cortó antes); en unilateral, el lado más corto
    const actualSeconds = worked.length ? Math.min(...worked) : duration;
    // Si la última fase se cortó antes, no es un final "natural": se cancelan sus alarmas
    finishTimer(!lastSkipped, { actualSeconds });
}

/**
 * Cuenta atrás de una fase. Devuelve los segundos que pasaron (menos que "seconds"
 * si se saltó antes de tiempo). marker: segundo en que suena el aviso de la marca anterior.
 */
function countdown(seconds, marker = 0, startAt = Date.now()) {
    return new Promise((resolve) => {
        phaseEndsAt = startAt + seconds * 1000;
        remainingSeconds = seconds;
        syncRemaining();
        let lastElapsed = seconds - remainingSeconds;
        updateDisplay();
        reportCountdown();

        skipResolver = () => {
            clearInterval(timerInterval);
            syncRemaining();
            skipResolver = null;
            currentTick = null;
            resolve(Math.max(0, seconds - remainingSeconds));
        };

        const tick = () => {
            if (isPaused) return;
            syncRemaining();
            updateDisplay();
            const elapsed = seconds - remainingSeconds;
            // Marca de la serie anterior (en la app la hace sonar la alarma nativa)
            if (marker > 0 && lastElapsed < marker && elapsed >= marker && remainingSeconds > 0 && !Native.isNativeApp()) {
                playMarkerBeep();
            }
            lastElapsed = elapsed;
            if (remainingSeconds <= 0) {
                clearInterval(timerInterval);
                skipResolver = null;
                currentTick = null;
                // En la app el pitido y la vibración los hace la alarma nativa.
                // Si terminó hace rato (pestaña en segundo plano), no se pita tarde.
                if (!Native.isNativeApp() && Date.now() - phaseEndsAt < 2000) playBeep();
                resolve(seconds);
            }
        };
        currentTick = tick;

        clearInterval(timerInterval);
        timerInterval = setInterval(tick, 100);
        tick(); // por si la fase ya terminó (se volvió a la app tras varias fases)
    });
}

function startInternalInterval() {
    phaseEndsAt = Date.now() + remainingSeconds * 1000;
    const tick = () => {
        if (isPaused) return;
        syncRemaining();
        updateDisplay();
        if (remainingSeconds <= 0) {
            currentTick = null;
            finishTimer();
        }
    };
    currentTick = tick;
    clearInterval(timerInterval);
    timerInterval = setInterval(tick, 100);
}

function updateDisplay() {
    const display = document.getElementById('timer-display');
    const rem = Math.max(0, remainingSeconds);
    const mins = Math.floor(rem / 60);
    const secs = rem % 60;
    display.textContent = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    updatePopupRest();
}

/**
 * @param {boolean} natural true si el tiempo llegó a cero; false si se saltó
 * @param {object} result datos para quien inició el temporizador (p. ej. { actualSeconds })
 */
function finishTimer(natural = true, result = null) {
    clearInterval(timerInterval);
    currentTick = null;
    clearSavedRest();
    // Terminó hace rato: la app estaba congelada en segundo plano y se pone al día al volver
    const endedLate = natural && phaseEndsAt > 0 && Date.now() - phaseEndsAt > 1500;
    if (Native.isNativeApp() && natural) {
        // En la app, el final lo hace sonar la alarma nativa (con volumen y vibración
        // de Ajustes). No se cancela aquí para no adelantarse a ella.
    } else {
        if (!endedLate) playBeep(); // no pitar tarde al volver a la pestaña
        if (Native.isNativeApp()) Native.clearCountdown();
    }
    updatePopupRest(true);
    if (onTimerComplete) {
        onTimerComplete(result);
        onTimerComplete = null;
    }
    timerFinished = true;
    // Si terminó mientras estabas fuera (pantalla apagada u otra app), al volver no
    // se muestra un cronómetro en 00:00: se quita ya
    if (endedLate || document.hidden) {
        hideTimerNow();
        return;
    }
    // Se oculta a los 2 s, salvo que mientras tanto empiece otro temporizador
    clearTimeout(hideTimeout);
    hideTimeout = setTimeout(hideTimerNow, 2000);
}

export function initTimerUI() {
    const toggleBtn = document.getElementById('timer-toggle-btn');
    const skipBtn = document.getElementById('timer-skip-btn');
    const resetBtn = document.getElementById('timer-reset-btn');
    const closeBtn = document.getElementById('timer-close-btn');

    toggleBtn.onclick = () => {
        if (!isPaused) {
            // Pausar: guardar lo que queda según la hora real
            syncRemaining();
            pausedRemainingMs = phaseEndsAt ? Math.max(0, phaseEndsAt - Date.now()) : remainingSeconds * 1000;
            isPaused = true;
        } else {
            // Reanudar: la nueva hora de fin parte de ahora
            phaseEndsAt = Date.now() + pausedRemainingMs;
            isPaused = false;
        }
        updateDisplay();
        toggleBtn.textContent = isPaused ? '▶' : '⏸';
        updatePopupRest();
        reportCountdown(); // en pausa no corre el cronómetro de la notificación ni la alarma
        saveRest();
    };

    if (skipBtn) {
        skipBtn.onclick = () => {
            syncRemaining();
            if (skipResolver) {
                skipResolver();
            } else if (remainingSeconds > 0) {
                finishTimer(false);
            }
        };
    }

    resetBtn.onclick = () => {
        stopTimer();
        const timerUI = document.getElementById('rest-timer-ui');
        if (timerUI) timerUI.classList.add('hidden');
    };

    closeBtn.onclick = () => {
        stopTimer();
        const timerUI = document.getElementById('rest-timer-ui');
        if (timerUI) timerUI.classList.add('hidden');
    };
}
/** Quita el temporizador actual (p. ej. al cancelar una serie que había empezado el descanso). */
export function cancelTimer() {
    stopTimer();
    const timerUI = document.getElementById('rest-timer-ui');
    if (timerUI) timerUI.classList.add('hidden');
}

/**
 * Al abrir la app: si había un descanso en marcha (Android cerró la app mientras
 * estabas fuera), lo vuelve a mostrar con el tiempo que le queda.
 * Si el descanso ya terminó mientras tanto, no hace nada (ya sonó la alarma).
 */
export function restoreRestTimer() {
    let snap = null;
    try { snap = JSON.parse(localStorage.getItem(REST_KEY) || 'null'); } catch (e) { snap = null; }
    if (!snap || currentType) return;

    const now = Date.now();
    const stillRunning = snap.paused ? snap.remainingMs > 0 : snap.endsAt > now;
    const recent = now - (snap.savedAt || 0) < 6 * 60 * 60 * 1000;
    if (!isRestType(snap.type) || !stillRunning || !recent) { clearSavedRest(); return; }

    const timerUI = document.getElementById('rest-timer-ui');
    const label = document.getElementById('timer-type-label');
    const toggleBtn = document.getElementById('timer-toggle-btn');
    if (!timerUI || !label || !document.getElementById('timer-display')) return;

    currentType = snap.type;
    isPaused = false;
    onTimerComplete = null;
    label.textContent = snap.type === 'sets' ? t('timer_set_rest') : t('timer_ex_rest');
    timerUI.classList.remove('hidden');

    if (snap.paused) {
        remainingSeconds = Math.ceil(snap.remainingMs / 1000);
        startInternalInterval();
        isPaused = true;
        pausedRemainingMs = snap.remainingMs;
    } else {
        remainingSeconds = Math.ceil((snap.endsAt - now) / 1000);
        startInternalInterval();
        phaseEndsAt = snap.endsAt; // la hora de fin exacta de antes
        syncRemaining();
    }
    if (toggleBtn) toggleBtn.textContent = isPaused ? '▶' : '⏸';
    updateDisplay();
    reportCountdown();
    saveRest();
}
