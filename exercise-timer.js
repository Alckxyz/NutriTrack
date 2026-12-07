import { state } from './state.js';
import { t } from './i18n.js';
import * as Native from './native-bridge.js';

// Ejercicio por tiempo: fase actual y las que quedan después ({ sec, title }).
// title es el texto del aviso cuando esa fase termina (en la app Android).
let currentPhaseTitle = '';
let upcomingPhaseSeconds = [];

/** App Android: informa a la notificación de la cuenta atrás actual y de las fases siguientes. */
function reportCountdown() {
    if (!Native.isNativeApp() || !currentType) return;
    const label = document.getElementById('timer-type-label')?.textContent || '';
    const endsAt = Date.now() + Math.max(0, remainingSeconds) * 1000;
    const upcoming = [];
    if (currentType === 'exercise') {
        let t0 = endsAt;
        upcomingPhaseSeconds.forEach(p => { t0 += p.sec * 1000; upcoming.push({ at: t0, title: p.title }); });
    }
    Native.setCountdown({
        kind: currentType === 'exercise' ? 'exercise' : 'rest',
        label,
        endsAt,
        paused: isPaused,
        title: currentType === 'exercise' ? currentPhaseTitle : '',
        upcoming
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
 * Starts a sequenced timer logic.
 * @param {number|object} config Seconds or object { duration, mode: 'single'|'unilateral' }
 */
export function startTimer(config, type = 'sets', onFinishCallback = null) {
    if (!state.timerEnabled && type !== 'exercise') return;
    
    const timerUI = document.getElementById('rest-timer-ui');
    const display = document.getElementById('timer-display');
    const label = document.getElementById('timer-type-label');
    const toggleBtn = document.getElementById('timer-toggle-btn');

    if (!timerUI || !display || !label) return;

    stopTimer();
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
    } else {
        // Temporizador de ejercicio con preparación previa
        const duration = typeof config === 'number' ? config : config.duration;
        const mode = typeof config === 'object' ? config.mode : 'single';
        // Preparación configurable por ejercicio (antes fija en 10 s)
        const prepRaw = typeof config === 'object' ? Number(config.prep) : NaN;
        const prep = isNaN(prepRaw) ? 10 : Math.max(0, Math.round(prepRaw));

        runExerciseSequence(duration, mode, label, runId, prep);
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
    currentPhaseTitle = '';
    updatePopupRest();
    if (Native.isNativeApp()) Native.clearCountdown();
}

async function runExerciseSequence(duration, mode, label, runId, prep = 10) {
    const cancelled = () => runId !== timerRunId;

    // Fases del ejercicio, en orden (para avisar a la app de las que vienen)
    const uni = mode === 'unilateral';
    const phases = [];
    if (prep > 0) phases.push({ sec: prep, title: uni ? '▶️ ¡Empieza con el lado izquierdo!' : '▶️ ¡A empezar!' });
    phases.push({ sec: duration, title: uni ? '✅ Lado izquierdo terminado' : '✅ ¡Tiempo terminado!' });
    if (uni) {
        if (prep > 0) phases.push({ sec: prep, title: '▶️ ¡Sigue con el lado derecho!' });
        phases.push({ sec: duration, title: '✅ ¡Tiempo terminado!' });
    }
    let phaseIdx = 0;
    const nextPhase = (seconds) => {
        currentPhaseTitle = phases[phaseIdx]?.title || '';
        phaseIdx++;
        upcomingPhaseSeconds = phases.slice(phaseIdx);
        return countdown(seconds);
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

    finishTimer();
}

function countdown(seconds) {
    return new Promise((resolve) => {
        remainingSeconds = seconds;
        updateDisplay();
        reportCountdown();
        
        skipResolver = () => {
            clearInterval(timerInterval);
            skipResolver = null;
            resolve();
        };

        clearInterval(timerInterval);
        timerInterval = setInterval(() => {
            if (!isPaused) {
                remainingSeconds--;
                updateDisplay();
                if (remainingSeconds <= 0) {
                    clearInterval(timerInterval);
                    skipResolver = null;
                    // En la app el pitido y la vibración los hace la alarma nativa
                    if (!Native.isNativeApp()) playBeep();
                    resolve();
                }
            }
        }, 1000);
    });
}

function startInternalInterval() {
    timerInterval = setInterval(() => {
        if (!isPaused) {
            remainingSeconds--;
            updateDisplay();
            if (remainingSeconds <= 0) {
                finishTimer();
            }
        }
    }, 1000);
}

function updateDisplay() {
    const display = document.getElementById('timer-display');
    const mins = Math.floor(remainingSeconds / 60);
    const secs = remainingSeconds % 60;
    display.textContent = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    updatePopupRest();
}

/** @param {boolean} natural true si el tiempo llegó a cero; false si se saltó */
function finishTimer(natural = true) {
    clearInterval(timerInterval);
    if (Native.isNativeApp() && natural) {
        // En la app, el final lo hace sonar la alarma nativa (con volumen y vibración
        // de Ajustes). No se cancela aquí para no adelantarse a ella.
    } else {
        playBeep();
        if (Native.isNativeApp()) Native.clearCountdown();
    }
    updatePopupRest(true);
    if (onTimerComplete) {
        onTimerComplete();
        onTimerComplete = null;
    }
    // Se oculta a los 2 s, salvo que mientras tanto empiece otro temporizador
    clearTimeout(hideTimeout);
    hideTimeout = setTimeout(() => {
        const timerUI = document.getElementById('rest-timer-ui');
        if (timerUI) timerUI.classList.add('hidden');
    }, 2000);
}

export function initTimerUI() {
    const toggleBtn = document.getElementById('timer-toggle-btn');
    const skipBtn = document.getElementById('timer-skip-btn');
    const resetBtn = document.getElementById('timer-reset-btn');
    const closeBtn = document.getElementById('timer-close-btn');

    toggleBtn.onclick = () => {
        isPaused = !isPaused;
        toggleBtn.textContent = isPaused ? '▶' : '⏸';
        updatePopupRest();
        reportCountdown(); // en pausa no corre el cronómetro de la notificación ni la alarma
    };

    if (skipBtn) {
        skipBtn.onclick = () => {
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