import { state, persistActiveWorkout } from './state.js';
import * as FB from './firebase-config.js';
import { t } from './i18n.js';
import * as Utils from './utils.js';
import { saveWorkout } from './workout-db.js';
import { resetRoutineSeries } from './exercise-logic-routine.js';
import { openFinishWorkoutModal, setupSetEditorUI } from './workout-ui-session.js';
import { buildWorkoutSummary, celebrateWorkout } from './workout-celebration.js';
import { dropLastSessionExtras, markExtrasDone, sessionExerciseFrom } from './extra-exercises.js';

export function initWorkoutLogic(refreshUI) {
    const cancelBtn = document.getElementById('cancel-workout-btn');
    const finishBtn = document.getElementById('finish-workout-btn');
    const closeBtn = document.querySelector('#workout-session-modal .close-btn');

    if (cancelBtn) {
        cancelBtn.onclick = async () => {
            if (await Utils.confirmAction("¿Descartar entrenamiento por completo? Se perderá el progreso de esta sesión.", "Descartar", { okText: "Descartar", isDanger: true })) {
                discardWorkout(refreshUI);
            }
        };
    }

    if (closeBtn) {
        closeBtn.onclick = () => {
            document.getElementById('workout-session-modal').style.display = 'none';
        };
    }

    if (finishBtn) {
        finishBtn.onclick = () => finishWorkout(refreshUI);
    }

    // Set Editor Popup logic
    const saveSetBtn = document.getElementById('set-log-save-btn');
    const cancelSetBtn = document.getElementById('set-log-cancel-btn');
    saveSetBtn.onclick = () => saveCurrentSet(refreshUI);
    cancelSetBtn.onclick = () => {
        document.getElementById('set-log-popup').style.display = 'none';
        if (_pendingSetInfo?.cancelRestOnCancel) {
            _pendingSetInfo.cancelRestOnCancel = false;
            import('./exercise-timer.js').then(m => m.cancelTimer());
        }
    };

    document.querySelectorAll('#set-log-popup .quick-adj').forEach(btn => {
        btn.onclick = () => {
            const delta = parseFloat(btn.dataset.delta);
            const targetInput = btn.previousElementSibling?.tagName === 'INPUT' ? btn.previousElementSibling : btn.nextElementSibling;
            if (targetInput) {
                let val = (parseFloat(targetInput.value) || 0) + delta;
                targetInput.value = val > 0 ? (Number.isInteger(val) ? val : parseFloat(val.toFixed(2))) : 0;
                targetInput.dispatchEvent(new Event('input'));
            }
        };
    });
}

let isFinishing = false;

/** Para el cronómetro que esté en marcha (descanso o ejercicio por tiempo) y quita su cuenta atrás. */
function stopAnyTimer() {
    import('./exercise-timer.js').then(m => m.cancelTimer()).catch(err => console.warn('No se pudo parar el cronómetro', err));
}

/** Cierra el entreno en curso sin guardarlo. */
function discardWorkout(refreshUI) {
    const routineId = state.activeWorkout?.routineId;
    state.activeWorkout = null;
    persistActiveWorkout();
    if (routineId) resetRoutineSeries(routineId, null, true);
    // Si había un descanso o un ejercicio por tiempo en marcha, se para
    stopAnyTimer();
    document.getElementById('workout-session-modal').style.display = 'none';
    if (refreshUI) refreshUI();
}

/**
 * Guarda el entrenamiento en el historial y lo cierra, sin pedir confirmación.
 * Si no tiene ninguna serie con datos no se guarda: se ofrece descartarlo.
 */
