/*
 * BingeTracker — service worker (Ronda 7).
 *
 * Estrategia NETWORK-FIRST para la navegación y los archivos locales:
 * se intenta la red primero y solo se usa la caché si no hay conexión.
 * Así una versión nueva llega al móvil en vez de quedarse sirviendo la
 * copia vieja (fue la causa raíz de los problemas de actualización en
 * Athletics Pro). Solo se cachean respuestas OK; Firebase, TVMaze, MyMemory y los
 * CDN pasan siempre por la red y nunca se cachean datos ni autenticación.
 *
 * REGLA PARA CADA RONDA FUTURA: subir la versión de CACHE de abajo
 * (bingetracker-v7, v8...) y la marca APP_VERSION de app-core.js. Si no,
 * el móvil puede seguir sirviendo la versión anterior.
 */
const CACHE = 'bingetracker-v8';
const LOCAL_FILES = ['./', './index.html', './app-core.js', './manifest.json', './BingeTracker.png'];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE)
            .then((cache) => cache.addAll(LOCAL_FILES))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'skip-waiting') self.skipWaiting();
});

function networkFirst(request, fallbackUrl) {
    return fetch(request).then((response) => {
        if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(fallbackUrl || request, copy)).catch(() => {});
        }
        return response;
    }).catch(() => caches.match(fallbackUrl || request).then((cached) => {
        if (cached) return cached;
        return caches.match('./index.html');
    }));
}

self.addEventListener('fetch', (event) => {
    if (event.request.method !== 'GET') return;
    const url = new URL(event.request.url);

    if (event.request.mode === 'navigate') {
        event.respondWith(networkFirst(event.request, './index.html'));
        return;
    }

    const isLocal = url.origin === self.location.origin &&
        LOCAL_FILES.some((file) => file !== './' && url.pathname.endsWith(file.replace('./', '')));
    if (!isLocal) return; // Firebase / TVMaze / MyMemory / CDN: red, sin caché.

    event.respondWith(networkFirst(event.request));
});
