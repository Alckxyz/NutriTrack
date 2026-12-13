// Catálogo de ejercicios ("Mis Ejercicios").
//
// Es el ÚNICO sitio donde se crean ejercicios. Las rutinas y los ejercicios agregados
// solo eligen ejercicios de este catálogo, así cada ejercicio conserva su historial de
// progresión esté donde esté.
//
// Qué hay en el catálogo:
// - Los guardados en users/{uid}.exerciseLibrary: [{ id, name, sets, reps, ...config, groupId? }]
// - Los que ya existían antes de esta versión (en rutinas, en ejercicios agregados o
//   solo en el historial). Se muestran igual; se guardan en exerciseLibrary la primera
//   vez que se editan.
//
// Historial: va por "grupo de progresión" (exerciseGroupId de cada sesión guardada).
// Normalmente el grupo de un ejercicio es su propio id. Si al reemplazar se eligió
// "mantener progresión" (solo se puede con un ejercicio sin historial), el ejercicio
// nuevo pasa a usar el grupo del anterior (groupId) como una variante: la gráfica
// empalma los dos y las sugerencias solo comparan las sesiones del ejercicio nuevo.
// Las copias en rutinas guardan libraryId para saber de qué ejercicio del catálogo son.

import * as FB from './firebase-config.js';
import { state, persistActiveWorkout } from './state.js';
import * as Utils from './utils.js';

/** Campos de configuración de un ejercicio. */
export const CONFIG_FIELDS = [
    'name', 'partialRepsEnabled', 'sets', 'reps', 'minReps', 'maxReps', 'weight',
    'weightUnit', 'weightPerPlate', 'trackingMode', 'timeMode', 'prepTime', 'stopDelay',
    'loadMode', 'loadMultiplier', 'restBetweenSets', 'restBetweenExercises'
];

export function pickConfig(data) {
    const out = {};
    CONFIG_FIELDS.forEach(k => { if (data && data[k] !== undefined) out[k] = data[k]; });
    return out;
}

const DEFAULTS = {
    sets: 3, reps: 10, minReps: null, maxReps: null, weight: 0, weightUnit: 'kg', weightPerPlate: null,
    trackingMode: 'reps', timeMode: 'single', prepTime: 10, stopDelay: 3, partialRepsEnabled: false,
    loadMode: 'external_total', loadMultiplier: 1, restBetweenSets: 60, restBetweenExercises: 120
};

const nameKey = (name) => String(name || '').trim().toLowerCase();

function groupIdOf(ex) {
    return String(ex.exerciseGroupId || ex.exerciseId || ex.id || '');
}

/** Grupo de progresión (historial) de un ejercicio del catálogo. */
export function groupOfEntry(entry) {
    return String(entry.groupId || entry.id);
}

/** ¿Esta copia de rutina es de este ejercicio del catálogo? */
export function instanceOfEntry(ex, entry) {
    if (ex.libraryId) return ex.libraryId === entry.id;
    // Copias anteriores a esta versión: mismo grupo y, si el grupo tiene variantes, mismo nombre
    if (groupIdOf(ex) !== groupOfEntry(entry)) return false;
    return !entry.groupId || nameKey(ex.name) === nameKey(entry.name);
}

/** Id del catálogo al que pertenece una copia de rutina. */
export function entryIdOfInstance(ex) {
    if (ex.libraryId) return ex.libraryId;
    const e = getLibrary().find(en => instanceOfEntry(ex, en));
    return e ? e.id : groupIdOf(ex);
}

