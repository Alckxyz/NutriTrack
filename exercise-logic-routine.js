import * as FB from './firebase-config.js';
import { state } from './state.js';
import { t } from './i18n.js';
import * as Utils from './utils.js';
import { deleteExercise } from './exercise-logic-exercise.js';

export async function createNewRoutine(refreshUI) {
    if (!state.user) return alert("Inicia sesión para crear rutinas");
    
    openRoutinePromptModal({
        title: t('add_routine'),
        label: t('prompt_new_routine'),
        button: 'Crear',
        initialValue: '',
        onConfirm: (name) => performRoutineCreation(name, refreshUI)
    });
}

function openRoutinePromptModal({ title, label, button, initialValue, onConfirm }) {
    const modal = document.getElementById('routine-prompt-modal');
    const titleEl = document.getElementById('routine-prompt-title');
    const labelEl = document.getElementById('routine-prompt-label');
    const input = document.getElementById('routine-prompt-input');
    const confirmBtn = document.getElementById('confirm-routine-btn');

    if (!modal || !titleEl || !labelEl || !input || !confirmBtn) return;

    titleEl.textContent = title;
    labelEl.textContent = label;
    confirmBtn.textContent = button;
    input.value = initialValue || '';
    
    modal.style.display = 'block';
    setTimeout(() => input.focus(), 10);

    const handleConfirm = () => {
        const val = input.value.trim();
        if (!val) return;
        modal.style.display = 'none';
        confirmBtn.onclick = null;
        input.onkeydown = null;
        onConfirm(val);
    };

    confirmBtn.onclick = handleConfirm;
    input.onkeydown = (e) => { if (e.key === 'Enter') handleConfirm(); };
}

async function performRoutineCreation(name, refreshUI) {
    try {
        const maxOrder = state.routines.length > 0 
            ? Math.max(0, ...state.routines.map(r => r.order || 0)) 
            : -1;

        const colRef = FB.collection(FB.db, 'users', state.user.uid, 'routines');
        const newDoc = await FB.addDoc(colRef, {
            name: name,
            planId: state.currentExercisePlanId,
            order: maxOrder + 1,
            createdAt: FB.serverTimestamp()
        });

        // Auto-expand the new routine so the user can immediately add exercises
        if (state.expandedRoutines) {
            state.expandedRoutines.add(newDoc.id);
        }

        await import('./state.js').then(m => m.saveState(() => {
            Utils.showToast("✅ " + ("Rutina creada"));
            if (refreshUI) refreshUI();
        }));
    } catch (e) { 
        console.error("Error creating routine:", e); 
        Utils.showToast("❌ Error");
    }
}

export async function deleteRoutine(routineId) {
    if (!state.user) return false;
    if (!(await Utils.confirmAction(t('confirm_delete_routine'), t('confirm'), { okText: t('delete_btn'), isDanger: true }))) return false;
    try {
        // Firestore no borra subcolecciones solo: se eliminan antes los ejercicios
        // (antes quedaban huérfanos en la base de datos)
        const routine = state.routines.find(r => r.id === routineId);
        await Promise.all((routine?.exercises || []).map(ex =>
            FB.deleteDoc(FB.doc(FB.db, 'users', state.user.uid, 'routines', routineId, 'exercises', ex.id))
        ));
        const docRef = FB.doc(FB.db, 'users', state.user.uid, 'routines', routineId);
        await FB.deleteDoc(docRef);
        return true;
    } catch (e) { 
        console.error("Error deleting routine:", e); 
        return false;
    }
}

export async function renameRoutine(routineId, newName) {
    if (!state.user) return;
    try {
        const docRef = FB.doc(FB.db, 'users', state.user.uid, 'routines', routineId);
        await FB.updateDoc(docRef, { name: newName });
    } catch (e) { console.error("Error renaming routine:", e); }
}

