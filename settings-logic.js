import { dom } from './dom-elements.js';
import { state, saveState, isUserDataReady } from './state.js';
import { t } from './i18n.js';
import * as Utils from './utils.js';
import * as GoalsLogic from './goals-logic.js';
import * as FB from './firebase-config.js';
import { exportJSON } from './native-bridge.js';
import * as Transfer from './data-transfer.js';

export function initSettingsUI(refreshUI) {
    dom.settingsBtn.onclick = () => {
        dom.settingsModal.style.display = 'block';
        if (dom.displayNameInput) dom.displayNameInput.value = state.displayName || '';
        GoalsLogic.initGoalsUI(refreshUI);
        renderVisibleMicrosSettings(refreshUI);
    };

    dom.saveProfileBtn.onclick = async () => {
        const newName = dom.displayNameInput.value.trim();
        if (newName) {
            state.displayName = newName;
            await saveState(refreshUI);
            Utils.showToast("✅ " + t('profile_updated'));
        }
    };

    dom.modeSelector.onchange = (e) => {
        state.mode = e.target.value;
        saveState(refreshUI);
    };

    dom.planDatePicker.value = state.currentDate;
    dom.planDatePicker.onchange = (e) => {
        if (!e.target.value) return;
        state.currentDate = e.target.value;
        refreshUI();
    };

    followToday(refreshUI);

    dom.prevDayBtn.onclick = () => shiftDate(-1, refreshUI);
    dom.nextDayBtn.onclick = () => shiftDate(1, refreshUI);

    setupImportExport(refreshUI);
}

function setupImportExport(refreshUI) {
    let currentImportMode = '';

    // Antes de que carguen los datos se exportaría un archivo vacío
    const stillLoading = () => {
        if (!state.user || (isUserDataReady() && state.foodList.length > 0)) return false;
        Utils.showToast("⏳ Tus datos aún se están cargando");
        return true;
    };

    dom.exportDbBtn.onclick = () => {
        if (!state.user) {
            alert("Inicia sesión para exportar tus alimentos.");
            return;
        }
        if (stillLoading()) return;
        const userFoods = state.foodList.filter(f => f.ownerId === state.user.uid);
        if (userFoods.length === 0) return Utils.showToast("No tienes alimentos para exportar");
        exportJSON(Transfer.buildFoodExport(userFoods, state.foodConversions), 'nutritrack-food-list.json');
    };

    dom.exportPlanBtn.onclick = () => {
        if (stillLoading()) return;
        if (state.mode === 'daily') {
            const dailyPlans = Transfer.daysWithFood(state.dailyPlans);
            if (Object.keys(dailyPlans).length === 0) return Utils.showToast("No tienes días con comidas para exportar");
            exportJSON({ dailyPlans }, 'nutritrack-daily-plans.json');
        } else {
            const plan = state.standardPlans.find(p => p.id === state.currentStandardPlanId) || state.standardPlans[0];
            if (!plan?.meals?.length) return Utils.showToast("Este plan no tiene comidas para exportar");
            exportJSON({ planName: plan.name || 'Plan', meals: plan.meals }, 'nutritrack-standard-plan.json');
        }
    };

    const chooseFile = (mode) => {
        if (stillLoading()) return;
        currentImportMode = mode;
        dom.fileInput.multiple = false;
        dom.fileInput.click();
    };
    dom.importDbBtn.onclick = () => {
        if (!state.user) return alert("Inicia sesión para importar alimentos.");
        chooseFile('food-list');
    };
    dom.importPlanBtn.onclick = () => chooseFile('plan-auto');

    dom.fileInput.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
            const data = JSON.parse(await file.text());
            const message = currentImportMode === 'food-list'
                ? await importFoods(data)
                : await importPlan(data, refreshUI);
            dom.settingsModal.style.display = 'none';
            if (refreshUI) refreshUI();
            Utils.showToast(message);
        } catch (err) {
            console.error("Import error for file:", file.name, err);
            Utils.showToast("❌ " + (err instanceof Transfer.WrongFileError ? err.message : "No se pudo importar el archivo"));
        } finally {
            dom.fileInput.value = ''; // permite volver a elegir el mismo archivo
        }
    };
}

/** Crea o actualiza los alimentos y recetas del archivo. Devuelve el mensaje final. */
async function importFoods(data) {
    const uid = state.user.uid;
    const foodCollection = FB.collection(FB.db, 'users', uid, 'foods');
    const plan = Transfer.planFoodImport(data, {
        ownFoods: state.foodList.filter(f => f.ownerId === uid),
        foodConversions: state.foodConversions,
        uid,
        newId: () => FB.doc(foodCollection).id
    });

    const results = await Promise.allSettled(plan.map(async ({ id, existing, data: food, conversions }) => {
        const saved = { ...food, updated_at: Date.now() };
        if (!existing) {
            await FB.setDoc(FB.doc(foodCollection, id), { ...saved, ownerId: uid, created_at: Date.now() });
        } else {
            const ref = existing.source === 'global' ? FB.doc(FB.db, 'foodList', id) : FB.doc(foodCollection, id);
            await FB.updateDoc(ref, { ...saved, ownerName: FB.deleteField() });
        }
        const convCol = FB.collection(FB.db, 'foodList', id, 'conversions');
        await Promise.all(conversions.map(conv => conv.id
            ? FB.updateDoc(FB.doc(convCol, conv.id), conv.data)
            : FB.addDoc(convCol, { ...conv.data, ownerId: uid, createdAt: Date.now() })));
    }));

    const failed = results.filter(r => r.status === 'rejected');
    failed.forEach(r => console.error("Import food failed", r.reason));
    if (failed.length === plan.length) throw failed[0].reason;
    return failed.length > 0
        ? `⚠️ ${plan.length - failed.length} importados, ${failed.length} con error`
        : `✅ ${plan.length} alimentos importados`;
}

