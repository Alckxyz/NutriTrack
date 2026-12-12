import { state } from './state.js';
import { t } from './i18n.js';
import * as Logic from './exercise-logic.js';
import Sortable from 'sortablejs';
import { updatePlanSelector, updateRoutineSelector } from './exercise-ui-utils.js';
import { getExerciseItemHTML } from './exercise-ui-components.js';
import { escapeHtml } from './utils.js';
import * as Utils from './utils.js';

// Modo «Cambiar orden de las rutinas»: solo así se pueden mover (antes con ☰, y se movían por error)
let routinesReorderMode = false;
let routinesPendingOrder = null; // orden mientras se arrastra (por si la lista se redibuja)
let routinesOriginalOrder = [];

function setupRoutinesReorder(routinesOfPlan) {
    const btn = document.getElementById('reorder-routines-btn');
    const bar = document.getElementById('routines-reorder-bar');
    const saveBtn = document.getElementById('routines-reorder-save-btn');
    const cancelBtn = document.getElementById('routines-reorder-cancel-btn');
    if (!btn || !bar) return;

    btn.classList.toggle('hidden', routinesReorderMode || routinesOfPlan.length < 2);
    bar.classList.toggle('hidden', !routinesReorderMode);

    btn.onclick = () => {
        routinesReorderMode = true;
        routinesOriginalOrder = routinesOfPlan.map(r => r.id);
        routinesPendingOrder = [...routinesOriginalOrder];
        renderRoutines();
    };
    cancelBtn.onclick = () => {
        routinesReorderMode = false;
        routinesPendingOrder = null;
        renderRoutines();
    };
    saveBtn.onclick = async () => {
        const orderedIds = routinesPendingOrder || [];
        const changed = orderedIds.join() !== routinesOriginalOrder.join();
        routinesReorderMode = false;
        routinesPendingOrder = null;
        if (changed) {
            // Se aplica ya en pantalla y luego se guarda
            const pos = new Map(orderedIds.map((id, i) => [id, i]));
            const others = state.routines.filter(r => !pos.has(r.id));
            const moved = state.routines.filter(r => pos.has(r.id)).sort((a, b) => pos.get(a.id) - pos.get(b.id));
            state.routines.splice(0, state.routines.length, ...others, ...moved);
            renderRoutines();
            await Logic.reorderRoutines(orderedIds);
            Utils.showToast('✅ Orden guardado');
        } else {
            renderRoutines();
        }
    };
}

