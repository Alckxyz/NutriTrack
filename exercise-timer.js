import { state } from './state.js';
import { t } from './i18n.js';

let timerInterval = null;
let remainingSeconds = 0;
let isPaused = false;
let onTimerComplete = null;
let skipResolver = null;
let hideTimeout = null;
// Cada temporizador nuevo incrementa este número; las secuencias antiguas lo
// comparan y se detienen (antes un "saltar" podía reactivar un temporizador cerrado)
let timerRunId = 0;

let audioCtx = null;

function playBeep() {
    // Se crea al primer uso (tras una acción del usuario) para que el navegador permita el sonido
    if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(880, audioCtx.currentTime);
    gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
    gainNode.gain.linearRampToValueAtTime(0.5, audioCtx.currentTime + 0.1);
    gainNode.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 1.5);
    oscillator.start(audioCtx.currentTime);
    oscillator.stop(audioCtx.currentTime + 1.5);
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
    } else {
        // Temporizador de ejercicio con 10 s de preparación
        const duration = typeof config === 'number' ? config : config.duration;
        const mode = typeof config === 'object' ? config.mode : 'single';
        
        runExerciseSequence(duration, mode, label, runId);
    }
}

/** Detiene el temporizador actual y cualquier secuencia pendiente. */
function stopTimer() {
    timerRunId++;
    clearInterval(timerInterval);
    clearTimeout(hideTimeout);
    skipResolver = null;
    onTimerComplete = null;
}

async function runExerciseSequence(duration, mode, label, runId) {
    const cancelled = () => runId !== timerRunId;

    // 1. Preparación (10 s)
    label.textContent = `[1/1] ${t('prep_countdown')}`;
    if (mode === 'unilateral') label.textContent = `[1/2] ${t('prep_countdown')}`;
    
    await countdown(10);
    if (cancelled()) return;

    // 2. Primer lado / ejercicio
    label.textContent = mode === 'unilateral' ? t('limb_left') : t('timer_exercise');
    await countdown(duration);
    if (cancelled()) return;

    if (mode === 'unilateral') {
        // 3. Segunda preparación (10 s)
        label.textContent = `[2/2] ${t('prep_countdown')}`;
        await countdown(10);
        if (cancelled()) return;

        // 4. Segundo lado
        label.textContent = t('limb_right');
        await countdown(duration);
        if (cancelled()) return;
    }

    finishTimer();
}

function countdown(seconds) {
    return new Promise((resolve) => {
        remainingSeconds = seconds;
        updateDisplay();
        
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
                    playBeep();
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
}

function finishTimer() {
    clearInterval(timerInterval);
    playBeep();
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
    };

    if (skipBtn) {
        skipBtn.onclick = () => {
            if (skipResolver) {
                skipResolver();
            } else if (remainingSeconds > 0) {
                finishTimer();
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