// Pantallas de seguridad: crear contraseña, navegador nuevo, olvidé mi contraseña (sin borrar datos),
// "Mis dispositivos" y "Cambiar contraseña".

import { escapeHtml, confirmAction, showToast } from './utils.js';
import { subscribeToDevices, revokeDevice, getDeviceId } from './device-security.js';

const MIN_LENGTH = 4;

function getOverlay() {
    let overlay = document.getElementById('security-overlay');
    if (!overlay) {
        // No usa la clase "modal": no debe cerrarse con Escape ni haciendo clic fuera
        overlay = document.createElement('div');
        overlay.id = 'security-overlay';
        overlay.className = 'security-overlay';
        document.body.appendChild(overlay);
    }
    return overlay;
}

function card(inner) {
    return `<div class="security-card">${inner}</div>`;
}

const icon = (emoji) => `<div class="security-icon">${emoji}</div>`;

export function hideSecurityScreen() {
    const overlay = document.getElementById('security-overlay');
    if (overlay) overlay.remove();
}

function showLoading(text) {
    const overlay = getOverlay();
    overlay.classList.remove('security-dim');
    overlay.innerHTML = `<div class="security-loading"><div class="security-spinner"></div><p>${text}</p></div>`;
}

export function showCheckingScreen() {
    showLoading('Abriendo NutriTrack…');
}

export function showErrorScreen({ onRetry, onLogout }) {
    getOverlay().innerHTML = card(`
        ${icon('⚠️')}
        <h2>Sin conexión</h2>
        <p class="security-text">No se pudo comprobar este dispositivo. Revisa tu conexión a internet.</p>
        <button type="button" class="primary-btn security-full" id="sec-retry">Reintentar</button>
        <button type="button" class="security-link" id="sec-logout">Cerrar sesión</button>
    `);
    document.getElementById('sec-retry').onclick = onRetry;
    document.getElementById('sec-logout').onclick = onLogout;
}

/** Formulario de nueva contraseña (para crearla o cambiarla). */
function passwordFormHtml({ title, text, cancelLabel }) {
    return `
        ${icon('🔑')}
        <h2>${title}</h2>
        <p class="security-text">${text}</p>
        <form id="sec-form" class="security-form" autocomplete="off">
            <input type="password" id="sec-pass" placeholder="Nueva contraseña" autocomplete="new-password" required>
            <input type="password" id="sec-pass2" placeholder="Repite la contraseña" autocomplete="new-password" required>
            <p class="security-error hidden" id="sec-error"></p>
            <div class="security-row">
                <button type="button" class="secondary-btn" id="sec-cancel">${cancelLabel}</button>
                <button type="submit" class="primary-btn" id="sec-submit">Guardar</button>
            </div>
        </form>
    `;
}

function bindPasswordForm(container, { onConfirm, onCancel }) {
    const form = container.querySelector('#sec-form');
    const pass = container.querySelector('#sec-pass');
    const pass2 = container.querySelector('#sec-pass2');
    const error = container.querySelector('#sec-error');
    const submit = container.querySelector('#sec-submit');
    const showError = (msg) => { error.textContent = msg; error.classList.remove('hidden'); };

    container.querySelector('#sec-cancel').onclick = onCancel;
    [pass, pass2].forEach(i => i.oninput = () => error.classList.add('hidden'));
    setTimeout(() => pass.focus(), 50);

    form.onsubmit = async (e) => {
        e.preventDefault();
        if (pass.value.length < MIN_LENGTH) return showError(`La contraseña debe tener al menos ${MIN_LENGTH} caracteres.`);
        if (pass.value !== pass2.value) return showError('Las contraseñas no coinciden.');
        submit.disabled = true;
        submit.textContent = 'Guardando…';
        try {
            await onConfirm(pass.value);
        } catch (err) {
            console.error(err);
            showError('No se pudo guardar la contraseña. Revisa tu conexión.');
            submit.disabled = false;
            submit.textContent = 'Guardar';
        }
    };
}

/** Primera vez: el usuario todavía no tiene contraseña. */
export function showSetupScreen({ onConfirm, onLogout }) {
    const overlay = getOverlay();
    overlay.innerHTML = card(passwordFormHtml({
        title: 'Crea tu contraseña',
        text: 'Solo se pedirá al entrar desde un navegador nuevo. Este dispositivo quedará en "Mis dispositivos" y abrirá directo.',
        cancelLabel: 'Cerrar sesión'
    }));
    bindPasswordForm(overlay, { onConfirm, onCancel: onLogout });
}

