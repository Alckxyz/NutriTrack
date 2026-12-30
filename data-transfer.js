// Formato de los archivos de exportar e importar (alimentos, planes y rutinas).
// Aquí solo se preparan y se revisan los datos: no lee ni escribe en Firebase.
// Los archivos exportados con versiones anteriores de la app siguen sirviendo.

import { isValidBarcode } from './barcode.js';

const clean = (text) => String(text || '').trim();
const sameText = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** El archivo no es del tipo esperado. El mensaje se muestra al usuario. */
export class WrongFileError extends Error {}

function numbersOnly(values) {
    return Object.fromEntries(Object.entries(isObject(values) ? values : {})
        .map(([name, val]) => [name, parseFloat(val)])
        .filter(([name, val]) => name && Number.isFinite(val)));
}

// ---- Alimentos y recetas ----

/** Alimentos del usuario con sus medidas propias (vaso, taza...). */
export function buildFoodExport(foods, foodConversions) {
    return foods.map(({ source, ownerName, ...food }) => ({
        ...food,
        conversions: (foodConversions[food.id] || []).map(({ name, grams, originalQty, totalWeight }) =>
            ({ name, grams, originalQty, totalWeight }))
    }));
}

function readConversions(list) {
    return (Array.isArray(list) ? list : []).map(c => {
        const originalQty = parseFloat(c?.originalQty) || 1;
        const grams = parseFloat(c?.grams) || (parseFloat(c?.totalWeight) || 0) / originalQty;
        return { name: clean(c?.name), grams, originalQty, totalWeight: parseFloat(c?.totalWeight) || grams * originalQty };
    }).filter(c => c.name && c.grams > 0);
}

/**
 * Prepara la importación. Devuelve una lista de { id, existing, data, conversions }:
 * - existing: el alimento propio que se actualiza (mismo nombre y marca), o null si es nuevo
 * - conversions: { id (si ya existe), data } de las medidas que hay que crear o cambiar
 * @param {Function} newId crea el id de un alimento nuevo
 */
export function planFoodImport(file, { ownFoods, foodConversions, uid, newId }) {
    const list = Array.isArray(file) ? file : file?.foodList;
    const foods = (Array.isArray(list) ? list : []).filter(f =>
        isObject(f) && clean(f.name) && !Array.isArray(f.exercises)
        && ['protein', 'carbs', 'fat'].some(k => f[k] !== undefined));
    if (foods.length === 0) throw new WrongFileError('Ese archivo no es una lista de alimentos');

    // Primero los ids de todos: las recetas del archivo apuntan a los ids de la cuenta
    // de origen y hay que cambiarlos por los de esta
    const idMap = new Map();
    const entries = [];
    foods.forEach(food => {
        const repeated = entries.find(e => sameText(e.food.name, food.name) && sameText(e.food.brand, food.brand));
        const existing = ownFoods.find(f => sameText(f.name, food.name) && sameText(f.brand, food.brand)) || null;
        const id = repeated?.id || existing?.id || newId();
        if (food.id) idMap.set(food.id, id);
        if (repeated) repeated.food = food; // el mismo alimento dos veces: vale el último
        else entries.push({ id, existing, food });
    });

    return entries.map(({ id, existing, food }) => {
        const isRecipe = food.type === 'recipe' && Array.isArray(food.items);
        const data = {
            name: clean(food.name),
            brand: clean(food.brand),
            protein: parseFloat(food.protein) || 0,
            carbs: parseFloat(food.carbs) || 0,
            fat: parseFloat(food.fat) || 0,
            fiber: parseFloat(food.fiber) || 0,
            vitamins: numbersOnly(food.vitamins),
            minerals: numbersOnly(food.minerals)
        };
        if (isRecipe) {
            data.type = 'recipe';
            data.portions = parseFloat(food.portions) || 1;
            data.totalWeight = parseFloat(food.totalWeight) || 0;
            // Un ingrediente que no está en el archivo conserva su id: puede ser de otra
            // persona. Si no se encuentra, la app usa la copia (snapshot) que lleva.
            data.items = food.items.filter(item => isObject(item) && item.foodId)
                .map(item => ({ ...item, foodId: idMap.get(item.foodId) || item.foodId }));
        } else {
            data.defaultUnit = food.defaultUnit || 'g';
            const usualBase = ['g', 'ml'].includes(data.defaultUnit) ? 100 : 1;
            data.baseAmount = parseFloat(food.baseAmount) || usualBase;
            const barcode = clean(food.barcode);
            if (isValidBarcode(barcode)) data.barcode = barcode;
            // Tenía el mismo nombre que una receta: deja de serlo
            if (existing?.type === 'recipe') Object.assign(data, { type: 'standard', items: [] });
        }

        const current = existing ? (foodConversions[id] || []) : [];
        const conversions = [];
        readConversions(food.conversions).forEach(conv => {
            const same = current.find(c => sameText(c.name, conv.name));
            if (!same) conversions.push({ id: null, data: conv });
            else if (same.ownerId === uid && Math.abs((same.grams || 0) - conv.grams) > 1e-6) {
                conversions.push({ id: same.id, data: conv });
            }
        });
        return { id, existing, data, conversions };
    });
}

