// Nombres únicos de vitaminas y minerales.
//
// Cada IA escribe los nutrientes a su manera ("Vitamina B3", "Niacina", "Niacin"...).
// Aquí se pasan todos al mismo nombre, el que ya usan los alimentos guardados
// ("Vit B3", "Potasio"), para que no se cuenten por separado.

// nombre único: [unidad, otros nombres (sin tildes y en minúsculas)]
const VITAMINS = {
    'Vit A': ['mcg', 'a', 'retinol'],
    'Vit B1': ['mg', 'b1', 'tiamina', 'thiamin', 'thiamine'],
    'Vit B2': ['mg', 'b2', 'riboflavina', 'riboflavin'],
    'Vit B3': ['mg', 'b3', 'niacina', 'niacin'],
    'Vit B5': ['mg', 'b5', 'acido pantotenico', 'pantothenic acid'],
    'Vit B6': ['mg', 'b6', 'piridoxina', 'pyridoxine'],
    'Vit B7': ['mcg', 'b7', 'biotina', 'biotin'],
    'Vit B9': ['mcg', 'b9', 'acido folico', 'folic acid', 'folato', 'folatos', 'folate'],
    'Vit B12': ['mcg', 'b12', 'cobalamina', 'cobalamin'],
    'Vit C': ['mg', 'c', 'acido ascorbico', 'ascorbic acid'],
    'Vit D': ['mcg', 'd', 'd2', 'd3', 'colecalciferol'],
    'Vit E': ['mg', 'e', 'tocoferol', 'alfa-tocoferol'],
    'Vit K': ['mcg', 'k', 'k1', 'k2', 'filoquinona']
};

const MINERALS = {
    'Calcio': ['mg', 'calcium'],
    'Hierro': ['mg', 'iron'],
    'Magnesio': ['mg', 'magnesium'],
    'Fósforo': ['mg', 'phosphorus'],
    'Potasio': ['mg', 'potassium'],
    'Sodio': ['mg', 'sodium'],
    'Zinc': ['mg', 'cinc'],
    'Cobre': ['mg', 'copper'],
    'Manganeso': ['mg', 'manganese'],
    'Selenio': ['mcg', 'selenium'],
    'Yodo': ['mcg', 'iodo', 'iodine']
};

export const VITAMIN_NAMES = Object.keys(VITAMINS);
export const MINERAL_NAMES = Object.keys(MINERALS);

const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();

const LOOKUP = new Map();
for (const [type, table] of [['vitamins', VITAMINS], ['minerals', MINERALS]]) {
    for (const [name, [unit, ...aliases]] of Object.entries(table)) {
        for (const alias of [plain(name), ...aliases]) LOOKUP.set(alias, { name, unit, type });
    }
}

/** Datos del nutriente ({ name, unit, type }) o null si no se conoce. */
export function findNutrient(rawName) {
    const full = plain(rawName);
    // "Vitamina B3 (Niacina)" y "Calcio (mg)": también se prueba sin el paréntesis
    for (const key of [full, full.replace(/\([^)]*\)/g, '').trim()]) {
        const short = key.replace(/^(vitamina|vitamin|vit)\b[\s.\-]*/, '').replace(/^([bdk])[\s-]+(\d+)$/, '$1$2');
        // Una letra suelta solo vale si delante decía "vitamina"
        const found = LOOKUP.get(key.length > 1 ? short : key.replace(/^[acdek]$/, ''));
        if (found) return found;
    }
    return null;
}

/** Nombre único del nutriente; si no se conoce, se deja como está. */
export function canonicalNutrientName(rawName) {
    const found = findNutrient(rawName);
    return found ? found.name : String(rawName ?? '').trim();
}
