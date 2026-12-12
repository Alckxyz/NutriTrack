import { state, persistActiveWorkout } from './state.js';
import { t } from './i18n.js';
import * as FB from './firebase-config.js';
import { escapeHtml } from './utils.js';

/**
 * Renders the review list of exercises and sets within the workout session modal.
 */
export function renderWorkoutSession() {
    const list = document.getElementById('workout-exercises-list');
    const finishBtn = document.getElementById('finish-workout-btn');
    if (!list || !state.activeWorkout) return;

    // Handle button state based on auth
    if (finishBtn) {
        if (!state.user || !state.user.uid) {
            finishBtn.disabled = true;
            finishBtn.textContent = "Cargando sesión...";
            finishBtn.style.opacity = '0.5';
        } else {
            finishBtn.disabled = false;
            finishBtn.textContent = t('finish_workout');
            finishBtn.style.opacity = '1';
        }
    }

    list.innerHTML = '';
    state.activeWorkout.exercises.forEach((ex, exIdx) => {
        const div = document.createElement('div');
        div.className = 'meal-card';
        div.style.marginBottom = '15px';
        
        const unitLabel = ex.weightUnit === 'plates' ? t('unit_plates') : 'kg';
        const weightPerPlate = ex.weightPerPlate || 0;
        div.innerHTML = `
            <div class="meal-header">
                <h3 style="font-size:0.9rem;">${escapeHtml(ex.exerciseName)}</h3>
                <button class="add-mini-btn add-set-btn" style="border-color:var(--primary); color:var(--primary);">${t('add_set')}</button>
            </div>
            <div class="sets-list" style="padding:10px;">
                ${ex.notes ? `<div style="font-size: 0.75rem; background: rgba(var(--secondary-rgb), 0.05); padding: 6px; border-radius: 4px; margin-bottom: 8px; border-left: 2px solid var(--secondary); color: var(--text-light);">📝 ${escapeHtml(ex.notes)}</div>` : ''}
                <div style="display: flex; gap: 6px; margin-bottom: 6px; font-size: 0.65rem; color: var(--text-light); font-weight: bold; text-transform: uppercase; border-bottom: 1px solid rgba(255,255,255,0.05); padding-bottom: 2px;">
                    <div style="min-width: 18px;">#</div>
                    <div style="width: 48px; text-align: center;">${unitLabel}</div>
                    <div style="width: 12px;"></div>
                    <div style="width: 48px; text-align: center;">Reps</div>
                </div>
                ${ex.sets.sort((a,b) => (a.setIndex??999) - (b.setIndex??999)).map((set, setIdx) => `
                    <div style="display:flex; gap:6px; align-items:center; margin-bottom:8px;">
                        <span style="font-size:0.7rem; color:var(--text-light); min-width:18px;">${(set.setIndex !== undefined ? set.setIndex + 1 : 'S')}</span>
                        <div style="display:flex; flex-direction:column; align-items:center;">
                            <div style="display:flex; align-items:center; gap:3px;">
                                <input type="number" class="set-weight" data-ex="${exIdx}" data-set="${setIdx}" value="${set.weightKg}" style="width:48px; padding:4px;">
                                <span style="font-size:0.75rem;">${unitLabel} x</span>
                            </div>
                            ${(ex.weightUnit === 'plates' && weightPerPlate > 0) ? `<small style="font-size:0.55rem; color:var(--primary); font-weight:bold;">(${ (set.weightKg * weightPerPlate).toFixed(1).replace(/\.0$/, '') } kg)</small>` : ''}
                        </div>
                        <input type="number" class="set-reps" data-ex="${exIdx}" data-set="${setIdx}" value="${set.reps}" style="width:48px; padding:4px;">
                        <span style="font-size:0.75rem;">${ex.trackingMode === 'time' ? 'seg' : 'reps'}</span>
                        ${ex.partialRepsEnabled ? `
                            <div style="display:flex; align-items:center; gap:3px; margin-left:4px;">
                                <span style="font-size:0.75rem;">+</span>
                                <input type="number" class="set-partial-reps" data-ex="${exIdx}" data-set="${setIdx}" value="${set.partialReps || 0}" style="width:38px; padding:4px; border-color:var(--secondary);">
                                <small style="font-size:0.6rem; color:var(--secondary);">part.</small>
                            </div>
                        ` : ''}
                        <button class="delete-btn delete-set-btn" data-ex="${exIdx}" data-set="${setIdx}" style="padding:2px 6px; margin-left: auto;">×</button>
                    </div>
                `).join('')}
                ${ex.sets.length === 0 ? `<p style="font-size:0.7rem; color:var(--text-light); text-align:center; padding:10px;">Sin series registradas</p>` : ''}
            </div>
        `;

        div.querySelector('.add-set-btn').onclick = () => {
            const lastSet = ex.sets[ex.sets.length - 1] || { weightKg: 0, reps: 10 };
            ex.sets.push({ 
                weightKg: lastSet.weightKg, 
                reps: lastSet.reps,
                createdAt: FB.Timestamp.now(),
                setIndex: ex.sets.length
            });
            persistActiveWorkout();
            renderWorkoutSession();
        };

        div.querySelectorAll('.delete-set-btn').forEach(btn => {
            btn.onclick = () => {
                const sIdx = parseInt(btn.dataset.set);
                ex.sets.splice(sIdx, 1);
                persistActiveWorkout();
                renderWorkoutSession();
            };
        });

        div.querySelectorAll('.set-weight').forEach(input => {
            input.onchange = () => { ex.sets[parseInt(input.dataset.set)].weightKg = parseFloat(input.value) || 0; persistActiveWorkout(); };
        });
        div.querySelectorAll('.set-reps').forEach(input => {
            input.onchange = () => { ex.sets[parseInt(input.dataset.set)].reps = parseInt(input.value) || 0; persistActiveWorkout(); };
        });
        div.querySelectorAll('.set-partial-reps').forEach(input => {
            input.onchange = () => { ex.sets[parseInt(input.dataset.set)].partialReps = parseInt(input.value) || 0; persistActiveWorkout(); };
        });

        list.appendChild(div);
    });
}

