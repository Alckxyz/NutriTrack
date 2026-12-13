// Sugerencia de cada ejercicio: qué peso y cuántas repeticiones hacer hoy.
//
// Antes solo miraba la última sesión (si te fue mal bajaba, si te fue bien subía), así que
// podía alternar para siempre entre dos pesos: 20 kg mal → 17,5 bien → 20 mal → 17,5...
// Ahora repasa las últimas sesiones del ejercicio y recuerda:
//   - el peso que DOMINAS: el más alto con el que llegaste al máximo de reps en todas las series
//   - el TOPE: el peso más bajo que no te salió hace poco (la mayoría de series por debajo del mínimo)
// Mientras haya un tope reciente, no te manda de golpe a ese peso: primero prueba un peso
// intermedio (los pesos intermedios están permitidos) y solo vuelve al tope cuando hayas
// dominado el peso de abajo dos sesiones seguidas.

import { comparableLogs } from './progression-utils.js';

const LOOKBACK = 8;        // sesiones que se repasan
const CEILING_MEMORY = 6;  // un fallo cuenta como tope durante estas sesiones
const KG_STEP = 2.5;       // subida/bajada normal en kg
const KG_ROUND = 0.25;     // los pesos intermedios se redondean a 0,25 kg

/** Peso con el que se hizo la mayoría de series (si empatan, el más alto). */
function dominantWeight(sets) {
    const counts = new Map();
    sets.forEach(s => {
        const w = Number(s.weightKg) || 0;
        counts.set(w, (counts.get(w) || 0) + 1);
    });
    let best = 0, bestCount = -1;
    counts.forEach((count, w) => {
        if (count > bestCount || (count === bestCount && w > best)) { best = w; bestCount = count; }
    });
    return best;
}

/** Cómo fue una sesión: 'success' (máximo de reps en todo), 'fail' (mayoría bajo el mínimo) u 'ok'. */
function outcome(sets, minReps, maxReps) {
    if (sets.every(s => (Number(s.reps) || 0) >= maxReps)) return 'success';
    if (sets.filter(s => (Number(s.reps) || 0) < minReps).length > sets.length / 2) return 'fail';
    return 'ok';
}

function roundTo(value, step) {
    return Math.round(value / step) * step;
}

/**
 * @returns {{ weight: number|null, reps: number, reason: string } | null}
 *   weight null = ejercicio sin peso (peso corporal); reps son segundos en ejercicios por tiempo.
 */
export function calculateExerciseSuggestion(ex, state) {
    const logs = comparableLogs(state.workoutLogs, ex).slice(0, LOOKBACK); // más reciente primero
    const sessions = logs
        .map(item => item.ex)
        .filter(e => e && Array.isArray(e.sets) && e.sets.length > 0);
    if (sessions.length === 0) return null;

    const baseReps = Number(ex.reps) || 10;
    const minReps = Number(ex.minReps) || baseReps;
    const maxReps = Number(ex.maxReps) || baseReps;
    const isTime = ex.trackingMode === 'time';
    const noWeight = ex.loadMode === 'bodyweight';

    const history = sessions.map(e => ({
        weight: dominantWeight(e.sets),
        result: outcome(e.sets, minReps, maxReps),
        bestReps: Math.max(...e.sets.map(s => Number(s.reps) || 0))
    }));
    const last = history[0];

    // Sin peso (peso corporal) o por tiempo sin peso: se progresa en reps/segundos
    if (noWeight || (isTime && last.weight === 0)) {
        const unit = isTime ? 5 : 1;
        if (last.result === 'success') return { weight: null, reps: Math.max(maxReps, last.bestReps) + unit, reason: 'Llegaste al máximo en todas las series: una más.' };
        if (last.result === 'fail') return { weight: null, reps: minReps, reason: 'La mayoría de series quedó bajo el mínimo.' };
        return { weight: null, reps: maxReps, reason: 'Busca el máximo en todas las series.' };
    }

    const isPlates = ex.weightUnit === 'plates';
    const step = isPlates ? 1 : KG_STEP;
    const round = isPlates ? 1 : KG_ROUND;
    const minGap = isPlates ? 1 : 1; // un intermedio debe diferir al menos esto del peso dominado

    // Tope: el peso más bajo que falló en las últimas sesiones
    const recent = history.slice(0, CEILING_MEMORY);
    const fails = recent.filter(h => h.result === 'fail' && h.weight > 0).map(h => h.weight);
    // Peso dominado: el más alto con éxito, siempre por debajo del tope
    const successes = recent.filter(h => h.result === 'success').map(h => h.weight);

    if (last.result === 'fail') {
        const w = last.weight;
        const below = successes.filter(s => s < w);
        if (below.length) {
            // Ya dominas un peso más bajo: prueba uno intermedio entre ese y el que no salió.
            // Solo si no hay hueco para un intermedio (están muy cerca) se vuelve al dominado.
            const mastered = Math.max(...below);
            const middle = roundTo((mastered + w) / 2, round);
            if (middle - mastered >= minGap && middle < w) {
                return { weight: middle, reps: minReps, reason: `${fmt(w)} aún no sale y ${fmt(mastered)} te salió bien: prueba un peso intermedio.` };
            }
            return { weight: mastered, reps: maxReps, reason: `${fmt(w)} aún no sale: vuelve al peso que dominas.` };
        }
        return { weight: Math.max(0, roundTo(w - step, round)), reps: minReps, reason: 'La mayoría de series quedó bajo el mínimo.' };
    }

    if (last.result === 'success') {
        const w = last.weight;
        const ceilings = fails.filter(f => f > w);
        if (ceilings.length === 0) {
            return { weight: roundTo(w + step, round), reps: minReps, reason: 'Máximo de reps en todas las series: sube el peso.' };
        }
        const ceiling = Math.min(...ceilings);
        // ¿Cuántas sesiones seguidas (desde la última) dominaste este peso?
        let streak = 0;
        for (const h of history) {
            if (h.result === 'success' && h.weight === w) streak++;
            else break;
        }
        if (streak >= 2) {
            return { weight: Math.min(ceiling, roundTo(w + step, round)), reps: minReps, reason: `${fmt(w)} dominado dos veces seguidas: vuelve a intentar más.` };
        }
        const middle = roundTo((w + ceiling) / 2, round);
        if (middle - w >= minGap && middle < ceiling) {
            return { weight: middle, reps: minReps, reason: `${fmt(ceiling)} no salió hace poco: prueba un peso intermedio.` };
        }
        return { weight: w, reps: maxReps, reason: `${fmt(ceiling)} no salió hace poco: domina ${fmt(w)} una vez más.` };
    }

    // Sesión normal (ni éxito ni fallo): mismo peso, busca completar las reps
    return { weight: last.weight, reps: maxReps, reason: 'Mismo peso: busca el máximo de reps en todas las series.' };

    function fmt(w) {
        return isPlates ? `${w} placas` : `${formatNumber(w)} kg`;
    }
}

/** 18.75 → "18,75" (como se escriben los pesos en español). */
export function formatNumber(n) {
    return Number(n).toLocaleString('es-ES', { maximumFractionDigits: 2 });
}
