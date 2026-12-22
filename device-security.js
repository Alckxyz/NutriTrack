// Contraseña de primer acceso y "Mis dispositivos" (misma idea que en MyNotes).
//
// Cómo funciona:
// - La contraseña solo se pide al entrar desde un navegador nuevo. Después ese
//   navegador queda "de confianza" y abre directo.
// - En Firebase NO se guarda la contraseña, solo una huella (hash PBKDF2) para
//   comprobarla. Los datos de la app no van cifrados.
// - Cada navegador de confianza tiene un documento en users/{uid}/devices.
//   Si se borra desde otro dispositivo, este se cierra solo y pedirá la contraseña.

import * as FB from './firebase-config.js';

const ITERATIONS = 250000;
const DEVICE_KEY = 'nutritrack_device_id';
const trustedKey = (uid) => `nutritrack_trusted_${uid}`;

// ---------- Utilidades ----------

const toB64 = (buffer) => {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
};

const fromB64 = (b64) => {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
};

async function hashPassword(password, salt, iterations) {
    const base = await crypto.subtle.importKey(
        'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, 256
    );
    return toB64(bits);
}

const safeLocal = {
    get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch (e) { console.error(e); } },
    remove(key) { try { localStorage.removeItem(key); } catch (e) { /* nada */ } }
};

// ---------- Contraseña ----------

const passwordRef = (uid) => FB.doc(FB.db, 'users', uid, 'security', 'password');

/** Devuelve la huella guardada o null si el usuario aún no creó contraseña. */
export async function getPasswordRecord(uid) {
    // Siempre del servidor: una copia vieja podría pedir crear otra contraseña
    const snap = await FB.getDocFromServer(passwordRef(uid));
    return snap.exists() ? snap.data() : null;
}

export async function savePassword(uid, password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const hash = await hashPassword(password, salt, ITERATIONS);
    await FB.setDoc(passwordRef(uid), {
        hash,
        salt: toB64(salt),
        iterations: ITERATIONS,
        updatedAt: FB.serverTimestamp()
    });
}

/** Lanza error si la contraseña no coincide. */
export async function verifyPassword(record, password) {
    const hash = await hashPassword(password, fromB64(record.salt), record.iterations || ITERATIONS);
    if (hash !== record.hash) throw new Error('Contraseña incorrecta');
}

// ---------- Dispositivos ----------

export function getDeviceId() {
    let id = safeLocal.get(DEVICE_KEY);
    if (!id) {
        id = crypto.randomUUID
            ? crypto.randomUUID()
            : String(Date.now()) + Math.random().toString(16).slice(2);
        safeLocal.set(DEVICE_KEY, id);
    }
    return id;
}

