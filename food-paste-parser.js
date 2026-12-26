// Lee el texto que devuelve una IA (ver AI_PROMPT en database-paste-logic.js).
// Tolera los descuidos habituales: negritas, viñetas, comas decimales, unidades
// junto al número, saludos antes del nombre y nombres de nutrientes distintos.
import { findNutrient } from './nutrient-names.js';

const MACROS = {
    protein: ['proteina', 'proteinas', 'protein', 'proteins'],
    carbs: ['carbohidrato', 'carbohidratos', 'carbohidratos totales', 'hidratos de carbono', 'carbs', 'carbohydrates', 'total carbohydrates'],
    fat: ['grasa', 'grasas', 'grasa total', 'grasas totales', 'lipidos', 'fat', 'fats', 'total fat'],
    fiber: ['fibra', 'fibras', 'fibra dietetica', 'fibra alimentaria', 'fiber', 'dietary fiber']
};
const SECTIONS = {
    vitamins: ['vitamina', 'vitaminas', 'vitamin', 'vitamins'],
    minerals: ['mineral', 'minerales', 'minerals'],
    units: ['unidad', 'unidades', 'unit', 'units', 'conversion', 'conversiones', 'conversions']
};
const BASE_UNITS = {
    g: ['g', 'gr', 'grs', 'gramo', 'gramos', 'gram', 'grams'],
    ml: ['ml', 'mililitro', 'mililitros', 'milliliters']
};
const NAME_KEYS = ['nombre', 'nombre del alimento', 'alimento', 'name', 'food'];
const BRAND_KEYS = ['marca', 'brand'];
const AMOUNT_KEYS = ['amount', 'base amount', 'cantidad'];
const NO_BRAND = ['', '-', 'x', 'ninguna', 'sin marca', 'no aplica', 'n/a', 'generico', 'generica'];

const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const round = (n) => Math.round(n * 10000) / 10000;
const findKey = (table, key) => Object.keys(table).find(k => table[k].includes(key));