export function renderRoutines() {
    const list = document.getElementById('routines-list');
    const expandedRoutines = state.expandedRoutines;
    const routineSelect = document.getElementById('routine-select');
    const planSelect = document.getElementById('exercise-plan-select');
    const managePlansBtn = document.getElementById('manage-exercise-plans-btn');
    if (!list) return;

    updatePlanSelector(planSelect, managePlansBtn, renderRoutines);

    let routinesOfPlan = state.routines.filter(r => 
        r.planId === state.currentExercisePlanId || (!r.planId && state.currentExercisePlanId === 'ep1')
    );
    if (routinesReorderMode && routinesPendingOrder) {
        const pos = new Map(routinesPendingOrder.map((id, i) => [id, i]));
        routinesOfPlan = [...routinesOfPlan].sort((a, b) => (pos.get(a.id) ?? 999) - (pos.get(b.id) ?? 999));
    }
    setupRoutinesReorder(routinesOfPlan);
    list.classList.toggle('reordering', routinesReorderMode);

    updateRoutineSelector(routineSelect, routinesOfPlan, renderRoutines);

    list.innerHTML = '';
    if (routinesOfPlan.length === 0) {
        list.innerHTML = `<div style="text-align:center; padding:40px; color:var(--text-light); border:1px dashed var(--border); border-radius:12px;">${'Añade rutinas a este plan para empezar'}</div>`;
    }

    routinesOfPlan.forEach(routine => {
        const isSelected = state.selectedRoutineId === routine.id;
        const isLastFinished = state.lastFinishedRoutineId === routine.id;
        const isCollapsed = !expandedRoutines.has(routine.id);
        
        const card = document.createElement('div');
        card.className = `routine-card ${isSelected ? 'selected' : ''} ${isCollapsed ? 'collapsed' : ''}`;
        card.style.marginBottom = '2rem';
        card.dataset.id = routine.id;
        card.innerHTML = `
        <div class="routine-header">
            <div class="routine-selector-container">
                <span class="routine-toggle-icon">▼</span>
                <div class="routine-select-wrap" title="${isSelected ? 'Próxima rutina' : 'Elegir como próxima rutina'}">
                    <div class="routine-select-box ${isSelected ? 'active' : ''} ${isLastFinished ? 'finished' : ''}"></div>
                    ${isSelected ? '<span class="next-routine-badge">Próxima</span>' : ''}
                </div>
            </div>
            <div class="routine-title-group" style="flex: 1;">
                <h3 class="routine-name-editable" style="cursor: pointer;" data-placeholder="${t('untitled_routine')}">${escapeHtml(routine.name || t('untitled_routine'))}</h3>
            </div>
            <div class="meal-header-actions">
                <button class="add-mini-btn start-workout-trigger" style="background:var(--primary); color:#fff; border:none; padding:4px 10px;">${t('start_workout')}</button>
                <button class="edit-btn-mini review-workout-trigger hidden" title="Revisar o descartar la sesión">📋</button>
                <button class="edit-btn-mini edit-routine-trigger" title="${t('edit_btn')}">✏️</button>
                <button class="edit-btn-mini reset-routine-series" title="${t('reset_series')}">🔄</button>

            </div>
        </div>
        <div class="exercise-items">${(routine.exercises || []).map(ex => getExerciseItemHTML(ex, routine, state)).join('')}</div>
        <div class="meal-footer" style="display: flex; gap: 8px;">
            <button class="add-btn add-ex-trigger" style="flex: 1;">${t('add_exercise')}</button>
            <button class="add-btn add-extra-trigger" style="flex: 1;" title="Añadir uno de tus ejercicios agregados">⭐ Agregado</button>
        </div>`;

        attachRoutineEvents(card, routine);
        list.appendChild(card);


    });

    // Destruye el Sortable anterior: si no, se acumula uno por cada render
    const existingSortable = Sortable.get(list);
    if (existingSortable) existingSortable.destroy();
    // Solo se puede arrastrar en el modo «Cambiar orden de las rutinas»; se toca la
    // rutina en cualquier parte (en el móvil, mantener pulsado un instante)
    if (routinesReorderMode) {
        new Sortable(list, {
            animation: 150,
            delay: 150,
            delayOnTouchOnly: true,
            touchStartThreshold: 5,
            ghostClass: 'reorder-ghost',
            chosenClass: 'reorder-chosen',
            onEnd: () => {
                routinesPendingOrder = Array.from(list.children).map(item => item.dataset.id).filter(Boolean);
            }
        });
    }
}

