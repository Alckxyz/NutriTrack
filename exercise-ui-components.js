import { state } from './state.js';
import { t } from './i18n.js';
import { escapeHtml } from './utils.js';
import { comparableLogs, setScore, sessionScore } from './progression-utils.js';

function calculateExerciseSuggestion(ex, state) {
    // Tras un reemplazo solo se compara con sesiones del ejercicio nuevo
    const logs = comparableLogs(state.workoutLogs, ex);
    if (logs.length === 0) return null;

    const lastEx = logs[0].ex;
    if (!lastEx || !lastEx.sets || lastEx.sets.length === 0) return null;

    // Logic for "Effective Weight": The weight used in the majority of sets
    const weightCounts = {};
    lastEx.sets.forEach(s => {
        weightCounts[s.weightKg] = (weightCounts[s.weightKg] || 0) + 1;
    });
    
    let dominantWeight = parseFloat(Object.keys(weightCounts)[0]);
    let maxCount = 0;
    for (const [w, count] of Object.entries(weightCounts)) {
        const weight = parseFloat(w);
        if (count > maxCount || (count === maxCount && weight > dominantWeight)) {
            dominantWeight = weight;
            maxCount = count;
        }
    }

    const baseReps = ex.reps || 10;
    const minReps = ex.minReps || baseReps;
    const maxReps = ex.maxReps || baseReps;
    
    // Suggestion logic: 
    // If majority reached current target or more -> suggest more reps or more weight
    const allReachedTarget = lastEx.sets.every(s => s.reps >= baseReps);
    const allReachedMax = lastEx.sets.every(s => s.reps >= maxReps);
    const majorityBelowMin = lastEx.sets.filter(s => s.reps < minReps).length > (lastEx.sets.length / 2);
    const majorityBelowTarget = lastEx.sets.filter(s => s.reps < baseReps).length > (lastEx.sets.length / 2);

    let suggestion = {
        weight: dominantWeight,
        reps: baseReps,
        type: 'maintain',
        message: ''
    };

    if (allReachedMax) {
        // reached max reps in all sets: increase weight
        suggestion.weight += 2.5;
        // reset reps to min or current target
        suggestion.reps = minReps;
        suggestion.type = 'increase';
        suggestion.message = t('suggest_increase');
    } else if (majorityBelowMin) {
        // failing to hit even min reps: decrease weight
        suggestion.weight = Math.max(0, dominantWeight - 2.5);
        suggestion.reps = minReps;
        suggestion.type = 'decrease';
        suggestion.message = t('suggest_decrease');
    } else if (allReachedTarget && baseReps < maxReps) {
        // reached current target but not max yet: push reps
        suggestion.type = 'push';
        suggestion.reps = baseReps + 1;
        suggestion.message = t('suggest_push_reps');
    } else if (majorityBelowTarget) {
        // keep current weight but try to hit target reps next time
        suggestion.type = 'maintain';
        suggestion.message = t('suggest_push_reps');
    } else {
        suggestion.type = 'maintain';
        suggestion.message = t('suggest_push_reps');
    }

    return suggestion;
}