export async function resetRoutineSeries(routineId, refreshUI, silent = false) {
    if (!state.user) return;
    const routine = state.routines.find(r => r.id === routineId);
    if (!routine || !routine.exercises) return;
    
    if (!silent) {
        if (!(await Utils.confirmAction(t('confirm_reset_series'), t('confirm'), { okText: t('reset_series'), isDanger: true }))) return;
    }

    try {
        const promises = routine.exercises.map(ex => {
            const docRef = FB.doc(FB.db, 'users', state.user.uid, 'routines', routineId, 'exercises', ex.id);
            return FB.updateDoc(docRef, { doneSeries: [] });
        });
        await Promise.all(promises);
        if (refreshUI) refreshUI();
    } catch (e) { console.error("Error resetting series:", e); }
}

export async function reorderRoutines(orderedIds) {
    if (!state.user) return;
    try {
        const batch = orderedIds.map((id, index) => {
            const docRef = FB.doc(FB.db, 'users', state.user.uid, 'routines', id);
            return FB.updateDoc(docRef, { order: index });
        });
        await Promise.all(batch);
    } catch (e) { console.error("Error reordering routines:", e); }
}

export function openManageRoutinesModal(refreshUI) {
    const modal = document.getElementById('manage-routines-modal');
    if (!modal) return;
    modal.style.display = 'block';
    renderRoutinesManagementList(refreshUI);
    const addBtn = document.getElementById('add-routine-modal-btn');
    addBtn.onclick = () => createNewRoutine(refreshUI);
}

export function renderRoutinesManagementList(refreshUI) {
    const list = document.getElementById('manage-routines-list');
    if (!list) return;
    list.innerHTML = '';
    state.routines.forEach(routine => {
        const item = document.createElement('div');
        item.className = 'library-item';
        item.innerHTML = `
            <div style="flex: 1;"><input type="text" class="routine-name-input" value="${Utils.escapeHtml(routine.name || '')}" style="background: transparent; border: none; color: white; width: 100%;"></div>
            <div class="library-item-actions"><button class="delete-btn" style="padding: 4px 8px;">×</button></div>`;
        const nameInput = item.querySelector('.routine-name-input');
        nameInput.onblur = () => { if (nameInput.value.trim() && nameInput.value.trim() !== routine.name) renameRoutine(routine.id, nameInput.value.trim()).then(() => { if (refreshUI) refreshUI(); }); };
        item.querySelector('.delete-btn').onclick = () => deleteRoutine(routine.id).then(() => { renderRoutinesManagementList(refreshUI); if (refreshUI) refreshUI(); });
        list.appendChild(item);
    });
}

export async function openRoutineEditor(routineId, refreshUI) {
    const routine = state.routines.find(r => r.id === routineId);
    if (!routine) return;

    const modal = document.getElementById('routine-editor-modal');
    const list = document.getElementById('routine-editor-exercises-list');
    const nameIn = document.getElementById('routine-editor-name-input');
    const closeBtn = modal.querySelector('.close-routine-editor-btn');

    if (!modal || !list || !nameIn) return;

    nameIn.value = routine.name || '';
    nameIn.onblur = () => {
        const newName = nameIn.value.trim();
        if (newName && newName !== routine.name) {
            renameRoutine(routineId, newName).then(() => {
                if (refreshUI) refreshUI();
            });
        }
    };

    renderRoutineEditorExercises(routine, list, refreshUI);
    setupReorderMode(routine, list, refreshUI);
    
    const delRoutineBtn = modal.querySelector('.delete-routine-btn-editor');
    if (delRoutineBtn) {
        delRoutineBtn.onclick = () => {
            deleteRoutine(routineId).then((success) => {
                if (success === true) {
                    modal.style.display = 'none';
                    if (refreshUI) refreshUI();
                }
            });
        };
    }

    modal.style.display = 'block';
    closeBtn.onclick = () => modal.style.display = 'none';
}

