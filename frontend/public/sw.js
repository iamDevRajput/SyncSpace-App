const CACHE_NAME = 'syncspace-static-v1'
const STATIC_ASSETS = [
    '/',
    '/manifest.webmanifest',
    '/favicon.svg',
    '/icon-192.png',
    '/icon-512.png'
]

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).then(() => self.skipWaiting())
    )
})

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
        ).then(() => self.clients.claim())
    )
})

self.addEventListener('fetch', (event) => {
    const req = event.request
    if (req.method !== 'GET') return

    const url = new URL(req.url)
    if (url.origin !== self.location.origin) return

    // NEVER cache authenticated APIs, Socket.io, or OAuth routes
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io')) {
        return
    }

    // Network-first for HTML navigation so deployments update immediately
    if (req.mode === 'navigate') {
        event.respondWith(
            fetch(req).catch(() => caches.match('/'))
        )
        return
    }

    // Cache-first for immutable static build assets (/assets/*) & icons
    if (url.pathname.startsWith('/assets/') || STATIC_ASSETS.includes(url.pathname)) {
        event.respondWith(
            caches.match(req).then((cached) => {
                if (cached) return cached
                return fetch(req).then((res) => {
                    if (res && res.status === 200) {
                        const copy = res.clone()
                        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy))
                    }
                    return res
                })
            })
        )
    }
})
