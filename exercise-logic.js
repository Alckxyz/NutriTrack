import { state, saveState } from './state.js';
import * as FB from './firebase-config.js';
import * as Utils from './utils.js';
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
            if (stopDelayInput) stopDelayInput.value = state.timerStopDelay ?? 3;
            modal.style.display = 'block';
        };
    }

    if (timerCheck) {
        timerCheck.onchange = (e) => {
            state.timerEnabled = e.target.checked;
            saveState();
        };
    }

    // Segundos que se restan al parar antes un ejercicio por tiempo
    const stopDelayInput = document.getElementById('timer-stop-delay-input');
    if (stopDelayInput) {
        stopDelayInput.onchange = () => {
            const v = parseInt(stopDelayInput.value, 10);
            state.timerStopDelay = Number.isFinite(v) ? Math.max(0, Math.min(30, v)) : 3;
            stopDelayInput.value = state.timerStopDelay;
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
            const exportData = state.routines.map(r => ({
                name: r.name,
                exercises: (r.exercises || []).map(ex => ({
                    name: ex.name, sets: ex.sets, reps: ex.reps, weight: ex.weight,
                    minReps: ex.minReps ?? null, maxReps: ex.maxReps ?? null,
                    weightUnit: ex.weightUnit || 'kg', weightPerPlate: ex.weightPerPlate ?? null,
                    trackingMode: ex.trackingMode || 'reps', timeMode: ex.timeMode || 'single', prepTime: ex.prepTime ?? 10,
                    partialRepsEnabled: !!ex.partialRepsEnabled,
                    loadMode: ex.loadMode || 'external_total', loadMultiplier: ex.loadMultiplier || 1,
                    restBetweenSets: ex.restBetweenSets, restBetweenExercises: ex.restBetweenExercises
                }))
            }));
            Utils.downloadJSON(exportData, 'nutritrack-rutinas.json');
        };
    }

    if (importBtn) {
        importBtn.onclick = () => {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.json';
            input.onchange = async (e) => {
                const file = e.target.files[0];
                if (!file) return;
                try {
                    const text = await file.text();
                    const data = JSON.parse(text);
                    if (Array.isArray(data)) {
                        for (const routineData of data) {
                            await importRoutineWithExercises(routineData);
                        }
                        Utils.showToast("✅ Importación completada");
                        modal.style.display = 'none';
                    }
                } catch (err) {
                    console.error("Import failed", err);
                    Utils.showToast("❌ No se pudo importar el archivo");
                }
            };
            input.click();
        };
    }
}

async function importRoutineWithExercises(routineData) {
    if (!state.user) return;
    const colRef = FB.collection(FB.db, 'users', state.user.uid, 'routines');
    const newRoutineDoc = await FB.addDoc(colRef, {
        name: routineData.name || "Rutina Importada",
        planId: state.currentExercisePlanId,
        order: state.routines.reduce((max, r) => Math.max(max, r.order || 0), -1) + 1,
        createdAt: FB.serverTimestamp()
    });
    if (routineData.exercises && Array.isArray(routineData.exercises)) {
        const exCol = FB.collection(FB.db, 'users', state.user.uid, 'routines', newRoutineDoc.id, 'exercises');
        for (const ex of routineData.exercises) {
            await FB.addDoc(exCol, {
                ...ex, exerciseGroupId: Utils.uuidv4(), doneSeries: [], createdAt: FB.serverTimestamp()
            });
        }
    }
}