/** Navegador nuevo (o cerrado desde "Mis dispositivos"). */
export function showUnlockScreen({ onUnlock, onLogout }) {
    const overlay = getOverlay();
    overlay.innerHTML = card(`
        ${icon('🔒')}
        <h2>Navegador nuevo</h2>
        <p class="security-text">Escribe tu contraseña para entrar. Este navegador quedará en "Mis dispositivos" y no volverá a pedirla.</p>
        <form id="sec-form" class="security-form" autocomplete="off">
            <input type="password" id="sec-pass" placeholder="Contraseña" autocomplete="current-password" required>
            <p class="security-error hidden" id="sec-error"></p>
            <button type="submit" class="primary-btn security-full" id="sec-submit">Entrar</button>
        </form>
        <button type="button" class="security-link" id="sec-forgot">Olvidé mi contraseña</button>
        <button type="button" class="security-link" id="sec-logout">Cerrar sesión</button>
    `);

    const pass = overlay.querySelector('#sec-pass');
    const error = overlay.querySelector('#sec-error');
    const submit = overlay.querySelector('#sec-submit');
    setTimeout(() => pass.focus(), 50);
    pass.oninput = () => error.classList.add('hidden');

    overlay.querySelector('#sec-form').onsubmit = async (e) => {
        e.preventDefault();
        if (!pass.value) return;
        submit.disabled = true;
        submit.textContent = 'Comprobando…';
        try {
            await onUnlock(pass.value);
        } catch (err) {
            error.textContent = err.message === 'Contraseña incorrecta'
                ? 'Contraseña incorrecta.'
                : 'No se pudo entrar. Revisa tu conexión.';
            error.classList.remove('hidden');
            submit.disabled = false;
            submit.textContent = 'Entrar';
            pass.select();
        }
    };
    overlay.querySelector('#sec-forgot').onclick = () => showForgotScreen({ onBack: () => showUnlockScreen({ onUnlock, onLogout }) });
    overlay.querySelector('#sec-logout').onclick = onLogout;
}

/**
 * "Olvidé mi contraseña": solo explica cómo cambiarla desde otro dispositivo abierto.
 * Antes había un botón para borrar todos los datos sin contraseña; se quitó porque
 * cualquiera con el teléfono perdido (y la cuenta de Google abierta) podía borrarlo todo.
 */
function showForgotScreen({ onBack }) {
    const overlay = getOverlay();
    overlay.innerHTML = card(`
        ${icon('🔑')}
        <h2>¿Olvidaste la contraseña?</h2>
        <p class="security-text">Abre NutriTrack en otro dispositivo donde ya hayas entrado (tu PC, tu tablet u otro navegador) y usa <b>Cambiar contraseña</b> en el menú de tu foto.</p>
        <p class="security-text">Después vuelve aquí y entra con la contraseña nueva. Tus datos no se tocan.</p>
        <button type="button" class="secondary-btn security-full" id="sec-back">Volver</button>
    `);
    overlay.querySelector('#sec-back').onclick = onBack;
}

/** "Cambiar contraseña" desde un dispositivo ya abierto. */
export function openChangePasswordDialog({ onConfirm }) {
    const overlay = getOverlay();
    overlay.classList.add('security-dim');
    overlay.innerHTML = card(passwordFormHtml({
        title: 'Cambiar contraseña',
        text: 'Tus otros dispositivos seguirán abiertos. La nueva contraseña se pedirá en navegadores nuevos.',
        cancelLabel: 'Cancelar'
    }));
    bindPasswordForm(overlay, {
        onConfirm: async (password) => {
            await onConfirm(password);
            hideSecurityScreen();
            showToast('✅ Contraseña cambiada');
        },
        onCancel: hideSecurityScreen
    });
}

// ---------- Mis dispositivos ----------

function timeAgo(ts) {
    const ms = ts?.toMillis ? ts.toMillis() : (ts?.seconds ? ts.seconds * 1000 : null);
    if (!ms) return 'ahora';
    const min = Math.floor((Date.now() - ms) / 60000);
    if (min < 1) return 'ahora';
    if (min < 60) return `hace ${min} min`;
    const h = Math.floor(min / 60);
    if (h < 24) return `hace ${h} h`;
    const d = Math.floor(h / 24);
    return d === 1 ? 'hace 1 día' : `hace ${d} días`;
}