/** Todos los ejercicios del catálogo: [{ id, name, ...config, stored }] ordenados por nombre. */
export function getLibrary() {
    const list = [];
    const usedIds = new Set();
    // ¿Ya hay un ejercicio para este grupo con este nombre?
    const covered = (gid, name) => list.some(e => groupOfEntry(e) === gid &&
        (!e.groupId || nameKey(e.name) === nameKey(name)) &&
        (nameKey(e.name) === nameKey(name) || !list.some(o => o !== e && groupOfEntry(o) === gid)));
    const add = (gid, data) => {
        // Si el id ya lo usa otro ejercicio (una variante antigua), se le da otro
        const id = usedIds.has(gid) ? `${gid}::${nameKey(data.name)}` : gid;
        if (usedIds.has(id)) return;
        usedIds.add(id);
        list.push({ ...DEFAULTS, ...data, id, groupId: id === gid ? undefined : gid, stored: false });
    };

    // 1. Guardados en el catálogo (mandan)
    (state.exerciseLibrary || []).forEach(e => {
        usedIds.add(e.id);
        list.push({ ...DEFAULTS, ...e, stored: true });
    });
    // 2. En rutinas (la configuración más reciente de cada ejercicio)
    const latest = new Map();
    state.routines.forEach(r => (r.exercises || []).forEach(ex => {
        if (ex.libraryId) return; // ya es de un ejercicio guardado
        const key = groupIdOf(ex) + '|' + nameKey(ex.name);
        const prev = latest.get(key);
        if (!prev || Utils.toMillis(ex.updatedAt || ex.createdAt) > Utils.toMillis(prev.updatedAt || prev.createdAt)) latest.set(key, ex);
    }));
    latest.forEach(ex => {
        const gid = groupIdOf(ex);
        if (!covered(gid, ex.name)) add(gid, pickConfig(ex));
    });
    // 3. Ejercicios agregados de la versión anterior (tenían su propia configuración)
    (state.extraExercises || []).forEach(e => {
        if (e && e.id && e.name && !covered(String(e.id), e.name)) add(String(e.id), pickConfig(e));
    });
    // 4. Solo en el historial (ya no están en ninguna rutina)
    (state.workoutLogs || []).forEach(log => (log.exercises || []).forEach(ex => {
        const gid = groupIdOf(ex);
        if (!gid || covered(gid, ex.exerciseName)) return;
        const sets = ex.sets || [];
        const last = sets[sets.length - 1] || {};
        add(gid, {
            name: ex.exerciseName || 'Ejercicio',
            sets: sets.length || DEFAULTS.sets,
            reps: Number(last.reps) || DEFAULTS.reps,
            weight: Number(last.weightKg) || 0,
            loadMode: ex.loadMode || DEFAULTS.loadMode,
            loadMultiplier: ex.loadMultiplier || 1,
            weightUnit: ex.weightUnit || 'kg',
            trackingMode: ex.trackingMode || 'reps',
            partialRepsEnabled: !!ex.partialRepsEnabled
        });
    }));
    return list
        .filter(e => e.name)
        .sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' }));
}

export function getEntry(id) {
    return getLibrary().find(e => e.id === id) || null;
}

/** ¿El ejercicio tiene sesiones guardadas? (contando solo las suyas, no las de otra variante) */
export function hasHistory(entry) {
    const gid = groupOfEntry(entry);
    return (state.workoutLogs || []).some(log => (log.exercises || []).some(ex =>
        groupIdOf(ex) === gid && (!entry.groupId || nameKey(ex.exerciseName) === nameKey(entry.name))));
}

/** Número de sesiones guardadas de un grupo de progresión. */
export function countGroupHistory(groupId) {
    return (state.workoutLogs || []).filter(log => (log.exercises || []).some(ex => groupIdOf(ex) === groupId)).length;
}

/**
 * Borra el historial de un grupo de progresión: se quita de cada entrenamiento guardado
 * (si un entrenamiento se queda sin ejercicios, se borra entero). El ejercicio sigue
 * en el catálogo y en las rutinas. Devuelve cuántas sesiones se borraron.
 */
export async function clearGroupHistory(groupId) {
    if (!state.user) return 0;
    const ops = [];
    let count = 0;
    (state.workoutLogs || []).forEach(log => {
        const exercises = log.exercises || [];
        if (!exercises.some(ex => groupIdOf(ex) === groupId)) return;
        count++;
        const remaining = exercises.filter(ex => groupIdOf(ex) !== groupId);
        const ref = FB.doc(FB.db, 'users', state.user.uid, 'workoutLogs', log.id);
        ops.push(remaining.length === 0 ? FB.deleteDoc(ref) : FB.updateDoc(ref, { exercises: remaining }));
        log.exercises = remaining; // la copia local se actualiza ya
    });
    await Promise.all(ops);
    state.workoutLogs = (state.workoutLogs || []).filter(log => (log.exercises || []).length > 0);
    return count;
}

/** Otros ejercicios que continúan la progresión de este (comparten su historial). */
function linkedVariants(entry) {
    return (state.exerciseLibrary || []).filter(e => e.id !== entry.id && e.groupId === groupOfEntry(entry));
}

function findByName(name, exceptId) {
    const key = nameKey(name);
    return getLibrary().find(e => e.id !== exceptId && nameKey(e.name) === key) || null;
}