// ---- Planes de comidas ----

const isMealList = (list) => Array.isArray(list)
    && list.every(m => isObject(m) && Array.isArray(m.items) && m.type !== 'recipe');
const hasFood = (meals) => (meals || []).some(m => (m?.items || []).length > 0);

/** Días que tienen algo apuntado (los vacíos no se exportan). */
export function daysWithFood(dailyPlans) {
    return Object.fromEntries(Object.entries(dailyPlans || {})
        .filter(([, meals]) => isMealList(meals) && hasFood(meals)));
}

/** Devuelve { days } (planes diarios) o { name, meals } (plan estándar). */
export function readPlanFile(file) {
    if (isObject(file?.dailyPlans)) {
        const days = Object.fromEntries(Object.entries(daysWithFood(file.dailyPlans))
            .filter(([date]) => /^\d{4}-\d{2}-\d{2}$/.test(date)));
        if (Object.keys(days).length > 0) return { days };
        throw new WrongFileError('Ese archivo no tiene ningún día con comidas');
    }
    const meals = Array.isArray(file) ? file : file?.meals;
    if (!isMealList(meals) || meals.length === 0) throw new WrongFileError('Ese archivo no es un plan de comidas');
    return { name: clean(file.planName), meals };
}

/** Días importados que ya tienen comidas distintas en la cuenta. */
export function conflictingDays(current, imported) {
    return Object.keys(imported).filter(date =>
        hasFood(current?.[date]) && JSON.stringify(current[date]) !== JSON.stringify(imported[date]));
}

// ---- Rutinas ----

/** Rutinas con su plan y sus ejercicios en orden. */
export function buildRoutineExport(routines, exercisePlans, pickConfig) {
    const planNames = new Map((exercisePlans || []).map(p => [p.id, p.name || 'Plan']));
    return routines.map(r => ({
        name: r.name,
        planName: planNames.get(r.planId || 'ep1') || null,
        exercises: (r.exercises || []).map(ex => pickConfig(ex))
    }));
}

/**
 * Devuelve { newPlans, routines: [{ name, planId, exercises }] }. Cada rutina vuelve a su
 * plan (se crea si no hay uno con ese nombre). Los archivos antiguos no dicen el plan:
 * sus rutinas van al actual. Los ejercicios conservan el orden que tienen en el archivo.
 */
export function planRoutineImport(file, { exercisePlans, currentPlanId, pickConfig, newPlanId }) {
    const valid = Array.isArray(file) && file.length > 0
        && file.every(r => isObject(r) && Array.isArray(r.exercises));
    if (!valid) throw new WrongFileError('Ese archivo no es de rutinas');

    const newPlans = [];
    const planIdFor = (name) => {
        if (!name) return currentPlanId;
        const plan = [...(exercisePlans || []), ...newPlans].find(p => sameText(p.name, name));
        if (plan) return plan.id;
        newPlans.push({ id: newPlanId(newPlans.length), name });
        return newPlans[newPlans.length - 1].id;
    };
    const routines = file.map(r => ({
        name: clean(r.name) || 'Rutina Importada',
        planId: planIdFor(clean(r.planName)),
        exercises: r.exercises.filter(ex => isObject(ex) && clean(ex.name))
            .map((ex, order) => ({ ...pickConfig(ex), order }))
    }));
    return { newPlans, routines };
}