/**
 * Opens the finish workout review modal.
 */
export function openFinishWorkoutModal() {
    if (!state.activeWorkout) return;
    renderWorkoutSession();
    document.getElementById('workout-session-modal').style.display = 'block';
}

/**
 * Prepares and displays the set editor popup.
 */
export function setupSetEditorUI(routineId, exerciseId, setIndex, exIndex, onSetInfoAssigned, options = {}) {
    const editOnly = !!options.editOnly;
    if (!state.activeWorkout || !state.activeWorkout.exercises || exIndex === -1) return;
    
    const routine = state.routines.find(r => r.id === routineId);
    if (!routine || !routine.exercises) return;
    const exercise = routine.exercises.find(e => e.id === exerciseId);
    if (!exercise) return;

    const popup = document.getElementById('set-log-popup');
    const title = document.getElementById('set-log-title');
    const exName = document.getElementById('set-log-ex-name');
    const weightIn = document.getElementById('set-log-weight');
    const weightLabel = document.getElementById('set-log-weight-label');
    const repsIn = document.getElementById('set-log-reps');
    const notesIn = document.getElementById('set-log-notes');
    const notesCont = document.getElementById('set-log-notes-container');
    const saveBtn = document.getElementById('set-log-save-btn');

    if (!popup || !title || !saveBtn) return;

    onSetInfoAssigned({ routineId, exerciseId, setIndex, exIndex });

    title.textContent = (editOnly ? '✏️ Corregir ' : '') + t('set_x_of_y')
        .replace('{x}', setIndex + 1)
        .replace('{y}', exercise.sets);
    
    if (exName) exName.textContent = exercise.name;
    
    const currentExSession = state.activeWorkout.exercises[exIndex];
    if (!currentExSession) return;

    // Al corregir una serie se muestran sus propios datos; si no, los de la última anotada
    const editedSet = editOnly ? currentExSession.sets.find(s => s.setIndex === setIndex) : null;
    const lastLoggedSet = editedSet || currentExSession.sets[currentExSession.sets.length - 1];
    
    const unitLabel = exercise.weightUnit === 'plates' ? t('unit_plates') : 'kg';
    // En ejercicios de peso corporal el campo es lastre extra, así que no se añade etiqueta
    const weightTag = exercise.loadMode === 'bodyweight' ? '' : `, ${t(exercise.loadMode === 'external_single' ? 'weight_tag_single' : 'weight_tag_total')}`;
    if (weightLabel) weightLabel.textContent = `${t('weight')} (${unitLabel}${weightTag})`;
    
    const updateTotalWeightDisplay = () => {
        const plates = parseFloat(weightIn.value) || 0;
        const perPlate = exercise.weightPerPlate || 0;
        const total = (plates * perPlate).toFixed(1).replace(/\.0$/, '');
        const displayEl = document.getElementById('set-log-total-weight-display');
        if (displayEl) {
            if (exercise.weightUnit === 'plates' && perPlate > 0) {
                displayEl.textContent = `Total: ${total} kg`;
                displayEl.classList.remove('hidden');
            } else {
                displayEl.classList.add('hidden');
            }
        }
    };

    if (weightIn) {
        weightIn.value = lastLoggedSet ? lastLoggedSet.weightKg : exercise.weight;
        weightIn.oninput = updateTotalWeightDisplay;
        updateTotalWeightDisplay();
    }
    const partialRepsIn = document.getElementById('set-log-partial-reps');
    const partialRepsCont = document.getElementById('set-log-partial-reps-container');

    if (repsIn) {
        repsIn.value = lastLoggedSet ? lastLoggedSet.reps : exercise.reps;
        const repsLabel = document.querySelector('label[for="set-log-reps"]') || repsIn.closest('.form-group').querySelector('label');
        if (repsLabel) {
            repsLabel.textContent = exercise.trackingMode === 'time' ? 'Segundos' : 'Repeticiones';
        }
    }

    if (partialRepsCont) {
        if (exercise.partialRepsEnabled) {
            partialRepsCont.classList.remove('hidden');
            if (partialRepsIn) partialRepsIn.value = lastLoggedSet ? (lastLoggedSet.partialReps || 0) : 0;
        } else {
            partialRepsCont.classList.add('hidden');
        }
    }

    const isLastSetOfEx = setIndex === exercise.sets - 1;
    if (notesIn) {
        notesIn.value = currentExSession.notes || '';
        if (isLastSetOfEx && notesCont) {
            notesCont.classList.remove('hidden');
        } else if (notesCont) {
            notesCont.classList.add('hidden');
        }
    }

    const isLastEx = exIndex === state.activeWorkout.exercises.length - 1;
    const isLastSet = isLastSetOfEx;
    
    if (editOnly) {
        saveBtn.textContent = '💾 Guardar cambios';
        saveBtn.style.background = 'var(--primary)';
        saveBtn.style.color = '';
    } else if (isLastEx && isLastSet) {
        saveBtn.textContent = t('finish_workout_now');
        saveBtn.style.background = 'var(--secondary)';
        saveBtn.style.color = 'var(--on-secondary)';
    } else {
        saveBtn.textContent = t('save_and_continue');
        saveBtn.style.background = 'var(--primary)';
        saveBtn.style.color = '';
    }

    popup.style.display = 'block';
    setTimeout(() => { repsIn.focus(); repsIn.select(); }, 10);
}