async function saveLibrary(list) {
    if (!state.user) return;
    state.exerciseLibrary = list;
    await FB.setDoc(FB.doc(FB.db, 'users', state.user.uid), { exerciseLibrary: list }, { merge: true });
}

/** Guarda la configuración de un ejercicio en el catálogo (lo crea si no estaba guardado). */
async function storeEntry(id, fields) {
    const list = (state.exerciseLibrary || []).map(e => ({ ...e }));
    const idx = list.findIndex(e => e.id === id);
    if (idx !== -1) {
        list[idx] = { ...list[idx], ...fields };
    } else {
        const base = getEntry(id) || { ...DEFAULTS };
        const entry = { ...pickConfig(base), ...fields, id, createdAt: Date.now() };
        if (base.groupId && !entry.groupId) entry.groupId = base.groupId;
        list.push(entry);
    }
    await saveLibrary(list);
}

/** Si el ejercicio aún no está guardado en el catálogo, se guarda con su configuración actual. */
export async function ensureStored(id) {
    if ((state.exerciseLibrary || []).some(e => e.id === id)) return;
    if (!getEntry(id)) return;
    await storeEntry(id, {});
}

/**
 * Entreno en curso: el ejercicio de la sesión guarda su propia copia de los descansos,
 * las series, etc. (se copian al iniciar). Si se cambian a mitad del entreno, se pasan
 * también a la sesión para que valgan ya en la siguiente serie y no solo en el próximo entreno.
 * No se tocan peso ni reps objetivo: esos los ajusta la progresión al guardar cada serie.
 * @param {Set<string>} exerciseIds ids de las copias de rutina que cambiaron
 */
export function applyConfigToActiveWorkout(exerciseIds, config) {
    const w = state.activeWorkout;
    if (!w || !Array.isArray(w.exercises)) return;
    const map = {
        restBetweenSets: 'restBetweenSets',
        restBetweenExercises: 'restBetweenExercises',
        sets: 'targetSets',
        name: 'exerciseName',
        partialRepsEnabled: 'partialRepsEnabled',
        loadMode: 'loadMode',
        loadMultiplier: 'loadMultiplier',
        weightUnit: 'weightUnit',
        weightPerPlate: 'weightPerPlate',
        trackingMode: 'trackingMode'
    };
    let changed = false;
    w.exercises.forEach(sessionEx => {
        if (!exerciseIds.has(sessionEx.exerciseId)) return;
        Object.entries(map).forEach(([from, to]) => {
            if (config[from] !== undefined && sessionEx[to] !== config[from]) {
                sessionEx[to] = config[from];
                changed = true;
            }
        });
        if (config.loadMode !== undefined) sessionEx.type = config.loadMode === 'bodyweight' ? 'bodyweight' : 'weighted';
    });
    if (changed) persistActiveWorkout();
}

/** Pone la configuración en todas las copias del ejercicio que hay en las rutinas. */
async function syncRoutineCopies(entry, config) {
    if (!state.user) return;
    const ops = [];
    const ids = new Set();
    state.routines.forEach(r => (r.exercises || []).forEach(ex => {
        if (instanceOfEntry(ex, entry)) {
            ids.add(ex.id);
            ops.push(FB.updateDoc(FB.doc(FB.db, 'users', state.user.uid, 'routines', r.id, 'exercises', ex.id),
                { ...config, libraryId: entry.id, updatedAt: FB.serverTimestamp() }));
        }
    }));
    applyConfigToActiveWorkout(ids, config);
    await Promise.all(ops).catch(err => console.warn('No se pudieron actualizar las rutinas', err));
}

/**
 * Crea o edita un ejercicio del catálogo (lo llama el formulario de ejercicio).
 * Devuelve false si el nombre ya lo usa otro ejercicio.
 */
export async function saveLibraryFromForm(editId, data) {
    const config = pickConfig(data);
    const dup = findByName(config.name, editId || null);
    if (dup) {
        Utils.showToast(`⚠️ Ya existe un ejercicio llamado «${dup.name}»`);
        return false;
    }
    if (editId) {
        const before = getEntry(editId);
        await storeEntry(editId, config);
        if (before) await syncRoutineCopies(before, config);
        Utils.showToast('✅ Ejercicio actualizado');
    } else {
        const list = (state.exerciseLibrary || []).map(e => ({ ...e }));
        list.push({ ...config, id: Utils.uuidv4(), createdAt: Date.now() });
        await saveLibrary(list);
        Utils.showToast('✅ Ejercicio creado');
    }
    return true;
}

