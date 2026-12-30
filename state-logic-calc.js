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

    const factor = CONVERSION_FACTORS[unit] || 1;
    // Las recetas guardan nutrientes por porción
    if (isRecipe) return amount * factor;
    // La cantidad de referencia está en la unidad del alimento, que también puede ser oz, kg...
    const baseFactor = CONVERSION_FACTORS[food.defaultUnit] || 1;
    return (amount * factor) / (getFoodBaseAmount(food) * baseFactor);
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

export function calculateMealNutrients(meal, resolve = resolveItemFood) {
    const summary = {
        calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0,
        vitamins: {}, minerals: {}
    };

    if (!meal || !meal.items) return summary;

    meal.items.forEach(item => {
        const resolved = resolve(item);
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

/**
 * Devuelve la lista con los nutrientes de cada receta calculados a partir de sus
 * ingredientes actuales, en vez del total que se guardó con ella. Así, al corregir
 * un alimento, cambian solas las recetas que lo usan. No modifica los originales
 * ni escribe en Firebase.
 */
export function withLiveRecipes(foods) {
    const byId = new Map(foods.map(f => [f.id, f]));
    const done = new Map();

    // ¿La receta acaba conteniéndose a sí misma, directamente o a través de otras?
    const containsItself = (recipe) => {
        const seen = new Set();
        const pending = [recipe];
        while (pending.length > 0) {
            const food = pending.pop();
            if (food.type !== 'recipe' || !Array.isArray(food.items)) continue;
            for (const item of food.items) {
                if (!item) continue;
                if (item.foodId === recipe.id) return true;
                const next = byId.get(item.foodId);
                if (next && !seen.has(next.id)) {
                    seen.add(next.id);
                    pending.push(next);
                }
            }
        }
        return false;
    };

    const live = (food) => {
        if (food.type !== 'recipe' || !Array.isArray(food.items)) return food;
        if (done.has(food.id)) return done.get(food.id);

        const items = food.items.filter(Boolean);
        const resolve = (item) => {
            const current = byId.get(item.foodId);
            if (current) return { food: live(current), isDeleted: false };
            return item.snapshot ? { food: item.snapshot, isDeleted: true } : null;
        };

        let result = food;
        // Si falta algún ingrediente (el total saldría incompleto) o la receta se
        // contiene a sí misma (no tendría fin), se deja el total guardado
        const complete = items.length > 0 && items.every(i => byId.has(i.foodId) || i.snapshot);
        if (complete && !containsItself(food)) {
            const total = calculateMealNutrients({ items }, resolve);

            const portions = Number(food.portions) || 1;
            const perPortion = (values) => Object.fromEntries(
                Object.entries(values).map(([name, val]) => [name, val / portions])
            );
            result = {
                ...food,
                protein: total.protein / portions,
                carbs: total.carbs / portions,
                fat: total.fat / portions,
                fiber: total.fiber / portions,
                vitamins: perPortion(total.vitamins),
                minerals: perPortion(total.minerals)
            };
        }
        done.set(food.id, result);
        return result;
    };

    return foods.map(live);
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
