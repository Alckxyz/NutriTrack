import { toLocalDateString } from './utils.js';

/**
 * Datos propios del usuario. Se usan al iniciar y al cerrar sesión,
 * para que no queden en pantalla los datos de la cuenta anterior.
 */
export function createDefaultUserData() {
    return {
        displayName: '',
        mode: 'standard', // 'standard' o 'daily'
        standardPlans: [
            {
                id: 'p1',
                name: 'Plan Principal',
                meals: [
                    { id: 'm1', name: 'Desayuno', items: [] },
                    { id: 'm2', name: 'Almuerzo', items: [] },
                    { id: 'm3', name: 'Cena', items: [] }
                ]
            }
        ],
        currentStandardPlanId: 'p1',
        dailyPlans: {}, // { "YYYY-MM-DD": [comidas...] }
        weightEntries: [],
        routines: [],
        exercisePlans: [{ id: 'ep1', name: 'Plan Principal' }],
        extraExercises: [], // Ejercicios agregados (se añaden a la rutina que quieras)
        exerciseLibrary: [], // Catálogo de ejercicios: el único sitio donde se crean
        currentExercisePlanId: 'ep1',
        workoutLogs: [],
        activeWorkout: null, // Sesión de entrenamiento en curso (se guarda en Firebase)
        selectedRoutineId: null,
        lastFinishedRoutineId: null,
        visibleMicros: [], // Micronutrientes visibles en el resumen
        timerEnabled: true,
        timerVolume: 80, // Volumen del pitido del cronómetro (0-100)
        timerVibrate: true, // App Android: vibrar con la alarma de fin de descanso
        timerPhaseNotify: false, // App Android: avisos al terminar la preparación, el ejercicio y el descanso
        goals: {
            calories: 0,
            protein: 0,
            carbs: 0,
            fat: 0,
            fiber: 0,
            mode: 'manual'
        }
    };
}

export const state = {
    user: null,
    currentDate: toLocalDateString(),
    foodList: [],
    librarySort: 'name',
    clipboard: null,
    foodConversions: {}, // { foodId: [{name, grams, originalQty, totalWeight}, ...] }
    expandedRoutines: new Set(), // Rutinas desplegadas (solo en memoria)
    ...createDefaultUserData()
};