function renderRoutineEditorExercises(routine, container, refreshUI) {
    container.innerHTML = '';
    if (!routine.exercises || routine.exercises.length === 0) {
        container.innerHTML = '<div style="padding:20px; text-align:center; color:var(--text-light);">No hay ejercicios en esta rutina.</div>';
        return;
    }

    routine.exercises.forEach(ex => {
        const item = document.createElement('div');
        item.className = 'library-item';
        item.dataset.id = ex.id;
        item.innerHTML = `
            <div class="library-item-info">
                <strong>${Utils.escapeHtml(ex.name)}</strong><br>
                <small style="color:var(--text-light);">${ex.sets} series x ${ex.reps} reps</small>
            </div>
            <div class="library-item-actions">
                <button class="delete-btn remove-ex-btn" style="padding: 4px 8px; margin-right: 4px;" title="${t('delete_btn')}">🗑️</button>
            </div>
        `;

        item.querySelector('.remove-ex-btn').onclick = (e) => {
            e.stopPropagation();
            deleteExercise(routine.id, ex.id).then((success) => {
                if (success !== false) {
                    // Find updated routine data and re-render the list
                    const updatedRoutine = state.routines.find(r => r.id === routine.id);
                    if (updatedRoutine) {
                        renderRoutineEditorExercises(updatedRoutine, container, refreshUI);
                    }
                    if (refreshUI) refreshUI();
                }
            });
        };
        container.appendChild(item);
    });

    // El orden ya no se cambia aquí directamente: solo con «Cambiar orden de los ejercicios»
}
// ---- Cambiar el orden de los ejercicios (solo en este modo, para no moverlos por error) ----

/** Prepara el botón «Cambiar orden» del editor de rutina (siempre empieza desactivado). */
function setupReorderMode(routine, container, refreshUI) {
    const reorderBtn = document.getElementById('routine-reorder-btn');
    const hint = document.getElementById('routine-reorder-hint');
    const actions = document.getElementById('routine-reorder-actions');
    const mainActions = document.getElementById('routine-editor-main-actions');
    const saveBtn = document.getElementById('routine-reorder-save-btn');
    const cancelBtn = document.getElementById('routine-reorder-cancel-btn');
    if (!reorderBtn || !actions) return;

    let sortable = null;
    let originalIds = [];

    const setMode = (on) => {
        if (sortable) { sortable.destroy(); sortable = null; }
        container.classList.toggle('reordering', on);
        reorderBtn.classList.toggle('hidden', on);
        hint.classList.toggle('hidden', !on);
        actions.classList.toggle('hidden', !on);
        actions.style.display = on ? 'flex' : 'none';
        if (mainActions) mainActions.style.display = on ? 'none' : 'flex';
    };

    const currentRoutine = () => state.routines.find(r => r.id === routine.id) || routine;

    setMode(false);
    const hasExercises = (currentRoutine().exercises || []).length > 1;
    reorderBtn.disabled = !hasExercises;
    reorderBtn.style.opacity = hasExercises ? '1' : '0.5';

    reorderBtn.onclick = () => {
        if ((currentRoutine().exercises || []).length < 2) return;
        setMode(true);
        originalIds = Array.from(container.children).map(c => c.dataset.id).filter(Boolean);
        import('sortablejs').then(({ default: Sortable }) => {
            const existing = Sortable.get(container);
            if (existing) existing.destroy();
            // Se arrastra tocando cualquier parte del ejercicio. En el móvil hay que
            // mantenerlo pulsado un instante, para poder seguir deslizando la lista.
            sortable = new Sortable(container, {
                animation: 150,
                delay: 150,
                delayOnTouchOnly: true,
                touchStartThreshold: 5,
                ghostClass: 'reorder-ghost',
                chosenClass: 'reorder-chosen'
            });
        });
    };

    cancelBtn.onclick = () => {
        setMode(false);
        renderRoutineEditorExercises(currentRoutine(), container, refreshUI); // vuelve al orden de antes
    };

    saveBtn.onclick = async () => {
        const orderedIds = Array.from(container.children).map(c => c.dataset.id).filter(Boolean);
        setMode(false);
        if (orderedIds.join() === originalIds.join()) return; // no cambió nada
        saveBtn.disabled = true;
        const m = await import('./exercise-logic-exercise.js');
        await m.reorderExercises(routine.id, orderedIds);
        saveBtn.disabled = false;
        Utils.showToast('✅ Orden guardado');
        if (refreshUI) refreshUI();
    };
}
