const CACHE_NAME = 'placeme-cache-v1';
const DYNAMIC_CACHE = 'placeme-dynamic-v1';

// Core assets to pre-cache
const STATIC_ASSETS = [
    '/',
    '/index.html',
    '/login.html',
    '/register.html',
    '/companies.html',
    '/css/style.css',
    '/js/utils.js',
    '/js/api.js',
    '/js/ticker.js',
    '/js/socket-client.js',
    '/manifest.json',
    '/icons/icon.svg'
];

// Install Event - Pre-cache static assets
self.addEventListener('install', (event) => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(STATIC_ASSETS);
        })
    );
});

// Activate Event - Clean up old caches
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys.filter(key => key !== CACHE_NAME && key !== DYNAMIC_CACHE)
                    .map(key => caches.delete(key))
            );
        })
    );
    self.clients.claim();
});

// Fetch Event - Ghost Mode Logic
self.addEventListener('fetch', (event) => {
    const { request } = event;
    const url = new URL(request.url);

    // Completely ignore external requests (Socket UI, CDN, etc)
    if (!url.origin.includes(self.location.origin)) {
        return;
    }

    // Ghost Mode: Prevent non-GET mutations from failing silently if possible, 
    // but standard behavior is to just let the browser fail it offline.
    if (request.method !== 'GET') {
        return;
    }

    // STRATEGY 1: Network First, Fallback to Cache (For API Requests & dynamic HTML)
    if (url.pathname.startsWith('/api/') || url.pathname.includes('/dashboard.html')) {
        event.respondWith(
            fetch(request)
                .then((networkResponse) => {
                    // Update cache with the latest live response
                    const responseClone = networkResponse.clone();
                    caches.open(DYNAMIC_CACHE).then((cache) => {
                        cache.put(request, responseClone);
                    });
                    return networkResponse;
                })
                .catch(async () => {
                    // NETWORK FAILED - ACTIVATE GHOST MODE 👻
                    const cachedResponse = await caches.match(request);
                    if (cachedResponse) {
                        return cachedResponse;
                    }
                    
                    // If no cache exists for an API call, return a synthetic offline JSON
                    if (url.pathname.startsWith('/api/')) {
                        return new Response(
                            JSON.stringify({ error: 'You are offline (Ghost Mode). Data unavailable.' }),
                            { headers: { 'Content-Type': 'application/json' }, status: 503 }
                        );
                    }
                })
        );
        return;
    }

    // STRATEGY 2: Stale-While-Revalidate (For Static HTML, CSS, JS, Images)
    event.respondWith(
        caches.match(request).then((cachedResponse) => {
            const networkFetch = fetch(request).then((networkResponse) => {
                const responseClone = networkResponse.clone();
                caches.open(CACHE_NAME).then((cache) => {
                    cache.put(request, responseClone);
                });
                return networkResponse;
            }).catch(() => { /* Ignore fetch errors for static assets if offline */ });

            // Return cached immediately if available, while fetching in background
            return cachedResponse || networkFetch;
        })
    );
});
