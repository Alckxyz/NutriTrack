import { state } from './state.js';
import { Chart, registerables } from 'chart.js';
import { t } from './i18n.js';
import * as Utils from './utils.js';
import { groupHistory, adjustedProgression, variantKey } from './progression-utils.js';

Chart.register(...registerables);

let progChart = null;
let currentGroupId = null;
let currentMetric = 'topSet';

export function initProgressionUI() {
    const modal = document.getElementById('progression-modal');
    const select = document.getElementById('progression-group-select');
    const tabs = document.querySelectorAll('#progression-modal .tab-btn');
    const addManualBtn = document.getElementById('add-manual-log-btn');

    if (addManualBtn) {
        addManualBtn.onclick = () => openManualLogModal();
    }

    const clearBtn = document.getElementById('clear-progression-history-btn');
    if (clearBtn) clearBtn.onclick = () => clearCurrentHistory();

    if (select) {
        select.onchange = (e) => {
            currentGroupId = e.target.value;
            renderChart();
        };
    }

    tabs.forEach(tab => {
        tab.onclick = () => {
            tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            currentMetric = tab.dataset.metric;
            renderChart();
        };
    });
}

/** Borra el historial del ejercicio que se está viendo (el ejercicio sigue en tu lista y rutinas). */
async function clearCurrentHistory() {
    if (!state.user || !currentGroupId) return;
    const lib = await import('./exercise-library.js');
    const count = lib.countGroupHistory(currentGroupId);
    const select = document.getElementById('progression-group-select');
    const name = select?.options[select.selectedIndex]?.textContent || 'este ejercicio';
    if (count === 0) return Utils.showToast('Este ejercicio no tiene historial');
    const ok = await Utils.confirmAction(
        `¿Borrar el historial de «${name}»? Se borran sus ${count} ${count === 1 ? 'sesión guardada' : 'sesiones guardadas'} y su gráfica de progreso. El ejercicio sigue en tu lista y en tus rutinas. No se puede deshacer.`,
        'Borrar historial', { okText: 'Borrar historial', isDanger: true });
    if (!ok) return;
    try {
        await lib.clearGroupHistory(currentGroupId);
        Utils.showToast('🧹 Historial borrado');
        renderChart();
        // Si "Mis Ejercicios" está abierta detrás, se actualiza su lista
        const manage = document.getElementById('manage-exercises-modal');
        if (manage && manage.style.display === 'block') {
            import('./exercise-logic-manage.js').then(m => m.renderManageExercisesList());
        }
    } catch (e) {
        console.error('Error borrando historial:', e);
        Utils.showToast('❌ Error');
    }
}

export async function showProgression(groupId) {
    currentGroupId = groupId;
    const modal = document.getElementById('progression-modal');
    const select = document.getElementById('progression-group-select');
    
    // Fill select with all unique groups
    const groupsMap = new Map();
    state.workoutLogs.forEach(log => {
        (log.exercises || []).forEach(ex => {
            const gid = ex.exerciseGroupId || ex.exerciseId;
            if (!groupsMap.has(gid)) groupsMap.set(gid, ex.exerciseName);
        });
    });
    // Add groups from current routines too (in case no logs yet)
    state.routines.forEach(r => {
        (r.exercises || []).forEach(ex => {
            const gid = ex.exerciseGroupId || ex.id;
            if (!groupsMap.has(gid)) groupsMap.set(gid, ex.name);
        });
    });

    // Ejercicio de "Mis Ejercicios" que aún no está en rutinas ni tiene historial
    if (groupId && !groupsMap.has(groupId)) {
        const lib = await import('./exercise-library.js');
        const entry = lib.getLibrary().find(e => (e.groupId || e.id) === groupId);
        groupsMap.set(groupId, entry?.name || 'Ejercicio');
    }

    select.innerHTML = '';
    groupsMap.forEach((name, gid) => {
        const opt = document.createElement('option');
        opt.value = gid;
        opt.textContent = name;
        if (gid === groupId) opt.selected = true;
        select.appendChild(opt);
    });

    // Por encima de "Mis Ejercicios" y por debajo de la ventana de sesión pasada (1600)
    modal.style.zIndex = '1500';
    modal.style.display = 'block';
    renderChart();
}

