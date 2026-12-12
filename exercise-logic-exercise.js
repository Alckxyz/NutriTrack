import * as FB from './firebase-config.js';
import { state } from './state.js';
import { t } from './i18n.js';
import * as Utils from './utils.js';
import { dom } from './dom-elements.js';

function updateExerciseNamesDatalist() {
    const datalist = document.getElementById('exercise-names-list');
    if (!datalist) return;
    const names = new Set();
    state.routines.forEach(r => {
        (r.exercises || []).forEach(ex => {
            if (ex.name) names.add(ex.name);
        });
    });
    datalist.innerHTML = '';
    Array.from(names).sort().forEach(name => {
        const opt = document.createElement('option');
        opt.value = name;
        datalist.appendChild(opt);
    });
}

// Al tocar el campo "Descuento (seg)" aparece un momento, encima del título, una explicación breve
let stopDelayHintTimer = null;
document.addEventListener('focusin', (e) => {
    if (e.target?.id !== 'ex-stop-delay') return;
    const hint = document.getElementById('ex-stop-delay-hint');
    if (!hint) return;
    hint.style.opacity = '1';
    clearTimeout(stopDelayHintTimer);
    stopDelayHintTimer = setTimeout(() => { hint.style.opacity = '0'; }, 2500);
});

/** Muestra u oculta los campos que solo aplican a ejercicios por tiempo. */
function setTimeFieldsVisible(visible) {
    document.querySelectorAll('#time-mode-group, #prep-time-group').forEach(el => el.classList.toggle('hidden', !visible));
}

/** Segundos de preparación antes del cronómetro del ejercicio (0 = empieza directo). */
function readPrepTime() {
    const val = parseInt(document.getElementById('ex-prep-time')?.value);
    return isNaN(val) ? 10 : Math.max(0, Math.min(120, val));
}

/** Segundos que se restan si se para el cronómetro antes de tiempo (0-30, por defecto 3). */
function readStopDelay() {
    const val = parseInt(document.getElementById('ex-stop-delay')?.value);
    return isNaN(val) ? 3 : Math.max(0, Math.min(30, val));
}

/** Busca un ejercicio ya creado con ese nombre (sin importar mayúsculas). */
function findExistingByName(name) {
    const key = String(name || '').trim().toLowerCase();
    if (!key) return null;
    for (const r of state.routines) {
        const found = (r.exercises || []).find(ex => (ex.name || '').trim().toLowerCase() === key);
        if (found) return found;
    }
    return null;
}

/** Pone en el formulario la configuración de un ejercicio (series, reps, peso, descansos...). */
function fillFormWithExercise(ex) {
    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
    const fire = (id) => { const el = document.getElementById(id); if (el) el.dispatchEvent(new Event('change')); };

    dom.exSets.value = ex.sets ?? 3;
    dom.exReps.value = ex.reps ?? 10;
    setVal('ex-min-reps', ex.minReps ?? '');
    setVal('ex-max-reps', ex.maxReps ?? '');
    const partial = document.getElementById('ex-partial-reps-enabled');
    if (partial) partial.checked = !!ex.partialRepsEnabled;
    dom.exWeight.value = ex.weight ?? 0;
    setVal('ex-weight-unit', ex.weightUnit || 'kg');
    setVal('ex-weight-per-plate', ex.weightPerPlate ?? '');
    setVal('ex-load-mode', ex.loadMode || 'external_total');
    setVal('ex-tracking-mode', ex.trackingMode || 'reps');
    setVal('ex-time-mode', ex.timeMode || 'single');
    setVal('ex-prep-time', ex.prepTime ?? 10);
    setVal('ex-stop-delay', ex.stopDelay ?? 3);
    if (ex.restBetweenSets != null) dom.exRestSets.value = (ex.restBetweenSets / 60).toFixed(1).replace(/\.0$/, '');
    if (ex.restBetweenExercises != null) dom.exRestExercises.value = (ex.restBetweenExercises / 60).toFixed(1).replace(/\.0$/, '');

    // Actualiza lo que se muestra u oculta según el modo (peso corporal, tiempo, placas)
    fire('ex-load-mode');
    fire('ex-tracking-mode');
}

