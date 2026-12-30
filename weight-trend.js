// Cálculos del peso: ritmo semanal y ajuste de calorías del coach.
// Aquí solo se calcula: no lee ni escribe en Firebase ni toca la pantalla.

import { toMillis } from './utils.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_SPAN_DAYS = 5; // con menos días, la variación normal del peso parecería una tendencia
const COACH_WAIT_DAYS = 7; // tiempo para que un ajuste se note en el peso

/**
 * Kilos por semana según la recta que mejor sigue todos los registros, sin importar
 * cuántos haya. null si no abarcan días suficientes.
 */
export function weeklyWeightChange(entries) {
    const points = entries.map(e => ({ day: toMillis(e.createdAt) / DAY_MS, kg: e.weightKg }));
    const days = points.map(p => p.day);
    if (points.length < 2 || Math.max(...days) - Math.min(...days) < MIN_SPAN_DAYS) return null;

    const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;
    const midDay = mean(days);
    const midKg = mean(points.map(p => p.kg));
    const slope = points.reduce((sum, p) => sum + (p.day - midDay) * (p.kg - midKg), 0)
        / points.reduce((sum, p) => sum + (p.day - midDay) ** 2, 0);
    return slope * 7;
}

/**
 * Objetivos nuevos al sumar o restar calorías. El cambio va a los carbohidratos, porque
 * las calorías de los objetivos siempre salen de los macros. No baja del mínimo seguro
 * del asistente. null si no hay objetivos o ya no queda margen.
 */
export function coachAdjustment(goals, delta) {
    const protein = Number(goals.protein) || 0;
    const fat = Number(goals.fat) || 0;
    const fixedKcal = protein * 4 + fat * 9;
    const macroKcal = fixedKcal + (Number(goals.carbs) || 0) * 4;
    if (macroKcal <= 0) return null;

    const current = Number(goals.calories) || Math.round(macroKcal);
    const minKcal = goals.calculatorInputs?.sex === 'male' ? 1500 : 1200;
    const target = delta < 0 ? Math.max(current + delta, minKcal) : current + delta;
    const carbs = Math.max(0, Math.round((target - fixedKcal) / 4 * 10) / 10);
    const calories = Math.round(fixedKcal + carbs * 4);
    const change = calories - current;
    return change !== 0 && Math.sign(change) === Math.sign(delta) ? { calories, carbs, change } : null;
}

/** Fecha (ms) en que el coach puede proponer otro ajuste, o null si ya puede. */
export function coachWaitUntil(goals, now = Date.now()) {
    const until = (Number(goals.lastCoachDate) || 0) + COACH_WAIT_DAYS * DAY_MS;
    return until > now ? until : null;
}