export async function finishWorkout(refreshUI) {
    if (!state.activeWorkout || isFinishing) return;
    if (!state.user || !state.user.uid) {
        alert("Espera a que cargue la sesión o inicia sesión para guardar.");
        return;
    }
    const current = state.activeWorkout;
    const hasSets = (current.exercises || []).some(ex =>
        (ex?.sets || []).some(s => Number(s?.reps) > 0 || Number(s?.weightKg) > 0));
    if (!hasSets) {
        const discard = await Utils.confirmAction(
            'No has anotado ninguna serie, así que no hay nada que guardar. ¿Quieres descartar este entreno?',
            'Entreno vacío', { okText: 'Descartar', cancelText: 'Seguir entrenando', isDanger: true });
        if (discard && state.activeWorkout === current) discardWorkout(refreshUI);
        return;
    }
    isFinishing = true;
    const finishedRoutineId = state.activeWorkout.routineId;
    try {
        // Resumen para el festejo: antes de guardar, para comparar con la sesión anterior y no con esta
        let summary = null;
        try { summary = buildWorkoutSummary(); } catch (e) { console.warn('No se pudo preparar el resumen', e); }
        const success = await saveWorkout(); // muestra "Entrenamiento guardado" o el error
        if (success) {
            // Los ejercicios agregados de esta rutina se quedan a la vista como "de la última vez"
            markExtrasDone(finishedRoutineId);
            state.activeWorkout = null;
            persistActiveWorkout();
            // Si había un descanso o un ejercicio por tiempo en marcha, se para
            stopAnyTimer();
            const sessionModal = document.getElementById('workout-session-modal');
            if (sessionModal) sessionModal.style.display = 'none';
            // Sonido de festejo y ventana de felicitación con los datos del entreno
            if (summary && summary.exercises.length > 0) celebrateWorkout(summary);
        }
    } finally {
        isFinishing = false;
        if (refreshUI) refreshUI();
    }
}

export async function startWorkout(routineId, refreshUI) {
    // Solo hay un entreno en curso: si otro tiene series anotadas, empezar este las perdería
    const current = state.activeWorkout;
    const setsDone = (current?.exercises || []).reduce((sum, ex) => sum + (ex?.sets?.length || 0), 0);
    if (setsDone > 0) {
        const ok = await Utils.confirmAction(
            `Tienes un entreno en curso en "${current.routineName}" con ${setsDone === 1 ? '1 serie anotada' : `${setsDone} series anotadas`}. Si empiezas otro, se perderá. Para guardarlo, cancela y termínalo primero.`,
            '¿Descartar el entreno en curso?',
            { okText: 'Descartar y empezar', isDanger: true });
        // Mientras se preguntaba, pudo terminarse o cambiar
        if (!ok || state.activeWorkout !== current) return;
    }

    const routine = state.routines.find(r => r.id === routineId);
    if (!routine) return;
    if (current) {
        stopAnyTimer();
        if (setsDone > 0) resetRoutineSeries(current.routineId, null, true);
    }
    // Los ejercicios agregados que se hicieron la última vez en esta rutina se quitan al iniciar
    const routineExercises = dropLastSessionExtras(routine);

    state.activeWorkout = {
        routineId: routine.id,
        routineName: routine.name,
        startedAt: FB.Timestamp.now(),
        currentExerciseIndex: 0,
        currentSetIndex: 0,
        exercises: routineExercises.map(ex => sessionExerciseFrom(ex))
    };

    // Al empezar, la rutina se despliega para ver los ejercicios que toca hacer
    state.expandedRoutines.add(routine.id);
    persistActiveWorkout();
    if (refreshUI) refreshUI();
    Utils.showToast("🚀 " + t('workout_in_progress'));
}

let _pendingSetInfo = null;

/**
 * Ejercicios por tiempo: segundos que se aguantaron en la serie anterior de este ejercicio
 * (en el entreno actual; para la primera serie, la misma serie del último entreno). 0 si no hay.
 */
export function getPreviousSetTime(exerciseId, setIndex) {
    const exS = state.activeWorkout?.exercises?.find(e => e.exerciseId === exerciseId);
    if (exS) {
        const prev = (exS.sets || [])
            .filter(s => (s.setIndex ?? 0) < setIndex && Number(s.reps) > 0)
            .sort((a, b) => (b.setIndex ?? 0) - (a.setIndex ?? 0))[0];
        if (prev) return Number(prev.reps);
    }
    const gid = exS?.exerciseGroupId || exerciseId;
    for (const log of state.workoutLogs || []) { // del más reciente al más antiguo
        const e = (log.exercises || []).find(x => (x.exerciseGroupId || x.exerciseId) === gid);
        if (e && e.sets && e.sets.length) {
            const s = e.sets.find(x => x.setIndex === setIndex) || e.sets[0];
            if (Number(s?.reps) > 0) return Number(s.reps);
        }
    }
    return 0;
}

