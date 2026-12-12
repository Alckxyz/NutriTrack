// "Mis ejercicios": lista de todos los ejercicios añadidos a las rutinas, con
// opción de borrarlos por completo.
//
// Borrar un ejercicio elimina:
// - el ejercicio de TODAS las rutinas donde aparece (comparten la misma progresión),
// - su rastro en el historial de entrenamientos (los datos de la gráfica de progresión);
//   si un entrenamiento se queda sin ejercicios, se borra ese entrenamiento entero.
// No queda nada del ejercicio en la base de datos.
//
// También aparecen ejercicios antiguos que el usuario ya no usa, para poder limpiarlos:
// - los que ya no están en ninguna rutina pero dejaron historial de progresión;
// - los que quedaron guardados dentro de rutinas ya borradas (antes, al borrar una
//   rutina, sus ejercicios se quedaban en la base de datos). Se buscan en las rutinas
//   que aparecen en el historial de entrenamientos.

import * as FB from './firebase-config.js';
import { state } from './state.js';
import { t } from './i18n.js';
import * as Utils from './utils.js';

/** Identificador de progresión de un ejercicio de rutina o de un registro del historial. */
function groupIdOf(ex) {
    return String(ex.exerciseGroupId || ex.exerciseId || ex.id || '');
}

// Ejercicios encontrados dentro de rutinas ya borradas: { routineId, id, ...datos }
let leftoverExercises = [];
let leftoversScanned = false;

/** Busca ejercicios que quedaron guardados en rutinas que ya no existen. */
async function scanLeftoverExercises() {
    if (!state.user) return;
    const uid = state.user.uid;
    const activeIds = new Set(state.routines.map(r => r.id));
    const candidates = new Set();
    state.workoutLogs.forEach(log => { if (log.routineId) candidates.add(String(log.routineId)); });
    [state.lastFinishedRoutineId, state.selectedRoutineId].forEach(id => { if (id) candidates.add(String(id)); });

    const found = [];
    await Promise.all(Array.from(candidates).filter(rid => !activeIds.has(rid)).map(async rid => {
        try {
            const snap = await FB.getDocs(FB.collection(FB.db, 'users', uid, 'routines', rid, 'exercises'));
            snap.docs.forEach(d => found.push({ routineId: rid, id: d.id, ...d.data() }));
        } catch (e) { console.warn("No se pudo revisar la rutina borrada", rid, e); }
    }));
    leftoverExercises = found;
    leftoversScanned = true;
}

/** Junta los ejercicios por grupo de progresión: dónde están y cuántos entrenamientos tienen. */
/** Plan de una rutina (las rutinas antiguas sin plan pertenecen al plan principal 'ep1'). */
function planIdOf(routine) {
    return routine.planId || 'ep1';
}

/** Rutinas cuyo plan fue borrado: ya no se ven en ninguna parte de la app. */
function isOrphanRoutine(routine) {
    const planIds = new Set((state.exercisePlans || []).map(p => p.id));
    return !planIds.has(planIdOf(routine));
}

