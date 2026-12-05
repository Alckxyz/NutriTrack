export function normalizeString(str) {
    if (!str) return "";
    return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function parsePastedFood(text) {
    const lines = text.split('\n').map(l => l.trim()).filter(l => l);
    let name = "Nuevo Alimento";
    let brand = "";
    let protein = 0, carbs = 0, fat = 0, fiber = 0;
    let baseAmount = 100;
    let defaultUnit = 'g';
    let vitamins = {}, minerals = {}, conversions = [];
    
    let currentSection = null;

    let firstUnitInListFound = false;
    let explicitBaseAmountFound = false;

    lines.forEach((line, index) => {
        if (index === 0 && !line.includes(':')) {
            name = line;
            return;
        }
        
        const lowerLine = line.toLowerCase();
        
        if (lowerLine.startsWith('brand:') || lowerLine.startsWith('marca:')) brand = line.split(':')[1].trim();
        else if (lowerLine.startsWith('protein:') || lowerLine.startsWith('proteína:')) protein = parseFloat(line.split(':')[1]) || 0;
        else if (lowerLine.startsWith('carbs:') || lowerLine.startsWith('carbohidratos:')) carbs = parseFloat(line.split(':')[1]) || 0;
        else if (lowerLine.startsWith('fat:') || lowerLine.startsWith('grasas:')) fat = parseFloat(line.split(':')[1]) || 0;
        else if (lowerLine.startsWith('fiber:') || lowerLine.startsWith('fibra:')) fiber = parseFloat(line.split(':')[1]) || 0;
        else if (lowerLine.startsWith('unit:') || lowerLine.startsWith('unidad:') || lowerLine.startsWith('unidades:')) {
            defaultUnit = line.split(':')[1].trim();
            firstUnitInListFound = true; // Si hay una línea explícita de "unit:", no usamos la primera de la lista
        }
        else if (lowerLine.startsWith('amount:') || lowerLine.startsWith('base amount:') || lowerLine.startsWith('cantidad:')) {
            baseAmount = parseFloat(line.split(':')[1]) || 100;
            explicitBaseAmountFound = true;
        }
        else if (lowerLine.includes('vitamin')) currentSection = 'vitamins';
        else if (lowerLine.includes('mineral')) currentSection = 'minerals';
        else if (lowerLine.includes('unit') || lowerLine.includes('unidad') || lowerLine.includes('unidades')) currentSection = 'units';
        else if (lowerLine.includes('conversion')) currentSection = 'units';
        else if (line.includes(':')) {
            const parts = line.split(':').map(s => s.trim());
            const k = parts[0];
            const v = parts[1];
            const val = parseFloat(v);
            if (k && !isNaN(val)) {
                if (currentSection === 'vitamins') vitamins[k] = val;
                else if (currentSection === 'minerals') minerals[k] = val;
                else if (currentSection === 'units') {
                    if (!firstUnitInListFound) {
                        // La primera unidad de la lista se convierte en la Unidad por Defecto
                        defaultUnit = k;
                        // Usamos su peso como la Cantidad de Referencia base
                        if (!explicitBaseAmountFound) baseAmount = val;
                        firstUnitInListFound = true;
                    } else {
                        // El resto entran como conversiones
                        // En el texto pegado, el valor suele indicar cuántas unidades de X equivalen a la referencia
                        // Almacenamos el peso por unidad (grams) y guardamos el valor original para la UI
                        const weightPerUnit = baseAmount / (val || 1);
                        conversions.push({ name: k, grams: weightPerUnit, originalQty: val });
                    }
                }
            } else if (lowerLine.startsWith('name:')) {
                name = v;
            }
        }
    });

    // Simple unit normalization for commonly pasted text
    const norm = defaultUnit.toLowerCase();
    if (norm.includes('cup') || norm.includes('taza')) defaultUnit = 'cup';
    else if (norm.includes('tbsp') || norm.includes('cucharada')) defaultUnit = 'tbsp';
    else if (norm.includes('tsp') || norm.includes('cucharadita')) defaultUnit = 'tsp';
    else if (norm.includes('ml')) defaultUnit = 'ml';
    else if (norm.includes('unit') || norm.includes('unidad')) defaultUnit = 'unit';
    else if (norm.includes('oz') || norm.includes('onza')) defaultUnit = 'oz';
    else if (norm === 'g' || norm === 'gramos' || norm === 'gramo') defaultUnit = 'g';

    return { name, brand, protein, carbs, fat, fiber, vitamins, minerals, conversions, baseAmount, defaultUnit };
}

export function downloadJSON(data, filename) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}