/**
 * Durante el entreno (o al editar en una rutina) cambia la configuración de una copia:
 * si su ejercicio está guardado en el catálogo, se actualiza también (la llama updateExercise).
 */
export function syncLibraryConfig(instance, data) {
    const config = pickConfig(data);
    if (!Object.keys(config).length) return;
    const stored = (state.exerciseLibrary || []).find(e => instanceOfEntry(instance, { ...DEFAULTS, ...e }));
    if (!stored) return; // los antiguos salen de las rutinas
    storeEntry(stored.id, config).catch(err => console.warn('No se pudo actualizar el catálogo', err));
}

/** Quita el ejercicio del catálogo (lo usa el borrado completo de "Mis Ejercicios"). */
export async function forgetFromLibrary(groupId) {
    // Se borra el grupo entero: el ejercicio y sus variantes
    const gone = getLibrary().filter(e => groupOfEntry(e) === groupId).map(e => e.id);
    if ((state.exerciseLibrary || []).some(e => gone.includes(e.id))) {
        await saveLibrary((state.exerciseLibrary || []).filter(e => !gone.includes(e.id)));
    }
    if ((state.extraExercises || []).some(e => gone.includes(e.id) || e.id === groupId)) {
        state.extraExercises = state.extraExercises.filter(e => !gone.includes(e.id) && e.id !== groupId);
        await FB.setDoc(FB.doc(FB.db, 'users', state.user.uid), { extraExercises: state.extraExercises }, { merge: true });
    }
}

// ---- Rutinas: añadir o reemplazar con un ejercicio del catálogo ----

/** Datos de una copia de rutina del ejercicio del catálogo. */
function instanceData(entry) {
    const gid = groupOfEntry(entry);
    return {
        ...DEFAULTS,
        ...pickConfig(entry),
        exerciseGroupId: gid,
        libraryId: entry.id,
        // Variante de otro ejercicio: las sugerencias solo comparan sus propias sesiones
        isVariantChange: gid !== entry.id
    };
}

/** Añade un ejercicio del catálogo al final de la rutina, con su historial. */
export async function addExistingToRoutine(routineId, entry, extraFields = {}) {
    if (!state.user) return null;
    const routine = state.routines.find(r => r.id === routineId);
    if (!routine) return null;
    const maxOrder = (routine.exercises || []).reduce((m, e) => Math.max(m, e.order || 0), -1);
    const data = {
        ...instanceData(entry),
        order: maxOrder + 1,
        doneSeries: [],
        createdAt: FB.serverTimestamp(),
        ...extraFields
    };
    const colRef = FB.collection(FB.db, 'users', state.user.uid, 'routines', routineId, 'exercises');
    const docRef = await FB.addDoc(colRef, data);
    return { ...data, id: docRef.id };
}

/**
 * "Mantener progresión": el ejercicio (sin historial) continúa el historial del otro.
 * Se guarda en el catálogo y se actualizan las copias que ya tuviera en otras rutinas.
 */
async function linkToGroup(entry, groupId) {
    const before = { ...entry };
    await storeEntry(entry.id, { groupId });
    const ops = [];
    state.routines.forEach(r => (r.exercises || []).forEach(ex => {
        if (instanceOfEntry(ex, before)) {
            ops.push(FB.updateDoc(FB.doc(FB.db, 'users', state.user.uid, 'routines', r.id, 'exercises', ex.id),
                { exerciseGroupId: groupId, libraryId: entry.id, isVariantChange: true }));
        }
    }));
    await Promise.all(ops).catch(err => console.warn('No se pudieron enlazar las copias', err));
    return { ...entry, groupId };
}

