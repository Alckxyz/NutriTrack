import { modalsHtml } from './modals-html.js';
import { state, initSharedFoodSync } from './state.js';
import * as UI from './ui.js';
import { initBackButton } from './back-button.js';
import { dom } from './dom-elements.js';
import * as MealsLogic from './meals-logic.js';
import * as RecipesLogic from './recipes-logic.js';
import * as DatabaseLogic from './database-logic.js';
import * as WeightLogic from './weight-logic.js';
import { t, updateUILanguage } from './i18n.js';
import * as Nutrients from './nutrient-utils.js';
import * as AuthLogic from './auth-logic.js';
import * as SettingsLogic from './settings-logic.js';
import * as ExerciseLogic from './exercise-logic.js';
import * as ExerciseUI from './exercise-ui.js';
import { initTimerUI, restoreRestTimer } from './exercise-timer.js';
import { initAppResume } from './app-resume.js';
import { initOfflineStatus } from './offline-status.js';
import { hideSecurityScreen } from './security-ui.js';

// --- DOM Injection ---
if (dom.modalsOutlet) {
    dom.modalsOutlet.innerHTML = modalsHtml;
    initModalScrollLock();
}

/**
 * Prevents background scrolling when any modal is open.
 */
function initModalScrollLock() {
    const observer = new MutationObserver(() => {
        const anyModalVisible = Array.from(document.querySelectorAll('.modal'))
            .some(m => m.style.display === 'block');
        
        if (anyModalVisible) {
            document.body.classList.add('modal-open');
        } else {
            document.body.classList.remove('modal-open');
        }
    });

    document.querySelectorAll('.modal').forEach(modal => {
        observer.observe(modal, { attributes: true, attributeFilter: ['style'] });
    });
}

// UI Options object for renderAll to pass callbacks
const uiOptions = {
    onAddFood: (mealId) => MealsLogic.openAddFoodModal(mealId, refreshUI),
    onCopyMeal: (mealId) => MealsLogic.copyMeal(mealId, refreshUI),
    onPasteMeal: (mealId) => MealsLogic.pasteMeal(mealId, refreshUI),
    onDeleteMeal: (mealId) => MealsLogic.deleteMeal(mealId, refreshUI),
    onViewRecipe: (mealId, index) => MealsLogic.showRecipeDetails(mealId, index),
    onRemoveItem: (mealId, index) => MealsLogic.removeItemFromMeal(mealId, index, refreshUI),
    onInlineEdit: (e, mealId, index) => MealsLogic.startInlineEdit(e, mealId, index, refreshUI)
};

const refreshUI = () => {
    updateUILanguage();

    if (dom.modeSelector) dom.modeSelector.value = state.mode;

    SettingsLogic.updateDayName();
    SettingsLogic.updateModeVisibility();
    
    dom.plannerTitle.textContent = t(state.mode === 'daily' ? 'daily_title' : 'standard_title');

    UI.renderAll(uiOptions);
    AuthLogic.updateAuthUI();
    WeightLogic.refreshWeightUI();

    if (dom.recipeLibraryModal && dom.recipeLibraryModal.style.display === 'block') {
        RecipesLogic.refreshRecipeLibrary();
    }
    if (dom.libraryModal && dom.libraryModal.style.display === 'block') {
        DatabaseLogic.refreshLibrary();
    }

    if (dom.foodModal && dom.foodModal.style.display === 'block' && MealsLogic.currentSelectedFoodId) {
        const food = state.foodList.find(f => f.id === MealsLogic.currentSelectedFoodId);
        if (food) MealsLogic.renderUnitSelector(food);
    }

    ExerciseUI.renderRoutines();
};

// --- Global Event Bindings ---

