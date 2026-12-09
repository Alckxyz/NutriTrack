// Festejo al terminar una rutina: sonido de celebración y ventana con los datos del
// entrenamiento. Cada ejercicio se compara con la sesión anterior del mismo ejercicio
// (verde si mejoraste, rojo si bajaste), con la misma puntuación que la progresión.

import { state } from './state.js';
import { escapeHtml, toMillis } from './utils.js';
import { sessionScore, setScore, variantKey } from './progression-utils.js';

const MODAL_ID = 'workout-celebration-modal';

/** Series válidas, igual que al guardar (sin series vacías). */
function cleanSets(ex) {
    return (ex.sets || [])
        .filter(s => s && ((Number(s.reps) || 0) > 0 || (Number(s.weightKg) || 0) > 0))
        .map(s => ({ ...s, weightKg: Number(s.weightKg) || 0, reps: Number(s.reps) || 0 }))
        .sort((a, b) => (a.setIndex ?? 0) - (b.setIndex ?? 0));
}

/** Última sesión guardada del mismo ejercicio (misma variante si hubo reemplazo). */
function findPreviousExercise(ex, logs) {
    const gid = ex.exerciseGroupId || ex.exerciseId;
    const key = variantKey(ex.exerciseName);
    for (const log of logs) { // del más reciente al más antiguo
        const prev = (log.exercises || []).find(e =>
            (e.exerciseGroupId || e.exerciseId) === gid && variantKey(e.exerciseName) === key);
        if (prev && (prev.sets || []).length > 0) return prev;
    }
    return null;
}

function bestSet(exLog, sets) {
    return sets.reduce((best, s) => (setScore(exLog, s) > setScore(exLog, best) ? s : best), sets[0]);
}

/**
 * Resumen del entrenamiento que se acaba de terminar. Se calcula ANTES de guardarlo,
 * para que la "sesión anterior" no sea esta misma.
 */
export function buildWorkoutSummary(workout = state.activeWorkout, logs = state.workoutLogs || []) {
    if (!workout) return null;
    const exercises = [];
    let totalSets = 0;
    let totalVolumeKg = 0;

    (workout.exercises || []).forEach(ex => {
        const sets = cleanSets(ex);
        if (sets.length === 0) return;
        totalSets += sets.length;

        const isTime = ex.trackingMode === 'time';
        const isBodyweight = ex.loadMode === 'bodyweight';
        if (!isTime && !isBodyweight) {
            const perUnit = ex.weightUnit === 'plates' ? (Number(ex.weightPerPlate) || 0) : 1;
            const mult = Number(ex.loadMultiplier) || 1;
            sets.forEach(s => { totalVolumeKg += s.weightKg * perUnit * mult * s.reps; });
        }

        const current = { ...ex, sets };
        const prevEx = findPreviousExercise(ex, logs);
        const score = sessionScore(current, 'volume');
        const prevScore = prevEx ? sessionScore(prevEx, 'volume') : 0;
        let status = 'new';
        if (prevEx && prevScore > 0) {
            status = score > prevScore ? 'up' : (score < prevScore ? 'down' : 'same');
        }
        exercises.push({
            name: ex.exerciseName || 'Ejercicio',
            isTime,
            isBodyweight,
            isPlates: ex.weightUnit === 'plates',
            sets,
            best: bestSet(current, sets),
            prevBest: prevEx ? bestSet(prevEx, prevEx.sets) : null,
            score,
            prevScore,
            status
        });
    });

    const startedMs = toMillis(workout.startedAt);
    return {
        routineName: workout.routineName || 'Rutina',
        durationMs: startedMs > 0 ? Math.max(0, Date.now() - startedMs) : 0,
        totalSets,
        totalVolumeKg: Math.round(totalVolumeKg),
        exercises
    };
}

// ---- Formato ----

function formatDuration(ms) {
    const totalMin = Math.round(ms / 60000);
    if (totalMin < 60) return `${totalMin} min`;
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return `${h}h ${String(m).padStart(2, '0')}m`;
}

function formatNumber(n) {
    return Number(n).toLocaleString('es', { maximumFractionDigits: 1 });
}

function formatSet(ex, s) {
    if (ex.isTime) return s.weightKg > 0 ? `${formatNumber(s.weightKg)}${ex.isPlates ? ' pl' : ' kg'} × ${s.reps} s` : `${s.reps} s`;
    if (ex.isBodyweight || s.weightKg <= 0) return `${s.reps}`;
    return `${formatNumber(s.weightKg)}${ex.isPlates ? ' pl' : ''} × ${s.reps}`;
}