/** Añade el plan estándar o los días del archivo. Devuelve el mensaje final. */
async function importPlan(data, refreshUI) {
    const plan = Transfer.readPlanFile(data);
    if (plan.days) {
        const days = { ...plan.days };
        const conflicts = Transfer.conflictingDays(state.dailyPlans, days);
        if (conflicts.length > 0) {
            const replace = await Utils.confirmAction(
                `${conflicts.length === 1 ? 'Un día del archivo ya tiene' : `${conflicts.length} días del archivo ya tienen`} comidas en tu cuenta. Si conservas las tuyas, solo se añadirán los demás días.`,
                '¿Reemplazar tus comidas?',
                { okText: 'Reemplazar', cancelText: 'Conservar las mías', isDanger: true });
            if (!replace) conflicts.forEach(date => { delete days[date]; });
        }
        const count = Object.keys(days).length;
        if (count === 0) return "No se ha cambiado ningún día";
        state.dailyPlans = { ...state.dailyPlans, ...days };
        state.mode = 'daily';
        await saveState(refreshUI);
        return `✅ ${count} ${count === 1 ? 'día importado' : 'días importados'}`;
    }

    // Un plan estándar importado se añade como plan nuevo
    const newId = 'p_' + Date.now();
    state.standardPlans.push({
        id: newId,
        name: plan.name ? `${plan.name} (importado)` : 'Plan importado',
        meals: plan.meals
    });
    state.currentStandardPlanId = newId;
    state.mode = 'standard';
    await saveState(refreshUI);
    return "✅ Plan importado";
}

/**
 * Si la app sigue abierta de un día para otro, el planificador pasa al día nuevo.
 * Si estabas mirando otra fecha, se queda en ella.
 */
function followToday(refreshUI) {
    let today = Utils.toLocalDateString();
    const check = () => {
        const now = Utils.toLocalDateString();
        if (document.hidden || now === today) return;
        // Con una ventana abierta o algo a medio escribir se espera: cambiaría de día a mitad
        const focused = document.activeElement;
        const typing = focused && focused !== dom.planDatePicker
            && (/^(INPUT|TEXTAREA)$/.test(focused.tagName) || focused.isContentEditable);
        const busy = typing || [...document.querySelectorAll('.modal')].some(m => m.style.display === 'block');
        if (busy) return;
        const wasToday = state.currentDate === today;
        today = now;
        if (!wasToday) return;
        state.currentDate = now;
        dom.planDatePicker.value = now;
        refreshUI();
    };
    document.addEventListener('visibilitychange', check);
    setInterval(check, 30000);
}

export function shiftDate(days, refreshUI) {
    const current = new Date(state.currentDate + 'T12:00:00');
    current.setDate(current.getDate() + days);
    state.currentDate = Utils.toLocalDateString(current);
    dom.planDatePicker.value = state.currentDate;
    refreshUI();
}

export function updateModeVisibility() {
    const plansSelector = document.getElementById('standard-plans-selector-container');
    if (state.mode === 'daily') {
        dom.datePickerContainer.classList.remove('hidden');
        if (plansSelector) plansSelector.classList.add('hidden');
    } else {
        dom.datePickerContainer.classList.add('hidden');
        if (plansSelector) plansSelector.classList.remove('hidden');
        renderStandardPlansSelector();
    }
}

function renderStandardPlansSelector() {
    const select = document.getElementById('standard-plan-select');
    if (!select) return;

    select.innerHTML = '';
    state.standardPlans.forEach(plan => {
        const opt = document.createElement('option');
        opt.value = plan.id;
        opt.textContent = plan.name;
        if (plan.id === state.currentStandardPlanId) opt.selected = true;
        select.appendChild(opt);
    });

    select.onchange = (e) => {
        state.currentStandardPlanId = e.target.value;
        saveState(() => {
            // Trigger refresh
            const navCalBtn = document.getElementById('nav-calories-btn');
            if (navCalBtn) navCalBtn.click();
        });
    };

    const manageBtn = document.getElementById('manage-standard-plans-btn');
    if (manageBtn) {
        manageBtn.onclick = () => {
            document.getElementById('standard-plans-modal').style.display = 'block';
            renderStandardPlansList();
        };
    }
}

