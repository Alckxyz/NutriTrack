// Las librerías están en vendor/ (no en internet) para que la app abra sin conexión.
import { initializeApp } from "./vendor/firebase-app.js";
import * as FS from "./vendor/firebase-firestore.js";
import { getAuth, initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, GoogleAuthProvider, signInWithPopup, signInWithCredential, signOut, onAuthStateChanged } from "./vendor/firebase-auth.js";
import { createOfflineStore } from "./offline-store.js";

const firebaseConfig = {
  apiKey: "AIzaSyAIMqVAtds5BZvOWE5MMGg_eOf7ML5y9BU",
  authDomain: "nutritrack-91404.firebaseapp.com",
  projectId: "nutritrack-91404",
  storageBucket: "nutritrack-91404.firebasestorage.app",
  messagingSenderId: "100029954628",
  appId: "1:100029954628:web:9cb6e8f527f08b18151a11"
};

// (No se usa native-bridge.js: depende de state.js y se importarían en círculo)
const isNative = !!window.Capacitor?.isNativePlatform?.();

const app = initializeApp(firebaseConfig);

// App Android: los datos y los cambios sin enviar se guardan en el teléfono.
// Firestore los sube solo al volver la conexión, aunque la app se haya cerrado.
// En el navegador no, para no dejar datos en ordenadores compartidos.
const db = isNative
    ? FS.initializeFirestore(app, {
        localCache: FS.persistentLocalCache({
            cacheSizeBytes: FS.CACHE_SIZE_UNLIMITED,
            tabManager: FS.persistentSingleTabManager({ forceOwnership: true })
        })
    })
    : FS.getFirestore(app);

// App Android: sin la ventana emergente de Google, que intenta cargar cosas de
// internet al abrir. La sesión se guarda en el mismo sitio que antes.
const auth = isNative
    ? initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] })
    : getAuth(app);
if (isNative) skipAuthWait();

const provider = new GoogleAuthProvider();

/**
 * Al abrir, Firebase no da la sesión hasta comprobarla por internet. Aquí esa primera
 * consulta se corta y se usa ya la sesión guardada. No se pierde seguridad: el servidor
 * la comprueba igualmente al pedir o enviar cualquier dato.
 */
function skipAuthWait() {
    const realFetch = window.fetch;
    window.fetch = (input, init) =>
        /(identitytoolkit|securetoken)\.googleapis\.com/.test(String(input?.url || input))
            ? Promise.reject(new TypeError('Se comprueba después de abrir'))
            : realFetch.call(window, input, init);
    auth.authStateReady().finally(() => { window.fetch = realFetch; });
}

const store = isNative ? createOfflineStore(FS) : FS;
const { addDoc, setDoc, updateDoc, deleteDoc, getDocs, serverTimestamp } = store;
const { collection, collectionGroup, doc, onSnapshot, query, orderBy, getDocFromServer, getDocFromCache, waitForPendingWrites, deleteField, increment, Timestamp } = FS;

// Las reglas de seguridad de Firestore están en firestore.rules

export { 
    db, auth, provider, 
    GoogleAuthProvider, signInWithPopup, signInWithCredential, signOut, onAuthStateChanged, 
    collection, collectionGroup, doc, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, getDocFromServer, getDocFromCache, getDocs, waitForPendingWrites, deleteField, increment, serverTimestamp, Timestamp
};
