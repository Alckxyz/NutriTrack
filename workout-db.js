import { state, saveState } from './state.js';
import { updateExercise } from './exercise-logic-exercise.js';
import { resetRoutineSeries } from './exercise-logic-routine.js';
import * as FB from './firebase-config.js';
import * as Utils from './utils.js';

/**
 * Handles the persistence of a completed workout session to Firestore.
 */
export async function saveWorkout() {
    if (!state.user || !state.user.uid) {
        alert("Debes iniciar sesión antes de guardar el entrenamiento");
        return false;
    }

    const uid = state.user.uid;
    if (!state.activeWorkout) return false;
    
    try {
        const colRef = FB.collection(FB.db, 'users', uid, 'workoutLogs');
        
        // Clean up: filter out nulls, convert types, handle undefineds to prevent Firestore errors
        const filteredExercises = (state.activeWorkout.exercises || [])
            .filter(ex => ex && ex.sets && ex.sets.length > 0)
            .map(ex => {
                const cleanSets = (ex.sets || [])
                    .filter(s => s !== null && s !== undefined)
                    .map(s => ({
                        weightKg: Number(s.weightKg) || 0,
                        reps: Number(s.reps) || 0,
                        partialReps: Number(s.partialReps) || 0,
                        setIndex: Number(s.setIndex) || 0,
                        createdAt: s.createdAt || FB.Timestamp.now()
                    }))
                    .filter(s => s.reps > 0 || s.weightKg > 0); // Remove empty sets

                if (cleanSets.length === 0) return null;

                return {
                    exerciseId: String(ex.exerciseId || ''),
                    exerciseName: String(ex.exerciseName || 'Ejercicio'),
                    exerciseGroupId: String(ex.exerciseGroupId || ex.exerciseId || ''),
                    loadMode: String(ex.loadMode || 'external_total'),
                    loadMultiplier: Number(ex.loadMultiplier) || 1,
                    weightUnit: String(ex.weightUnit || 'kg'),
                    trackingMode: String(ex.trackingMode || 'reps'),
                    partialRepsEnabled: !!ex.partialRepsEnabled,
                    createdAt: ex.createdAt || FB.Timestamp.now(),
                    notes: String(ex.notes || ''),
                    sets: cleanSets
                };
            })
            .filter(ex => ex !== null);
        
        const workoutData = {
            routineId: String(state.activeWorkout.routineId || ''),
            routineName: String(state.activeWorkout.routineName || 'Rutina'),
            exercises: filteredExercises,
            startedAt: state.activeWorkout.startedAt,
            createdAt: FB.serverTimestamp()
        };

        await FB.addDoc(colRef, workoutData);
        
        // Update routine with final dominant weights (handles cases where weights were manually edited in the final modal)
        const routineId = state.activeWorkout.routineId;
        for (const exSession of filteredExercises) {
            const exerciseId = exSession.exerciseId;
            const weightCounts = {};
            exSession.sets.forEach(s => {
                weightCounts[s.weightKg] = (weightCounts[s.weightKg] || 0) + 1;
            });
            let dominantWeight = exSession.sets[0].weightKg;
            let maxCount = 0;
            for (const [w, count] of Object.entries(weightCounts)) {
                const weightNum = parseFloat(w);
                if (count > maxCount || (count === maxCount && weightNum > dominantWeight)) {
                    dominantWeight = weightNum;
                    maxCount = count;
                }
            }
            
            await updateExercise(routineId, exerciseId, { weight: dominantWeight })
                .catch(err => console.warn("Could not update base weight", err));
        }

        // Update last finished routine indicator and reset previous routine series
        const previousRoutineId = state.lastFinishedRoutineId;
        const currentRoutineId = state.activeWorkout.routineId;

        // Las series marcadas se desmarcan al terminar, listas para el próximo entreno
        await resetRoutineSeries(currentRoutineId, null, true);
        if (previousRoutineId && previousRoutineId !== currentRoutineId) {
            await resetRoutineSeries(previousRoutineId, null, true);
        }

        state.lastFinishedRoutineId = currentRoutineId;

        // El círculo verde pasa a la rutina siguiente del mismo plan (tras la última, vuelve a la primera)
        const finishedRoutine = state.routines.find(r => r.id === currentRoutineId);
        const planId = finishedRoutine?.planId || 'ep1';
        const planRoutines = state.routines.filter(r => (r.planId || 'ep1') === planId);
        const finishedIdx = planRoutines.findIndex(r => r.id === currentRoutineId);
        if (finishedIdx !== -1 && planRoutines.length > 0) {
            state.selectedRoutineId = planRoutines[(finishedIdx + 1) % planRoutines.length].id;
        }

        await saveState();

        Utils.showToast("✅ " + ("Entrenamiento guardado"));
        return true;
    } catch (error) {
        console.error("Error saving workout log:", error);
        if (error.code === 'permission-denied') {
            alert("Error de permisos: Asegúrate de estar autenticado correctamente.");
        } else {
            alert("Error al guardar: " + (error.message || error));
        }
        return false;
    }
}