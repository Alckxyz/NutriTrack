// "Ejercicios agregados": ejercicios que no pertenecen a ninguna rutina, pero que se
// pueden añadir a la rutina que quieras, antes o durante el entreno.
//
// Cómo se guardan:
// - La lista (biblioteca) va en el documento del usuario: users/{uid}.extraExercises
//   [{ id, name, sets, reps, weight, ...configuración }]. El id es también su
//   exerciseGroupId, así el progreso es uno solo aunque se haga en rutinas distintas.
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

/** Campos de configuración que se guardan en la biblioteca y en las copias. */
const CONFIG_FIELDS = [
    'name', 'partialRepsEnabled', 'sets', 'reps', 'minReps', 'maxReps', 'weight',
    'weightUnit', 'weightPerPlate', 'trackingMode', 'timeMode', 'prepTime', 'stopDelay',
    'loadMode', 'loadMultiplier', 'restBetweenSets', 'restBetweenExercises'
];

function pickConfig(data) {
    const out = {};
    CONFIG_FIELDS.forEach(k => { if (data[k] !== undefined) out[k] = data[k]; });
    return out;
}

export function getExtras() {
    return Array.isArray(state.extraExercises) ? state.extraExercises : [];
}

export function isExtraGroup(groupId) {
    return getExtras().some(e => e.id === groupId);
}

async function saveExtras(list) {
    if (!state.user) return;
    state.extraExercises = list;
    const ref = FB.doc(FB.db, 'users', state.user.uid);
    await FB.setDoc(ref, { extraExercises: list }, { merge: true });
}

/** Crea o edita un ejercicio de la biblioteca (lo llama el formulario de ejercicio). */
export async function saveExtraFromForm(editId, data) {
    const config = pickConfig(data);
    const list = getExtras().map(e => ({ ...e }));
    if (editId) {
        const idx = list.findIndex(e => e.id === editId);
        if (idx === -1) return;
        list[idx] = { ...list[idx], ...config };
        await saveExtras(list);
        // Las copias que ya están en rutinas se actualizan también
        await syncCopies(editId, config);
        Utils.showToast('✅ Ejercicio agregado actualizado');
    } else {
        list.push({ id: Utils.uuidv4(), ...config, createdAt: Date.now() });
        await saveExtras(list);
        Utils.showToast('⭐ Ejercicio agregado creado');
    }
}

async function syncCopies(groupId, config) {
    if (!state.user) return;
    const ops = [];
    state.routines.forEach(r => (r.exercises || []).forEach(ex => {
        if (ex.isExtra && ex.exerciseGroupId === groupId) {
            ops.push(FB.updateDoc(FB.doc(FB.db, 'users', state.user.uid, 'routines', r.id, 'exercises', ex.id), config));
        }
    }));
    await Promise.all(ops).catch(err => console.warn('No se pudieron actualizar las copias', err));
}

/**
 * Durante el entreno se ajustan peso/reps base de un ejercicio; si es un agregado,
 * la biblioteca se actualiza también (la llama updateExercise).
 */
export function syncExtraLibrary(groupId, data) {
    const config = pickConfig(data);
    if (!Object.keys(config).length || !isExtraGroup(groupId)) return;
    const list = getExtras().map(e => e.id === groupId ? { ...e, ...config } : e);
    saveExtras(list).catch(err => console.warn('No se pudo actualizar el ejercicio agregado', err));
}

/** Borra un ejercicio de la biblioteca y lo quita de las rutinas (el historial se conserva). */
export async function deleteExtra(extra) {
    if (!state.user) return false;
    if (state.activeWorkout && (state.activeWorkout.exercises || []).some(e => e.exerciseGroupId === extra.id)) {
        Utils.showToast('⚠️ Está en el entreno en curso: termínalo antes de borrarlo');
        return false;
    }
    const ok = await Utils.confirmAction(
        `¿Borrar «${extra.name}» de tus ejercicios agregados? Se quitará de las rutinas donde esté añadido. Su historial de progreso se conserva.`,
        'Borrar ejercicio agregado', { okText: 'Borrar', isDanger: true });
    if (!ok) return false;
    const ops = [];
    state.routines.forEach(r => (r.exercises || []).forEach(ex => {
        if (ex.isExtra && ex.exerciseGroupId === extra.id) {
            ops.push(FB.deleteDoc(FB.doc(FB.db, 'users', state.user.uid, 'routines', r.id, 'exercises', ex.id)));
        }
    }));
    await Promise.all(ops).catch(err => console.warn('No se pudieron quitar las copias', err));
    await saveExtras(getExtras().filter(e => e.id !== extra.id));
    Utils.showToast('🗑️ Ejercicio agregado borrado');
    return true;
}