/** Cambia un ejercicio de la rutina por otro del catálogo (en el mismo sitio). */
export async function replaceWithExisting(routineId, oldExId, entry, keepProgression = false) {
    if (!state.user) return;
    const routine = state.routines.find(r => r.id === routineId);
    const oldEx = routine?.exercises?.find(e => e.id === oldExId);
    if (!oldEx) return;
    if (state.activeWorkout && state.activeWorkout.routineId === routineId &&
        state.activeWorkout.exercises.some(e => e.exerciseId === oldExId && (e.sets || []).length > 0)) {
        Utils.showToast('⚠️ Ya tiene series anotadas en el entreno en curso');
        return;
    }
    // Solo un ejercicio sin historial puede continuar el del anterior
    if (keepProgression && !hasHistory(entry) && !entry.groupId) {
        entry = await linkToGroup(entry, groupIdOf(oldEx));
    }
    const colRef = FB.collection(FB.db, 'users', state.user.uid, 'routines', routineId, 'exercises');
    const data = {
        ...instanceData(entry),
        order: oldEx.order ?? 0,
        doneSeries: [],
        createdAt: FB.serverTimestamp()
    };
    // Un ejercicio agregado sigue siendo agregado al reemplazarlo
    if (oldEx.isExtra) { data.isExtra = true; data.extraState = oldEx.extraState || 'current'; }
    const docRef = await FB.addDoc(colRef, data);
    await FB.deleteDoc(FB.doc(FB.db, 'users', state.user.uid, 'routines', routineId, 'exercises', oldExId));
    // Entreno en curso: la sesión apunta al ejercicio nuevo
    const w = state.activeWorkout;
    if (w && w.routineId === routineId) {
        const i = w.exercises.findIndex(e => e.exerciseId === oldExId);
        if (i !== -1) {
            const { sessionExerciseFrom } = await import('./extra-exercises.js');
            w.exercises[i] = sessionExerciseFrom({ ...data, id: docRef.id });
            persistActiveWorkout();
        }
    }
    Utils.showToast(`⇄ Cambiado por «${entry.name}»`);
}

// ---- Ventana para elegir un ejercicio del catálogo ----