/** Aviso bajo el nombre cuando se cargó la configuración de un ejercicio existente. */
function setExistingHint(visible) {
    let hint = document.getElementById('ex-existing-hint');
    if (!hint) {
        hint = document.createElement('small');
        hint.id = 'ex-existing-hint';
        hint.style.cssText = 'display: block; margin-top: 4px; color: var(--primary); font-size: 0.75rem;';
        dom.exName.insertAdjacentElement('afterend', hint);
    }
    hint.textContent = visible ? 'ℹ️ ' + t('existing_exercise_loaded') : '';
    hint.style.display = visible ? 'block' : 'none';
}

export function addExercise(routineId) {
    if (!state.user) return alert("Inicia sesión para añadir ejercicios");
    const modal = dom.exerciseModal;
    if (!modal) return;
    dom.exerciseForm.reset();
    updateExerciseNamesDatalist();
    
    const trackingModeSelect = document.getElementById('ex-tracking-mode');
    const loadModeSelect = document.getElementById('ex-load-mode');
    const timeModeGroup = document.getElementById('time-mode-group');
    const repsLabel = document.getElementById('ex-reps-label');
    const weightGroup = dom.exWeight.closest('.form-group');

    if (trackingModeSelect && repsLabel) {
        trackingModeSelect.onchange = () => {
            const isTime = trackingModeSelect.value === 'time';
            repsLabel.textContent = isTime ? t('duration_label') : t('reps');
            repsLabel.setAttribute('data-t', isTime ? 'duration_label' : 'reps');
            setTimeFieldsVisible(isTime);
        };
        trackingModeSelect.value = 'reps';
        setTimeFieldsVisible(false);
        repsLabel.textContent = t('reps');
    }

    if (loadModeSelect && weightGroup) {
        const weightUnitSelect = document.getElementById('ex-weight-unit');
        const weightPerPlateGroup = document.getElementById('ex-weight-per-plate-group');
        
        const updateVisibility = () => {
            const isBodyweight = loadModeSelect.value === 'bodyweight';
            weightGroup.classList.toggle('hidden', isBodyweight);
            if (weightUnitSelect && weightPerPlateGroup) {
                weightPerPlateGroup.classList.toggle('hidden', isBodyweight || weightUnitSelect.value !== 'plates');
            }
        };

        loadModeSelect.onchange = updateVisibility;
        if (weightUnitSelect) weightUnitSelect.onchange = updateVisibility;
        
        loadModeSelect.value = 'external_total';
        updateVisibility();
    }

    // Al elegir (o escribir) un ejercicio que ya existe, se muestra su configuración
    // antes de confirmar, para que lo que se ve sea lo que se guarda.
    let loadedFromExisting = false;
    setExistingHint(false);
    const onNameChange = () => {
        const existing = findExistingByName(dom.exName.value);
        if (existing) {
            fillFormWithExercise(existing);
            loadedFromExisting = true;
            setExistingHint(true);
        } else if (loadedFromExisting) {
            setExistingHint(false);
            loadedFromExisting = false;
        }
    };
    dom.exName.oninput = onNameChange;
    dom.exName.onchange = onNameChange;

    dom.exRoutineId.value = routineId;
    dom.exEditId.value = '';
    const titleEl = document.getElementById('ex-modal-title');
    if (titleEl) titleEl.textContent = t('add_exercise');
    modal.style.zIndex = '';
    modal.style.display = 'block';
    setTimeout(() => dom.exName.focus(), 10);
}

/** Valor especial del campo de rutina: el formulario está creando/editando un ejercicio agregado. */
export const EXTRA_FORM_ID = '__extra__';

/** Formulario de ejercicio para crear (extra = null) o editar un ejercicio agregado. */
export function openExtraExerciseForm(extra) {
    addExercise(EXTRA_FORM_ID);
    const modal = dom.exerciseModal;
    if (!modal || modal.style.display !== 'block') return;
    // Por encima de la ventana "Mis Ejercicios"
    modal.style.zIndex = '2000';
    const titleEl = document.getElementById('ex-modal-title');
    if (extra) {
        // Editando: no se carga la configuración de otro ejercicio por el nombre
        dom.exName.oninput = null;
        dom.exName.onchange = null;
        fillFormWithExercise(extra);
        dom.exName.value = extra.name || '';
        dom.exEditId.value = extra.id;
        if (titleEl) titleEl.textContent = '⭐ Editar ejercicio agregado';
    } else if (titleEl) {
        titleEl.textContent = '⭐ Nuevo ejercicio agregado';
    }
}