function attachRoutineEvents(card, routine) {
    const expandedRoutines = state.expandedRoutines;
    card.querySelector('.edit-routine-trigger').onclick = (e) => {
        e.stopPropagation();
        import('./exercise-logic-routine.js').then(m => {
            m.openRoutineEditor(routine.id, () => renderRoutines());
        });
    };


    
    // Toggle Collapse / Expand
    const header = card.querySelector('.routine-header');
    header.onclick = (e) => {
        // Prevent toggling if user clicks an action button, drag handle, or editable name
        // We also allow the select circle to handle its own selection logic
        if (routinesReorderMode) return; // mientras se ordena, las rutinas no se abren ni se cierran
        if (e.target.closest('button, .drag-handle, .routine-name-editable, .routine-select-wrap')) return;
        
        e.stopPropagation();
        if (expandedRoutines.has(routine.id)) {
            expandedRoutines.delete(routine.id);
            card.classList.add('collapsed');
        } else {
            expandedRoutines.add(routine.id);
            card.classList.remove('collapsed');
        }
    };

    // Selection logic only when clicking the selector circle
    // El círculo y su etiqueta "Próxima" funcionan como un solo botón
    const selectBox = card.querySelector('.routine-select-wrap');
    selectBox.onclick = (e) => {
        e.stopPropagation();
        if (state.selectedRoutineId === routine.id) {
            Utils.showToast('Esta ya es tu próxima rutina');
            return;
        }
        // Ya no se marca suelto: se pregunta antes de cambiar la próxima rutina
        const name = routine.name || t('untitled_routine');
        Utils.confirmAction(
            `¿Quieres que «${name}» sea la próxima rutina que harás?`,
            'Próxima rutina',
            { okText: 'Sí, elegir', cancelText: 'No' }
        ).then(ok => {
            if (ok) Logic.selectRoutine(routine.id, renderRoutines);
        });
    };

    card.querySelector('.add-ex-trigger').onclick = () => Logic.addExercise(routine.id);
    // Ejercicios agregados: se eligen de tu lista y se añaden al final de esta rutina
    card.querySelector('.add-extra-trigger').onclick = () =>
        import('./extra-exercises.js').then(m => m.openExtraPicker(routine.id, () => renderRoutines()));
    const workoutBtn = card.querySelector('.start-workout-trigger');
    
    if (state.activeWorkout && state.activeWorkout.routineId === routine.id) {
        if (!state.user || !state.user.uid) {
            workoutBtn.textContent = "Cargando...";
            workoutBtn.disabled = true;
        } else {
            workoutBtn.textContent = t('finish_workout');
            workoutBtn.disabled = false;
        }
        workoutBtn.style.background = 'var(--secondary)';
        workoutBtn.style.color = 'var(--on-secondary)';
        card.querySelector('.review-workout-trigger').classList.remove('hidden');
        highlightActiveSet(card);
    } else {
        workoutBtn.textContent = t('start_workout');
        workoutBtn.style.background = 'var(--primary)';
        workoutBtn.style.color = '#fff';
    }

    workoutBtn.onclick = () => {
        import('./workout-logic.js').then(m => {
            // "Terminar Entreno" guarda directamente, sin ventana de confirmación
            if (state.activeWorkout && state.activeWorkout.routineId === routine.id) m.finishWorkout(() => renderRoutines());
            else m.startWorkout(routine.id, () => renderRoutines());
        });
    };

    card.querySelector('.review-workout-trigger').onclick = (e) => {
        e.stopPropagation();
        import('./workout-logic.js').then(m => m.openFinishWorkoutModal());
    };

    card.querySelector('.reset-routine-series').onclick = (e) => {
        e.stopPropagation();
        Logic.resetRoutineSeries(routine.id, () => renderRoutines());
    };

    attachExerciseEvents(card, routine);
}

function highlightActiveSet(card) {
    const activeEx = state.activeWorkout.exercises[state.activeWorkout.currentExerciseIndex];
    if (activeEx) {
        const exItem = card.querySelector(`.exercise-item[data-id="${activeEx.exerciseId}"]`);
        if (exItem) {
            const dot = exItem.querySelector(`.series-dot[data-index="${state.activeWorkout.currentSetIndex}"]`);
            if (dot && !dot.classList.contains('done')) {
                dot.style.borderColor = 'var(--secondary)';
                dot.style.boxShadow = '0 0 10px rgba(var(--secondary-rgb), 0.5)';
            }
        }
    }
}

