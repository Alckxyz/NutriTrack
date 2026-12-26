// Alimentos de bases de datos públicas, para rellenar el formulario de "Añadir alimento".
//
// - USDA (alimentos básicos, con vitaminas y minerales): va dentro de la app, en
//   vendor/usda-foods.json, así que no necesita clave ni conexión. Nombres en inglés.
// - Open Food Facts (productos envasados): se consulta por internet, por nombre o por
//   código de barras. Lo rellenan voluntarios: puede faltar o fallar algún dato.
//
// Todos los alimentos salen de aquí con los nutrientes de 100 g o 100 ml.

import { normalizeString } from './utils.js';
import { VITAMIN_NAMES, findNutrient } from './nutrient-names.js';

const OFF_API = 'https://world.openfoodfacts.org/api/v2/product/';
const OFF_SEARCH = 'https://search.openfoodfacts.org/search';
const OFF_FIELDS = 'code,product_name,product_name_es,brands,quantity,nutrition_data_per,product_quantity_unit,nutriments';

const round = (n) => Number(Number(n).toPrecision(4));

// ---------- USDA ----------

// Búsqueda en español: palabra → palabras en inglés (cualquiera de ellas vale)
const ES_EN = {
    aceite: 'oil', aceituna: 'olives', acelga: 'chard', aguacate: 'avocado', palta: 'avocado', ajo: 'garlic',
    albahaca: 'basil', almendra: 'almond', amaranto: 'amaranth', apio: 'celery', arandano: 'blueberry|cranberry',
    arroz: 'rice', arveja: 'peas', guisante: 'peas', atun: 'tuna', avellana: 'hazelnut', avena: 'oat|oatmeal',
    azucar: 'sugar', bacalao: 'cod', batata: 'sweetpotato|sweet potato', camote: 'sweetpotato|sweet potato',
    berenjena: 'eggplant', beterraga: 'beet', remolacha: 'beet', brocoli: 'broccoli', cacao: 'cocoa', cafe: 'coffee',
    calabacin: 'zucchini', calabaza: 'squash|pumpkin', zapallo: 'squash|pumpkin', camaron: 'shrimp', canela: 'cinnamon',
    carne: 'beef', res: 'beef', vaca: 'beef', ternera: 'veal|beef', cebada: 'barley', cebolla: 'onion', cerdo: 'pork',
    chancho: 'pork', cereza: 'cherry', chocolate: 'chocolate', chia: 'chia', choclo: 'corn', maiz: 'corn',
    ciruela: 'plum', coco: 'coconut', coliflor: 'cauliflower', cordero: 'lamb', crema: 'cream', crudo: 'raw',
    cruda: 'raw', cocido: 'cooked', cocida: 'cooked', hervido: 'boiled', hervida: 'boiled', asado: 'roasted|broiled',
    asada: 'roasted|broiled', frito: 'fried', frita: 'fried', horneado: 'baked', durazno: 'peach', melocoton: 'peach',
    entero: 'whole', entera: 'whole', esparrago: 'asparagus', espinaca: 'spinach', fideo: 'noodles|pasta|spaghetti',
    frambuesa: 'raspberry', frejol: 'beans', frijol: 'beans', poroto: 'beans', judia: 'beans', alubia: 'beans',
    fresa: 'strawberry', frutilla: 'strawberry', galleta: 'cookie|cracker', garbanzo: 'chickpeas', granada: 'pomegranate',
    guayaba: 'guava', haba: 'broadbeans', harina: 'flour', helado: 'ice cream', higado: 'liver', higo: 'fig',
    huevo: 'egg', clara: 'white', yema: 'yolk', integral: 'whole wheat|whole grain|brown', jamon: 'ham', jengibre: 'ginger',
    jugo: 'juice', zumo: 'juice', kiwi: 'kiwifruit', leche: 'milk', lechuga: 'lettuce', lenteja: 'lentil', limon: 'lemon',
    lima: 'lime', linaza: 'flaxseed', lino: 'flaxseed', lomo: 'loin|tenderloin', mandarina: 'tangerine', mango: 'mango',
    mani: 'peanut', cacahuete: 'peanut', mantequilla: 'butter', manzana: 'apple', margarina: 'margarine', mariscos: 'mollusks|crustaceans',
    mayonesa: 'mayonnaise', melon: 'melon', miel: 'honey', mora: 'blackberry', mostaza: 'mustard', muslo: 'thigh',
    naranja: 'orange', nuez: 'walnut|nuts', nueces: 'walnut|nuts', oliva: 'olive', oregano: 'oregano', pan: 'bread',
    papa: 'potato', patata: 'potato', papaya: 'papaya', pasa: 'raisin', pasta: 'pasta|spaghetti', pavo: 'turkey',
    pechuga: 'breast', pepino: 'cucumber', pera: 'pear', perejil: 'parsley', pescado: 'fish', pierna: 'leg|drumstick',
    pimenton: 'peppers|paprika', pimiento: 'peppers', pimienta: 'pepper', pina: 'pineapple', pistacho: 'pistachio',
    platano: 'banana|plantain', pollo: 'chicken', queso: 'cheese', quinua: 'quinoa', quinoa: 'quinoa', rabano: 'radish',
    repollo: 'cabbage', col: 'cabbage', sal: 'salt', salchicha: 'sausage|frankfurter', salmon: 'salmon', sandia: 'watermelon',
    sardina: 'sardine', semilla: 'seeds', sesamo: 'sesame', soya: 'soy|soybean', soja: 'soy|soybean', suero: 'whey',
    te: 'tea', tocino: 'bacon', tomate: 'tomato', toronja: 'grapefruit', pomelo: 'grapefruit', trigo: 'wheat', trucha: 'trout',
    uva: 'grapes', vainita: 'snap beans', vinagre: 'vinegar', vino: 'wine', cerveza: 'beer', yogur: 'yogurt', yuca: 'cassava',
    zanahoria: 'carrot', molida: 'ground', molido: 'ground', descremada: 'nonfat|skim', desnatada: 'nonfat|skim',
    blanco: 'white', blanca: 'white', negro: 'black', negra: 'black', rojo: 'red', roja: 'red', verde: 'green',
    amarillo: 'yellow', dulce: 'sweet', seco: 'dried', seca: 'dried', polvo: 'dry|powder', piel: 'skin', sin: 'without', agua: 'water'
};
const SKIP = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'con', 'en', 'al', 'a', 'y', 'of', 'the', 'with', 'and']);