const deviceEmoji = (name = '') => /Android|iPhone/.test(name) ? '📱' : (/iPad/.test(name) ? '📲' : '💻');

let unsubscribeDevices = null;

export function openDevicesModal(uid) {
    let modal = document.getElementById('devices-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'devices-modal';
        modal.className = 'modal';
        modal.innerHTML = `
            <div class="modal-content" style="max-width: 440px;">
                <span class="close-btn">&times;</span>
                <h2>Mis dispositivos</h2>
                <p class="security-text" style="text-align:left;">Si pierdes un dispositivo, cierra su sesión aquí. Se saldrá en cuanto tenga internet y, para volver a entrar, pedirá tu contraseña.</p>
                <div id="devices-list" class="devices-list"><p class="security-text">Cargando…</p></div>
                <button type="button" class="danger-btn hidden" id="devices-close-all" style="width:100%; margin-top: 12px;">Cerrar sesión en todos los demás</button>
            </div>`;
        document.body.appendChild(modal);
        modal.querySelector('.close-btn').onclick = () => { modal.style.display = 'none'; };
        modal.addEventListener('mousedown', (e) => { if (e.target === modal) modal.style.display = 'none'; });
    }

    // Deja de escuchar la lista cuando el modal se cierra (por cualquier vía)
    const observer = new MutationObserver(() => {
        if (modal.style.display !== 'block') {
            observer.disconnect();
            if (unsubscribeDevices) { unsubscribeDevices(); unsubscribeDevices = null; }
        }
    });

    const list = modal.querySelector('#devices-list');
    const closeAllBtn = modal.querySelector('#devices-close-all');
    const currentId = getDeviceId();
    let busy = false;

    const render = (devices) => {
        const current = devices.find(d => d.id === currentId);
        const others = devices.filter(d => d.id !== currentId);
        const row = (d, isCurrent) => `
            <div class="device-row">
                <span class="device-emoji">${deviceEmoji(d.name)}</span>
                <div class="device-info">
                    <strong>${escapeHtml(d.name || 'Dispositivo')}</strong>
                    <small class="${isCurrent ? 'device-current' : ''}">${isCurrent ? 'Este dispositivo' : `Usado ${timeAgo(d.lastSeen)}`}</small>
                </div>
                ${isCurrent ? '' : `<button type="button" class="device-revoke" data-id="${escapeHtml(d.id)}" data-name="${escapeHtml(d.name || 'Dispositivo')}">Cerrar sesión</button>`}
            </div>`;

        list.innerHTML = (current ? row(current, true) : '')
            + others.map(d => row(d, false)).join('')
            + (others.length === 0 ? '<p class="security-text">No hay otros dispositivos con tu sesión abierta.</p>' : '');

        list.querySelectorAll('.device-revoke').forEach(btn => {
            btn.onclick = async () => {
                if (busy) return;
                if (!(await confirmAction(`¿Cerrar la sesión en "${btn.dataset.name}"?`, 'Cerrar sesión', { okText: 'Cerrar sesión', isDanger: true }))) return;
                busy = true;
                btn.textContent = 'Cerrando…';
                try {
                    await revokeDevice(uid, btn.dataset.id);
                } catch (e) {
                    console.error(e);
                    showToast('❌ No se pudo cerrar la sesión de ese dispositivo');
                }
                busy = false;
            };
        });

        closeAllBtn.classList.toggle('hidden', others.length < 2);
        closeAllBtn.onclick = async () => {
            if (busy) return;
            if (!(await confirmAction(`¿Cerrar la sesión en los otros ${others.length} dispositivos?`, 'Cerrar sesiones', { okText: 'Cerrar todas', isDanger: true }))) return;
            busy = true;
            try {
                await Promise.all(others.map(d => revokeDevice(uid, d.id)));
            } catch (e) {
                console.error(e);
                showToast('❌ No se pudieron cerrar todas las sesiones');
            }
            busy = false;
        };
    };

    list.innerHTML = '<p class="security-text">Cargando…</p>';
    if (unsubscribeDevices) unsubscribeDevices();
    unsubscribeDevices = subscribeToDevices(uid, render);
    modal.style.display = 'block';
    observer.observe(modal, { attributes: true, attributeFilter: ['style'] });
}
