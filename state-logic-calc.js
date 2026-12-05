import { state } from './state-base.js';
import { t } from './i18n.js';
import { CONVERSION_FACTORS } from './utils.js';

export function calculateCalories(food) {
    if (!food) return 0;
    const p = food.protein || 0;
    const c = food.carbs || 0;
    const f = food.fat || 0;
    return (p * 4) + (c * 4) + (f * 9);
}

/** Cantidad de referencia a la que corresponden los nutrientes del alimento. */
export function getFoodBaseAmount(food) {
    const baseUnit = food.defaultUnit || 'g';
    const defaultBase = (baseUnit === 'g' || baseUnit === 'ml') ? 100 : 1;
    return food.baseAmount || defaultBase;
}

/**
 * Factor por el que hay que multiplicar los nutrientes del alimento
 * para la cantidad/unidad de un ítem (comida o ingrediente de receta).
 * Único lugar donde se hace este cálculo.
 */
export function getItemRatio(item, food) {
    if (!item || !food) return 0;
    const isRecipe = food.type === 'recipe';
    const amount = Number(item.amount) || 0;
    const unit = item.unit || (isRecipe ? 'unit' : (food.defaultUnit || 'g'));

    if (unit.startsWith('custom:')) {
        const weightPerUnit = parseFloat(unit.split(':')[1]) || 0;
        return (amount * weightPerUnit) / getFoodBaseAmount(food);
    }

    const amountInBase = amount * (CONVERSION_FACTORS[unit] || 1);
    // Las recetas guardan nutrientes por porción
    return isRecipe ? amountInBase : amountInBase / getFoodBaseAmount(food);
}

/**
 * Busca el alimento de un ítem; si fue borrado usa la copia guardada (snapshot).
 * Devuelve { food, isDeleted } o null.
 */
export function resolveItemFood(item) {
    if (!item || !item.foodId) return null;
    const food = state.foodList.find(f => f && f.id === item.foodId);
    if (food) return { food, isDeleted: false };
    if (item.snapshot) return { food: item.snapshot, isDeleted: true };
    return null;
}

export function calculateMealNutrients(meal) {
    const summary = {
        calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0,
        vitamins: {}, minerals: {}
    };

    if (!meal || !meal.items) return summary;

    meal.items.forEach(item => {
        const resolved = resolveItemFood(item);
        const food = resolved
            ? resolved.food
            : { name: t('deleted_badge'), protein: 0, carbs: 0, fat: 0, vitamins: {}, minerals: {} };

        const ratio = getItemRatio(item, food);

        summary.calories += calculateCalories(food) * ratio;
        summary.protein += (food.protein || 0) * ratio;
        summary.carbs += (food.carbs || 0) * ratio;
        summary.fat += (food.fat || 0) * ratio;
        summary.fiber += (food.fiber || 0) * ratio;

        if (food.vitamins) {
            Object.entries(food.vitamins).forEach(([name, val]) => {
                summary.vitamins[name] = (summary.vitamins[name] || 0) + (val * ratio);
            });
        }
        if (food.minerals) {
            Object.entries(food.minerals).forEach(([name, val]) => {
                summary.minerals[name] = (summary.minerals[name] || 0) + (val * ratio);
            });
        }
    });

    return summary;
}

/** Copia de los datos del alimento que se guarda junto al ítem por si luego se borra. */
export function createFoodSnapshot(food) {
    return {
        name: food.name,
        brand: food.brand || '',
        protein: food.protein || 0,
        carbs: food.carbs || 0,
        fat: food.fat || 0,
        fiber: food.fiber || 0,
        vitamins: food.vitamins || {},
        minerals: food.minerals || {},
        baseAmount: getFoodBaseAmount(food),
        defaultUnit: food.defaultUnit || 'g',
        type: food.type || 'standard',
        items: food.items || []
    };
}
