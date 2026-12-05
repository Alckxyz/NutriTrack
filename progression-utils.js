// Cálculos de progreso compartidos por la gráfica, la tendencia y las sugerencias.
//
// Reemplazo de ejercicio "manteniendo la progresión" (p. ej. press con mancuernas ->
// lagartijas, o dominadas con liga -> sin liga): los números del ejercicio nuevo no
// se pueden comparar con los del anterior. Por eso:
// - La gráfica empalma: el primer día del ejercicio nuevo se dibuja a la altura del
//   último día del anterior, y a partir de ahí sube o baja según mejores en el nuevo.
// - La tendencia y las sugerencias solo comparan sesiones del ejercicio actual.

import { toMillis } from './utils.js';

/** Identifica cada variante dentro de un mismo grupo de progresión. */
export function variantKey(name) {
    return String(name || '').trim().toLowerCase();
}

/** Puntuación de una serie: peso equivalente × reps; sin peso, solo reps (o segundos). */
export function setScore(exLog, set) {
    const reps = Number(set.reps) || 0;
    if (exLog.loadMode === 'bodyweight') return reps;
    const load = (Number(set.weightKg) || 0) * (Number(exLog.loadMultiplier) || 1);
    return load > 0 ? load * reps : reps;
}

export function sessionScore(exLog, metric) {
    const sets = exLog?.sets || [];
    if (sets.length === 0) return 0;
    if (metric === 'sets') return sets.length;
    if (metric === 'volume') return sets.reduce((sum, s) => sum + setScore(exLog, s), 0);
    return Math.max(...sets.map(s => setScore(exLog, s))); // topSet
}

/** Registros de un grupo, del más antiguo al más reciente, con su ejercicio. */
export function groupHistory(workoutLogs, groupId) {
    return workoutLogs
        .map(log => ({ log, ex: (log.exercises || []).find(e => e.exerciseGroupId === groupId) }))
        .filter(item => item.ex)
        .sort((a, b) => toMillis(a.log.createdAt) - toMillis(b.log.createdAt));
}

/**
 * Serie para la gráfica: valor real y valor ajustado para que la línea continúe
 * al cambiar de variante. El número de series no se ajusta.
 */
export function adjustedProgression(history, metric) {
    let factor = 1;
    let prevKey = null;
    let prevAdjusted = null;

    return history.map(({ log, ex }) => {
        const raw = sessionScore(ex, metric);
        const key = variantKey(ex.exerciseName);
        const isVariantStart = prevKey !== null && key !== prevKey;

        if (isVariantStart && metric !== 'sets' && raw > 0 && prevAdjusted > 0) {
            factor = prevAdjusted / raw;
        }
        const adjusted = metric === 'sets' ? raw : raw * factor;

        prevKey = key;
        if (adjusted > 0) prevAdjusted = adjusted;
        return { log, ex, raw, adjusted, isVariantStart, variantName: ex.exerciseName };
    });
}

/**
 * Sesiones comparables con el ejercicio actual de la rutina (más reciente primero).
 * Si el ejercicio vino de un reemplazo, solo cuentan las de la variante nueva.
 */
export function comparableLogs(workoutLogs, routineExercise) {
    const groupId = routineExercise.exerciseGroupId || routineExercise.id;
    const history = groupHistory(workoutLogs, groupId).reverse();
    if (!routineExercise.isVariantChange) return history;
    const key = variantKey(routineExercise.name);
    return history.filter(item => variantKey(item.ex.exerciseName) === key);
}