function ensurePicker() {
    let modal = document.getElementById('exercise-picker-modal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'exercise-picker-modal';
    modal.className = 'modal';
    modal.innerHTML = `
        <div class="modal-content" style="max-width: 420px;">
            <span class="close-btn">&times;</span>
            <h2 class="picker-title"></h2>
            <p class="picker-hint" style="font-size: 0.8rem; color: var(--text-light); margin: 0.5rem 0;"></p>
            <input type="text" class="picker-search" placeholder="Buscar ejercicio..." style="width: 100%; margin-bottom: 0.5rem;">
            <div class="picker-list library-list" style="margin: 0.5rem 0 1rem 0; max-height: 360px; overflow-y: auto;"></div>
            <p style="font-size: 0.72rem; color: var(--text-light); margin: 0;">¿No está en la lista? Créalo en <strong>📋 Mis Ejercicios</strong>.</p>
        </div>`;
    document.body.appendChild(modal);
    const close = () => { modal.style.display = 'none'; };
    modal.querySelector('.close-btn').onclick = close;
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    return modal;
}

function summary(e) {
    const isTime = e.trackingMode === 'time';
    const weight = e.loadMode === 'bodyweight' ? '' : ` · ${e.weight} ${e.weightUnit === 'plates' ? 'placas' : 'kg'}`;
    return `${e.sets} series · ${e.reps} ${isTime ? 'seg' : 'reps'}${weight}`;
}

/**
 * Abre la lista del catálogo para elegir un ejercicio.
 * @param {object} opts { title, hint, isDisabled(entry) → texto si no se puede elegir, onPick(entry) }
 */
export function openExercisePicker({ title, hint, isDisabled, onPick }) {
    if (!state.user) return alert('Inicia sesión para elegir ejercicios');
    const modal = ensurePicker();
    // Por encima de otras ventanas abiertas (p. ej. "Mis Ejercicios")
    modal.style.zIndex = '2000';
    modal.querySelector('.picker-title').textContent = title || 'Elegir ejercicio';
    modal.querySelector('.picker-hint').textContent = hint || '';
    const search = modal.querySelector('.picker-search');
    const list = modal.querySelector('.picker-list');
    const library = getLibrary();

    const render = () => {
        const q = search.value.trim().toLowerCase();
        const items = library.filter(e => !q || (e.name || '').toLowerCase().includes(q));
        list.innerHTML = '';
        if (items.length === 0) {
            list.innerHTML = `<div style="padding: 16px; text-align: center; color: var(--text-light); font-size: 0.85rem;">${library.length ? 'Ningún ejercicio coincide.' : 'Aún no tienes ejercicios. Créalos en 📋 Mis Ejercicios.'}</div>`;
            return;
        }
        items.forEach(entry => {
            const blocked = isDisabled ? isDisabled(entry) : '';
            const item = document.createElement('div');
            item.className = 'library-item';
            item.innerHTML = `
                <div class="library-item-info" style="flex: 1; min-width: 0;">
                    <strong>${Utils.escapeHtml(entry.name)}</strong><br>
                    <small style="color: var(--text-light);">${summary(entry)}</small>
                </div>
                <div class="library-item-actions">
                    <button class="add-mini-btn" style="padding: 4px 10px;" ${blocked ? 'disabled' : ''}>${blocked ? Utils.escapeHtml(blocked) : 'Elegir'}</button>
                </div>`;
            if (!blocked) {
                item.querySelector('button').onclick = async () => {
                    modal.style.display = 'none';
                    await onPick(entry);
                };
            }
            list.appendChild(item);
        });
    };
    search.value = '';
    search.oninput = render;
    render();
    modal.style.display = 'block';
}

/** "Añadir ejercicio" de una rutina: se elige uno del catálogo. */
export function pickExerciseForRoutine(routineId, refreshUI) {
    const routine = state.routines.find(r => r.id === routineId);
    if (!routine) return;
    const inRoutine = new Set((routine.exercises || []).filter(e => !(e.isExtra && e.extraState === 'last')).map(entryIdOfInstance));
    openExercisePicker({
        title: 'Añadir ejercicio',
        hint: `Elige un ejercicio para «${routine.name || 'la rutina'}». Conserva su historial de progreso.`,
        isDisabled: (e) => inRoutine.has(e.id) ? 'Ya está' : '',
        onPick: async (entry) => {
            try {
                await addExistingToRoutine(routineId, entry);
                Utils.showToast(`✅ «${entry.name}» añadido`);
                if (refreshUI) refreshUI();
            } catch (err) {
                console.error('No se pudo añadir el ejercicio', err);
                Utils.showToast('❌ No se pudo añadir');
            }
        }
    });
}

/**
 * "⇄ Reemplazar" en una rutina: se elige otro ejercicio del catálogo.
 * Si el elegido no tiene historial, se pregunta si debe mantener la progresión del anterior.
 */
export function pickReplacement(routineId, oldExId, refreshUI) {
    const routine = state.routines.find(r => r.id === routineId);
    const oldEx = routine?.exercises?.find(e => e.id === oldExId);
    if (!oldEx) return;
    const inRoutine = new Set((routine.exercises || []).map(entryIdOfInstance));
    openExercisePicker({
        title: `Reemplazar «${oldEx.name}»`,
        hint: 'Elige el ejercicio que lo sustituye. Si es nuevo (sin historial), podrás mantener la progresión del anterior.',
        isDisabled: (e) => inRoutine.has(e.id) ? 'Ya está' : '',
        onPick: async (entry) => {
            try {
                let keep = false;
                // Solo puede continuar la progresión un ejercicio propio (no una variante de otro)
                // al que nadie más siga
                const canLink = !entry.groupId && linkedVariants(entry).length === 0;
                if (canLink && !hasHistory(entry)) {
                    keep = await Utils.confirmAction(
                        `«${entry.name}» todavía no tiene historial. ¿Quieres que continúe la progresión de «${oldEx.name}»? Su gráfica seguirá desde donde la dejó «${oldEx.name}».`,
                        'Mantener progresión', { okText: 'Sí, mantener', cancelText: 'No, empezar de cero' });
                } else if (canLink) {
                    // Ya tiene historial: para continuar la progresión hay que borrarlo antes
                    const sessions = countGroupHistory(groupOfEntry(entry));
                    const clear = await Utils.confirmAction(
                        `«${entry.name}» ya tiene historial (${sessions} ${sessions === 1 ? 'sesión' : 'sesiones'}). Para que continúe la progresión de «${oldEx.name}» hay que borrar ese historial y empezará como un ejercicio nuevo. ¿Borrar su historial y continuar la progresión? Si eliges no, se cambia conservando su propio historial.`,
                        'Tiene historial', { okText: 'Borrar historial y continuar', cancelText: 'No, conservar su historial', isDanger: true });
                    if (clear) {
                        await clearGroupHistory(groupOfEntry(entry));
                        keep = true;
                    }
                }
                await replaceWithExisting(routineId, oldExId, entry, keep);
                if (refreshUI) refreshUI();
            } catch (err) {
                console.error('No se pudo reemplazar el ejercicio', err);
                Utils.showToast('❌ No se pudo reemplazar');
            }
        }
    });
}
