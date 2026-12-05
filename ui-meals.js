import Sortable from 'sortablejs';
import { state, calculateCalories, calculateMealNutrients, saveState, getCurrentMeals, getItemRatio, resolveItemFood } from './state.js';
import { t, tUnit } from './i18n.js';
import { getNutrientUnit } from './nutrient-utils.js';
import { escapeHtml } from './utils.js';

/** Crea un Sortable eliminando antes el que ya tuviera el elemento (si no, se acumulan en cada render). */
function createSortable(el, options) {
    const existing = Sortable.get(el);
    if (existing) existing.destroy();
    return new Sortable(el, options);
}

export function renderMeals(options = {}) {
    const mealsListEl = document.getElementById('meals-list');
    if (!mealsListEl) return;
    const { onAddFood, onRenameMeal, onDeleteMeal, onRemoveItem, onInlineEdit, onCopyMeal, onPasteMeal, onRenderAll } = options;
    mealsListEl.innerHTML = '';
    const currentMeals = getCurrentMeals();
    currentMeals.forEach(meal => {
        if (!meal) return;
        const mealCard = document.createElement('div');
        mealCard.className = 'meal-card';
        mealCard.dataset.id = meal.id;
        const mealSummary = calculateMealNutrients(meal);
        let microsHtml = '';
        const visibleList = state.visibleMicros || [];
        [...Object.entries(mealSummary.vitamins), ...Object.entries(mealSummary.minerals)].forEach(([name, val]) => {
            if (val > 0 && visibleList.includes(name)) {
                microsHtml += `<span class="nutrient-badge micro">${escapeHtml(name)}: ${val.toFixed(1)}${getNutrientUnit(name)}</span>`;
            }
        });
        mealCard.innerHTML = `
            <div class="meal-header">
                <div class="meal-title-group">
                    <h3 class="meal-name-editable" style="cursor: pointer;" data-placeholder="${t('untitled_meal')}">${escapeHtml(meal.name || t('untitled_meal'))}</h3>
                    <div class="meal-nutrients-grid">
                        <span class="nutrient-badge kcal">${Math.round(mealSummary.calories)} kcal</span>
                        <span class="nutrient-badge macro">P: ${mealSummary.protein.toFixed(1)}g</span>
                        <span class="nutrient-badge macro">C: ${mealSummary.carbs.toFixed(1)}g</span>
                        <span class="nutrient-badge macro">G: ${mealSummary.fat.toFixed(1)}g</span>
                        <span class="nutrient-badge fiber-badge">Fib: ${mealSummary.fiber.toFixed(1)}g</span>
                        ${microsHtml}
                    </div>
                </div>
                <div class="meal-header-actions">
                    <button class="edit-btn-mini copy-meal-trigger" title="${t('copy_btn')}">📋</button>
                    <button class="edit-btn-mini paste-meal-trigger ${!state.clipboard ? 'hidden' : ''}" title="${t('paste_btn')}">📥</button>
                    <button class="delete-btn delete-meal-trigger" title="${t('delete_btn')}">🗑️</button>
                    <span class="drag-handle" title="Arrastra para reordenar">☰</span>
                </div>
            </div>
            <div class="meal-items" data-meal-id="${meal.id}">
                ${(meal.items || []).map((item, idx) => {
                    const resolved = resolveItemFood(item);
                    if (!resolved) return '';
                    const { food, isDeleted } = resolved;
                    const isRecipe = food.type === 'recipe';
                    const unitCode = item.unit || (isRecipe ? 'unit' : (food.defaultUnit || 'g'));
                    const unitLabel = unitCode.startsWith('custom:')
                        ? unitCode.split(':').slice(2).join(':')
                        : tUnit(unitCode, null, isRecipe);
                    const ratio = getItemRatio(item, food);
                    const foodKcal = calculateCalories(food);
                    let foodMicros = [];
                    const visibleList = state.visibleMicros || [];
                    if (food.vitamins) Object.entries(food.vitamins).forEach(([n, v]) => {
                        if (visibleList.includes(n)) foodMicros.push(`${escapeHtml(n)}: ${(v * ratio).toFixed(1)}${getNutrientUnit(n)}`);
                    });
                    if (food.minerals) Object.entries(food.minerals).forEach(([n, v]) => {
                        if (visibleList.includes(n)) foodMicros.push(`${escapeHtml(n)}: ${(v * ratio).toFixed(1)}${getNutrientUnit(n)}`);
                    });
                    const brandDisplay = food.brand ? `<small style="color:var(--text-light); font-size:0.7rem;"> [${escapeHtml(food.brand)}]</small>` : '';
                    return `
                        <div class="meal-item" data-index="${idx}">
                            <div class="item-info">
                                <div class="item-name">
                                    ${isDeleted ? `<span style="color:#ff8a80; font-weight:bold; font-size:0.7rem;">[${t('deleted_badge')}]</span> ` : ''}
                                    ${escapeHtml(food.name)}${brandDisplay} 
                                    ${isRecipe ? `<small style="color:var(--secondary); font-size:0.6rem; border:1px solid var(--secondary); padding:0 2px; border-radius:2px;">${t('recipe_badge')}</small>` : ''}
                                </div>
                                <div class="item-meta">
                                    <span>
                                        <span class="editable-amount" data-meal-id="${meal.id}" data-index="${idx}">${item.amount}</span> ${escapeHtml(unitLabel)}
                                        - <strong>${Math.round(foodKcal * ratio)} kcal</strong>
                                    </span>
                                    <div class="item-nutrients-mini">P: ${((food.protein || 0) * ratio).toFixed(1)}g | C: ${((food.carbs || 0) * ratio).toFixed(1)}g | G: ${((food.fat || 0) * ratio).toFixed(1)}g | Fib: ${((food.fiber || 0) * ratio).toFixed(1)}g${foodMicros.length > 0 ? `<br><span class="micro-text">${foodMicros.join(' | ')}</span>` : ''}</div>
                                </div>
                            </div>
                            <div class="item-actions">
                                ${isRecipe ? `<button class="edit-btn-mini view-recipe-trigger" data-meal-id="${meal.id}" data-index="${idx}" title="Ver ingredientes">👁️</button>` : ''}
                                <button class="delete-btn remove-item-trigger" data-meal-id="${meal.id}" data-index="${idx}">×</button>
                                <span class="item-drag-handle">☰</span>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
            <div class="meal-footer"><button class="add-btn add-food-trigger" data-meal-id="${meal.id}">${t('add_food_btn')}</button></div>
        `;
        const nameEl = mealCard.querySelector('.meal-name-editable');
        nameEl.onclick = () => {
            const newName = prompt(t('prompt_rename_meal'), meal.name || '');
            if (newName !== null) {
                import('./meals-logic.js').then(m => m.renameMeal(meal.id, newName.trim(), onRenderAll));
            }
        };
        mealCard.querySelector('.copy-meal-trigger').onclick = () => onCopyMeal(meal.id);
        const pasteBtn = mealCard.querySelector('.paste-meal-trigger');
        if (pasteBtn) pasteBtn.onclick = () => onPasteMeal(meal.id);
        mealCard.querySelector('.delete-meal-trigger').onclick = () => onDeleteMeal(meal.id);
        mealCard.querySelector('.add-food-trigger').onclick = () => onAddFood(meal.id);
        mealCard.querySelectorAll('.view-recipe-trigger').forEach(btn => {
            btn.onclick = () => {
                if (options.onViewRecipe) options.onViewRecipe(btn.dataset.mealId, parseInt(btn.dataset.index));
            };
        });
        mealCard.querySelectorAll('.remove-item-trigger').forEach(btn => btn.onclick = () => onRemoveItem(btn.dataset.mealId, parseInt(btn.dataset.index)));
        mealCard.querySelectorAll('.editable-amount').forEach(span => span.onclick = (e) => onInlineEdit(e, span.dataset.mealId, parseInt(span.dataset.index)));
        mealsListEl.appendChild(mealCard);
        createSortable(mealCard.querySelector('.meal-items'), {
            group: 'foods', animation: 150, handle: '.item-drag-handle',
            onAdd: (evt) => {
                const meals = getCurrentMeals();
                const sourceMeal = meals.find(m => m.id === evt.from.dataset.mealId);
                const targetMeal = meals.find(m => m.id === evt.to.dataset.mealId);
                if (!sourceMeal || !targetMeal) return onRenderAll();
                const [movedItem] = sourceMeal.items.splice(evt.oldIndex, 1);
                targetMeal.items.splice(evt.newIndex, 0, movedItem);
                saveState(() => onRenderAll());
            },
            onUpdate: (evt) => {
                const meals = getCurrentMeals();
                const meal = meals.find(m => m.id === evt.from.dataset.mealId);
                const [movedItem] = meal.items.splice(evt.oldIndex, 1);
                meal.items.splice(evt.newIndex, 0, movedItem);
                saveState(() => onRenderAll());
            }
        });
    });
    createSortable(mealsListEl, { animation: 150, handle: '.drag-handle',
        onEnd: (evt) => {
            const meals = getCurrentMeals();
            const [movedMeal] = meals.splice(evt.oldIndex, 1);
            meals.splice(evt.newIndex, 0, movedMeal);
            saveState(() => onRenderAll());
        }
    });
}