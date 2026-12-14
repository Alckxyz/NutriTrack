// "Ejercicios agregados": ejercicios del catálogo (📋 Mis Ejercicios) que no pertenecen
// a ninguna rutina, pero que se pueden añadir a la rutina que quieras, antes o durante
// el entreno.
//
// Cómo se guardan:
// - La lista va en el documento del usuario: users/{uid}.extraExercises [{ id }].
//   El id es el del catálogo (su exerciseGroupId), así el progreso es uno solo
//   aunque se haga en rutinas distintas. La configuración sale del catálogo.
// - Al añadir uno a una rutina se crea una copia normal dentro de la rutina
//   (routines/{id}/exercises) con isExtra: true. Así funciona igual que cualquier
//   otro ejercicio: círculos de series, cronómetro, historial y progresión.
// - extraState de esa copia:
//     'current' → añadido para el próximo entreno (o el de ahora)
//     'last'    → ya se hizo en el último entreno de esa rutina. Se sigue viendo hasta
//                 que vuelvas a iniciar esa rutina; al iniciarla se quita (salvo que
//                 pulses "Repetir").

import * as FB from './firebase-config.js';
import { state, persistActiveWorkout } from './state.js';
import * as Utils from './utils.js';

import { getEntry, addExistingToRoutine, ensureStored, openExercisePicker, entryIdOfInstance } from './exercise-library.js';

/** Ejercicios agregados con su configuración del catálogo. */
export function getExtras() {
    return (Array.isArray(state.extraExercises) ? state.extraExercises : [])
        .map(e => getEntry(e.id))
        .filter(Boolean)
        .sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' }));
}

function isInExtras(id) {
    return (state.extraExercises || []).some(e => e.id === id);
}

async function saveExtras(list) {
    if (!state.user) return;
    state.extraExercises = list;
    await FB.setDoc(FB.doc(FB.db, 'users', state.user.uid), { extraExercises: list }, { merge: true });
}

/** Añade un ejercicio del catálogo a la lista de agregados. */
async function addToExtras(entry) {
    if (isInExtras(entry.id)) return;
    await saveExtras([...(state.extraExercises || []), { id: entry.id }]);
    Utils.showToast(`⭐ «${entry.name}» está en tus ejercicios agregados`);
}

/** Lo quita de la lista de agregados (el ejercicio y su historial siguen en el catálogo). */
async function removeFromExtras(id) {
    // Los de la versión anterior guardaban aquí su configuración: se pasa al catálogo antes
    await ensureStored(id);
    await saveExtras((state.extraExercises || []).filter(e => e.id !== id));
    Utils.showToast('Quitado de ejercicios agregados');
}

// ---- En las rutinas ----

/** Ejercicio de la sesión de entreno a partir de un ejercicio de rutina (igual que al iniciar). */
export function sessionExerciseFrom(ex) {
    return {
        exerciseId: ex.id,
        exerciseName: ex.name,
        exerciseGroupId: ex.exerciseGroupId || ex.id,
        createdAt: FB.Timestamp.now(),
        type: ex.loadMode === 'bodyweight' ? 'bodyweight' : 'weighted',
        partialRepsEnabled: ex.partialRepsEnabled || false,
        loadMode: ex.loadMode || 'external_total',
        loadMultiplier: ex.loadMultiplier || 1,
        weightUnit: ex.weightUnit || 'kg',
        weightPerPlate: ex.weightPerPlate || null,
        trackingMode: ex.trackingMode || 'reps',
        bodyweightKg: state.weightEntries[0]?.weightKg || 70,
        sets: [],
        notes: '',
        targetSets: ex.sets,
        targetReps: ex.reps,
        targetWeight: ex.weight,
        restBetweenSets: ex.restBetweenSets,
        restBetweenExercises: ex.restBetweenExercises
    };
}

/** Añade un ejercicio agregado al final de la rutina (y al entreno, si está en curso en ella). */
export async function attachExtra(routineId, extra, refreshUI) {
    if (!state.user) return;
    try {
        const added = await addExistingToRoutine(routineId, extra, { isExtra: true, extraState: 'current' });
        if (!added) return;
        // Si ese ejercicio seguía a la vista en otra rutina (hecho la última vez), se quita de allí
        state.routines.forEach(r => {
            if (r.id === routineId) return;
            (r.exercises || []).forEach(ex => {
                if (ex.isExtra && ex.extraState === 'last' && entryIdOfInstance(ex) === extra.id) {
                    FB.deleteDoc(FB.doc(FB.db, 'users', state.user.uid, 'routines', r.id, 'exercises', ex.id))
                        .catch(err => console.warn('No se pudo quitar el agregado anterior', err));
                }
            });
        });
        // Entreno en curso en esta rutina: el ejercicio entra en la sesión al final
        if (state.activeWorkout && state.activeWorkout.routineId === routineId) {
            state.activeWorkout.exercises.push(sessionExerciseFrom(added));
            persistActiveWorkout();
        }
        Utils.showToast(`⭐ «${extra.name}» añadido a la rutina`);
        if (refreshUI) refreshUI();
    } catch (e) {
        console.error('No se pudo añadir el ejercicio agregado', e);
        Utils.showToast('❌ No se pudo añadir');
    }
}

