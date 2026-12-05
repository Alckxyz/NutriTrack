// Botón "Atrás" del móvil/navegador: en vez de salir de la app, cierra primero
// lo que esté abierto (ventanas, menú de la foto) y, en Ejercicios, vuelve a Calorías.
//
// Cómo funciona: mientras haya algo que cerrar, se añade una entrada "de guardia"
// al historial del navegador. Al pulsar Atrás se consume esa entrada y, en lugar
// de salir, se cierra lo de arriba del todo.

let guardActive = false;
let ignoreNextPop = false;
let syncScheduled = false;
const openOrder = []; // ventanas .modal en el orden en que se abrieron

const isModalOpen = (el) => el.style.display === 'block';

function getDropdown() {
    const dd = document.getElementById('logout-dropdown');
    return dd && !dd.classList.contains('hidden') ? dd : null;
}

function getDimmedSecurityOverlay() {
    // Solo "Cambiar contraseña". La pantalla de contraseña de inicio no se puede cerrar.
    const overlay = document.getElementById('security-overlay');
    return overlay && overlay.classList.contains('security-dim') ? overlay : null;
}

function isExercisesViewActive() {
    const exView = document.getElementById('exercises-view');
    return exView && !exView.classList.contains('hidden');
}

function refreshOpenOrder() {
    document.querySelectorAll('.modal').forEach(el => {
        const idx = openOrder.indexOf(el);
        if (isModalOpen(el) && idx === -1) openOrder.push(el);
        if (!isModalOpen(el) && idx !== -1) openOrder.splice(idx, 1);
    });
    // Quita las que ya no están en la página
    for (let i = openOrder.length - 1; i >= 0; i--) {
        if (!document.body.contains(openOrder[i])) openOrder.splice(i, 1);
    }
}

function hasSomethingToClose() {
    refreshOpenOrder();
    return openOrder.length > 0 || !!getDimmedSecurityOverlay() || !!getDropdown() || isExercisesViewActive();
}

/** Cierra lo que esté más arriba. */
function closeTop() {
    refreshOpenOrder();

    // La confirmación siempre va por encima de todo
    const confirmModal = document.getElementById('confirm-modal');
    if (confirmModal && isModalOpen(confirmModal)) {
        confirmModal.style.display = 'none'; // cuenta como "Cancelar"
        return;
    }
    const dimmed = getDimmedSecurityOverlay();
    if (dimmed) { dimmed.remove(); return; }

    if (openOrder.length > 0) {
        openOrder[openOrder.length - 1].style.display = 'none';
        return;
    }
    const dropdown = getDropdown();
    if (dropdown) { dropdown.classList.add('hidden'); return; }

    if (isExercisesViewActive()) {
        document.getElementById('nav-calories-btn')?.click();
    }
}

function sync() {
    syncScheduled = false;
    const needed = hasSomethingToClose();
    if (needed && !guardActive) {
        history.pushState({ nutritrackBackGuard: true }, '');
        guardActive = true;
    } else if (!needed && guardActive) {
        // Se cerró todo con la X: se quita la entrada de guardia sin salir de la app
        guardActive = false;
        ignoreNextPop = true;
        history.back();
    }
}

function scheduleSync() {
    if (syncScheduled) return;
    syncScheduled = true;
    setTimeout(sync, 0);
}

export function initBackButton() {
    window.addEventListener('popstate', () => {
        if (ignoreNextPop) {
            ignoreNextPop = false;
            scheduleSync(); // por si mientras tanto se abrió otra ventana
            return;
        }
        guardActive = false;
        closeTop();
        scheduleSync(); // si queda algo abierto, vuelve a poner la guardia
    });

    new MutationObserver(scheduleSync).observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['style', 'class']
    });

    scheduleSync();
}