function collectExercises() {
    const groups = new Map();
    const planNames = new Map((state.exercisePlans || []).map(p => [p.id, p.name || 'Plan']));
    const multiplePlans = (state.exercisePlans || []).length > 1;
    const getGroup = (gid, name) => {
        if (!groups.has(gid)) groups.set(gid, { gid, name, routines: [], instances: [], logCount: 0, leftoverCount: 0, orphanCount: 0, createdMs: 0, modifiedMs: 0 });
        return groups.get(gid);
    };
    // Fecha de creación: la más antigua. Última modificación: la más reciente.
    const noteDates = (g, created, modified) => {
        const c = Utils.toMillis(created);
        const m = Math.max(Utils.toMillis(modified), c);
        if (c > 0 && (g.createdMs === 0 || c < g.createdMs)) g.createdMs = c;
        if (m > g.modifiedMs) g.modifiedMs = m;
    };

    state.routines.forEach(routine => {
        (routine.exercises || []).forEach(ex => {
            const g = getGroup(groupIdOf(ex), ex.name);
            g.name = ex.name || g.name; // el nombre actual de la rutina manda
            g.instances.push({ routineId: routine.id, exerciseId: ex.id });
            noteDates(g, ex.createdAt, ex.updatedAt);
            // Rutina de un plan borrado: no cuenta como "en uso"
            if (isOrphanRoutine(routine)) { g.orphanCount++; return; }
            const label = multiplePlans
                ? `${routine.name || 'Rutina'} (${planNames.get(planIdOf(routine))})`
                : (routine.name || 'Rutina');
            if (!g.routines.includes(label)) g.routines.push(label);
        });
    });

    // Ejercicios creados en el catálogo que aún no están en ninguna rutina
    (state.exerciseLibrary || []).forEach(e => {
        // Un ejercicio que continúa la progresión de otro va en el grupo de ese otro
        const g = getGroup(String(e.groupId || e.id), e.name);
        if (!g.routines.length) g.name = e.name || g.name;
        if (e.createdAt && (g.createdMs === 0 || e.createdAt < g.createdMs)) g.createdMs = e.createdAt;
        if (e.createdAt && e.createdAt > g.modifiedMs) g.modifiedMs = e.createdAt;
    });

    leftoverExercises.forEach(ex => {
        const g = getGroup(groupIdOf(ex), ex.name || 'Ejercicio');
        g.instances.push({ routineId: ex.routineId, exerciseId: ex.id });
        g.leftoverCount++;
        noteDates(g, ex.createdAt, ex.updatedAt);
    });

    state.workoutLogs.forEach(log => {
        const seen = new Set();
        (log.exercises || []).forEach(ex => {
            const gid = groupIdOf(ex);
            if (!gid || seen.has(gid)) return;
            seen.add(gid);
            const g = getGroup(gid, ex.exerciseName || 'Ejercicio');
            g.logCount++;
            // Un entrenamiento también cuenta como modificación (cambia su progresión)
            noteDates(g, log.createdAt, log.createdAt);
        });
    });

    return Array.from(groups.values());
}

// ---- Orden de la lista ----
const SORT_KEY = 'nutritrack-exercises-sort';
const SORT_OPTIONS = ['name', 'created_desc', 'created_asc', 'modified'];

function getSortMode() {
    try {
        const saved = localStorage.getItem(SORT_KEY);
        if (SORT_OPTIONS.includes(saved)) return saved;
    } catch (e) { /* sin almacenamiento: orden por defecto */ }
    return 'name';
}

function setSortMode(mode) {
    try { localStorage.setItem(SORT_KEY, mode); } catch (e) { /* no pasa nada */ }
}