export function getExerciseItemHTML(ex, routine, state) {
    const isCompleted = ex.doneSeries && ex.doneSeries.length >= ex.sets;
    const groupLogs = comparableLogs(state.workoutLogs, ex); // más reciente primero
    let trendHtml = '';
    let lastTopSetHtml = '';
    if (groupLogs.length > 0) {
        const lastEx = groupLogs[0].ex;
        if (lastEx && lastEx.sets && lastEx.sets.length > 0) {
            const topSet = lastEx.sets.reduce((prev, curr) => setScore(lastEx, curr) > setScore(lastEx, prev) ? curr : prev);
            const weightText = (Number(topSet.weightKg) || 0) > 0 ? `${topSet.weightKg}kg x ` : '';
            lastTopSetHtml = `<div style="font-size:0.65rem; color:var(--primary); margin-top:2px;">${t('last_top_set')}: ${weightText}${topSet.reps}</div>`;
        }
        if (groupLogs.length >= 3) {
            // Antes usaba peso × reps y los ejercicios sin peso salían siempre "estancados"
            const [vol1, vol2, vol3] = groupLogs.slice(0, 3).map(item => sessionScore(item.ex, 'volume'));
            if (vol1 > vol2) trendHtml = `<span title="${t('trend_desc_improving')}">${t('trend_improving')}</span>`;
            else if (vol1 <= vol2 && vol1 <= vol3) trendHtml = `<span title="${t('trend_desc_stalled')}" style="color:#ff8a80">${t('trend_stalled')}</span>`;
        }
    }
    const isTime = ex.trackingMode === 'time';
    const isUnilateral = isTime && ex.timeMode === 'unilateral';
    const suggestion = calculateExerciseSuggestion(ex, state);
    const isPlates = ex.weightUnit === 'plates';
    const unitLabel = isPlates 
        ? (ex.weight === 1 ? t('unit_plate') : t('unit_plates')) 
        : 'kg';
    
    const totalWeightPlates = (isPlates && ex.weightPerPlate) ? (ex.weight * ex.weightPerPlate) : null;
    const weightPerPlateInfo = (isPlates && ex.weightPerPlate) 
        ? `<small style="opacity:0.7; font-size: 0.65rem;"> (${ex.weightPerPlate} kg/placa${totalWeightPlates !== null ? ` - Total: ${totalWeightPlates} kg` : ''})</small>` 
        : '';

    const isBodyweight = ex.loadMode === 'bodyweight';
    // Etiqueta junto a los kg: total, por mano o peso corporal
    const loadModeKey = { external_single: 'weight_tag_single', bodyweight: 'weight_tag_bodyweight' }[ex.loadMode] || 'weight_tag_total';
    const weightTagHtml = `<small class="weight-type-tag">${t(loadModeKey)}</small>`;
    const suggestionBtn = suggestion ? `
        <button class="view-suggestion-btn" 
                style="background: rgba(var(--secondary-rgb), 0.1); border: 1px solid var(--secondary); border-radius: 50%; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; font-size: 0.8rem; padding: 0;" 
                title="${t('view_suggestion')}"
                data-weight="${suggestion.weight}" 
                data-unit="${unitLabel}"
                data-reps="${suggestion.reps}" 
                data-is-bodyweight="${isBodyweight}"
                data-message="${escapeHtml(suggestion.message)}">
            ✨
        </button>
    ` : '';

    // Ejercicio agregado (no es de la rutina): etiqueta y botones para quitarlo o repetirlo
    const isExtraLast = ex.isExtra && ex.extraState === 'last';
    const extraTagHtml = ex.isExtra
        ? `<span class="extra-tag" title="Ejercicio agregado: no es parte de la rutina">⭐ Agregado</span>` : '';
    const extraNoteHtml = isExtraLast
        ? `<div class="extra-last-note">Hecho la última vez · se quita al iniciar el entreno</div>` : '';
    const extraBtns = !ex.isExtra ? '' : `
        ${isExtraLast ? `<button class="add-mini-btn keep-extra" style="padding:4px 8px; font-size:0.7rem;" title="Hacerlo también en el próximo entreno">↺ Repetir</button>` : ''}
        <button class="delete-btn remove-extra" style="padding:4px 8px; font-size:0.7rem;" title="Quitar de la rutina">✕</button>`;

    return `
    <div class="exercise-item ${isCompleted ? 'completed' : ''} ${isTime ? 'time-based' : ''} ${isExtraLast ? 'extra-last' : ''}" data-id="${ex.id}">
        <div class="exercise-content-row">
            <div class="exercise-info">
                <div style="display:flex; justify-content:space-between; align-items:start;">
                    <h4 style="display:inline-block; margin:0;">${escapeHtml(ex.name)} ${extraTagHtml}</h4>
                    <div style="font-size:0.6rem; color:var(--text-light);">${trendHtml}</div>
                </div>
                <div class="exercise-config">
                    <span><strong>${ex.sets}</strong> ${t('sets')}</span>
                    <span><strong>${ex.reps}</strong> ${isTime ? 'seg' : t('reps')}</span>
                    ${!isBodyweight ? `<span><strong>${ex.weight}</strong> ${unitLabel} ${weightTagHtml}${weightPerPlateInfo}</span>` : `<span>${weightTagHtml}</span>`}
                </div>
                ${extraNoteHtml}
                ${isUnilateral ? `<div style="font-size:0.65rem; color:var(--secondary); margin-top:2px;">🔄 ${t('time_mode_unilateral')}</div>` : ''}
                ${lastTopSetHtml}
                <div class="exercise-config" style="margin-top:4px; font-size:0.7rem; opacity:0.8;">
                    <span>⏲️ <strong>${(ex.restBetweenSets / 60).toFixed(1).replace(/\.0$/, '')}</strong>min (set)</span>
                    <span>⏲️ <strong>${(ex.restBetweenExercises / 60).toFixed(1).replace(/\.0$/, '')}</strong>min (ex)</span>
                </div>
                ${ex.isVariantChange ? `<div style="font-size:0.6rem; color:var(--secondary); font-weight:bold; margin-top:4px;">✨ ${t('variant_change_msg')}</div>` : ''}
            </div>
            <div class="series-dots-container">
                ${Array.from({length: ex.sets}).map((_, i) => `<div class="series-dot ${ex.doneSeries?.includes(i) ? 'done' : ''}" data-index="${i}">${isTime ? '⏱️' : i+1}</div>`).join('')}
            </div>
            <div class="exercise-actions-group">
                ${extraBtns}
                ${suggestionBtn}
                <button class="edit-btn-mini edit-ex" style="padding:4px 8px; font-size:0.7rem;" title="${t('edit_btn')}">✏️</button>

                <button class="add-mini-btn replace-ex" style="padding:4px 8px; font-size:0.7rem; border-color:var(--secondary); color:var(--secondary);" title="${t('replace_exercise')}">⇄</button>
                <button class="add-mini-btn view-prog" style="padding:4px 8px; font-size:0.7rem; border-color:var(--primary); color:var(--primary);" title="${t('view_progress')}">📈</button>
            </div>
        </div>
    </div>`;
}