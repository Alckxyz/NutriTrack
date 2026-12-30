export function normalizeString(str) {
    if (!str) return "";
    return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function downloadJSON(data, filename) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    // Algunos navegadores empiezan la descarga un poco después del clic
    setTimeout(() => URL.revokeObjectURL(url), 10000);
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

/** Peso de una serie con su unidad: "20kg" o "3 placas". */
export function weightText(weight, unit) {
    if (unit !== 'plates') return `${weight}kg`;
    return `${weight} ${Number(weight) === 1 ? 'placa' : 'placas'}`;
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