export function showToast(message) {
    const existing = document.querySelector('.toast');
    if (existing) existing.remove();
    
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    document.body.appendChild(toast);
    
    setTimeout(() => {
        if (toast.parentNode) toast.remove();
    }, 2000);
}

export const CONVERSION_FACTORS = {
    kg: 1000,
    lb: 453.592,
    oz: 28.3495,
    l: 1000
};

/**
 * Escapa texto antes de insertarlo con innerHTML.
 * Los alimentos de otros usuarios se muestran a todos, así que sus nombres
 * no deben poder inyectar HTML ni scripts.
 */
export function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Devuelve la fecha LOCAL en formato YYYY-MM-DD.
 * (toISOString() usa UTC y en Bolivia cambia de día a las 20:00.)
 */
export function toLocalDateString(date = new Date()) {
    const d = date instanceof Date ? date : new Date(date);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

/**
 * Converts a Firebase Timestamp, Date object, or Number (ms) to a local Date object.
 * Essential for displaying UTC dates in the user's local timezone.
 */
export function toLocalDate(ts) {
    if (!ts) return new Date();
    if (ts && typeof ts.toDate === 'function') return ts.toDate();
    if (ts instanceof Date) return ts;
    // Handle Firestore serverTimestamp objects that haven't been converted by the SDK yet
    if (ts && typeof ts === 'object' && 'seconds' in ts) {
        return new Date(ts.seconds * 1000 + (ts.nanoseconds || 0) / 1000000);
    }
    return new Date(ts);
}

/**
 * Normalizes any date-like value to milliseconds for safe comparisons.
 */
export function toMillis(ts) {
    if (!ts) return 0;
    if (typeof ts === 'number') return ts;
    const date = toLocalDate(ts);
    return date.getTime();
}

export function uuidv4() {
    return ([1e7]+-1e3+-4e3+-8e3+-1e11).replace(/[018]/g, c =>
        (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)
    );
}

let pendingConfirmResolve = null;

/**
 * Modal de confirmación propio (reemplaza window.confirm()).
 * Si el modal se cierra sin responder (clic fuera, Escape) o se abre otro,
 * la confirmación anterior se resuelve como "cancelar" para que nunca
 * quede una acción pendiente que se ejecute más tarde por error.
 */
export async function confirmAction(message, title = '¿Estás seguro?', options = {}) {
    const modal = document.getElementById('confirm-modal');
    const msgEl = document.getElementById('confirm-modal-message');
    const titleEl = document.getElementById('confirm-modal-title');
    const okBtn = document.getElementById('confirm-ok-btn');
    const cancelBtn = document.getElementById('confirm-cancel-btn');

    if (!modal) return window.confirm(message);

    if (pendingConfirmResolve) {
        pendingConfirmResolve(false);
        pendingConfirmResolve = null;
    }

    const {
        okText = 'Confirmar',
        cancelText = 'Cancelar',
        isDanger = false
    } = options;

    titleEl.textContent = title;
    msgEl.textContent = message;
    okBtn.textContent = okText;
    cancelBtn.textContent = cancelText;
    okBtn.style.background = isDanger ? '#ff8a80' : 'var(--primary)';

    modal.style.display = 'block';

    return new Promise((resolve) => {
        let observer = null;
        const finish = (result) => {
            if (pendingConfirmResolve !== finish) return;
            pendingConfirmResolve = null;
            okBtn.onclick = null;
            cancelBtn.onclick = null;
            if (observer) observer.disconnect();
            modal.style.display = 'none';
            resolve(result);
        };
        pendingConfirmResolve = finish;

        okBtn.onclick = () => finish(true);
        cancelBtn.onclick = () => finish(false);

        // Cerrado desde fuera (clic en el fondo o tecla Escape) => cancelar
        observer = new MutationObserver(() => {
            if (modal.style.display !== 'block') finish(false);
        });
        observer.observe(modal, { attributes: true, attributeFilter: ['style'] });
    });
}