export function editExercise(routineId, exerciseId) {
    const routine = state.routines.find(r => r.id === routineId);
    if (!routine) return;
    const ex = routine.exercises.find(e => e.id === exerciseId);
    if (!ex) return;
    updateExerciseNamesDatalist();
    dom.exName.oninput = null;
    dom.exName.onchange = null;
    setExistingHint(false);
    dom.exName.value = ex.name;
    dom.exSets.value = ex.sets;
    dom.exReps.value = ex.reps;
    if (document.getElementById('ex-min-reps')) document.getElementById('ex-min-reps').value = ex.minReps || '';
    if (document.getElementById('ex-max-reps')) document.getElementById('ex-max-reps').value = ex.maxReps || '';
    if (document.getElementById('ex-partial-reps-enabled')) document.getElementById('ex-partial-reps-enabled').checked = !!ex.partialRepsEnabled;
    dom.exWeight.value = ex.weight;
    dom.exRestSets.value = (ex.restBetweenSets / 60).toFixed(1).replace(/\.0$/, '');
    dom.exRestExercises.value = (ex.restBetweenExercises / 60).toFixed(1).replace(/\.0$/, '');
    const loadModeSelect = document.getElementById('ex-load-mode');
    const weightUnitSelect = document.getElementById('ex-weight-unit');
    const trackingModeSelect = document.getElementById('ex-tracking-mode');
    const timeModeGroup = document.getElementById('time-mode-group');
    const repsLabel = document.getElementById('ex-reps-label');
    const weightGroup = dom.exWeight.closest('.form-group');

    if (loadModeSelect && weightGroup) {
        const weightPerPlateGroup = document.getElementById('ex-weight-per-plate-group');
        const weightPerPlateIn = document.getElementById('ex-weight-per-plate');
        
        loadModeSelect.value = ex.loadMode || 'external_total';
        if (weightUnitSelect) weightUnitSelect.value = ex.weightUnit || 'kg';
        if (weightPerPlateIn) weightPerPlateIn.value = ex.weightPerPlate || '';
        
        const updateVisibility = () => {
            const isBodyweight = loadModeSelect.value === 'bodyweight';
            weightGroup.classList.toggle('hidden', isBodyweight);
            if (weightUnitSelect && weightPerPlateGroup) {
                weightPerPlateGroup.classList.toggle('hidden', isBodyweight || weightUnitSelect.value !== 'plates');
            }
        };
        
        loadModeSelect.onchange = updateVisibility;
        if (weightUnitSelect) weightUnitSelect.onchange = updateVisibility;
        updateVisibility();
    }
    
    if (trackingModeSelect && repsLabel) {
        const isTime = ex.trackingMode === 'time';
        trackingModeSelect.value = ex.trackingMode || 'reps';
        repsLabel.textContent = isTime ? t('duration_label') : t('reps');
        repsLabel.setAttribute('data-t', isTime ? 'duration_label' : 'reps');
        if (timeModeGroup) {
            setTimeFieldsVisible(isTime);
            const tmSelect = document.getElementById('ex-time-mode');
            if (tmSelect) tmSelect.value = ex.timeMode || 'single';
            const prepIn = document.getElementById('ex-prep-time');
            if (prepIn) prepIn.value = ex.prepTime ?? 10;
            const stopIn = document.getElementById('ex-stop-delay');
            if (stopIn) stopIn.value = ex.stopDelay ?? 3;
        }
        
        trackingModeSelect.onchange = () => {
            const isNowTime = trackingModeSelect.value === 'time';
            repsLabel.textContent = isNowTime ? t('duration_label') : t('reps');
            repsLabel.setAttribute('data-t', isNowTime ? 'duration_label' : 'reps');
            setTimeFieldsVisible(isNowTime);
        };
    }

    dom.exRoutineId.value = routineId;
    dom.exEditId.value = exerciseId;
    dom.exerciseModal.style.zIndex = '';
    const titleEl = document.getElementById('ex-modal-title');
    if (titleEl) titleEl.textContent = t('edit_btn');
    dom.exerciseModal.style.display = 'block';
    setTimeout(() => dom.exName.focus(), 10);
}