export function getDeviceName() {
    const ua = navigator.userAgent;
    let os = 'Otro';
    if (/Android/i.test(ua)) os = 'Android';
    else if (/iPhone/i.test(ua)) os = 'iPhone';
    else if (/iPad/i.test(ua)) os = 'iPad';
    else if (/Windows/i.test(ua)) os = 'Windows';
    else if (/CrOS/i.test(ua)) os = 'Chromebook';
    else if (/Mac OS X|Macintosh/i.test(ua)) os = 'Mac';
    else if (/Linux/i.test(ua)) os = 'Linux';

    let browser = 'Navegador';
    if (/Edg\//i.test(ua)) browser = 'Edge';
    else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
    else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
    else if (/Firefox|FxiOS/i.test(ua)) browser = 'Firefox';
    else if (/Chrome|CriOS/i.test(ua)) browser = 'Chrome';
    else if (/Safari/i.test(ua)) browser = 'Safari';

    return `${os} · ${browser}`;
}

const devicesCol = (uid) => FB.collection(FB.db, 'users', uid, 'devices');
const deviceRef = (uid, deviceId) => FB.doc(FB.db, 'users', uid, 'devices', deviceId);

/** ¿Se marcó aquí como de confianza? (sin comprobarlo en el servidor) */
export const isMarkedTrusted = (uid) => safeLocal.get(trustedKey(uid)) === '1';

/** ¿Este navegador sigue siendo de confianza? (marcado aquí y presente en la lista) */
export async function isThisDeviceTrusted(uid) {
    if (safeLocal.get(trustedKey(uid)) !== '1') return false;
    const snap = await FB.getDocFromServer(deviceRef(uid, getDeviceId()));
    return snap.exists();
}

/**
 * App Android: ¿se puede abrir con lo guardado en el teléfono, sin esperar a internet?
 * Solo si ya era de confianza y los datos del usuario están guardados aquí.
 */
export async function canOpenFromCache(uid) {
    if (safeLocal.get(trustedKey(uid)) !== '1') return false;
    try {
        const [device, userData] = await Promise.all([
            FB.getDocFromCache(deviceRef(uid, getDeviceId())),
            FB.getDocFromCache(FB.doc(FB.db, 'users', uid))
        ]);
        return device.exists() && userData.exists();
    } catch (e) {
        return false; // no hay copia en el teléfono
    }
}

/**
 * Igual que watchThisDevice, para cuando se abrió con lo guardado: en cuanto hay
 * conexión comprueba si el dispositivo se cerró desde otro mientras tanto.
 */
export function watchCachedDevice(uid, onRevoked) {
    let confirmed = false;
    return FB.onSnapshot(deviceRef(uid, getDeviceId()), { includeMetadataChanges: true }, (snap) => {
        if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return; // aún no lo dice el servidor
        if (!snap.exists()) return onRevoked();
        if (confirmed) return;
        confirmed = true;
        // updateDoc y no setDoc: no debe volver a crear un dispositivo cerrado
        FB.updateDoc(snap.ref, { name: getDeviceName(), lastSeen: FB.serverTimestamp() })
            .catch(e => console.warn("No se pudo actualizar el dispositivo:", e));
    }, (err) => console.error("Error vigilando el dispositivo:", err));
}

export async function registerThisDevice(uid) {
    safeLocal.set(trustedKey(uid), '1');
    const deviceId = getDeviceId();
    await FB.setDoc(deviceRef(uid, deviceId), {
        name: getDeviceName(),
        lastSeen: FB.serverTimestamp()
    }, { merge: true });
    return deviceId;
}

export function forgetThisDevice(uid) {
    safeLocal.remove(trustedKey(uid));
}

/** Avisa si este dispositivo se borra de la lista (lo cerraron desde otro). */
export function watchThisDevice(uid, onRevoked) {
    let seen = false;
    return FB.onSnapshot(deviceRef(uid, getDeviceId()), (snap) => {
        if (snap.exists()) seen = true;
        else if (seen) onRevoked();
    }, (err) => console.error("Error vigilando el dispositivo:", err));
}

export function subscribeToDevices(uid, callback) {
    return FB.onSnapshot(devicesCol(uid), (snap) => {
        const devices = snap.docs.map(d => ({ ...d.data(), id: d.id }));
        const ms = (ts) => ts?.toMillis ? ts.toMillis() : (ts?.seconds ? ts.seconds * 1000 : 0);
        devices.sort((a, b) => ms(b.lastSeen) - ms(a.lastSeen));
        callback(devices);
    }, (err) => console.error("Error leyendo dispositivos:", err));
}

export async function revokeDevice(uid, deviceId) {
    await FB.deleteDoc(deviceRef(uid, deviceId));
}

/** Quita este navegador de la lista (al cerrar sesión aquí). */
export async function removeThisDevice(uid) {
    forgetThisDevice(uid);
    try {
        await FB.deleteDoc(deviceRef(uid, getDeviceId()));
    } catch (e) {
        console.error("No se pudo quitar el dispositivo:", e);
    }
}

// "Olvidé mi contraseña" ya no borra datos: se cambia la contraseña desde otro dispositivo abierto.