function deltaText(ex) {
    if (ex.status === 'new') return 'Primera vez';
    if (ex.status === 'same') return '= Igual';
    const diff = ex.score - ex.prevScore;
    const sign = diff > 0 ? '+' : '−';
    const arrow = diff > 0 ? '▲' : '▼';
    // Sin peso: diferencia real en repeticiones o segundos; con peso: porcentaje de volumen
    if (ex.isTime && ex.isBodyweight) return `${arrow} ${sign}${formatNumber(Math.abs(diff))} s`;
    if (ex.isBodyweight) return `${arrow} ${sign}${formatNumber(Math.abs(diff))} reps`;
    const pct = Math.abs(diff) / ex.prevScore * 100;
    return `${arrow} ${sign}${pct < 1 ? formatNumber(pct) : Math.round(pct)}%`;
}

// ---- Estilos (una sola vez) ----

function injectStyles() {
    if (document.getElementById('workout-celebration-styles')) return;
    const style = document.createElement('style');
    style.id = 'workout-celebration-styles';
    style.textContent = `
#${MODAL_ID} { z-index: 2500; background: rgba(0,0,0,0.72); overflow-x: hidden; }
.wc-card {
    position: relative; width: 92%; max-width: 440px; margin: 6vh auto; padding: 1.5rem 1.25rem 1.25rem;
    background: var(--card-bg-alt); color: var(--text); border: 1px solid rgba(var(--primary-rgb), 0.5);
    border-radius: 18px; box-shadow: 0 10px 40px rgba(0,0,0,0.6), 0 0 30px rgba(var(--primary-rgb), 0.25);
    animation: wc-pop 0.55s cubic-bezier(0.18, 1.4, 0.4, 1) both; z-index: 1;
}
@keyframes wc-pop {
    0% { transform: scale(0.3); opacity: 0; }
    60% { transform: scale(1.06); opacity: 1; }
    80% { transform: scale(0.97); }
    100% { transform: scale(1); }
}
.wc-trophy { font-size: 3rem; text-align: center; line-height: 1; animation: wc-bounce 0.9s 0.35s ease both; }
@keyframes wc-bounce {
    0% { transform: scale(0) rotate(-30deg); }
    50% { transform: scale(1.3) rotate(10deg); }
    75% { transform: scale(0.9) rotate(-5deg); }
    100% { transform: scale(1) rotate(0); }
}
.wc-title { text-align: center; color: var(--primary); font-size: 1.4rem; margin: 0.5rem 0 0.15rem; }
.wc-sub { text-align: center; color: var(--text-light); font-size: 0.85rem; margin-bottom: 0.4rem; }
.wc-msg { text-align: center; font-size: 0.9rem; margin-bottom: 1rem; }
.wc-stats { display: flex; gap: 8px; margin-bottom: 1rem; }
.wc-stat { flex: 1; background: var(--card-bg-deep); border: 1px solid var(--border); border-radius: 10px; padding: 8px 4px; text-align: center; }
.wc-stat b { display: block; font-size: 1.05rem; color: var(--secondary); }
.wc-stat span { font-size: 0.68rem; color: var(--text-light); }
.wc-list { display: flex; flex-direction: column; gap: 8px; max-height: 45vh; overflow-y: auto; margin-bottom: 1rem; }
.wc-ex {
    border-radius: 10px; padding: 8px 10px; background: var(--card-bg-deep);
    border: 1px solid var(--border); border-left: 4px solid var(--border-strong);
    opacity: 0; animation: wc-in 0.35s ease forwards;
}
@keyframes wc-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
.wc-ex.up { border-left-color: #4caf50; background: rgba(76,175,80,0.10); }
.wc-ex.down { border-left-color: #ef5350; background: rgba(239,83,80,0.10); }
.wc-ex-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.wc-ex-name { font-weight: 600; font-size: 0.9rem; }
.wc-badge { font-size: 0.75rem; font-weight: 700; white-space: nowrap; padding: 2px 8px; border-radius: 999px; background: var(--border); color: var(--text-light); }
.wc-ex.up .wc-badge { background: rgba(76,175,80,0.2); color: #66bb6a; }
.wc-ex.down .wc-badge { background: rgba(239,83,80,0.2); color: #ef5350; }
.wc-sets { font-size: 0.75rem; color: var(--text-light); margin-top: 4px; }
.wc-best { font-size: 0.72rem; margin-top: 2px; color: var(--text-light); }
.wc-ex.up .wc-best b { color: #66bb6a; }
.wc-ex.down .wc-best b { color: #ef5350; }
.wc-close { width: 100%; }
.wc-confetti { position: fixed; inset: 0; pointer-events: none; overflow: hidden; z-index: 2; }
.wc-confetti i {
    position: absolute; top: -12px; width: 8px; height: 14px; border-radius: 2px; opacity: 0.9;
    animation: wc-fall linear forwards;
}
@keyframes wc-fall {
    to { transform: translate3d(var(--dx), 110vh, 0) rotate(var(--rot)); opacity: 0.8; }
}
@media (prefers-reduced-motion: reduce) {
    .wc-card, .wc-trophy, .wc-ex { animation: none; opacity: 1; }
    .wc-confetti { display: none; }
}`;
    document.head.appendChild(style);
}

