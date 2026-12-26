import { state, saveState, isUserDataReady } from './state.js';
import * as FB from './firebase-config.js';
import * as Utils from './utils.js';
import { exportJSON } from './native-bridge.js';
import { pickConfig } from './exercise-library.js';
import { buildRoutineExport, planRoutineImport, WrongFileError } from './data-transfer.js';
import { initWorkoutLogic } from './workout-logic.js';
import { initProgressionUI } from './progression-logic.js';

// Re-exports from split files for backward compatibility
export * from './exercise-logic-routine.js';
export * from './exercise-logic-exercise.js';
export * from './exercise-logic-plan.js';
export * from './exercise-logic-manage.js';

import { handleExerciseSubmit } from './exercise-logic-exercise.js';
import { openManageRoutinesModal, createNewRoutine } from './exercise-logic-routine.js';
import { initExercisePlansLogic } from './exercise-logic-plan.js';
import { openManageExercisesModal } from './exercise-logic-manage.js';

export function initExerciseLogic(refreshUI) {
    initWorkoutLogic(refreshUI);
    initExerciseSettings(refreshUI);
    initProgressionUI();
    initExercisePlansLogic(refreshUI);
    
    const addRoutineBtn = document.getElementById('add-routine-btn');
    if (addRoutineBtn) addRoutineBtn.onclick = () => createNewRoutine(refreshUI);

    const manageRoutinesBtn = document.getElementById('manage-routines-btn');
    if (manageRoutinesBtn) manageRoutinesBtn.onclick = () => openManageRoutinesModal(refreshUI);

    const manageExercisesBtn = document.getElementById('manage-exercises-btn');
    if (manageExercisesBtn) manageExercisesBtn.onclick = () => openManageExercisesModal(refreshUI);

    const exForm = document.getElementById('exercise-form');
    if (exForm) exForm.onsubmit = (e) => handleExerciseSubmit(e, refreshUI);
}

export async function selectRoutine(routineId, refreshUI) {
    if (!state.user) return;
    state.selectedRoutineId = routineId;
    saveState(refreshUI);
}

