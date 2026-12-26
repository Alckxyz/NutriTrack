import { state, createDefaultUserData } from './state-base.js';
import * as FB from './firebase-config.js';
import { _rawFoods, updateMergedFoodList } from './state-logic-sync.js';
import { toMillis, showToast } from './utils.js';

let userDataListener = null;
let userFoodsListener = null;
let weightEntriesListener = null;
let routinesListener = null;
let workoutLogsListener = null;
let exerciseListeners = {};

// Lo último que se sabe que hay guardado, como texto: { campo: json } y { fecha: json }.
// null = todavía no han llegado los datos del usuario.
let savedFields = null;
let savedDays = {};
// ¿Se tocó el entrenamiento en curso desde que se abrió la app?
let workoutTouched = false;

/** ¿Ya llegaron los datos del usuario desde Firestore? */
export const isUserDataReady = () => savedFields !== null;

function rememberSaved(data) {
    const { dailyPlans, ...fields } = data || {};
    const toJson = (obj) => Object.fromEntries(Object.entries(obj || {}).map(([k, v]) => [k, JSON.stringify(v)]));
    savedFields = toJson(fields);
    savedDays = toJson(dailyPlans);
}

function defaultDailyMeals(date) {
    return [
        { id: 'm1-' + date, name: 'Desayuno', items: [] },
        { id: 'm2-' + date, name: 'Almuerzo', items: [] },
        { id: 'm3-' + date, name: 'Cena', items: [] }
    ];
}

/** Días cambiados. Los que solo se abrieron (comidas vacías por defecto) no cuentan. */
function changedDays() {
    return Object.fromEntries(Object.entries(state.dailyPlans).filter(([date, meals]) => {
        const json = JSON.stringify(meals);
        return json !== (savedDays[date] ?? JSON.stringify(defaultDailyMeals(date)));
    }));
}

/**
 * Las series marcadas solo tienen sentido durante un entreno. Al cargar la app,
 * si una rutina tiene series marcadas pero no hay entreno en curso en ella
 * (p. ej. se marcaron antes de esta versión), se desmarcan.
 * Solo se hace una vez por rutina al abrir, para no tocar un entreno que se
 * empiece en otro dispositivo mientras esta app está abierta.
 */
function clearStaleSeries(uid, routineId, exercises) {
    if (state.activeWorkout && state.activeWorkout.routineId === routineId) return;
    exercises
        .filter(ex => Array.isArray(ex.doneSeries) && ex.doneSeries.length > 0)
        .forEach(ex => {
            const ref = FB.doc(FB.db, 'users', uid, 'routines', routineId, 'exercises', ex.id);
            FB.updateDoc(ref, { doneSeries: [] }).catch(err => console.warn("No se pudieron desmarcar series:", err));
        });
}

function stopUserListeners() {
    [userDataListener, userFoodsListener, weightEntriesListener, routinesListener, workoutLogsListener]
        .forEach(unsub => { if (unsub) unsub(); });
    userDataListener = userFoodsListener = weightEntriesListener = routinesListener = workoutLogsListener = null;
    Object.values(exerciseListeners).forEach(unsub => unsub());
    exerciseListeners = {};
}

export function getCurrentMeals() {
    if (state.mode === 'standard') {
        const plan = state.standardPlans.find(p => p.id === state.currentStandardPlanId);
        if (plan) return plan.meals;
        
        // Fallback if currentStandardPlanId is missing
        if (state.standardPlans.length > 0) {
            state.currentStandardPlanId = state.standardPlans[0].id;
            return state.standardPlans[0].meals;
        }

        // Emergency fallback if no plans exist
        const defaultMeals = [
            { id: 'm1', name: 'Desayuno', items: [] },
            { id: 'm2', name: 'Almuerzo', items: [] },
            { id: 'm3', name: 'Cena', items: [] }
        ];
        state.standardPlans = [{ id: 'p1', name: 'Plan Principal', meals: defaultMeals }];
        state.currentStandardPlanId = 'p1';
        return defaultMeals;
    } else {
        const date = state.currentDate;
        if (!state.dailyPlans[date]) {
            state.dailyPlans[date] = defaultDailyMeals(date);
        }
        return state.dailyPlans[date];
    }
}

export function setCurrentMeals(newMeals) {
    if (state.mode === 'standard') {
        const plan = state.standardPlans.find(p => p.id === state.currentStandardPlanId);
        if (plan) plan.meals = newMeals;
    } else {
        state.dailyPlans[state.currentDate] = newMeals;
    }
}