/** Ejercicios por tiempo: al acabar el tiempo, el descanso empieza ya, antes de llenar los datos. */
function startRestForSet(exIndex, setIndex) {
    const exSession = state.activeWorkout?.exercises?.[exIndex];
    if (!exSession) return false;
    const isLastSetOfEx = setIndex === (parseInt(exSession.targetSets) || 0) - 1;
    const isLastEx = exIndex === state.activeWorkout.exercises.length - 1;
    if (isLastEx && isLastSetOfEx) return false; // tras la última serie no hay descanso
    const seconds = isLastSetOfEx ? exSession.restBetweenExercises : exSession.restBetweenSets;
    import('./exercise-timer.js').then(m => m.startTimer(seconds, isLastSetOfEx ? 'exercises' : 'sets'));
    return true;
}

/**
 * Abre la ventana para anotar la serie.
 * @param {object} options startRestNow: arrancar ya el descanso (al terminar el tiempo de un ejercicio por tiempo)
 */
export function openSetEditor(routineId, exerciseId, setIndex, options = {}) {
    if (!state.activeWorkout || !state.activeWorkout.exercises) return;
    const exIndex = state.activeWorkout.exercises.findIndex(e => e.exerciseId === exerciseId);
    
    if (exIndex === -1) {
        console.warn(`Exercise ${exerciseId} not found in active workout session.`);
        return;
    }

    const editOnly = !!options.editOnly;
    // Al corregir una serie ya hecha no se cambia la serie en curso
    if (!editOnly) {
        state.activeWorkout.currentExerciseIndex = exIndex;
        state.activeWorkout.currentSetIndex = setIndex;
    }

    let restStarted = false;
    setupSetEditorUI(routineId, exerciseId, setIndex, exIndex, (info) => {
        _pendingSetInfo = { ...info, editOnly };
    }, { editOnly });
    if (options.startRestNow && _pendingSetInfo) {
        restStarted = startRestForSet(exIndex, setIndex);
        _pendingSetInfo.restStarted = restStarted;
        // Ejercicio por repeticiones: si se cancela, la serie no se hizo y el descanso se quita
        _pendingSetInfo.cancelRestOnCancel = restStarted && !!options.cancelRestOnCancel;
    }
    // Ejercicio por tiempo cortado antes: se propone el tiempo real aguantado
    if (typeof options.actualSeconds === 'number' && options.actualSeconds >= 0) {
        const repsIn = document.getElementById('set-log-reps');
        if (repsIn) repsIn.value = options.actualSeconds;
    }
}

