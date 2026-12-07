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
            import('./state.js').then(m => m.saveState(() => {
                renderExercisePlansManagementList(refreshUI);
                if (refreshUI) refreshUI();
            }));
        };
    }
}

export function renderExercisePlansManagementList(refreshUI) {
    const list = document.getElementById('exercise-plans-list');
    if (!list) return;
    list.innerHTML = '';
    state.exercisePlans.forEach(plan => {
        const item = document.createElement('div');
        item.className = 'library-item';
        item.innerHTML = `
            <div style="flex: 1;"><input type="text" class="plan-name-input" value="${Utils.escapeHtml(plan.name)}" style="background: transparent; border: none; color: white; width: 100%;"></div>
            <div class="library-item-actions"><button class="delete-btn" style="padding: 4px 8px;">×</button></div>
        `;
        const nameInput = item.querySelector('.plan-name-input');
        nameInput.onblur = () => {
            const newName = nameInput.value.trim();
            if (newName && newName !== plan.name) {
                plan.name = newName;
                import('./state.js').then(m => m.saveState(refreshUI));
            }
        };
        item.querySelector('.delete-btn').onclick = async () => {
            if (state.exercisePlans.length <= 1) return alert("Debes tener al menos un plan.");
            const routineCount = state.routines.filter(r => (r.planId || 'ep1') === plan.id).length;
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