export const saveState = async (callback) => {
    if (!state.user) {
        if (callback) callback();
        return;
    }

    // Sin los datos cargados se guardarían los valores vacíos encima de los reales
    if (!savedFields) {
        showToast("⏳ Tus datos aún se están cargando");
        if (callback) callback();
        return;
    }

    const uid = state.user.uid;
    const allData = {
        mode: state.mode,
        displayName: state.displayName,
        standardPlans: state.standardPlans,
        currentStandardPlanId: state.currentStandardPlanId,
        goals: state.goals,
        visibleMicros: state.visibleMicros || [],
        timerEnabled: state.timerEnabled,
        timerVolume: state.timerVolume ?? 80,
        timerVibrate: state.timerVibrate !== false,
        timerPhaseNotify: state.timerPhaseNotify === true,
        selectedRoutineId: state.selectedRoutineId || null,
        lastFinishedRoutineId: state.lastFinishedRoutineId || null,
        exercisePlans: state.exercisePlans || [],
        currentExercisePlanId: state.currentExercisePlanId || 'ep1'
    };

    // Solo se envía lo que cambió: así, lo hecho sin conexión en el teléfono no pisa
    // al sincronizar lo que se editó mientras tanto en otro dispositivo.
    const dataToSave = Object.fromEntries(
        Object.entries(allData).filter(([key, value]) => JSON.stringify(value) !== savedFields[key]));
    const days = changedDays();
    if (Object.keys(days).length > 0) dataToSave.dailyPlans = days;
    if (Object.keys(dataToSave).length === 0) {
        if (callback) callback();
        return;
    }

    try {
        const userDocRef = FB.doc(FB.db, 'users', uid);
        await FB.setDoc(userDocRef, dataToSave, { merge: true });
        if (callback) callback();
    } catch (error) {
        console.error("Firestore save failed:", error);
    }
};

/**
 * Guarda en Firebase el entrenamiento en curso (o lo borra si ya no hay).
 * Así sobrevive a una recarga de la página o al cambio de dispositivo.
 */
export async function persistActiveWorkout() {
    workoutTouched = true;
    // App Android: la notificación del entrenamiento sigue al estado actual
    import('./native-bridge.js').then(m => m.refreshWorkoutNotification()).catch(() => {});
    if (!state.user) return;
    const userDocRef = FB.doc(FB.db, 'users', state.user.uid);
    const value = state.activeWorkout ? state.activeWorkout : FB.deleteField();
    try {
        // updateDoc reemplaza el campo completo (setDoc con merge mezclaría series viejas)
        await FB.updateDoc(userDocRef, { activeWorkout: value });
    } catch (error) {
        if (error.code === 'not-found') {
            await FB.setDoc(userDocRef, { activeWorkout: state.activeWorkout || null }, { merge: true });
        } else {
            console.error("No se pudo guardar el entrenamiento en curso:", error);
        }
    }
}

/** Clave de Gemini: vale la de la cuenta. La versión 1.0.28 la guardaba solo en el dispositivo: se sube una vez. */
function syncGeminiKey(uid, data, fromCache) {
    state.geminiKey = data?.geminiKey || '';
    state.geminiUsage = data?.geminiUsage || null; // ver remainingUses en ai-food.js
    const oldPlace = 'nutritrack-gemini-key:' + uid;
    try {
        const old = localStorage.getItem(oldPlace);
        if (!old || fromCache) return;
        if (data?.geminiKey !== undefined) return localStorage.removeItem(oldPlace);
        state.geminiKey = old;
        FB.setDoc(FB.doc(FB.db, 'users', uid), { geminiKey: old }, { merge: true })
            .then(() => localStorage.removeItem(oldPlace))
            .catch(err => console.warn('Gemini key not moved:', err));
    } catch (e) { /* sin almacenamiento local no hay nada que mover */ }
}

/**
 * @param {object} options keepScreen: ya se está mostrando la última copia de este usuario
 *   (last-state.js); se deja en pantalla hasta que lleguen los datos. onReady: han llegado.
 */