export async function handleExerciseSubmit(e, refreshUI) {
    e.preventDefault();
    if (!state.user) return;
    const routineId = dom.exRoutineId.value;
    const editId = dom.exEditId.value;
    
    const name = dom.exName.value.trim();
    const partialRepsEnabled = document.getElementById('ex-partial-reps-enabled')?.checked || false;
    const weightPerPlateVal = parseFloat(document.getElementById('ex-weight-per-plate')?.value);
    const minReps = parseInt(document.getElementById('ex-min-reps')?.value);
    const maxReps = parseInt(document.getElementById('ex-max-reps')?.value);
    
    const data = {
        name: name,
        partialRepsEnabled: partialRepsEnabled,
        sets: parseInt(dom.exSets.value) || 0,
        reps: parseInt(dom.exReps.value) || 0,
        minReps: isNaN(minReps) ? null : minReps,
        maxReps: isNaN(maxReps) ? null : maxReps,
        weight: document.getElementById('ex-load-mode').value === 'bodyweight' ? 0 : (parseFloat(dom.exWeight.value) || 0),
        weightUnit: document.getElementById('ex-weight-unit').value || 'kg',
        weightPerPlate: isNaN(weightPerPlateVal) ? null : weightPerPlateVal,
        trackingMode: document.getElementById('ex-tracking-mode').value,
        timeMode: document.getElementById('ex-time-mode').value,
        prepTime: readPrepTime(),
        stopDelay: readStopDelay(),
        loadMode: document.getElementById('ex-load-mode').value,
        loadMultiplier: document.getElementById('ex-load-mode').value === 'external_single' ? 2 : 1,
        restBetweenSets: Math.round(parseFloat(dom.exRestSets.value) * 60) || 60,
        restBetweenExercises: Math.round(parseFloat(dom.exRestExercises.value) * 60) || 120,
        updatedAt: FB.serverTimestamp()
    };

    if (dom.exerciseModal) dom.exerciseModal.style.display = 'none';

    // Ejercicio agregado (no pertenece a ninguna rutina): se guarda en su lista
    if (routineId === EXTRA_FORM_ID) {
        if (dom.exerciseModal) dom.exerciseModal.style.zIndex = '';
        const { saveExtraFromForm } = await import('./extra-exercises.js');
        await saveExtraFromForm(editId, data);
        const manageModal = document.getElementById('manage-exercises-modal');
        if (manageModal && manageModal.style.display === 'block') {
            import('./exercise-logic-manage.js').then(m => m.renderManageExercisesList(refreshUI));
        }
        if (dom.exerciseForm) dom.exerciseForm.reset();
        if (refreshUI) refreshUI();
        return;
    }

    // Find existing group for synchronization
    const allExercises = state.routines.flatMap(r => r.exercises || []);
    const existingSameName = allExercises.find(ex => (ex.name || '').toLowerCase() === name.toLowerCase());

    if (editId) {
        // When editing an existing instance, propagate to all others in the group
        await updateExercise(routineId, editId, data);
    } else {
        const routine = state.routines.find(r => r.id === routineId);
        const maxOrder = (routine && routine.exercises && routine.exercises.length > 0)
            ? Math.max(0, ...routine.exercises.map(ex => ex.order || 0))
            : -1;

        const exerciseGroupId = existingSameName
            ? (existingSameName.exerciseGroupId || existingSameName.id)
            : Utils.uuidv4();

        // Se guarda exactamente lo que se ve en el formulario (al elegir un ejercicio
        // existente ya se cargó ahí su configuración). Antes se copiaba en silencio la
        // configuración antigua y se ignoraba lo que el usuario veía o cambiaba.
        const finalData = { ...data };

        // Mismo ejercicio en otras rutinas: comparten configuración, así que si se
        // cambió algo se actualiza también en las demás (igual que al editar)
        if (existingSameName) {
            const syncOps = [];
            state.routines.forEach(r => {
                (r.exercises || []).forEach(e => {
                    if ((e.exerciseGroupId || e.id) === exerciseGroupId) {
                        const ref = FB.doc(FB.db, 'users', state.user.uid, 'routines', r.id, 'exercises', e.id);
                        syncOps.push(FB.updateDoc(ref, data));
                    }
                });
            });
            await Promise.all(syncOps).catch(err => console.warn("Could not sync exercise group", err));
        }

        const colRef = FB.collection(FB.db, 'users', state.user.uid, 'routines', routineId, 'exercises');
        await FB.addDoc(colRef, { 
            ...finalData, 
            order: maxOrder + 1,
            exerciseGroupId: exerciseGroupId, 
            doneSeries: [], // New instances always start with zero progress
            createdAt: FB.serverTimestamp() 
        });
    }
    if (dom.exerciseForm) dom.exerciseForm.reset();
}

