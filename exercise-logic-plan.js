import { state } from './state.js';
import * as Utils from './utils.js';
import * as FB from './firebase-config.js';

/**
 * Borra las rutinas de un plan y sus ejercicios. Antes, al borrar un plan, sus
 * rutinas se quedaban guardadas en la cuenta aunque ya no se veían en ninguna parte.
 * El historial de entrenamientos se conserva.
 */
async function deletePlanRoutines(planId) {
    if (!state.user) return;
    const uid = state.user.uid;
    const routines = state.routines.filter(r => (r.planId || 'ep1') === planId);
    await Promise.all(routines.map(async r => {
        await Promise.all((r.exercises || []).map(ex =>
            FB.deleteDoc(FB.doc(FB.db, 'users', uid, 'routines', r.id, 'exercises', ex.id))
        ));
        await FB.deleteDoc(FB.doc(FB.db, 'users', uid, 'routines', r.id));
    }));
}

export function initExercisePlansLogic(refreshUI) {
    const addPlanBtn = document.getElementById('add-exercise-plan-btn');
    if (addPlanBtn) {
        addPlanBtn.onclick = () => {
            const newId = 'ep_' + Date.now();
            state.exercisePlans.push({
                id: newId,
                name: 'Nuevo Plan'
            });
            // El plan nuevo pasa a ser el actual y se abre su nombre para cambiarlo
            state.currentExercisePlanId = newId;
            import('./state.js').then(m => m.saveState(() => {
                renderExercisePlansManagementList(refreshUI, newId);
                if (refreshUI) refreshUI();
            }));
        };
    }
}

/**
 * Ventana "Mis planes": tocar un plan lo abre; ✏️ cambia su nombre; × lo borra.
 * @param {string} editId plan cuyo nombre se abre para editar (al crearlo)
 */
export function renderExercisePlansManagementList(refreshUI, editId = null) {
    const list = document.getElementById('exercise-plans-list');
    if (!list) return;
    list.innerHTML = '';
    state.exercisePlans.forEach(plan => {
        const isCurrent = plan.id === state.currentExercisePlanId;
        const routineCount = state.routines.filter(r => (r.planId || 'ep1') === plan.id).length;
        const item = document.createElement('div');
        item.className = 'library-item plan-item' + (isCurrent ? ' current' : '');
        item.innerHTML = `
            <div class="plan-item-main" style="flex: 1; min-width: 0; cursor: pointer;">
                <strong class="plan-name">${isCurrent ? '✓ ' : ''}${Utils.escapeHtml(plan.name)}</strong>
                <input type="text" class="plan-name-input hidden" value="${Utils.escapeHtml(plan.name)}" style="width: 100%;">
                <br><small style="color: var(--text-light);">${routineCount} ${routineCount === 1 ? 'rutina' : 'rutinas'}</small>
            </div>
            <div class="library-item-actions" style="display: flex; gap: 4px;">
                <button class="edit-btn-mini rename-plan" style="padding: 4px 8px;" title="Cambiar nombre">✏️</button>
                <button class="delete-btn" style="padding: 4px 8px;" title="Borrar plan">×</button>
            </div>
        `;
        const nameEl = item.querySelector('.plan-name');
        const nameInput = item.querySelector('.plan-name-input');
        const startRename = () => {
            nameEl.classList.add('hidden');
            nameInput.classList.remove('hidden');
            nameInput.focus();
            nameInput.select();
        };
        const saveName = () => {
            const newName = nameInput.value.trim();
            if (newName && newName !== plan.name) {
                plan.name = newName;
                import('./state.js').then(m => m.saveState(refreshUI));
            }
            renderExercisePlansManagementList(refreshUI);
        };
        nameInput.onblur = saveName;
        nameInput.onkeydown = (e) => { if (e.key === 'Enter') nameInput.blur(); };
        nameInput.onclick = (e) => e.stopPropagation();
        item.querySelector('.rename-plan').onclick = (e) => { e.stopPropagation(); startRename(); };

        // Tocar el plan: se abre y se cierra la ventana
        item.querySelector('.plan-item-main').onclick = () => {
            if (!nameInput.classList.contains('hidden')) return;
            document.getElementById('exercise-plans-modal').style.display = 'none';
            if (!isCurrent) selectExercisePlan(plan.id, refreshUI);
        };

        item.querySelector('.delete-btn').onclick = async (e) => {
            e.stopPropagation();
            if (state.exercisePlans.length <= 1) return Utils.showToast("Debes tener al menos un plan.");
            const message = routineCount > 0
                ? `¿Borrar este plan y sus ${routineCount} rutina(s) con sus ejercicios? El historial de entrenamientos se conserva.`
                : "¿Borrar este plan?";
            if (await Utils.confirmAction(message, "Borrar Plan", { isDanger: true })) {
                try {
                    await deletePlanRoutines(plan.id);
                } catch (e) {
                    console.error("Error deleting plan routines:", e);
                    Utils.showToast("❌ Error");
                    return;
                }
                state.exercisePlans = state.exercisePlans.filter(p => p.id !== plan.id);
                if (state.currentExercisePlanId === plan.id) state.currentExercisePlanId = state.exercisePlans[0].id;
                import('./state.js').then(m => m.saveState(() => {
                    renderExercisePlansManagementList(refreshUI);
                    if (refreshUI) refreshUI();
                }));
            }
        };
        list.appendChild(item);
        if (plan.id === editId) startRename();
    });
}

export function selectExercisePlan(planId, refreshUI) {
    state.currentExercisePlanId = planId;
    // When changing plans, we check if the current selection is in the new plan.
    // If not, we pick the first one of the new plan to ensure a valid routine is active.
    const routinesOfPlan = state.routines.filter(r => r.planId === planId || (!r.planId && planId === 'ep1'));
    const isStillValid = routinesOfPlan.some(r => r.id === state.selectedRoutineId);
    
    if (!isStillValid && routinesOfPlan.length > 0) {
        state.selectedRoutineId = routinesOfPlan[0].id;
    }
    
    import('./state.js').then(m => m.saveState(refreshUI));
}