export async function loadUserData(user, refreshUI, { keepScreen = false, onReady } = {}) {
    stopUserListeners();
    // Limpia los datos de la cuenta anterior (o de la sesión cerrada)
    if (!keepScreen) Object.assign(state, createDefaultUserData());
    state.user = user;
    state.geminiKey = '';
    state.geminiUsage = null;
    _rawFoods.personal = [];
    savedFields = null;
    savedDays = {};
    workoutTouched = false;

    if (!user) {
        updateMergedFoodList();
        if (refreshUI) refreshUI();
        return;
    }

    const userDocRef = FB.doc(FB.db, 'users', user.uid);
    let isFirstUserSnapshot = true;
    let serverChecked = false;
    // Se resuelve cuando ya se sabe si hay un entreno en curso
    let markUserDocReady;
    const userDocReady = new Promise(resolve => { markUserDocReady = resolve; });
    userDataListener = FB.onSnapshot(userDocRef, (snapshot) => {
        const data = snapshot.data();
        const { fromCache, hasPendingWrites } = snapshot.metadata;
        if (!data && fromCache) return; // sin conexión y sin copia: aún no se sabe nada
        rememberSaved(data);
        syncGeminiKey(user.uid, data, fromCache);
        // El entrenamiento en curso se recupera solo al cargar la página;
        // después manda la copia en memoria, que es la que se va modificando.
        if (isFirstUserSnapshot) {
            isFirstUserSnapshot = false;
            if (data && data.activeWorkout && data.activeWorkout.exercises) {
                const alreadyShown = keepScreen && state.activeWorkout;
                state.activeWorkout = data.activeWorkout;
                if (!alreadyShown) {
                    state.expandedRoutines.add(data.activeWorkout.routineId); // mostrar sus series
                    showToast("🏋️ Se recuperó tu entrenamiento en curso");
                }
            } else {
                state.activeWorkout = null;
            }
            // App Android: con entreno en curso muestra la notificación; sin él, la quita
            import('./native-bridge.js').then(m => m.refreshWorkoutNotification(true)).catch(() => {});
            markUserDocReady();
            if (onReady) onReady();
        } else if (!serverChecked && !fromCache && !hasPendingWrites && !workoutTouched) {
            // Se abrió con la copia del teléfono: si el entreno se empezó o terminó
            // en otro dispositivo, vale lo que dice el servidor
            const remote = data?.activeWorkout?.exercises ? data.activeWorkout : null;
            if (JSON.stringify(remote) !== JSON.stringify(state.activeWorkout)) {
                state.activeWorkout = remote;
                if (remote) state.expandedRoutines.add(remote.routineId);
                import('./native-bridge.js').then(m => m.refreshWorkoutNotification(true)).catch(() => {});
            }
        }
        if (!fromCache) serverChecked = true;
        if (data) {
            state.mode = data.mode || state.mode;
            state.displayName = data.displayName || user.displayName || '';

            // Migración: cuentas antiguas guardaban un único plan en "meals"
            if (data.standardPlans) {
                state.standardPlans = data.standardPlans;
            } else if (data.meals && data.meals.length > 0) {
                state.standardPlans = [{ id: 'p_migrated', name: 'Plan Principal', meals: data.meals }];
                state.currentStandardPlanId = 'p_migrated';
            }

            if (data.currentStandardPlanId) {
                state.currentStandardPlanId = data.currentStandardPlanId;
            }

            if (data.dailyPlans) state.dailyPlans = data.dailyPlans;
            if (data.goals) state.goals = data.goals;
            state.visibleMicros = data.visibleMicros || [];
            state.timerEnabled = data.timerEnabled !== undefined ? data.timerEnabled : true;
            state.timerVolume = typeof data.timerVolume === 'number' ? data.timerVolume : 80;
            state.timerVibrate = data.timerVibrate !== false;
            state.timerPhaseNotify = data.timerPhaseNotify === true;
            state.selectedRoutineId = data.selectedRoutineId || null;
            state.lastFinishedRoutineId = data.lastFinishedRoutineId || null;
            state.exercisePlans = data.exercisePlans || [{ id: 'ep1', name: 'Plan Principal' }];
            // Ejercicios agregados: no pertenecen a ninguna rutina (ver extra-exercises.js)
            state.extraExercises = Array.isArray(data.extraExercises) ? data.extraExercises : [];
            // Catálogo de ejercicios ("Mis Ejercicios"): ver exercise-library.js
            state.exerciseLibrary = Array.isArray(data.exerciseLibrary) ? data.exerciseLibrary : [];
            state.currentExercisePlanId = data.currentExercisePlanId || 'ep1';
            updateMergedFoodList();
            if (refreshUI) refreshUI();
        } else {
            state.displayName = user.displayName || '';
        }
    });

    const userFoodsCol = FB.collection(FB.db, 'users', user.uid, 'foods');
    userFoodsListener = FB.onSnapshot(userFoodsCol, (snapshot) => {
        _rawFoods.personal = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data(), source: 'user' }));
        // Con la copia del teléfono no: se repetiría al llegar la del servidor
        if (!snapshot.metadata.fromCache) snapshot.docs.forEach(async (docSnap) => {
            const data = docSnap.data();
            if (data.conversions && Array.isArray(data.conversions) && data.conversions.length > 0) {
                for (const c of data.conversions) {
                    const convCol = FB.collection(FB.db, 'foodList', docSnap.id, 'conversions');
                    await FB.addDoc(convCol, { ...c, ownerId: user.uid, createdAt: Date.now() });
                }
                const foodRef = FB.doc(FB.db, 'users', user.uid, 'foods', docSnap.id);
                await FB.updateDoc(foodRef, { conversions: FB.deleteField() });
            }
        });
        updateMergedFoodList();
        if (refreshUI) refreshUI();
    }, (err) => console.error("Personal foods sync error:", err));

    const routinesCol = FB.collection(FB.db, 'users', user.uid, 'routines');
    routinesListener = FB.onSnapshot(routinesCol, (snapshot) => {
        const newRoutines = snapshot.docs.map(doc => {
            const existing = state.routines.find(r => r.id === doc.id);
            return { id: doc.id, ...doc.data(), exercises: existing ? existing.exercises : [] };
        });
        // Client-side sorting based on 'order' field. 
        // Default to 0 so new items (with higher order) always go to the end.
        newRoutines.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

        const activeRoutineIds = new Set(newRoutines.map(r => r.id));
        Object.keys(exerciseListeners).forEach(rid => {
            if (!activeRoutineIds.has(rid)) {
                exerciseListeners[rid]();
                delete exerciseListeners[rid];
            }
        });

        newRoutines.forEach(routine => {
            if (!exerciseListeners[routine.id]) {
                const exCol = FB.collection(FB.db, 'users', user.uid, 'routines', routine.id, 'exercises');
                let firstExerciseSnapshot = true;
                exerciseListeners[routine.id] = FB.onSnapshot(exCol, (exSnapshot) => {
                    const exercises = exSnapshot.docs.map(edoc => ({ id: edoc.id, ...edoc.data() }));
                    if (firstExerciseSnapshot) {
                        firstExerciseSnapshot = false;
                        userDocReady.then(() => clearStaleSeries(user.uid, routine.id, exercises));
                    }
                    // Client-side sorting based on 'order' field.
                    // Default to 0 so new items (with higher order) always go to the end.
                    exercises.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
                    const idx = state.routines.findIndex(r => r.id === routine.id);
                    if (idx !== -1) state.routines[idx].exercises = exercises;
                    const localR = newRoutines.find(r => r.id === routine.id);
                    if (localR) localR.exercises = exercises;
                    if (refreshUI) refreshUI();
                });
            }
        });
        state.routines = newRoutines;
        if (refreshUI) refreshUI();
    }, (err) => console.error("Routines sync error:", err));

    const weightCol = FB.collection(FB.db, 'users', user.uid, 'weightEntries');
    const weightQuery = FB.query(weightCol, FB.orderBy('createdAt', 'desc'));
    weightEntriesListener = FB.onSnapshot(weightQuery, (snapshot) => {
        state.weightEntries = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        if (refreshUI) refreshUI();
    }, (err) => console.error("Weight entries sync error:", err));

    const logsCol = FB.collection(FB.db, 'users', user.uid, 'workoutLogs');
    const logsQuery = FB.query(logsCol, FB.orderBy('createdAt', 'desc'));
    workoutLogsListener = FB.onSnapshot(logsQuery, (snapshot) => {
        // Ordena en el cliente: los registros manuales antiguos guardaban la fecha
        // como número y Firestore los ordena aparte de los Timestamp.
        state.workoutLogs = snapshot.docs
            .map(doc => ({ id: doc.id, ...doc.data() }))
            .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        if (refreshUI) refreshUI();
    }, (err) => console.error("Workout logs sync error:", err));
}