function initExerciseSettings(refreshUI) {
    const settingsBtn = document.getElementById('exercise-settings-btn');
    const modal = document.getElementById('exercise-settings-modal');
    const timerCheck = document.getElementById('timer-enabled-checkbox');
    const exportBtn = document.getElementById('export-routines-btn');
    const importBtn = document.getElementById('import-routines-btn');

    if (settingsBtn) {
        settingsBtn.onclick = () => {
            if (timerCheck) timerCheck.checked = state.timerEnabled;
            if (volRange) { volRange.value = state.timerVolume ?? 80; showVolume(); }
            if (vibrateCheck) vibrateCheck.checked = state.timerVibrate !== false;
            if (phaseNotifyCheck) phaseNotifyCheck.checked = state.timerPhaseNotify === true;
            modal.style.display = 'block';
        };
    }

    if (timerCheck) {
        timerCheck.onchange = (e) => {
            state.timerEnabled = e.target.checked;
            saveState();
        };
    }

    // Volumen del pitido del cronómetro
    const volRange = document.getElementById('timer-volume-range');
    const volValue = document.getElementById('timer-volume-value');
    const volTest = document.getElementById('timer-volume-test');
    // Muestra el porcentaje y pinta la parte llena de la barra hasta el valor exacto
    const showVolume = () => {
        if (!volRange) return;
        if (volValue) volValue.textContent = volRange.value + '%';
        volRange.style.setProperty('--fill', volRange.value + '%');
    };
    if (volRange) {
        volRange.oninput = showVolume;
        volRange.onchange = () => {
            state.timerVolume = parseInt(volRange.value) || 0;
            saveState();
            import('./native-bridge.js').then(n => n.refreshWorkoutNotification());
            testSound(state.timerVolume);
        };
    }
    if (volTest) {
        volTest.onclick = () => testSound(parseInt(volRange?.value ?? 80));
    }

    // App Android: en la app suena la alarma nativa (con vibración si está activada)
    function testSound(volume) {
        import('./native-bridge.js').then(n => {
            if (!n.testNativeAlarm(volume, state.timerVibrate !== false)) {
                import('./exercise-timer.js').then(m => m.playBeep(volume));
            }
        });
    }

    const vibrateRow = document.getElementById('timer-vibrate-row');
    const vibrateCheck = document.getElementById('timer-vibrate-checkbox');
    const phaseNotifyRow = document.getElementById('timer-phase-notify-row');
    const phaseNotifyCheck = document.getElementById('timer-phase-notify-checkbox');
    import('./native-bridge.js').then(n => {
        if (!n.isNativeApp()) return;
        if (vibrateRow) vibrateRow.classList.remove('hidden');
        if (phaseNotifyRow) phaseNotifyRow.classList.remove('hidden');
    });
    if (phaseNotifyCheck) {
        phaseNotifyCheck.onchange = (e) => {
            state.timerPhaseNotify = e.target.checked;
            saveState();
            import('./native-bridge.js').then(n => n.refreshWorkoutNotification());
        };
    }
    if (vibrateCheck) {
        vibrateCheck.onchange = (e) => {
            state.timerVibrate = e.target.checked;
            saveState();
            import('./native-bridge.js').then(n => n.refreshWorkoutNotification());
        };
    }

    if (exportBtn) {
        exportBtn.onclick = () => {
            if (!state.user) return alert("Inicia sesión para exportar.");
            if (!isUserDataReady()) return Utils.showToast("⏳ Tus datos aún se están cargando");
            if (state.routines.length === 0) return Utils.showToast("No tienes rutinas para exportar");
            exportJSON(buildRoutineExport(state.routines, state.exercisePlans, pickConfig), 'nutritrack-rutinas.json');
        };
    }

    if (importBtn) {
        importBtn.onclick = () => {
            if (!state.user) return alert("Inicia sesión para importar.");
            if (!isUserDataReady()) return Utils.showToast("⏳ Tus datos aún se están cargando");
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.json';
            input.onchange = async (e) => {
                const file = e.target.files[0];
                if (!file) return;
                try {
                    const count = await importRoutines(JSON.parse(await file.text()));
                    Utils.showToast(`✅ ${count} ${count === 1 ? 'rutina importada' : 'rutinas importadas'}`);
                    modal.style.display = 'none';
                    if (refreshUI) refreshUI();
                } catch (err) {
                    console.error("Import failed", err);
                    Utils.showToast("❌ " + (err instanceof WrongFileError ? err.message : "No se pudo importar el archivo"));
                }
            };
            input.click();
        };
    }
}

/** Crea las rutinas del archivo, cada una en su plan. Devuelve cuántas son. */
async function importRoutines(data) {
    const { newPlans, routines } = planRoutineImport(data, {
        exercisePlans: state.exercisePlans,
        currentPlanId: state.currentExercisePlanId,
        pickConfig,
        newPlanId: (index) => `ep_${Date.now()}_${index}`
    });
    if (newPlans.length > 0) {
        state.exercisePlans.push(...newPlans);
        await saveState();
    }

    const colRef = FB.collection(FB.db, 'users', state.user.uid, 'routines');
    const firstOrder = state.routines.reduce((max, r) => Math.max(max, r.order || 0), -1) + 1;
    for (const [index, { exercises, ...routine }] of routines.entries()) {
        const newRoutine = await FB.addDoc(colRef, {
            ...routine, order: firstOrder + index, createdAt: FB.serverTimestamp()
        });
        const exCol = FB.collection(FB.db, 'users', state.user.uid, 'routines', newRoutine.id, 'exercises');
        await Promise.all(exercises.map(ex => FB.addDoc(exCol, {
            ...ex, exerciseGroupId: Utils.uuidv4(), doneSeries: [], createdAt: FB.serverTimestamp()
        })));
    }
    return routines.length;
}