function renderChart() {
    const canvas = document.getElementById('progression-chart');
    if (!canvas || !currentGroupId) return;

    if (progChart) progChart.destroy();

    // Registros del grupo (más antiguo primero). Si hubo reemplazos de ejercicio
    // "manteniendo la progresión", la línea se empalma para que no caiga.
    const items = groupHistory(state.workoutLogs, currentGroupId);
    const points = adjustedProgression(items, currentMetric);
    const history = items.map(item => item.log);

    const labels = points.map(p => Utils.toLocalDate(p.log.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }));
    const data = points.map(p => Math.round(p.adjusted * 10) / 10);
    const variantChanges = points.filter(p => p.isVariantStart);

    const metricLabel = t('metric_' + (currentMetric === 'topSet' ? 'top_set' : currentMetric));

    renderHistoryList(history);
    renderVariantNote(canvas, variantChanges, labels, points);

    progChart = new Chart(canvas.getContext('2d'), {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: metricLabel,
                data: data,
                borderColor: '#3d9a5f',
                backgroundColor: 'rgba(61, 154, 95, 0.12)',
                fill: true,
                tension: 0.3,
                // Punto naranja y más grande el día que empieza un ejercicio nuevo
                pointRadius: points.map(p => p.isVariantStart ? 8 : 5),
                pointBackgroundColor: points.map(p => p.isVariantStart ? '#c9a548' : '#3d9a5f')
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        title: (ctx) => `${labels[ctx[0].dataIndex]} · ${points[ctx[0].dataIndex].variantName || ''}`,
                        label: (ctx) => {
                            const p = points[ctx.dataIndex];
                            const real = Math.round(p.raw * 10) / 10;
                            return Math.abs(p.adjusted - p.raw) < 0.05
                                ? `${metricLabel}: ${real}`
                                : `${metricLabel}: ${real} (real) → ${ctx.formattedValue} en la gráfica`;
                        }
                    }
                }
            },
            scales: {
                y: { grid: { color: '#333' }, ticks: { color: '#aaa' } },
                x: { grid: { display: false }, ticks: { color: '#aaa' } }
            }
        }
    });
}

/** Explica bajo la gráfica dónde se cambió de ejercicio. */
function renderVariantNote(canvas, variantChanges, labels, points) {
    const container = canvas.parentElement;
    let note = document.getElementById('progression-variant-note');
    if (!note) {
        note = document.createElement('div');
        note.id = 'progression-variant-note';
        note.style.cssText = 'font-size: 0.72rem; color: var(--text-light); margin-top: 6px; line-height: 1.4;';
        container.insertAdjacentElement('afterend', note);
    }
    if (variantChanges.length === 0 || currentMetric === 'sets') {
        note.innerHTML = '';
        return;
    }
    note.innerHTML = variantChanges.map(change => {
        const idx = points.indexOf(change);
        return `<div>🟠 ${labels[idx]}: cambio a <b>${Utils.escapeHtml(change.variantName || '')}</b>. La línea continúa desde el nivel anterior y sigue según tu progreso en el ejercicio nuevo.</div>`;
    }).join('');
}

