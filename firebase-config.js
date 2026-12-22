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
if (isNative) limitAuthWait();

const provider = new GoogleAuthProvider();

/**
 * Al abrir, Firebase comprueba la sesión por internet. Con señal pero sin datos
 * reales tardaría hasta un minuto; aquí se corta antes y se sigue con la sesión guardada.
 */
function limitAuthWait() {
    const realFetch = window.fetch;
    window.fetch = (input, init = {}) => {
        const url = String(input?.url || input);
        if (init.signal || !/(identitytoolkit|securetoken)\.googleapis\.com/.test(url)) return realFetch.call(window, input, init);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6000);
        return realFetch.call(window, input, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
    };
    auth.authStateReady().finally(() => { window.fetch = realFetch; });
}

const store = isNative ? createOfflineStore(FS) : FS;
const { addDoc, setDoc, updateDoc, deleteDoc, getDocs, serverTimestamp } = store;
const { collection, collectionGroup, doc, onSnapshot, query, orderBy, getDocFromServer, getDocFromCache, waitForPendingWrites, deleteField, Timestamp } = FS;

// Las reglas de seguridad de Firestore están en firestore.rules

export { 
    db, auth, provider, 
    GoogleAuthProvider, signInWithPopup, signInWithCredential, signOut, onAuthStateChanged, 
    collection, collectionGroup, doc, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, getDocFromServer, getDocFromCache, getDocs, waitForPendingWrites, deleteField, serverTimestamp, Timestamp
};
