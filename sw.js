// Service worker de NutriTrack: evita que el navegador use archivos viejos.
//
// Cada vez que se abre o recarga la app, los archivos propios (HTML, JS, CSS,
// imágenes) se piden primero a internet. Si no cambiaron, el servidor responde
// "sin cambios" y es casi instantáneo. Solo si no hay conexión se usa la copia
// guardada. Así nunca hace falta Ctrl+F5 ni borrar la caché a mano.
//
// Firebase, Google y las librerías externas no pasan por aquí.

const CACHE_NAME = 'nutritrack-files';

self.addEventListener('install', () => {
    // La versión nueva de este archivo empieza a funcionar enseguida
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const names = await caches.keys();
        await Promise.all(names.filter(n => n !== CACHE_NAME).map(n => caches.delete(n)));
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET') return;

    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return; // solo archivos de esta web

    event.respondWith((async () => {
        try {
            // "no-cache": comprueba siempre con el servidor si hay versión nueva
            const fresh = await fetch(request, { cache: 'no-cache' });
            if (fresh.ok) {
                const cache = await caches.open(CACHE_NAME);
                cache.put(request, fresh.clone());
            }
            return fresh;
        } catch (error) {
            // Sin internet: se usa la última copia guardada
            const cached = await caches.match(request);
            if (cached) return cached;
            throw error;
        }
    })());
});