/** Quita de la biblioteca sin preguntar (lo usa el borrado completo de "Mis Ejercicios"). */
export async function forgetExtra(groupId) {
    if (!isExtraGroup(groupId)) return;
    await saveExtras(getExtras().filter(e => e.id !== groupId));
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
    const routine = state.routines.find(r => r.id === routineId);
    if (!routine) return;
    const maxOrder = (routine.exercises || []).reduce((m, e) => Math.max(m, e.order || 0), -1);
    const data = {
        ...pickConfig(extra),
        exerciseGroupId: extra.id,
        isExtra: true,
        extraState: 'current',
        order: maxOrder + 1,
        doneSeries: [],
        createdAt: FB.serverTimestamp()
    };
    try {
        const colRef = FB.collection(FB.db, 'users', state.user.uid, 'routines', routineId, 'exercises');
        const docRef = await FB.addDoc(colRef, data);
        // Entreno en curso en esta rutina: el ejercicio entra en la sesión al final
        if (state.activeWorkout && state.activeWorkout.routineId === routineId) {
            state.activeWorkout.exercises.push(sessionExerciseFrom({ ...data, id: docRef.id }));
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
    const inRoutine = new Set((routine.exercises || []).filter(e => e.isExtra && e.extraState !== 'last').map(e => e.exerciseGroupId));
    const extras = [...getExtras()].sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' }));
    const active = state.activeWorkout && state.activeWorkout.routineId === routineId;
    hint.textContent = active
        ? 'Se añade al final del entreno que estás haciendo.'
        : `Se añade a «${routine.name || 'la rutina'}» para tu próximo entreno.`;
    list.innerHTML = '';

    if (extras.length === 0) {
        list.innerHTML = `<div style="padding: 16px; text-align: center; color: var(--text-light); font-size: 0.85rem;">
            Aún no tienes ejercicios agregados.<br>Créalos en <strong>📋 Mis Ejercicios</strong>.</div>`;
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
    const extras = [...getExtras()].sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' }));
    const where = (id) => {
        const names = [];
        state.routines.forEach(r => {
            if ((r.exercises || []).some(ex => ex.isExtra && ex.exerciseGroupId === id && ex.extraState !== 'last')) names.push(r.name || 'Rutina');
        });
        return names;
    };
    container.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 6px;">
            <h3 style="font-size: 0.95rem; margin: 0;">⭐ Ejercicios agregados</h3>
            <button class="add-mini-btn new-extra-btn" style="padding: 4px 10px;">+ Nuevo</button>
        </div>
        <p style="font-size: 0.72rem; color: var(--text-light); margin: 0 0 6px 0;">No pertenecen a ninguna rutina: añádelos a la que quieras con el botón «⭐ Agregado» de cada rutina.</p>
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
            <div class="library-item-actions" style="display: flex; gap: 4px;">
                <button class="edit-btn-mini edit-extra" style="padding: 4px 8px;" title="Editar">✏️</button>
                <button class="delete-btn delete-extra" style="padding: 4px 8px;" title="Borrar">🗑️</button>
            </div>`;
        item.querySelector('.edit-extra').onclick = () => openExtraForm(extra);
        item.querySelector('.delete-extra').onclick = async () => {
            if (await deleteExtra(extra)) {
                if (onChange) onChange();
                if (refreshUI) refreshUI();
            }
        };
        list.appendChild(item);
    });
    container.querySelector('.new-extra-btn').onclick = () => openExtraForm(null);
}

/** Abre el formulario de ejercicio para crear o editar un agregado. */
function openExtraForm(extra) {
    import('./exercise-logic-exercise.js').then(m => m.openExtraExerciseForm(extra));
}