function sortExercises(list, mode) {
    const byName = (a, b) => (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
    const sorted = [...list];
    if (mode === 'created_desc') sorted.sort((a, b) => (b.createdMs - a.createdMs) || byName(a, b));
    else if (mode === 'created_asc') sorted.sort((a, b) => ((a.createdMs || Infinity) - (b.createdMs || Infinity)) || byName(a, b));
    else if (mode === 'modified') sorted.sort((a, b) => (b.modifiedMs - a.modifiedMs) || byName(a, b));
    else sorted.sort(byName);
    return sorted;
}

function formatDate(ms) {
    if (!ms) return '—';
    return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function openManageExercisesModal(refreshUI) {
    const modal = document.getElementById('manage-exercises-modal');
    if (!modal) return;
    const newBtn = document.getElementById('new-library-exercise-btn');
    if (newBtn) newBtn.onclick = () => import('./exercise-logic-exercise.js').then(m => m.openLibraryExerciseForm(null));
    const search = document.getElementById('manage-exercises-search');
    if (search) {
        search.value = '';
        search.oninput = () => renderManageExercisesList(refreshUI);
    }
    const sortSelect = document.getElementById('manage-exercises-sort');
    if (sortSelect) {
        sortSelect.value = getSortMode();
        sortSelect.onchange = () => {
            setSortMode(sortSelect.value);
            renderManageExercisesList(refreshUI);
        };
    }
    modal.style.display = 'block';
    leftoversScanned = false;
    renderManageExercisesList(refreshUI);
    scanLeftoverExercises().then(() => {
        if (modal.style.display === 'block') renderManageExercisesList(refreshUI);
    });
}

export function renderManageExercisesList(refreshUI) {
    const list = document.getElementById('manage-exercises-list');
    if (!list) return;
    // Sección de ejercicios agregados (arriba de la lista)
    const extrasBox = document.getElementById('manage-extra-exercises');
    if (extrasBox) {
        import('./extra-exercises.js').then(m => m.renderExtrasSection(extrasBox, refreshUI, () => renderManageExercisesList(refreshUI)));
    }
    const filter = (document.getElementById('manage-exercises-search')?.value || '').trim().toLowerCase();

    const sortMode = document.getElementById('manage-exercises-sort')?.value || getSortMode();
    const exercises = sortExercises(
        collectExercises().filter(g => !filter || (g.name || '').toLowerCase().includes(filter)),
        sortMode
    );
    list.innerHTML = '';

    if (!leftoversScanned) {
        const note = document.createElement('div');
        note.style.cssText = 'padding: 6px 12px; font-size: 0.75rem; color: var(--text-light);';
        note.textContent = '⏳ ' + t('scanning_old_exercises');
        list.appendChild(note);
    }

    if (exercises.length === 0) {
        if (!leftoversScanned) return;
        list.innerHTML = `<div style="padding:20px; text-align:center; color:var(--text-light);">${filter ? t('no_exercises_found') : t('no_exercises_yet')}</div>`;
        return;
    }

    exercises.forEach(g => {
        const where = g.routines.length > 0
            ? `${t('in_routines')}: ${g.routines.map(r => Utils.escapeHtml(r)).join(', ')}`
            : `<span style="color:#ffb74d;">${(g.leftoverCount > 0 || g.orphanCount > 0) ? t('in_deleted_routine') : t('only_history')}</span>`;
        const history = `${g.logCount} ${g.logCount === 1 ? t('workout_singular') : t('workout_plural')}`;
        // Indicador de uso: verde si está en alguna rutina, gris si no
        const inUse = g.routines.length > 0;
        const badge = inUse
            ? `<span style="font-size: 0.65rem; font-weight: bold; color: #81c784; background: rgba(129,199,132,0.15); border: 1px solid rgba(129,199,132,0.4); padding: 1px 6px; border-radius: 10px; white-space: nowrap;">● ${t('exercise_in_use')}</span>`
            : `<span style="font-size: 0.65rem; font-weight: bold; color: var(--text-light); background: rgba(255,255,255,0.05); border: 1px solid var(--border); padding: 1px 6px; border-radius: 10px; white-space: nowrap;">○ ${t('exercise_not_in_use')}</span>`;
        // La fecha mostrada depende del orden elegido
        const dateLine = sortMode === 'modified'
            ? `${t('modified_on')}: ${formatDate(g.modifiedMs)}`
            : `${t('created_on')}: ${formatDate(g.createdMs)}`;

        const item = document.createElement('div');
        item.className = 'library-item';
        const extraTag = (state.extraExercises || []).some(e => e.id === g.gid)
            ? `<span style="font-size: 0.65rem; color: #ffd54f;" title="Ejercicio agregado">⭐</span>` : '';
        item.innerHTML = `
            <div class="library-item-info" style="flex: 1; min-width: 0;">
                <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                    <strong>${Utils.escapeHtml(g.name || 'Ejercicio')}</strong>${extraTag}
                    ${badge}
                </div>
                <small style="color:var(--text-light);">${where}</small><br>
                <small style="color:var(--text-light);">📈 ${history} · 📅 ${dateLine}</small>
            </div>
            <div class="library-item-actions" style="display: flex; gap: 4px;">
                <button class="edit-btn-mini edit-library-ex" style="padding: 4px 8px;" title="${t('edit_btn')}">✏️</button>
                <button class="edit-btn-mini clear-history-ex" style="padding: 4px 8px;" title="Borrar historial" ${g.logCount === 0 ? 'disabled' : ''}>🧹</button>
                <button class="delete-btn" style="padding: 4px 8px;" title="${t('delete_btn')}">🗑️</button>
            </div>`;
        // Borra solo el historial: el ejercicio se queda en el catálogo y en las rutinas
        item.querySelector('.clear-history-ex').onclick = async () => {
            if (g.logCount === 0) return;
            const ok = await Utils.confirmAction(
                `¿Borrar el historial de «${g.name || 'Ejercicio'}»? Se borran sus ${g.logCount} ${g.logCount === 1 ? 'sesión guardada' : 'sesiones guardadas'} y su gráfica de progreso. El ejercicio sigue en tu lista y en tus rutinas. No se puede deshacer.`,
                'Borrar historial', { okText: 'Borrar historial', isDanger: true });
            if (!ok) return;
            try {
                const lib = await import('./exercise-library.js');
                await lib.clearGroupHistory(g.gid);
                Utils.showToast('🧹 Historial borrado');
                renderManageExercisesList(refreshUI);
                if (refreshUI) refreshUI();
            } catch (e) {
                console.error('Error borrando historial:', e);
                Utils.showToast('❌ Error');
            }
        };
        item.querySelector('.edit-library-ex').onclick = () => {
            import('./exercise-library.js').then(lib => {
                const entry = lib.getEntry(g.gid);
                if (!entry) return Utils.showToast('No se encontró la configuración de este ejercicio');
                import('./exercise-logic-exercise.js').then(m => m.openLibraryExerciseForm(entry));
            });
        };
        item.querySelector('.delete-btn').onclick = async () => {
            const deleted = await deleteExerciseCompletely(g);
            if (deleted) {
                renderManageExercisesList(refreshUI);
                if (refreshUI) refreshUI();
            }
        };
        list.appendChild(item);
    });
}

/** Borra el ejercicio de todas las rutinas y todo su historial de progresión. */
export async function deleteExerciseCompletely(group) {
    if (!state.user) return false;
    const uid = state.user.uid;

    // Si está en un entrenamiento en curso, borrarlo descuadraría la sesión
    if (state.activeWorkout && (state.activeWorkout.exercises || []).some(ex => groupIdOf(ex) === group.gid)) {
        Utils.showToast("⚠️ " + t('exercise_in_active_workout'));
        return false;
    }

    const message = t('confirm_delete_exercise_full')
        .replace('{name}', group.name || 'Ejercicio')
        .replace('{routines}', new Set(group.instances.map(i => i.routineId)).size)
        .replace('{logs}', group.logCount);
    if (!(await Utils.confirmAction(message, t('confirm'), { okText: t('delete_btn'), isDanger: true }))) return false;

    // Ids de los ejercicios de rutina, por si algún registro antiguo no guardó el grupo
    const exerciseIds = new Set(group.instances.map(i => i.exerciseId));
    const belongs = (ex) => groupIdOf(ex) === group.gid || (ex.exerciseId && exerciseIds.has(ex.exerciseId));

    try {
        const ops = [];

        // 1. Quitar el ejercicio de todas las rutinas
        group.instances.forEach(({ routineId, exerciseId }) => {
            ops.push(FB.deleteDoc(FB.doc(FB.db, 'users', uid, 'routines', routineId, 'exercises', exerciseId)));
        });

        // 2. Quitar sus datos del historial de entrenamientos
        state.workoutLogs.forEach(log => {
            const exercises = log.exercises || [];
            if (!exercises.some(belongs)) return;
            const remaining = exercises.filter(ex => !belongs(ex));
            const logRef = FB.doc(FB.db, 'users', uid, 'workoutLogs', log.id);
            ops.push(remaining.length === 0 ? FB.deleteDoc(logRef) : FB.updateDoc(logRef, { exercises: remaining }));
        });

        await Promise.all(ops);

        // También sale del catálogo y de los ejercicios agregados
        await import('./exercise-library.js').then(m => m.forgetFromLibrary(group.gid)).catch(() => {});

        // Rutinas de planes borrados que se quedan vacías: se borran también
        const touched = new Set(group.instances.map(i => i.routineId));
        const emptyOrphans = state.routines.filter(r => touched.has(r.id) && isOrphanRoutine(r) &&
            (r.exercises || []).every(ex => group.instances.some(i => i.routineId === r.id && i.exerciseId === ex.id)));
        await Promise.all(emptyOrphans.map(r => FB.deleteDoc(FB.doc(FB.db, 'users', uid, 'routines', r.id))))
            .catch(err => console.warn("Could not delete empty orphan routine", err));

        const deletedKeys = new Set(group.instances.map(i => i.routineId + '/' + i.exerciseId));
        leftoverExercises = leftoverExercises.filter(ex => !deletedKeys.has(ex.routineId + '/' + ex.id));
        Utils.showToast("🗑️ " + t('exercise_deleted_full'));
        return true;
    } catch (e) {
        console.error("Error deleting exercise completely:", e);
        Utils.showToast("❌ Error");
        return false;
    }
}
