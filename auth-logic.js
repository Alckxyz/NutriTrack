import * as FB from './firebase-config.js';
import { state, loadUserData } from './state.js';
import * as Device from './device-security.js';
import * as SecurityUI from './security-ui.js';
import * as Native from './native-bridge.js';
import { confirmAction } from './utils.js';
import { restoreLastState, clearLastState, unlockScreen } from './last-state.js';

let stopDeviceWatch = null;
let authRun = 0; // evita que una comprobación vieja actúe tras cambiar de usuario

function stopWatching() {
    if (stopDeviceWatch) { stopDeviceWatch(); stopDeviceWatch = null; }
}

export function initAuth(refreshUI) {
    // App Android: usuario cuya última pantalla ya se está mostrando (o null)
    let shownUid = restoreLastState();
    FB.onAuthStateChanged(FB.auth, (user) => {
        const run = ++authRun;
        stopWatching();
        const keepScreen = !!user && user.uid === shownUid;
        shownUid = null;
        if (!keepScreen) {
            // Mientras no se compruebe el dispositivo no se cargan datos del usuario
            loadUserData(null, refreshUI);
            clearLastState();
            unlockScreen();
        }

        if (!user) {
            SecurityUI.hideSecurityScreen();
            return;
        }
        checkDevice(user, refreshUI, run, keepScreen);
    });
    return !!shownUid;
}

/** ¿Este navegador puede abrir la app directamente o hay que pedir la contraseña? */
async function checkDevice(user, refreshUI, run, keepScreen = false) {
    const stillCurrent = () => run === authRun;
    if (!keepScreen) SecurityUI.showCheckingScreen();

    // App Android: abre al momento con lo guardado en el teléfono, haya o no internet
    if (Native.isNativeApp() && await Device.canOpenFromCache(user.uid)) {
        if (!stillCurrent()) return;
        stopWatching();
        stopDeviceWatch = Device.watchCachedDevice(user.uid, () => closeRevokedDevice(user.uid));
        SecurityUI.hideSecurityScreen();
        loadUserData(user, refreshUI, { keepScreen, onReady: unlockScreen });
        return;
    }
    if (!stillCurrent()) return;
    if (keepScreen) {
        // Faltan los datos en el teléfono: se hace la comprobación normal
        loadUserData(null, refreshUI);
        clearLastState();
        unlockScreen();
        SecurityUI.showCheckingScreen();
    }

    try {
        const record = await Device.getPasswordRecord(user.uid);
        if (!stillCurrent()) return;

        if (!record) {
            SecurityUI.showSetupScreen({
                onConfirm: async (password) => {
                    // Por si la contraseña se creó mientras tanto desde otro dispositivo
                    if (await Device.getPasswordRecord(user.uid)) return checkDevice(user, refreshUI, run);
                    await Device.savePassword(user.uid, password);
                    await openApp(user, refreshUI, run);
                },
                onLogout: logout
            });
            return;
        }

        if (await Device.isThisDeviceTrusted(user.uid)) {
            if (stillCurrent()) await openApp(user, refreshUI, run);
            return;
        }
        if (!stillCurrent()) return;

        Device.forgetThisDevice(user.uid); // lo cerraron desde otro dispositivo
        SecurityUI.showUnlockScreen({
            onUnlock: async (password) => {
                // Se lee de nuevo por si la contraseña se cambió mientras esta pantalla estaba abierta
                const current = await Device.getPasswordRecord(user.uid);
                if (!current) return checkDevice(user, refreshUI, run);
                await Device.verifyPassword(current, password); // lanza error si no coincide
                await openApp(user, refreshUI, run);
            },
            onLogout: logout
        });
    } catch (error) {
        console.error("Error comprobando el dispositivo:", error);
        if (!stillCurrent()) return;
        SecurityUI.showErrorScreen({
            onRetry: () => checkDevice(user, refreshUI, run),
            onLogout: logout
        });
    }
}

