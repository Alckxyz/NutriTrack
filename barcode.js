// Lector de códigos de barras de productos: EAN-13, EAN-8 y UPC-A (que es un EAN-13 que empieza por 0).
//
// Algunos navegadores traen el suyo (BarcodeDetector); iPhone, Firefox y Windows no.
// Por eso la app lleva este, que mira líneas sueltas de la imagen.

// Anchos (barra/espacio) de cada cifra. El tipo G es el mismo patrón al revés.
const L = ['3211', '2221', '2122', '1411', '1132', '1231', '1114', '1312', '1213', '3112'].map(s => [...s].map(Number));
const G = L.map(p => [...p].reverse());
// Primera cifra del EAN-13: sale de qué cifras de la izquierda son de tipo G
const FIRST = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

/** ¿Es un código válido? (8, 12 o 13 cifras y la última, de control, correcta) */
export function isValidBarcode(code) {
    if (!/^(\d{8}|\d{12}|\d{13})$/.test(code)) return false;
    const digits = [...code].reverse().map(Number);
    return digits.reduce((sum, d, i) => sum + d * (i % 2 ? 3 : 1), 0) % 10 === 0;
}

// Anchos de las franjas de una línea de grises. runs[0] es un espacio en blanco (puede medir 0).
// Hay dos formas de separarlas y se prueban ambas: cada una lee imágenes que la otra no.

/** Compara cada punto con la media de lo que lo rodea. Aguanta el ruido (poca luz). */
function runsByAverage(line) {
    const n = line.length;
    const sums = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) sums[i + 1] = sums[i] + line[i];
    const half = Math.max(12, Math.round(n / 16));
    // Positivo = más oscuro que lo que lo rodea
    const level = (i) => {
        const a = Math.max(0, i - half), b = Math.min(n, i + half + 1);
        return (sums[b] - sums[a]) / (b - a) - line[i];
    };
    const runs = [];
    let dark = false, start = 0, prev = level(0);
    for (let i = 1; i < n; i++) {
        const cur = level(i);
        // Un margen pequeño evita que el ruido del fondo cuente como barras
        if (dark ? cur < -3 : cur > 3) {
            const edge = i - 1 + Math.min(1, Math.max(0, prev / (prev - cur || 1)));
            runs.push(edge - start);
            start = edge;
            dark = !dark;
        }
        prev = cur;
    }
    runs.push(n - start);
    return runs;
}

/**
 * Aguanta imágenes algo borrosas o con barras muy finas. El borde entre dos franjas se pone a media altura entre el pico claro y el oscuro que lo
 * rodean.
 */
function runsByPeaks(line) {
    const n = line.length;
    const sorted = Float32Array.from(line).sort();
    // Diferencia mínima para contar como franja y no como ruido
    const delta = Math.max(12, (sorted[Math.floor(n * 0.95)] - sorted[Math.floor(n * 0.05)]) * 0.16);

    // Picos alternos: claro, oscuro, claro... (el primero siempre es claro)
    const peaks = [];
    let best = 0, dark = false;
    for (let i = 1; i < n; i++) {
        const sign = dark ? -1 : 1;
        if ((line[i] - line[best]) * sign > 0) best = i;
        else if ((line[best] - line[i]) * sign > delta) {
            peaks.push(best);
            best = i;
            dark = !dark;
        }
    }
    peaks.push(best);

    const runs = [];
    let start = 0;
    for (let k = 1; k < peaks.length; k++) {
        const mid = (line[peaks[k - 1]] + line[peaks[k]]) / 2;
        const falling = line[peaks[k - 1]] > mid;
        let i = peaks[k - 1] + 1;
        while (i < peaks[k] && (falling ? line[i] > mid : line[i] < mid)) i++;
        const edge = i - 1 + (line[i - 1] - mid) / (line[i - 1] - line[i] || 1);
        runs.push(edge - start);
        start = edge;
    }
    runs.push(n - start);
    return runs;
}

function readDigit(runs, at, module, allowG) {
    const total = runs[at] + runs[at + 1] + runs[at + 2] + runs[at + 3];
    if (Math.abs(total / module - 7) > 1.6) return null;
    let best = null, second = Infinity;
    for (const [type, table] of allowG ? [['L', L], ['G', G]] : [['L', L]]) {
        table.forEach((pattern, digit) => {
            let error = 0;
            for (let k = 0; k < 4; k++) error += Math.abs(runs[at + k] * 7 / total - pattern[k]);
            if (!best || error < best.error) { second = best ? best.error : second; best = { digit, type, error }; }
            else if (error < second) second = error;
        });
    }
    return best.error < 1.7 && second - best.error > 0.15 ? best : null;
}

function decodeAt(runs, start, perSide) {
    const count = 3 + perSide * 4 + 5 + perSide * 4 + 3;
    if (start + count > runs.length) return null;
    let width = 0;
    for (let i = start; i < start + count; i++) width += runs[i];
    const module = width / (perSide * 14 + 11);
    const isGuard = (from, size) => {
        for (let i = from; i < from + size; i++) if (Math.abs(runs[i] / module - 1) > 0.75) return false;
        return true;
    };
    const middle = start + 3 + perSide * 4;
    const right = middle + 5;
    // Marcas de inicio, centro y fin, y el margen blanco de los lados
    if (!isGuard(start, 3) || !isGuard(middle, 5) || !isGuard(right + perSide * 4, 3)) return null;
    if (runs[start - 1] < module * 4 || (runs[start + count] ?? 0) < module * 4) return null;

    let code = '', types = '';
    for (let i = 0; i < perSide; i++) {
        const d = readDigit(runs, start + 3 + i * 4, module, perSide === 6);
        if (!d) return null;
        code += d.digit;
        types += d.type;
    }
    for (let i = 0; i < perSide; i++) {
        const d = readDigit(runs, right + i * 4, module, false);
        if (!d) return null;
        code += d.digit;
    }
    if (perSide === 6) {
        const first = FIRST.indexOf(types);
        if (first < 0) return null;
        code = first + code;
    }
    return isValidBarcode(code) ? code : null;
}

/** Lee el código de una línea de grises (0 negro, 255 blanco), en cualquiera de los dos sentidos. */
export function decodeLine(line) {
    for (const toRuns of [runsByPeaks, runsByAverage]) {
        const runs = toRuns(line);
        for (const list of [runs, runs.length % 2 ? [...runs].reverse() : [0, ...runs].reverse()]) {
            for (let start = 1; start + 43 <= list.length; start += 2) {
                const code = decodeAt(list, start, 6) || decodeAt(list, start, 4);
                if (code) return code;
            }
        }
    }
    return null;
}

/** Busca un código en una imagen ({ data, width, height }), en horizontal y en vertical. */
export function decodeImage({ data, width, height }) {
    const gray = (x, y) => { const i = (y * width + x) * 4; return data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11; };
    const votes = new Map();
    const LINES = 24;
    for (const vertical of [false, true]) {
        const length = vertical ? height : width, across = vertical ? width : height;
        for (let k = 1; k < LINES; k++) {
            const at = Math.floor(across * k / LINES);
            const line = new Float32Array(length);
            for (let i = 0; i < length; i++) line[i] = vertical ? gray(at, i) : gray(i, at);
            const code = decodeLine(line);
            if (!code) continue;
            // Dos líneas tienen que dar lo mismo, para no aceptar una lectura casual
            votes.set(code, (votes.get(code) || 0) + 1);
            if (votes.get(code) >= 2) return code;
        }
    }
    return null;
}