function confettiHTML() {
    const colors = ['#3d9a5f', '#66bb6a', '#ffd54f', '#e8ebe9', '#4fc3f7', '#ff8a65'];
    let html = '';
    for (let i = 0; i < 60; i++) {
        const left = Math.random() * 100;
        const delay = Math.random() * 0.6;
        const dur = 2.2 + Math.random() * 1.6;
        const dx = Math.round((Math.random() - 0.5) * 160);
        const rot = Math.round(360 + Math.random() * 720);
        const color = colors[i % colors.length];
        html += `<i style="left:${left}%;background:${color};animation-duration:${dur}s;animation-delay:${delay}s;--dx:${dx}px;--rot:${rot}deg"></i>`;
    }
    return `<div class="wc-confetti">${html}</div>`;
}

/** Abre la ventana de felicitación con animación "pop". */
export function showCelebration(summary) {
    if (!summary) return;
    injectStyles();
    document.getElementById(MODAL_ID)?.remove();

    const up = summary.exercises.filter(e => e.status === 'up').length;
    const compared = summary.exercises.filter(e => e.status !== 'new').length;
    let msg = '¡Buen trabajo! Cada sesión cuenta.';
    if (compared > 0 && up === compared) msg = `¡Mejoraste en todos los ejercicios! 🔥`;
    else if (up > 0) msg = `Mejoraste en ${up} de ${compared} ejercicio${compared === 1 ? '' : 's'} 💪`;
    else if (compared === 0 && summary.exercises.length > 0) msg = '¡Primera sesión registrada! 🚀';

    const stats = [
        summary.durationMs > 0 ? `<div class="wc-stat"><b>${formatDuration(summary.durationMs)}</b><span>Duración</span></div>` : '',
        `<div class="wc-stat"><b>${summary.exercises.length}</b><span>Ejercicios</span></div>`,
        `<div class="wc-stat"><b>${summary.totalSets}</b><span>Series</span></div>`,
        summary.totalVolumeKg > 0 ? `<div class="wc-stat"><b>${formatNumber(summary.totalVolumeKg)}</b><span>kg levantados</span></div>` : ''
    ].join('');

    const list = summary.exercises.map((ex, i) => {
        const best = `<b>${escapeHtml(formatSet(ex, ex.best))}</b>`;
        const prev = ex.prevBest ? ` · antes ${escapeHtml(formatSet(ex, ex.prevBest))}` : '';
        return `
            <div class="wc-ex ${ex.status}" style="animation-delay:${0.45 + i * 0.08}s">
                <div class="wc-ex-head">
                    <span class="wc-ex-name">${escapeHtml(ex.name)}</span>
                    <span class="wc-badge">${deltaText(ex)}</span>
                </div>
                <div class="wc-sets">${ex.sets.map(s => escapeHtml(formatSet(ex, s))).join(' · ')}</div>
                <div class="wc-best">Mejor serie: ${best}${prev}</div>
            </div>`;
    }).join('');

    const modal = document.createElement('div');
    modal.id = MODAL_ID;
    modal.className = 'modal'; // así el botón Atrás del móvil también la cierra
    modal.innerHTML = `
        ${confettiHTML()}
        <div class="wc-card" role="dialog" aria-modal="true" aria-labelledby="wc-title">
            <div class="wc-trophy">🏆</div>
            <h2 class="wc-title" id="wc-title">¡Rutina completada!</h2>
            <div class="wc-sub">${escapeHtml(summary.routineName)}</div>
            <div class="wc-msg">${msg}</div>
            <div class="wc-stats">${stats}</div>
            ${list ? `<div class="wc-list">${list}</div>` : ''}
            <button class="primary-btn wc-close">¡Genial!</button>
        </div>`;

    const close = () => modal.remove();
    modal.querySelector('.wc-close').onclick = close;
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    document.body.appendChild(modal);
    modal.style.display = 'block';
    // Quita el confeti cuando termina de caer
    setTimeout(() => modal.querySelector('.wc-confetti')?.remove(), 4500);
}

/**
 * Festejo completo: primero el sonido y enseguida la ventana.
 * En la app Android el sonido es nativo (con auriculares suena solo por ellos);
 * si la app instalada aún no lo tiene, o en el navegador, se usa el de la web.
 */
export async function celebrateWorkout(summary) {
    const volume = state.timerVolume ?? 80;
    try {
        const Native = await import('./native-bridge.js');
        const played = Native.isNativeApp() && await Native.playNativeCelebration(volume);
        if (!played) (await import('./exercise-timer.js')).playCelebrationSound(volume);
    } catch (e) {
        console.warn('No se pudo reproducir el festejo', e);
    }
    setTimeout(() => showCelebration(summary), 350);
}