function attachExerciseEvents(card, routine) {
    card.querySelectorAll('.exercise-item').forEach(item => {
        const exId = item.dataset.id;
        const ex = routine.exercises.find(e => e.id === exId);

        const workoutActiveHere = !!(state.activeWorkout && state.activeWorkout.routineId === routine.id);
        item.querySelectorAll('.series-dot').forEach(dot => {
            dot.classList.toggle('locked', !workoutActiveHere);
            dot.title = workoutActiveHere ? '' : 'Inicia el entreno para marcar las series';
            dot.onclick = () => {
                const idx = parseInt(dot.dataset.index);
                const isTime = ex.trackingMode === 'time';
                
                if (state.activeWorkout && state.activeWorkout.routineId === routine.id) {
                    if (dot.classList.contains('done')) {
                        // Serie ya hecha: solo se abre para corregir reps o peso
                        // (sin cronómetro, sin descanso y sin cambiar la serie en curso)
                        import('./workout-logic.js').then(m => m.openSetEditor(routine.id, exId, idx, { editOnly: true }));
                    } else if (isTime) {
                        Promise.all([import('./exercise-timer.js'), import('./workout-logic.js')]).then(([m, wl]) => {
                            // Marca de la serie anterior: suena un aviso distinto al llegar a ese segundo
                            const prev = wl.getPreviousSetTime(exId, idx);
                            const marker = prev > 0 && prev < ex.reps ? prev : 0;
                            m.startTimer({ duration: ex.reps, mode: ex.timeMode || 'single', prep: ex.prepTime ?? 10, stopDelay: ex.stopDelay ?? 3, marker }, 'exercise', (result) => {
                                // El descanso empieza ya; la ventana de datos se abre con el tiempo corriendo
                                // y con el tiempo real aguantado (por si se cortó antes)
                                wl.openSetEditor(routine.id, exId, idx, { startRestNow: true, actualSeconds: result?.actualSeconds });
                            });
                        });
                    } else {
                        // Serie nueva: el descanso empieza ya, mientras se anotan los datos
                        // (como en los ejercicios por tiempo)
                        import('./workout-logic.js').then(m => m.openSetEditor(routine.id, exId, idx,
                            { startRestNow: true, cancelRestOnCancel: true }));
                    }
                } else {
                    // Sin entreno iniciado en esta rutina no se pueden marcar series
                    const otherRoutine = state.activeWorkout
                        ? state.routines.find(r => r.id === state.activeWorkout.routineId)
                        : null;
                    Utils.showToast(otherRoutine
                        ? `Tienes un entreno en curso en "${otherRoutine.name || 'otra rutina'}"`
                        : 'Pulsa "Iniciar Entreno" para marcar las series');
                }
            };
        });



        item.querySelector('.edit-ex').onclick = () => Logic.editExercise(routine.id, exId);

        // Ejercicio agregado: quitarlo de la rutina o mantenerlo para el próximo entreno
        const removeExtraBtn = item.querySelector('.remove-extra');
        if (removeExtraBtn) removeExtraBtn.onclick = (e) => {
            e.stopPropagation();
            import('./extra-exercises.js').then(m => m.detachExtra(routine.id, exId, () => renderRoutines()));
        };
        const keepExtraBtn = item.querySelector('.keep-extra');
        if (keepExtraBtn) keepExtraBtn.onclick = (e) => {
            e.stopPropagation();
            import('./extra-exercises.js').then(m => m.keepExtra(routine.id, exId, () => renderRoutines()));
        };

        item.querySelector('.view-prog').onclick = () => import('./progression-logic.js').then(m => m.showProgression(ex.exerciseGroupId || ex.id));
        
        const suggestionBtn = item.querySelector('.view-suggestion-btn');
        if (suggestionBtn) {
            suggestionBtn.onclick = (e) => {
                e.stopPropagation();
                const modal = document.getElementById('suggestion-modal');
                const targetInfo = document.getElementById('suggestion-target-info');
                const message = document.getElementById('suggestion-modal-message');
                const closeBtn = modal.querySelector('.close-suggestion-btn');

                if (suggestionBtn.dataset.isBodyweight === 'true') {
                    targetInfo.textContent = `${suggestionBtn.dataset.reps} reps`;
                } else {
                    targetInfo.textContent = `${suggestionBtn.dataset.weight}${suggestionBtn.dataset.unit} x ${suggestionBtn.dataset.reps}`;
                }
                message.textContent = suggestionBtn.dataset.message;
                
                modal.style.display = 'block';
                closeBtn.onclick = () => modal.style.display = 'none';
            };
        }

        item.querySelector('.replace-ex').onclick = () => {
            const modal = document.getElementById('replace-exercise-modal');
            const nameIn = document.getElementById('replace-ex-name');
            const keepCheck = document.getElementById('replace-ex-keep-prog');
            const btn = document.getElementById('confirm-replace-btn');
            nameIn.value = ex.name; modal.style.display = 'block';
            btn.onclick = () => Logic.replaceExercise(routine.id, exId, nameIn.value.trim(), keepCheck.checked, () => { modal.style.display = 'none'; renderRoutines(); });
        };
    });
}