function cleanLine(line) {
    return line
        .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '') // marcas invisibles al copiar
        .replace(/\u00a0/g, ' ')
        .replace(/[*`_#]/g, '')
        .replace(/^\s*[-•–>]\s*/, '')
        .trim();
}

function toNumber(text) {
    const m = String(text).replace(',', '.').match(/\d*\.?\d+/);
    return m ? parseFloat(m[0]) : NaN;
}

/** Pasa el valor a la unidad de la app si la IA escribió otra (ej.: "0.5 mg" de Vit A). */
function toNutrientUnit(value, text, nutrient) {
    const m = plain(text).replace(/[µμ]/g, 'mc').match(/(?:^|[\d\s(])(mcg|ug|mg|g|ui|iu)\b/);
    if (!m) return value;
    if (m[1] === 'ui' || m[1] === 'iu') {
        const factor = { 'Vit A': 0.3, 'Vit D': 0.025, 'Vit E': 0.67 }[nutrient.name];
        return factor ? value * factor : value;
    }
    const mcg = { mcg: 1, ug: 1, mg: 1000, g: 1000000 };
    return value * mcg[m[1]] / mcg[nutrient.unit];
}

/** Devuelve el alimento, o null si falta el nombre, la proteína, los carbohidratos o las grasas. */
export function parsePastedFood(text) {
    const lines = String(text).split(/\r?\n/).map(cleanLine).filter(Boolean);
    const macros = {};
    const vitamins = {}, minerals = {}, units = [];
    let name = '', brand = '', amount = null, singleUnit = '', section = null, started = false;

    const addUnit = (key, valueText) => {
        const value = toNumber(valueText);
        if (key && value > 0) units.push({ name: key, value });
    };

    for (const line of lines) {
        const sep = line.indexOf(':');
        const rawKey = (sep === -1 ? line : line.slice(0, sep)).trim();
        const value = sep === -1 ? '' : line.slice(sep + 1).trim();
        const key = plain(rawKey).replace(/\([^)]*\)/g, '').trim();

        const header = findKey(SECTIONS, key);
        if (header && !value) { section = header; started = true; continue; }

        if (sep === -1) {
            // El nombre es la última línea suelta antes de los datos (así se ignoran los saludos)
            if (!started && !/^(estoy listo|por |per |valores )/.test(key) && /\p{L}/u.test(line)) name = line.replace(/\.$/, '');
            continue;
        }
        if (!value) continue;

        if (NAME_KEYS.includes(key)) { if (!started) name = value; continue; }
        if (BRAND_KEYS.includes(key)) { if (!NO_BRAND.includes(plain(value))) brand = value; continue; }

        const macro = findKey(MACROS, key);
        if (macro) {
            started = true;
            const number = toNumber(value);
            if (macros[macro] === undefined && !isNaN(number)) macros[macro] = number;
            continue;
        }

        if (AMOUNT_KEYS.includes(key)) { amount = toNumber(value) || null; continue; }
        if (header === 'units') {
            // "Unidades: g: 40", "Unidad: g" o, dentro de la lista, "unidad: 2"
            if (value.includes(':')) { section = 'units'; addUnit(...value.split(':').map(s => s.trim())); }
            else if (/^\d/.test(value)) addUnit(rawKey, value);
            else singleUnit = value;
            continue;
        }
        if (section === 'units' && !findNutrient(rawKey)) { addUnit(rawKey, value); continue; }

        const number = toNumber(value);
        if (isNaN(number)) continue;
        const nutrient = findNutrient(rawKey);
        if (nutrient) {
            // Se guarda en su grupo aunque la IA lo haya puesto en el otro; si se repite, vale el primero
            const group = nutrient.type === 'vitamins' ? vitamins : minerals;
            const unitText = /\d\s*[a-zµμ]/i.test(value) ? value : rawKey.replace(/^[^(]*/, '');
            if (group[nutrient.name] === undefined) group[nutrient.name] = round(toNutrientUnit(number, unitText, nutrient));
        } else if (section === 'vitamins') vitamins[rawKey] = number;
        else if (section === 'minerals') minerals[rawKey] = number;
    }

    if (!name || [macros.protein, macros.carbs, macros.fat].includes(undefined)) return null;

    // La cantidad de referencia son los g o ml; el resto son unidades equivalentes
    const baseUnitOf = (u) => findKey(BASE_UNITS, plain(u));
    let base = units.find(u => baseUnitOf(u.name));
    if (!base && !singleUnit) base = units[0];
    const defaultUnit = base ? (baseUnitOf(base.name) || base.name) : (baseUnitOf(singleUnit) || singleUnit || 'g');
    const isWeight = defaultUnit === 'g' || defaultUnit === 'ml';
    const baseAmount = amount || (base && base.value) || (isWeight ? 100 : 1);

    // "taza: 2" con "g: 160" significa que 160 g son 2 tazas
    const conversions = units
        .filter(u => u !== base && !baseUnitOf(u.name))
        .map(u => ({ name: u.name, grams: baseAmount / u.value, originalQty: u.value, totalWeight: baseAmount }));

    return {
        name, brand,
        protein: macros.protein, carbs: macros.carbs, fat: macros.fat, fiber: macros.fiber || 0,
        vitamins, minerals, conversions, baseAmount, defaultUnit
    };
}

/** true si los macros pesan más que el alimento: la IA dio los valores de otra cantidad. */
export function exceedsBaseAmount(food) {
    if (food.defaultUnit !== 'g' && food.defaultUnit !== 'ml') return false;
    // Margen por redondeos y por líquidos más densos que el agua (jarabes: ~1.4 g/ml)
    const margin = food.defaultUnit === 'ml' ? 1.5 : 1.05;
    return food.protein + food.carbs + food.fat > food.baseAmount * margin;
}