/** Quita un ejercicio agregado de una rutina (y del entreno en curso). */
export async function detachExtra(routineId, exerciseId, refreshUI) {
    if (!state.user) return;
    const w = state.activeWorkout;
    const inSession = w && w.routineId === routineId
        ? w.exercises.findIndex(e => e.exerciseId === exerciseId) : -1;
    if (inSession !== -1) {
        const hasSets = (w.exercises[inSession].sets || []).length > 0;
        if (hasSets && !(await Utils.confirmAction('Este ejercicio ya tiene series anotadas en el entreno. Si lo quitas, se pierden. ¿Quitarlo?',
            'Quitar ejercicio agregado', { okText: 'Quitar', isDanger: true }))) return;
        w.exercises.splice(inSession, 1);
        // La posición actual no puede quedar fuera de la lista
        if (w.currentExerciseIndex > inSession) w.currentExerciseIndex--;
        else if (w.currentExerciseIndex === inSession) w.currentSetIndex = 0;
        w.currentExerciseIndex = Math.max(0, Math.min(w.currentExerciseIndex, w.exercises.length - 1));
        persistActiveWorkout();
    }
    try {
        await FB.deleteDoc(FB.doc(FB.db, 'users', state.user.uid, 'routines', routineId, 'exercises', exerciseId));
        if (refreshUI) refreshUI();
    } catch (e) { console.error('No se pudo quitar el ejercicio agregado', e); }
}

/** "Repetir": el agregado de la última vez se queda también para el próximo entreno. */
export async function keepExtra(routineId, exerciseId, refreshUI) {
    if (!state.user) return;
    try {
        await FB.updateDoc(FB.doc(FB.db, 'users', state.user.uid, 'routines', routineId, 'exercises', exerciseId),
            { extraState: 'current', doneSeries: [] });
        Utils.showToast('↺ Se queda para el próximo entreno');
        if (refreshUI) refreshUI();
    } catch (e) { console.error('No se pudo mantener el ejercicio agregado', e); }
}

/**
 * Cuando una rutina pasa a ser la "Próxima" (círculo verde), los agregados que se
 * hicieron la última vez en ella se quitan, igual que al iniciarla.
 */
const droppingFor = new Set();
export function dropLastExtrasOfNextRoutine(routines) {
    const next = (routines || []).find(r => r.id === state.selectedRoutineId);
    if (!next || droppingFor.has(next.id)) return;
    if (state.activeWorkout && state.activeWorkout.routineId === next.id) return;
    if (!(next.exercises || []).some(ex => ex.isExtra && ex.extraState === 'last')) return;
    droppingFor.add(next.id);
    dropLastSessionExtras(next);
    setTimeout(() => droppingFor.delete(next.id), 3000);
}

/**
 * Al iniciar el entreno: los agregados que se hicieron la última vez en esta rutina se
 * quitan. Devuelve los ejercicios con los que empieza el entreno.
 */
export function dropLastSessionExtras(routine) {
    const all = routine.exercises || [];
    const stale = all.filter(ex => ex.isExtra && ex.extraState === 'last');
    if (stale.length && state.user) {
        stale.forEach(ex => FB.deleteDoc(FB.doc(FB.db, 'users', state.user.uid, 'routines', routine.id, 'exercises', ex.id))
            .catch(err => console.warn('No se pudo quitar el agregado anterior', err)));
        routine.exercises = all.filter(ex => !stale.includes(ex));
    }
    return routine.exercises || [];
}

/** Al terminar el entreno: los agregados de esa rutina pasan a ser "de la última vez". */
export function markExtrasDone(routineId) {
    const routine = state.routines.find(r => r.id === routineId);
    if (!routine || !state.user) return;
    (routine.exercises || []).filter(ex => ex.isExtra && ex.extraState !== 'last').forEach(ex => {
        FB.updateDoc(FB.doc(FB.db, 'users', state.user.uid, 'routines', routineId, 'exercises', ex.id), { extraState: 'last' })
            .catch(err => console.warn('No se pudo marcar el agregado', err));
    });
}

// ---- Ventana para elegir un ejercicio agregado ----