async function closeRevokedDevice(uid) {
    stopWatching();
    Device.forgetThisDevice(uid);
    await FB.signOut(FB.auth);
    alert("Se cerró la sesión en este dispositivo desde otro dispositivo.");
}

/** Marca este navegador como de confianza y carga los datos. */
async function openApp(user, refreshUI, run) {
    try {
        await Device.registerThisDevice(user.uid);
        if (run !== authRun) return;
        stopWatching();
        stopDeviceWatch = Device.watchThisDevice(user.uid, () => closeRevokedDevice(user.uid));
    } catch (e) {
        console.error("No se pudo registrar el dispositivo:", e);
    }
    if (run !== authRun) return;
    SecurityUI.hideSecurityScreen();
    loadUserData(user, refreshUI);
}

export async function login() {
    try {
        if (Native.isNativeApp()) {
            // Dentro de la app Android: Google bloquea la ventana emergente, así que
            // la cuenta se elige con Android y se le pasa la sesión a Firebase
            const idToken = await Native.nativeGoogleSignIn();
            await FB.signInWithCredential(FB.auth, FB.GoogleAuthProvider.credential(idToken));
        } else {
            await FB.signInWithPopup(FB.auth, FB.provider);
        }
    } catch (error) {
        if (error && (error.code === 'CANCELLED' || error.message === 'cancelled')) return;
        console.error("Login failed:", error);
        if (Native.isNativeApp()) alert("No se pudo iniciar sesión: " + (error?.message || error));
    }
}

/** Cerrar sesión aquí: quita este navegador de "Mis dispositivos". */
export async function logout() {
    const user = FB.auth.currentUser;
    if (Native.isNativeApp() && !navigator.onLine && !(await confirmAction(
        'No hay internet. Si cierras la sesión no podrás volver a entrar hasta tener conexión, y los cambios sin enviar no se subirán hasta que entres otra vez con esta cuenta.',
        'Cerrar sesión', { okText: 'Cerrar sesión', isDanger: true }))) return;
    stopWatching(); // si no, borrar el propio dispositivo dispararía el aviso de "cerrada desde otro"
    if (user) await Device.removeThisDevice(user.uid);
    // onAuthStateChanged se encarga de limpiar el estado y refrescar la UI
    await FB.signOut(FB.auth);
    if (Native.isNativeApp()) {
        await Native.nativeGoogleSignOut(); // que al volver a entrar se pueda elegir otra cuenta
        Native.refreshWorkoutNotification();
    }
}

export function openDevices() {
    if (state.user) SecurityUI.openDevicesModal(state.user.uid);
}

export function openChangePassword() {
    if (!state.user) return;
    const uid = state.user.uid;
    SecurityUI.openChangePasswordDialog({
        onConfirm: (password) => Device.savePassword(uid, password)
    });
}

function initialAvatar(name) {
    const letter = (name || '?').trim().charAt(0).toUpperCase() || '?';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#3d9a5f"/><text x="50%" y="54%" font-size="32" text-anchor="middle" dominant-baseline="middle" fill="#121212" font-family="sans-serif">${letter.replace(/[<>&"']/g, '')}</text></svg>`;
    return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

export function updateAuthUI() {
    const loginBtn = document.getElementById('login-banner') || document.getElementById('login-btn');
    const userProfile = document.getElementById('user-profile');
    const userAvatar = document.getElementById('user-avatar');

    if (state.user) {
        if (loginBtn) loginBtn.classList.add('hidden');
        if (userProfile) userProfile.classList.remove('hidden');
        if (userAvatar) {
            const fallback = initialAvatar(state.user.displayName);
            // Sin internet la foto de Google no carga: se muestra la inicial
            userAvatar.onerror = () => { userAvatar.onerror = null; userAvatar.src = fallback; };
            userAvatar.src = state.user.photoURL || fallback;
        }
    } else {
        if (loginBtn) loginBtn.classList.remove('hidden');
        if (userProfile) userProfile.classList.add('hidden');
    }
}