async function saveCurrentSet(refreshUI) {
    if (!state.activeWorkout || !_pendingSetInfo) return;

    const { routineId, exerciseId, setIndex, exIndex, restStarted, editOnly } = _pendingSetInfo;
    
    if (exIndex === -1 || !state.activeWorkout.exercises[exIndex]) {
        document.getElementById('set-log-popup').style.display = 'none';
        return;
    }

    const weight = parseFloat(document.getElementById('set-log-weight')?.value) || 0;
    const reps = parseInt(document.getElementById('set-log-reps').value) || 0;
    const partialReps = parseInt(document.getElementById('set-log-partial-reps')?.value) || 0;
    const notesIn = document.getElementById('set-log-notes');

    const session = state.activeWorkout;
    const currentExSession = session.exercises[exIndex];

    // Capture notes if it's the last set or if user typed something
    if (notesIn && !document.getElementById('set-log-notes-container').classList.contains('hidden')) {
        currentExSession.notes = notesIn.value.trim();
    }
    
    // 1. Record the set in activeWorkout
    const setRecord = { 
        weightKg: weight, 
        reps: reps, 
        partialReps: currentExSession.partialRepsEnabled ? partialReps : 0,
        createdAt: FB.Timestamp.now(), 
        setIndex 
    };
    // Update or add
    const existingIdx = currentExSession.sets.findIndex(s => s.setIndex === setIndex);
    // Al corregir una serie se mantiene la hora en que se hizo
    if (existingIdx !== -1 && editOnly && currentExSession.sets[existingIdx].createdAt) {
        setRecord.createdAt = currentExSession.sets[existingIdx].createdAt;
    }
    if (existingIdx !== -1) currentExSession.sets[existingIdx] = setRecord;
    else currentExSession.sets.push(setRecord);
    persistActiveWorkout();

    // La serie ya está anotada: la ventana se cierra sin esperar al servidor, que sin
    // internet no responde. Así tampoco se guarda dos veces al tocar de nuevo.
    document.getElementById('set-log-popup').style.display = 'none';
    _pendingSetInfo = null;

    // --- Real-time Base Weight & Reps Update ---
    // If the weight or reps used in the majority of completed sets differ from original base,
    // update the exercise definition immediately.
    const currentSets = currentExSession.sets;
    if (currentSets.length > 0) {
        const weightCounts = {};
        const repCounts = {};
        
        currentSets.forEach(s => {
            weightCounts[s.weightKg] = (weightCounts[s.weightKg] || 0) + 1;
            repCounts[s.reps] = (repCounts[s.reps] || 0) + 1;
        });

        const getDominant = (counts) => {
            let dominant = parseFloat(Object.keys(counts)[0]);
            let maxCount = 0;
            for (const [val, count] of Object.entries(counts)) {
                const num = parseFloat(val);
                if (count > maxCount || (count === maxCount && num > dominant)) {
                    dominant = num;
                    maxCount = count;
                }
            }
            return dominant;
        };

        const dominantWeight = getDominant(weightCounts);
        const dominantReps = getDominant(repCounts);

        const updates = {};
        if (dominantWeight !== currentExSession.targetWeight) {
            updates.weight = dominantWeight;
            currentExSession.targetWeight = dominantWeight;
        }
        // En ejercicios por tiempo NO se cambia la duración objetivo: si una serie se
        // corta antes (p. ej. 40 s de 60), las siguientes deben seguir siendo de 60 s
        if (currentExSession.trackingMode !== 'time' && dominantReps !== currentExSession.targetReps) {
            updates.reps = dominantReps;
            currentExSession.targetReps = dominantReps;
        }

        if (Object.keys(updates).length > 0) {
            import('./exercise-logic.js').then(m => m.updateExercise(routineId, exerciseId, updates))
                .catch(err => console.warn("Could not update baseline during session:", err));
        }
    }

    // 2. Mark dot as done in routine (for visual sync)
    const routine = state.routines.find(r => r.id === routineId);
    if (!routine || !routine.exercises) return;
    const exercise = routine.exercises.find(e => e.id === exerciseId);
    if (!exercise) return;
    let done = [...(exercise.doneSeries || [])];
    if (!done.includes(setIndex)) done.push(setIndex);
    
    const seriesMarked = import('./exercise-logic.js').then(m => m.updateExercise(routineId, exerciseId, { doneSeries: done }))
        .catch(err => console.warn("Could not mark series:", err));

    const isLastSetOfEx = setIndex === currentExSession.targetSets - 1;
    const isLastEx = exIndex === state.activeWorkout.exercises.length - 1;

    // Corrección de una serie ya hecha: solo se guardan los datos nuevos
    // (sin descanso, sin avanzar y sin terminar el entreno)
    if (editOnly) {
        Utils.showToast('✏️ Serie corregida');
        if (refreshUI) refreshUI();
        return;
    }

    // 3. Descanso (no hace falta tras la última serie del entrenamiento).
    // Si ya empezó al acabar el tiempo del ejercicio, no se reinicia.
    if (!restStarted && !(isLastEx && isLastSetOfEx)) {
        const timerSeconds = isLastSetOfEx ? currentExSession.restBetweenExercises : currentExSession.restBetweenSets;
        import('./exercise-timer.js').then(m => m.startTimer(timerSeconds, isLastSetOfEx ? 'exercises' : 'sets'));
    }

    // 4. Avanzar
    // Solo se termina solo si TODAS las series de TODOS los ejercicios están hechas
    const allSetsDone = state.activeWorkout.exercises.every(ex =>
        ex.sets.length >= (parseInt(ex.targetSets) || 0)
    );
    if (isLastEx && isLastSetOfEx && allSetsDone) {
        // ¡Última serie! Se guarda directamente en el historial
        // Se espera a que se marque la serie: si no, esa escritura podía llegar después
        // del desmarcado y dejar las series en verde
        if (refreshUI) refreshUI();
        await seriesMarked;
        // Mientras tanto se pudo terminar a mano o empezar otro
        if (state.activeWorkout === session) await finishWorkout(refreshUI);
        return;
    }
    if (isLastEx && isLastSetOfEx) {
        // Quedan series sin hacer: se queda en esta posición; "Terminar Entreno" guarda igual
    } else if (!isLastSetOfEx) {
        state.activeWorkout.currentSetIndex++;
    } else {
        state.activeWorkout.currentExerciseIndex++;
        state.activeWorkout.currentSetIndex = 0;
    }
    persistActiveWorkout();

    if (refreshUI) refreshUI();
}

export { openFinishWorkoutModal };