/** Palabras que valen para un término: [{ words, exact }]. "exact": palabra completa (o su plural). */
function alternatives(term) {
    const es = ES_EN[term] || ES_EN[term.replace(/s$/, '')] || ES_EN[term.replace(/es$/, '')];
    const own = { text: term, exact: false };
    if (!es) return [own];
    const english = es.split('|').map(text => ({ text, exact: true }));
    // "te" o "pan" sueltos también empiezan otras palabras ("tempeh", "pancakes")
    return term.length > 3 ? [...english, own] : english;
}

// "Fish, tuna, fresh": el nombre de verdad es el segundo
const GROUP = /^(beverages|fish|crustaceans|mollusks|nuts|seeds|spices|game meat), */;

const singular = (w) => w.replace(/ies$/, 'y').replace(/(o|sh|ch)es$/, '$1').replace(/([^s])s$/, '$1');

let usdaPromise = null;

function loadUsda() {
    usdaPromise ||= fetch('./vendor/usda-foods.json')
        .then(res => { if (!res.ok) throw new Error('usda ' + res.status); return res.json(); })
        .then(data => ({
            ...data,
            index: data.foods.map(([name]) => {
                const plain = normalizeString(name);
                const split = (s) => s.split(/[^a-z0-9%]+/).filter(Boolean).map(singular);
                return { all: split(plain), head: split(plain.replace(GROUP, '').split(',')[0]), length: plain.length };
            })
        }))
        .catch(err => { usdaPromise = null; throw err; });
    return usdaPromise;
}

function usdaFood(data, row) {
    const [name, protein, carbs, fat, fiber, ...rest] = row;
    const pick = (names, from) => Object.fromEntries(names.map((n, i) => [n, rest[from + i]]).filter(([, v]) => v > 0));
    return {
        name, brand: '', unit: 'g', protein, carbs, fat, fiber: fiber ?? undefined,
        vitamins: pick(data.vitamins, 0), minerals: pick(data.minerals, data.vitamins.length), origin: 'usda'
    };
}

/** Puntos de un término en un alimento, o 0 si no aparece. */
function termScore(entry, options) {
    let best = 0;
    for (const { text, exact } of options) {
        const words = text.split(' ').map(singular);
        const has = (list) => words.every(w => list.some(x => exact ? x === w : x.startsWith(w)));
        if (!has(entry.all)) continue;
        const whole = words.every(w => entry.all.includes(w)) ? 4 : 0;
        const score = whole + (entry.head[0] === words[0] ? 30 : has(entry.head) ? 18 : 6);
        if (score > best) best = score;
    }
    return best;
}