function renderStandardPlansList() {
    const list = document.getElementById('standard-plans-list');
    const addBtn = document.getElementById('add-standard-plan-btn');
    if (!list) return;

    list.innerHTML = '';
    state.standardPlans.forEach(plan => {
        const item = document.createElement('div');
        item.className = 'library-item';
        item.innerHTML = `
            <div style="flex: 1;">
                <input type="text" class="plan-name-input" value="${Utils.escapeHtml(plan.name)}" style="background: transparent; border: none; color: white; width: 100%;">
            </div>
            <div class="library-item-actions">
                <button class="delete-btn" style="padding: 4px 8px;">×</button>
            </div>
        `;

        const nameInput = item.querySelector('.plan-name-input');
        nameInput.onblur = () => {
            const newName = nameInput.value.trim();
            if (newName && newName !== plan.name) {
                plan.name = newName;
                saveState(() => {
                    renderStandardPlansSelector();
                });
            }
        };

        item.querySelector('.delete-btn').onclick = async () => {
            if (state.standardPlans.length <= 1) {
                alert("Debes tener al menos un plan.");
                return;
            }
            if (await Utils.confirmAction("¿Borrar este plan y todas sus comidas?", "Borrar Plan", { isDanger: true })) {
                state.standardPlans = state.standardPlans.filter(p => p.id !== plan.id);
                if (state.currentStandardPlanId === plan.id) {
                    state.currentStandardPlanId = state.standardPlans[0].id;
                }
                saveState(() => {
                    renderStandardPlansList();
                    renderStandardPlansSelector();
                    // Full refresh
                    const navCalBtn = document.getElementById('nav-calories-btn');
                    if (navCalBtn) navCalBtn.click();
                });
            }
        };

        list.appendChild(item);
    });

    addBtn.onclick = () => {
        const newId = 'p_' + Date.now();
        state.standardPlans.push({
            id: newId,
            name: 'Nuevo Plan',
            meals: [
                { id: 'm1_' + newId, name: 'Desayuno', items: [] },
                { id: 'm2_' + newId, name: 'Almuerzo', items: [] },
                { id: 'm3_' + newId, name: 'Cena', items: [] }
            ]
        });
        saveState(() => {
            renderStandardPlansList();
            renderStandardPlansSelector();
        });
    };
}

function renderVisibleMicrosSettings(refreshUI) {
    const container = document.getElementById('visible-micros-selection');
    if (!container) return;

    // Separate vitamins and minerals from the food list
    const vitamins = new Set();
    const minerals = new Set();
    state.foodList.forEach(food => {
        if (food.vitamins) Object.keys(food.vitamins).forEach(v => vitamins.add(v));
        if (food.minerals) Object.keys(food.minerals).forEach(m => minerals.add(m));
    });

    container.innerHTML = '';

    if (vitamins.size === 0 && minerals.size === 0) {
        container.innerHTML = `<p style="font-size:0.7rem; color:var(--text-light); width:100%; text-align:center;">No hay micronutrientes registrados en tus alimentos todavía.</p>`;
        return;
    }

    const createGroup = (titleKey, items) => {
        if (items.size === 0) return;
        const sortedItems = Array.from(items).sort();
        
        const groupHeader = document.createElement('div');
        groupHeader.style.cssText = 'width: 100%; font-size: 0.7rem; font-weight: bold; color: var(--secondary); margin-top: 8px; margin-bottom: 4px; text-transform: uppercase; border-bottom: 1px solid #444; padding-bottom: 2px;';
        groupHeader.textContent = t(titleKey);
        container.appendChild(groupHeader);

        const itemsContainer = document.createElement('div');
        itemsContainer.style.cssText = 'display: flex; flex-wrap: wrap; gap: 6px; width: 100%;';
        
        sortedItems.forEach(micro => {
            const label = document.createElement('label');
            label.style.cssText = 'display: flex; align-items: center; gap: 6px; background: #333; padding: 4px 8px; border-radius: 4px; font-size: 0.75rem; cursor: pointer;';
            
            const isChecked = state.visibleMicros.includes(micro);
            label.innerHTML = `
                <input type="checkbox" value="${Utils.escapeHtml(micro)}" ${isChecked ? 'checked' : ''}>
                ${Utils.escapeHtml(micro)}
            `;

            const checkbox = label.querySelector('input');
            checkbox.onchange = () => {
                if (checkbox.checked) {
                    if (!state.visibleMicros.includes(micro)) state.visibleMicros.push(micro);
                } else {
                    state.visibleMicros = state.visibleMicros.filter(m => m !== micro);
                }
                saveState(refreshUI);
            };
            itemsContainer.appendChild(label);
        });
        container.appendChild(itemsContainer);
    };

    createGroup('vitamins', vitamins);
    createGroup('minerals', minerals);
}

export function updateDayName() {
    if (state.mode === 'daily') {
        const date = new Date(state.currentDate + 'T12:00:00');
        const options = { weekday: 'long' };
        const dayName = date.toLocaleDateString('es-ES', options);
        dom.dayNameDisplay.textContent = dayName;
    } else {
        dom.dayNameDisplay.textContent = '';
    }
}