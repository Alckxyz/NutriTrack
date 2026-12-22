// Escrituras y lecturas de Firestore que no se quedan esperando sin internet (app Android).
//
// Firestore guarda cada cambio en el teléfono al momento, pero su promesa solo termina
// cuando responde el servidor: sin conexión, "await addDoc(...)" no acabaría nunca.
// Aquí se espera al servidor un poco (para poder avisar de errores) y, si no responde,
// se sigue adelante en cuanto el cambio está guardado en el teléfono.

const SERVER_WAIT_MS = 2500;
const SLOW_MEMORY_MS = 30000; // tras una espera agotada, no volver a esperar durante este rato

export const PENDING_EVENT = 'nutritrack-pending-writes';
export const REJECTED_EVENT = 'nutritrack-write-rejected';

export function createOfflineStore(FS) {
    let slowUntil = 0;

    const serverWait = () => {
        const ms = !navigator.onLine || Date.now() < slowUntil ? 0 : SERVER_WAIT_MS;
        return new Promise(resolve => setTimeout(resolve, ms));
    };

    async function write(ref, send, mustExist = false) {
        // Firestore atiende estas llamadas en orden: la primera lectura ve lo que había
        // antes del cambio y la segunda termina cuando el cambio ya está guardado.
        const existed = mustExist
            ? FS.getDocFromCache(ref).then(snap => snap.exists(), () => false)
            : Promise.resolve(true);
        const ack = send();
        const stored = FS.getDocFromCache(ref).catch(() => {});

        let settled = false;
        let continued = false;
        ack.then(() => {
            settled = true;
            slowUntil = 0;
        }, (error) => {
            settled = true;
            // Quien pidió el cambio ya no está esperando: se avisa aparte
            if (continued) window.dispatchEvent(new CustomEvent(REJECTED_EVENT, { detail: error }));
        });

        const local = serverWait().then(async () => {
            if (settled) return ack;
            slowUntil = Date.now() + SLOW_MEMORY_MS;
            await stored;
            // El servidor rechazaría esto más tarde; se dice ya, como haría con conexión
            if (!(await existed)) throw Object.assign(new Error('El documento no existe'), { code: 'not-found' });
            if (!settled) {
                continued = true;
                window.dispatchEvent(new Event(PENDING_EVENT));
            }
        });
        return Promise.race([ack, local]);
    }

    return {
        async addDoc(col, data) {
            const ref = FS.doc(col);
            await write(ref, () => FS.setDoc(ref, data));
            return ref;
        },
        setDoc: (ref, ...args) => write(ref, () => FS.setDoc(ref, ...args)),
        updateDoc: (ref, ...args) => write(ref, () => FS.updateDoc(ref, ...args), true),
        deleteDoc: (ref) => write(ref, () => FS.deleteDoc(ref)),
        async getDocs(q) {
            if (!navigator.onLine) return FS.getDocsFromCache(q);
            return Promise.race([FS.getDocs(q), serverWait().then(() => FS.getDocsFromCache(q))]);
        },
        // La hora del servidor sería la de cuando vuelva internet, no la de cuando se
        // entrenó: se usa la del teléfono en el momento del cambio.
        serverTimestamp: () => FS.Timestamp.now()
    };
}