/** Busca alimentos básicos por su nombre en inglés o en español. */
export async function searchUsda(query, limit = 25) {
    const terms = normalizeString(query).split(/[^a-z0-9%]+/).filter(w => w && !SKIP.has(w)).map(alternatives);
    if (!terms.length) return [];
    const data = await loadUsda();
    const found = [];
    data.index.forEach((entry, i) => {
        let score = 0;
        for (const options of terms) {
            const points = termScore(entry, options);
            if (!points) return;
            score += points;
        }
        if (i < data.basic) score += 8;                  // antes los básicos que los platos preparados
        if (entry.all.includes('raw')) score += 3;
        found.push({ i, score: score - entry.length / 8 });
    });
    return found.sort((a, b) => b.score - a.score || a.i - b.i).slice(0, limit).map(f => usdaFood(data, data.foods[f.i]));
}

// ---------- Open Food Facts ----------

// Open Food Facts da todo en gramos; aquí se pasa a la unidad que usa la app (mg o mcg)
const OFF_NUTRIENTS = {
    'vitamin-a': 'Vit A', 'vitamin-b1': 'Vit B1', 'vitamin-b2': 'Vit B2', 'vitamin-pp': 'Vit B3', 'pantothenic-acid': 'Vit B5',
    'vitamin-b6': 'Vit B6', biotin: 'Vit B7', 'vitamin-b9': 'Vit B9', 'vitamin-b12': 'Vit B12', 'vitamin-c': 'Vit C',
    'vitamin-d': 'Vit D', 'vitamin-e': 'Vit E', 'vitamin-k': 'Vit K', calcium: 'Calcio', iron: 'Hierro', magnesium: 'Magnesio',
    phosphorus: 'Fósforo', potassium: 'Potasio', sodium: 'Sodio', zinc: 'Zinc', copper: 'Cobre', manganese: 'Manganeso',
    selenium: 'Selenio', iodine: 'Yodo'
};

/** Convierte un producto de Open Food Facts. Lo que no trae queda sin definir (no como cero). */
export function offToFood(product) {
    const n = product.nutriments || {};
    const grams = (key) => {
        const v = n[key + '_100g'];
        return v === '' || v == null || !(Number(v) >= 0) ? undefined : Number(v);
    };
    const macro = (key) => { const v = grams(key); return v === undefined || v > 100 ? undefined : round(v); };
    const vitamins = {}, minerals = {};
    for (const [key, name] of Object.entries(OFF_NUTRIENTS)) {
        const v = grams(key);
        if (!v || v > 100) continue;
        (VITAMIN_NAMES.includes(name) ? vitamins : minerals)[name] = round(v * (findNutrient(name).unit === 'mcg' ? 1e6 : 1e3));
    }
    const brand = [].concat(product.brands || []).join(',').split(',')[0].replace(/^[a-z]{2}:/, '').trim();
    const liquid = /ml/i.test(product.nutrition_data_per || '') || /^(ml|cl|dl|l)$/i.test(product.product_quantity_unit || '')
        || /\d\s*(ml|cl|dl|l|lt|litros?)\b/i.test(product.quantity || '');
    return {
        name: String(product.product_name_es || product.product_name || '').trim(), brand, unit: liquid ? 'ml' : 'g',
        protein: macro('proteins'), carbs: macro('carbohydrates'), fat: macro('fat'), fiber: macro('fiber'),
        vitamins, minerals, barcode: String(product.code || ''), origin: 'off'
    };
}

export const hasMacros = (food) => [food.protein, food.carbs, food.fat].every(v => v !== undefined);

async function getJSON(url, signal) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    const timer = setTimeout(abort, 15000);
    signal?.addEventListener('abort', abort);
    try {
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok && res.status !== 404) throw new Error('Open Food Facts ' + res.status);
        return await res.json();
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
    }
}

/** Busca productos envasados por nombre o marca. Solo devuelve los que tienen proteína, carbohidratos y grasas. */
export async function searchOff(query, signal, limit = 20) {
    // Solo letras y números (los signos son órdenes para el buscador) y en minúsculas (también "AND")
    const words = query.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w && !SKIP.has(w));
    if (!words.length) return [];
    // Cada palabra puede estar en el nombre o en la marca, que se guarda como "xx:el-ceibo"
    const q = words.map(w => {
        const brand = normalizeString(w);
        return `(${w} OR brands:*${brand} OR brands:*${brand}-*)`;
    }).join(' AND ');
    // Sin "langs" solo mira los nombres en inglés
    const params = new URLSearchParams({ q, langs: 'es,en', page_size: '50', fields: OFF_FIELDS });
    const data = await getJSON(`${OFF_SEARCH}?${params}`, signal);
    return (data.hits || []).map(offToFood).filter(f => f.name && hasMacros(f)).slice(0, limit);
}

/** Producto con ese código de barras, o null si no está. */
export async function findByBarcode(code) {
    const data = await getJSON(`${OFF_API}${encodeURIComponent(code)}?fields=${OFF_FIELDS}`);
    return data.status === 1 && data.product ? { ...offToFood(data.product), barcode: code } : null;
}
