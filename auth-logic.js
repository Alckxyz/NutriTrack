import * as FB from './firebase-config.js';
import { state, loadUserData } from './state.js';

export function initAuth(refreshUI) {
    // Tanto al iniciar como al cerrar sesión: loadUserData(null) detiene
    // los listeners y borra de memoria los datos del usuario anterior.
    FB.onAuthStateChanged(FB.auth, (user) => {
        loadUserData(user || null, refreshUI);
    });
}

export async function login() {
    try {
        await FB.signInWithPopup(FB.auth, FB.provider);
    } catch (error) {
        console.error("Login failed:", error);
    }
}

export async function logout() {
    // onAuthStateChanged se encarga de limpiar el estado y refrescar la UI
    await FB.signOut(FB.auth);
}

function initialAvatar(name) {
    const letter = (name || '?').trim().charAt(0).toUpperCase() || '?';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#81c784"/><text x="50%" y="54%" font-size="32" text-anchor="middle" dominant-baseline="middle" fill="#121212" font-family="sans-serif">${letter.replace(/[<>&"']/g, '')}</text></svg>`;
    return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

export function updateAuthUI() {
    const loginBtn = document.getElementById('login-btn');
    const userProfile = document.getElementById('user-profile');
    const userAvatar = document.getElementById('user-avatar');

    if (state.user) {
        if (loginBtn) loginBtn.classList.add('hidden');
        if (userProfile) userProfile.classList.remove('hidden');
        if (userAvatar) userAvatar.src = state.user.photoURL || initialAvatar(state.user.displayName);
    } else {
        if (loginBtn) loginBtn.classList.remove('hidden');
        if (userProfile) userProfile.classList.add('hidden');
    }
}