export async function updateExercise(routineId, exerciseId, data) {
    if (!state.user) return;
    try {
        const routine = state.routines.find(r => r.id === routineId);
        const ex = routine?.exercises?.find(e => e.id === exerciseId);
        if (!ex) return;

        const groupId = ex.exerciseGroupId;
        const updates = [];

        // 1. Update the specific target exercise with all provided data (including doneSeries)
        const targetRef = FB.doc(FB.db, 'users', state.user.uid, 'routines', routineId, 'exercises', exerciseId);
        updates.push(FB.updateDoc(targetRef, data));

        // 2. Separate progress tracking from configuration
        // We do NOT want to propagate 'doneSeries' to other routines
        const { doneSeries, ...configData } = data;

        // Ejercicio agregado: su lista también guarda la configuración nueva
        if (ex.isExtra && Object.keys(configData).length > 0) {
            import('./extra-exercises.js').then(m => m.syncExtraLibrary(groupId, configData)).catch(() => {});
        }

        // If there are configuration changes (weight, reps, sets, etc.), sync them to the group
        if (Object.keys(configData).length > 0) {
            state.routines.forEach(r => {
                (r.exercises || []).forEach(e => {
                    // Sync to all other exercises in the same group, but skip the one we already updated
                    if (e.exerciseGroupId === groupId && e.id !== exerciseId) {
                        const docRef = FB.doc(FB.db, 'users', state.user.uid, 'routines', r.id, 'exercises', e.id);
                        updates.push(FB.updateDoc(docRef, configData));
                    }
                });
            });
        }

        await Promise.all(updates);
    } catch (e) { console.error("Error updating exercise:", e); }
}

export async function deleteExercise(routineId, exerciseId) {
    if (!state.user) return false;
    if (!(await Utils.confirmAction(t('delete_btn'), t('confirm'), { okText: t('delete_btn'), isDanger: true }))) return false;
    try {
        const docRef = FB.doc(FB.db, 'users', state.user.uid, 'routines', routineId, 'exercises', exerciseId);
        await FB.deleteDoc(docRef);
        return true;
    } catch (e) { 
        console.error("Error deleting exercise:", e); 
        return false;
    }
}

export async function replaceExercise(routineId, oldExId, newName, keepProgression, refreshUI) {
    if (!state.user || !newName) return;
    const routine = state.routines.find(r => r.id === routineId);
    const oldEx = routine?.exercises.find(e => e.id === oldExId);
    if (!oldEx) return;
    try {
        const colRef = FB.collection(FB.db, 'users', state.user.uid, 'routines', routineId, 'exercises');
        // Copia toda la configuración (antes se perdían unidad, modo tiempo, rango de reps
        // y el orden, así que el ejercicio nuevo saltaba al principio de la rutina)
        const { id, doneSeries, createdAt, updatedAt, ...config } = oldEx;
        await FB.addDoc(colRef, {
            ...config,
            name: newName,
            loadMode: oldEx.loadMode || 'external_total',
            loadMultiplier: oldEx.loadMultiplier || 1,
            order: oldEx.order ?? 0,
            exerciseGroupId: keepProgression ? (oldEx.exerciseGroupId || oldEx.id) : Utils.uuidv4(),
            isVariantChange: keepProgression,
            doneSeries: [],
            createdAt: FB.serverTimestamp()
        });
        const oldRef = FB.doc(FB.db, 'users', state.user.uid, 'routines', routineId, 'exercises', oldExId);
        await FB.deleteDoc(oldRef);
        if (refreshUI) refreshUI();
    } catch (e) { console.error("Error replacing exercise:", e); }
}

export async function reorderExercises(routineId, orderedIds) {
    if (!state.user) return;
    try {
        const batch = orderedIds.map((id, index) => {
            const docRef = FB.doc(FB.db, 'users', state.user.uid, 'routines', routineId, 'exercises', id);
            return FB.updateDoc(docRef, { order: index });
        });
        await Promise.all(batch);
    } catch (e) { console.error("Error reordering exercises:", e); }
}