function renderHistoryList(history) {
    const listCont = document.getElementById('progression-history-list');
    if (!listCont) return;
    listCont.innerHTML = '';

    // Show newest first for the history list
    const sortedHistory = [...history].reverse();

    if (sortedHistory.length === 0) {
        listCont.innerHTML = `<div style="padding: 20px; text-align: center; color: var(--text-light); font-size: 0.8rem;">No hay registros previos.</div>`;
        return;
    }

    sortedHistory.forEach(log => {
        const ex = log.exercises.find(e => e.exerciseGroupId === currentGroupId);
        if (!ex) return;

        const date = Utils.toLocalDate(log.createdAt).toLocaleDateString(undefined, { 
            weekday: 'short', 
            year: 'numeric', 
            month: 'short', 
            day: 'numeric' 
        });

        const entry = document.createElement('div');
        entry.className = 'library-item';
        entry.style.flexDirection = 'column';
        entry.style.alignItems = 'flex-start';
        entry.style.gap = '4px';
        entry.style.padding = '10px 12px';

        const isBodyweight = ex.loadMode === 'bodyweight';
        const isTime = ex.trackingMode === 'time';
        const setsHtml = ex.sets.map((s, i) => {
            const weightPart = (isBodyweight || !(Number(s.weightKg) > 0)) ? '' : `${Utils.weightText(s.weightKg, ex.weightUnit)} x `;
            const repsPart = `${s.reps}${isTime ? 's' : ''}`;
            const partialsPart = s.partialReps ? `<small style="color:var(--secondary); font-weight:bold;"> (+${s.partialReps}p)</small>` : '';
            return `<span style="background: rgba(var(--primary-rgb), 0.1); padding: 2px 6px; border-radius: 4px; border: 1px solid rgba(var(--primary-rgb), 0.2); white-space: nowrap; font-size: 0.75rem; color: var(--primary);"><small style="opacity:0.6; margin-right:3px;">${i+1}:</small>${weightPart}${repsPart}${partialsPart}</span>`;
        }).join('');

        // Con varios ejercicios en el grupo, se indica cuál se hizo ese día
        const hasVariants = new Set(history.map(l => variantKey(l.exercises.find(e => e.exerciseGroupId === currentGroupId)?.exerciseName))).size > 1;
        const variantLabel = hasVariants ? `<span style="font-size: 0.7rem; color: var(--secondary);">${Utils.escapeHtml(ex.exerciseName || '')}</span>` : '';

        entry.innerHTML = `
            <div style="display: flex; justify-content: space-between; width: 100%; align-items: center; margin-bottom: 6px;">
                <div style="display: flex; gap: 8px; align-items: center;">
                    <span style="font-size: 0.75rem; color: var(--text-light); font-weight: 600;">${date}</span>
                    ${variantLabel}
                    <button class="edit-btn-mini edit-log-btn" style="padding: 2px 6px; font-size: 0.65rem;">✏️</button>
                </div>
                <span style="font-size: 0.65rem; color: var(--text-light); opacity: 0.8;">${ex.sets.length} ${t('sets')}</span>
            </div>
            <div style="display: flex; flex-wrap: wrap; gap: 5px; width: 100%;">
                ${setsHtml}
            </div>
            ${ex.notes ? `
                <div style="width: 100%; background: rgba(var(--secondary-rgb), 0.08); padding: 8px; border-radius: 6px; border-left: 3px solid var(--secondary); margin-top: 6px;">
                    <span style="font-size: 0.8rem; color: var(--text); font-style: italic; display: block;">"${Utils.escapeHtml(ex.notes)}"</span>
                </div>
            ` : ''}
        `;

        entry.querySelector('.edit-log-btn').onclick = () => openManualLogModal(log.id);

        listCont.appendChild(entry);
    });
}

