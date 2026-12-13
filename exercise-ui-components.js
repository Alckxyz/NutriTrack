import { state } from './state.js';
import { t } from './i18n.js';
import { escapeHtml } from './utils.js';
import { comparableLogs, setScore, sessionScore } from './progression-utils.js';
import { calculateExerciseSuggestion, formatNumber } from './exercise-suggestion.js';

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
    // Sugerencia directa para hoy (sin ventana ni felicitaciones); la razón sale al mantener el dedo/cursor
    let suggestionChip = '';
    let suggestionChipMobile = '';
    if (suggestion) {
        let text;
        if (suggestion.weight === null) text = isTime ? `${suggestion.reps} s` : `${suggestion.reps} reps`;
        else {
            const w = isPlates ? `${formatNumber(suggestion.weight)} ${suggestion.weight === 1 ? 'placa' : 'placas'}` : `${formatNumber(suggestion.weight)} kg`;
            text = `${w} × ${suggestion.reps}${isTime ? ' s' : ''}`;
        }
        // Dos copias: en el ordenador va en su columna; en el celular, en la línea del descanso
        const chip = (where) => `<span class="suggestion-chip ${where}" title="${escapeHtml(suggestion.reason)}">💡 ${escapeHtml(text)}</span>`;
        suggestionChip = chip('chip-desktop');
        suggestionChipMobile = chip('chip-mobile');
    }

    // Ejercicio agregado (no es de la rutina): etiqueta y botones para quitarlo o repetirlo
    const isExtraLast = ex.isExtra && ex.extraState === 'last';
    const extraTagHtml = ex.isExtra
        ? `<span class="extra-tag" title="Ejercicio agregado: no es parte de la rutina">⭐ Agregado</span>` : '';

    const extraBtns = !ex.isExtra ? '' : `
        ${isExtraLast ? `<button class="add-mini-btn keep-extra" style="padding:4px 8px; font-size:0.7rem;" title="Mantenerlo en esta rutina para el próximo entreno (si no, se quita al iniciar)">↺</button>` : ''}
        <button class="delete-btn remove-extra" style="padding:4px 8px; font-size:0.7rem;" title="Quitar de la rutina">✕</button>`;

    return `
    <div class="exercise-item ${isCompleted ? 'completed' : ''} ${isTime ? 'time-based' : ''} ${isExtraLast ? 'extra-last' : ''} ${ex.isExtra ? 'has-extra-actions' : ''}" data-id="${ex.id}">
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
                ${isUnilateral ? `<div style="font-size:0.65rem; color:var(--secondary); margin-top:2px;">🔄 ${t('time_mode_unilateral')}</div>` : ''}
                ${lastTopSetHtml}
                <div class="exercise-config" style="margin-top:4px; font-size:0.7rem; align-items:center;">
                    <span style="opacity:0.8;">⏲️ <strong>${(ex.restBetweenSets / 60).toFixed(1).replace(/\.0$/, '')}</strong>min (set)</span>
                    <span style="opacity:0.8;">⏲️ <strong>${(ex.restBetweenExercises / 60).toFixed(1).replace(/\.0$/, '')}</strong>min (ex)</span>
                    ${suggestionChipMobile}
                </div>
                ${ex.isVariantChange ? `<div style="font-size:0.6rem; color:var(--secondary); font-weight:bold; margin-top:4px;">✨ ${t('variant_change_msg')}</div>` : ''}
            </div>
            ${suggestionChip}
            <div class="series-dots-container">
                ${Array.from({length: ex.sets}).map((_, i) => `<div class="series-dot ${ex.doneSeries?.includes(i) ? 'done' : ''}" data-index="${i}">${isTime ? '⏱️' : i+1}</div>`).join('')}
            </div>
            <div class="exercise-actions-group">
                ${extraBtns}
                <button class="edit-btn-mini edit-ex" style="padding:4px 8px; font-size:0.7rem;" title="${t('edit_btn')}">✏️</button>

                <button class="add-mini-btn replace-ex" style="padding:4px 8px; font-size:0.7rem; border-color:var(--secondary); color:var(--secondary);" title="${t('replace_exercise')}">⇄</button>
                <button class="add-mini-btn view-prog" style="padding:4px 8px; font-size:0.7rem; border-color:var(--primary); color:var(--primary);" title="${t('view_progress')}">📈</button>
            </div>
        </div>
    </div>`;
}