function setupGlobalUI() {
    dom.loginBtn.onclick = AuthLogic.login;
    
    const userProfile = document.getElementById('user-profile');
    const logoutDropdown = document.getElementById('logout-dropdown');
    
    if (userProfile && logoutDropdown) {
        userProfile.onclick = (e) => {
            e.stopPropagation();
            logoutDropdown.classList.toggle('hidden');
        };
    }

    const devicesBtn = document.getElementById('devices-btn');
    const changePasswordBtn = document.getElementById('change-password-btn');
    if (devicesBtn) devicesBtn.onclick = (e) => {
        e.stopPropagation();
        if (logoutDropdown) logoutDropdown.classList.add('hidden');
        AuthLogic.openDevices();
    };
    if (changePasswordBtn) changePasswordBtn.onclick = (e) => {
        e.stopPropagation();
        if (logoutDropdown) logoutDropdown.classList.add('hidden');
        AuthLogic.openChangePassword();
    };

    dom.logoutBtn.onclick = (e) => {
        e.stopPropagation();
        if (logoutDropdown) logoutDropdown.classList.add('hidden');
        AuthLogic.logout();
    };

    const navCalBtn = document.getElementById('nav-calories-btn');
    const navExBtn = document.getElementById('nav-exercises-btn');
    const calView = document.getElementById('calories-view');
    const exView = document.getElementById('exercises-view');

    const calTools = document.getElementById('calories-tools');
    const exTools = document.getElementById('exercises-tools');

    navCalBtn.onclick = () => {
        navCalBtn.classList.add('active');
        navExBtn.classList.remove('active');
        calView.classList.remove('hidden');
        exView.classList.add('hidden');
        if (calTools) calTools.classList.remove('hidden');
        if (exTools) exTools.classList.add('hidden');
        if (dom.fabContainer) dom.fabContainer.classList.remove('hidden');
    };

    navExBtn.onclick = () => {
        navCalBtn.classList.remove('active');
        navExBtn.classList.add('active');
        calView.classList.add('hidden');
        exView.classList.remove('hidden');
        if (calTools) calTools.classList.add('hidden');
        if (exTools) exTools.classList.remove('hidden');
        if (dom.fabContainer) dom.fabContainer.classList.add('hidden');
    };

    document.querySelectorAll('.close-btn').forEach(btn => {
        btn.onclick = () => {
            const modal = btn.closest('.modal');
            if (modal) modal.style.display = 'none';
        };
    });

    document.querySelectorAll('.modal').forEach(modal => {
        modal.addEventListener('mousedown', (e) => {
            if (e.target === modal) modal.style.display = 'none';
        });
    });

    window.addEventListener('click', () => {
        const logoutDropdown = document.getElementById('logout-dropdown');
        if (logoutDropdown) logoutDropdown.classList.add('hidden');
    });

    window.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            document.querySelectorAll('.modal').forEach(m => { m.style.display = 'none'; });
        }
    });

    dom.addVitaminBtn.onclick = () => Nutrients.addNutrientRowToContainer('db-vitamins-container', '', '', 'vitamin-suggestions');
    dom.addMineralBtn.onclick = () => Nutrients.addNutrientRowToContainer('db-minerals-container', '', '', 'mineral-suggestions');
    const addConvBtn = document.getElementById('add-conversion-btn');
    if (addConvBtn) addConvBtn.onclick = () => {
        // Default to the current base amount as the weight for new conversion rows
        const currentBase = dom.dbBaseAmount.value || '100';
        Nutrients.addConversionRow('db-conversions-container', '', '1', currentBase);
    };
}

// Initial Run
const showingLastState = AuthLogic.initAuth(refreshUI);
initBackButton();
initOfflineStatus();

// Service worker: carga siempre la última versión de la app (ver sw.js).
// Dentro del APK no hace falta: los archivos ya están en el teléfono.
if (!document.documentElement.hasAttribute('data-bundled') && 'serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('./sw.js').catch(err => console.warn('Service worker no registrado:', err));
}
SettingsLogic.initSettingsUI(refreshUI);
MealsLogic.initMealsUI(refreshUI);
RecipesLogic.initRecipesUI(refreshUI);
DatabaseLogic.initDatabaseUI(refreshUI);
WeightLogic.initWeightUI(refreshUI);
ExerciseLogic.initExerciseLogic(refreshUI);
initTimerUI();
setupGlobalUI();

refreshUI();
// Si Android cerró la app mientras estabas fuera: volver a la pestaña y al descanso de antes
initAppResume();
restoreRestTimer();
// Ya está pintado lo último que había: fuera la pantalla de carga
if (showingLastState) hideSecurityScreen();
Nutrients.updateNutrientSuggestions();
initSharedFoodSync(refreshUI);