async function openManualLogModal(logId = null) {
    if (!state.user) return;

    // Find exercise from current group to know its tracking mode
    let targetExDef = null;
    state.routines.forEach(r => {
        const found = (r.exercises || []).find(e => (e.exerciseGroupId || e.id) === currentGroupId);
        if (found) targetExDef = found;
    });
    // Si no está en ninguna rutina, su nombre y configuración salen de "Mis Ejercicios"
    if (!targetExDef) {
        const lib = await import('./exercise-library.js');
        targetExDef = lib.getLibrary().find(e => lib.groupOfEntry(e) === currentGroupId) || null;
    }

    const modal = document.getElementById('manual-log-modal');
    const titleEl = document.getElementById('manual-log-title');
    const dateIn = document.getElementById('manual-log-date');
    const setsList = document.getElementById('manual-log-sets-list');
    const notesIn = document.getElementById('manual-log-notes');
    const saveBtn = document.getElementById('manual-log-save-btn');
    const addSetBtn = document.getElementById('manual-log-add-set');
    const idIn = document.getElementById('manual-log-id');
    const deleteBtn = document.getElementById('manual-log-delete-btn');

    idIn.value = logId || '';
    setsList.innerHTML = '';
    
    let logData = null;
    let exData = null;

    if (logId) {
        logData = state.workoutLogs.find(l => l.id === logId);
        exData = logData?.exercises.find(e => e.exerciseGroupId === currentGroupId);
    }
    // Al editar vale cómo se guardó esa sesión, aunque el ejercicio haya cambiado después
    const isTimeBased = (exData?.trackingMode || targetExDef?.trackingMode) === 'time';
    const isPlates = (exData?.weightUnit || targetExDef?.weightUnit) === 'plates';

    if (logId) {
        titleEl.textContent = "Editar Sesión";
        dateIn.value = Utils.toLocalDateString(Utils.toLocalDate(logData.createdAt));
        notesIn.value = exData?.notes || '';
        const weightHeader = setsList.previousElementSibling?.children[0];
        const repsHeader = setsList.previousElementSibling?.children[2];
        if (weightHeader) weightHeader.textContent = isPlates ? 'Placas' : 'Peso';
        if (repsHeader) repsHeader.textContent = isTimeBased ? 'Seg' : 'Reps';
    } else {
        titleEl.textContent = "Registrar Sesión Pasada";
        dateIn.value = Utils.toLocalDateString();
        notesIn.value = '';
        const weightHeader = setsList.previousElementSibling?.children[0];
        const repsHeader = setsList.previousElementSibling?.children[2];
        if (weightHeader) weightHeader.textContent = isPlates ? 'Placas' : 'Peso';
        if (repsHeader) repsHeader.textContent = isTimeBased ? 'Seg' : 'Reps';
    }

    const renderSetRow = (weight = 0, reps = 0, partialReps = 0) => {
        const row = document.createElement('div');
        row.style.display = 'flex';
        row.style.gap = '8px';
        row.style.alignItems = 'center';
        row.style.flexWrap = 'wrap';
        const weightUnitLabel = isPlates ? 'placas' : 'kg';
        row.innerHTML = `
            <div style="display: flex; align-items: center; gap: 4px;">
                <input type="number" class="manual-weight" value="${weight}" style="width: 50px; padding: 6px; font-size: 0.8rem;" placeholder="0">
                <span style="font-size: 0.65rem; color: var(--text-light);">${weightUnitLabel}</span>
            </div>
            <span style="font-size: 0.7rem;">x</span>
            <div style="display: flex; align-items: center; gap: 4px;">
                <input type="number" class="manual-reps" value="${reps}" style="width: 50px; padding: 6px; font-size: 0.8rem;" placeholder="0">
                <span style="font-size: 0.65rem; color: var(--text-light);">${isTimeBased ? 'seg' : 'reps'}</span>
            </div>
            ${(exData?.partialRepsEnabled || targetExDef?.partialRepsEnabled) ? `
                <div style="display: flex; align-items: center; gap: 4px;">
                    <span style="font-size: 0.7rem;">+</span>
                    <input type="number" class="manual-partial-reps" value="${partialReps}" style="width: 45px; padding: 6px; font-size: 0.8rem; border-color: var(--secondary);" placeholder="0">
                    <span style="font-size: 0.65rem; color: var(--secondary);">${t('partial_reps_short')}</span>
                </div>
            ` : ''}
            <button class="delete-btn remove-set" style="padding: 2px 6px; margin-left: auto; font-size: 0.7rem;">×</button>
        `;
        row.querySelector('.remove-set').onclick = () => row.remove();
        setsList.appendChild(row);
    };

    if (exData && exData.sets) {
        exData.sets.forEach(s => renderSetRow(s.weightKg, s.reps, s.partialReps || 0));
    } else {
        renderSetRow();
    }

    addSetBtn.onclick = () => renderSetRow();

    // Borrar sesión: solo al editar una sesión ya guardada
    if (deleteBtn) {
        deleteBtn.classList.toggle('hidden', !(logId && logData));
        deleteBtn.onclick = async () => {
            if (!logId || !logData) return;
            const others = (logData.exercises || []).filter(e => e.exerciseGroupId !== currentGroupId);
            const message = others.length > 0
                ? `¿Borrar esta sesión de "${exData?.exerciseName || 'este ejercicio'}"? Los demás ejercicios de ese entrenamiento se conservan. No se puede deshacer.`
                : '¿Borrar esta sesión? No se puede deshacer.';
            if (!(await Utils.confirmAction(message, t('confirm'), { okText: t('delete_btn'), isDanger: true }))) return;
            try {
                const FB = await import('./firebase-config.js');
                const docRef = FB.doc(FB.db, 'users', state.user.uid, 'workoutLogs', logId);
                // Si el entrenamiento solo tenía este ejercicio se borra entero;
                // si no, solo se quita este ejercicio y los demás quedan intactos
                if (others.length === 0) await FB.deleteDoc(docRef);
                else await FB.updateDoc(docRef, { exercises: others });
                // Se quita también de la copia local para que la gráfica se actualice ya
                const local = state.workoutLogs.find(l => l.id === logId);
                if (local) {
                    if (others.length === 0) state.workoutLogs = state.workoutLogs.filter(l => l.id !== logId);
                    else local.exercises = others;
                }
                modal.style.display = 'none';
                Utils.showToast("🗑️ Sesión borrada");
                renderChart();
            } catch (e) {
                console.error("Error deleting session:", e);
                Utils.showToast("❌ Error");
            }
        };
    }

    saveBtn.onclick = async () => {
        const dateStr = dateIn.value;
        const notes = notesIn.value.trim();
        const timestamp = new Date(dateStr + 'T12:00:00').getTime();
        
        const sets = Array.from(setsList.children).map((row, idx) => {
            const partialInput = row.querySelector('.manual-partial-reps');
            return {
                weightKg: parseFloat(row.querySelector('.manual-weight').value) || 0,
                reps: parseInt(row.querySelector('.manual-reps').value) || 0,
                partialReps: partialInput ? (parseInt(partialInput.value) || 0) : 0,
                setIndex: idx
            };
        }).filter(s => s.reps > 0 || s.weightKg > 0);

        if (sets.length === 0) return alert("Agrega al menos una serie.");

        const exerciseEntry = {
            exerciseId: exData?.exerciseId || currentGroupId,
            exerciseName: exData?.exerciseName || targetExDef?.name || 'Ejercicio',
            exerciseGroupId: currentGroupId,
            sets: sets,
            notes: notes,
            loadMode: exData?.loadMode || targetExDef?.loadMode || 'external_total',
            loadMultiplier: exData?.loadMultiplier || targetExDef?.loadMultiplier || 1,
            weightUnit: exData?.weightUnit || targetExDef?.weightUnit || 'kg',
            trackingMode: exData?.trackingMode || targetExDef?.trackingMode || 'reps'
        };
        try {
            const FB = await import('./firebase-config.js');
            const createdAt = FB.Timestamp.fromMillis(timestamp);
            if (logId && logData) {
                // Editar: solo se reemplaza ESTE ejercicio dentro de la sesión.
                // Antes se sobrescribía la sesión entera y se borraban los demás ejercicios.
                const current = logData.exercises || [];
                const exercises = current.some(e => e.exerciseGroupId === currentGroupId)
                    ? current.map(e => e.exerciseGroupId === currentGroupId ? exerciseEntry : e)
                    : [...current, exerciseEntry];
                const docRef = FB.doc(FB.db, 'users', state.user.uid, 'workoutLogs', logId);
                await FB.updateDoc(docRef, {
                    exercises,
                    createdAt
                });
            } else {
                const colRef = FB.collection(FB.db, 'users', state.user.uid, 'workoutLogs');
                await FB.addDoc(colRef, {
                    routineId: 'manual',
                    routineName: 'Registro Manual',
                    exercises: [exerciseEntry],
                    createdAt,
                    startedAt: createdAt
                });
            }
            modal.style.display = 'none';
            Utils.showToast("✅ Registro guardado");
            renderChart(); // Refresh progression view
        } catch (e) {
            console.error("Error saving manual log:", e);
        }
    };

    modal.style.display = 'block';
}