function ensurePickerModal() {
    let modal = document.getElementById('extra-picker-modal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'extra-picker-modal';
    modal.className = 'modal';
    modal.innerHTML = `
        <div class="modal-content" style="max-width: 420px;">
            <span class="close-btn">&times;</span>
            <h2>⭐ Añadir ejercicio agregado</h2>
            <p id="extra-picker-hint" style="font-size: 0.8rem; color: var(--text-light); margin: 0.5rem 0;"></p>
            <div id="extra-picker-list" class="library-list" style="margin: 0.5rem 0 1rem 0; max-height: 380px; overflow-y: auto;"></div>
        </div>`;
    document.body.appendChild(modal);
    const close = () => { modal.style.display = 'none'; };
    modal.querySelector('.close-btn').onclick = close;
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    return modal;
}

export function openExtraPicker(routineId, refreshUI) {
    if (!state.user) return alert('Inicia sesión para añadir ejercicios');
    const routine = state.routines.find(r => r.id === routineId);
    if (!routine) return;
    const modal = ensurePickerModal();
    const list = modal.querySelector('#extra-picker-list');
    const hint = modal.querySelector('#extra-picker-hint');
    const inRoutine = new Set((routine.exercises || []).filter(e => e.isExtra && e.extraState !== 'last').map(entryIdOfInstance));
    const extras = [...getExtras()].sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' }));
    const active = state.activeWorkout && state.activeWorkout.routineId === routineId;
    hint.textContent = active
        ? 'Se añade al final del entreno que estás haciendo.'
        : `Se añade a «${routine.name || 'la rutina'}» para tu próximo entreno.`;
    list.innerHTML = '';

    if (extras.length === 0) {
        list.innerHTML = `<div style="padding: 16px; text-align: center; color: var(--text-light); font-size: 0.85rem;">
            Aún no tienes ejercicios agregados.<br>Elígelos en <strong>📋 Mis Ejercicios</strong> → ⭐ Ejercicios agregados.</div>`;
    }
    extras.forEach(extra => {
        const already = inRoutine.has(extra.id);
        const isTime = extra.trackingMode === 'time';
        const item = document.createElement('div');
        item.className = 'library-item';
        item.innerHTML = `
            <div class="library-item-info" style="flex: 1; min-width: 0;">
                <strong>${Utils.escapeHtml(extra.name || 'Ejercicio')}</strong><br>
                <small style="color: var(--text-light);">${extra.sets} series · ${extra.reps} ${isTime ? 'seg' : 'reps'}${extra.loadMode === 'bodyweight' ? '' : ` · ${extra.weight} ${extra.weightUnit === 'plates' ? 'placas' : 'kg'}`}</small>
            </div>
            <div class="library-item-actions">
                <button class="add-mini-btn" style="padding: 4px 10px;" ${already ? 'disabled' : ''}>${already ? 'Ya está' : '+ Añadir'}</button>
            </div>`;
        if (!already) {
            item.querySelector('button').onclick = async () => {
                modal.style.display = 'none';
                await attachExtra(routineId, extra, refreshUI);
            };
        }
        list.appendChild(item);
    });
    modal.style.display = 'block';
}

// ---- Sección dentro de "Mis Ejercicios" ----

export function renderExtrasSection(container, refreshUI, onChange) {
    if (!container) return;
    const extras = getExtras();
    const where = (id) => {
        const names = [];
        state.routines.forEach(r => {
            if ((r.exercises || []).some(ex => ex.isExtra && entryIdOfInstance(ex) === id && ex.extraState !== 'last')) names.push(r.name || 'Rutina');
        });
        return names;
    };
    container.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 6px;">
            <h3 style="font-size: 0.95rem; margin: 0;">⭐ Ejercicios agregados</h3>
            <button class="add-mini-btn add-extra-btn" style="padding: 4px 10px;">+ Añadir</button>
        </div>
        <p style="font-size: 0.72rem; color: var(--text-light); margin: 0 0 6px 0;">Elige ejercicios de tu lista para usarlos en la rutina que quieras con el botón «⭐ Agregado» de cada rutina.</p>
        <div class="extra-list library-list" style="margin-bottom: 0.75rem;"></div>`;
    const list = container.querySelector('.extra-list');
    if (extras.length === 0) {
        list.innerHTML = `<div style="padding: 10px; text-align: center; color: var(--text-light); font-size: 0.8rem;">Todavía no tienes ninguno.</div>`;
    }
    extras.forEach(extra => {
        const routines = where(extra.id);
        const isTime = extra.trackingMode === 'time';
        const item = document.createElement('div');
        item.className = 'library-item';
        item.innerHTML = `
            <div class="library-item-info" style="flex: 1; min-width: 0;">
                <strong>${Utils.escapeHtml(extra.name || 'Ejercicio')}</strong><br>
                <small style="color: var(--text-light);">${extra.sets} series · ${extra.reps} ${isTime ? 'seg' : 'reps'}${routines.length ? ` · En: ${routines.map(n => Utils.escapeHtml(n)).join(', ')}` : ''}</small>
            </div>
            <div class="library-item-actions">
                <button class="delete-btn remove-extra-btn" style="padding: 4px 8px;" title="Quitar de ejercicios agregados">✕</button>
            </div>`;
        item.querySelector('.remove-extra-btn').onclick = async () => {
            await removeFromExtras(extra.id);
            if (onChange) onChange();
            if (refreshUI) refreshUI();
        };
        list.appendChild(item);
    });
    container.querySelector('.add-extra-btn').onclick = () => openExercisePicker({
        title: '⭐ Añadir a ejercicios agregados',
        hint: 'Elige un ejercicio de tu lista. Conserva su historial de progreso.',
        isDisabled: (e) => isInExtras(e.id) ? 'Ya está' : '',
        onPick: async (entry) => {
            await addToExtras(entry);
            if (onChange) onChange();
            if (refreshUI) refreshUI();
        }
    });
}
