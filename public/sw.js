// Service worker of the PWA.
// - index.html / navigation: network first, so a new deploy is picked up at
//   once; the cached copy is used only offline.
// - /_expo/static/* (file names contain a hash): cache first.
// - other files of the site (icons, fonts, manifest): cache, refreshed in
//   the background.
// Requests to other hosts (the worker proxy, Axios...) are never cached.
const CACHE = "axios-righi-web-v1"

self.addEventListener("install", () => self.skipWaiting())

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((keys) =>
                Promise.all(
                    keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)),
                ),
            )
            .then(() => self.clients.claim()),
    )
})

async function networkFirst(request) {
    const cache = await caches.open(CACHE)
    try {
        const response = await fetch(request, { cache: "no-store" })
        if (response.ok) cache.put("/index.html", response.clone())
        return response
    } catch {
        const cached = await cache.match("/index.html")
        return cached || Response.error()
    }
}

async function cacheFirst(request) {
    const cache = await caches.open(CACHE)
    const cached = await cache.match(request)
    if (cached) return cached
    const response = await fetch(request)
    if (response.ok) cache.put(request, response.clone())
    return response
}

async function staleWhileRevalidate(request) {
    const cache = await caches.open(CACHE)
    const cached = await cache.match(request)
    const network = fetch(request)
        .then((response) => {
            if (response.ok) cache.put(request, response.clone())
            return response
        })
        .catch(() => cached)
    return cached || network
}

self.addEventListener("fetch", (event) => {
    const request = event.request
    if (request.method !== "GET") return
    const url = new URL(request.url)
    if (url.origin !== self.location.origin) return
    if (url.pathname === "/version.json" || url.pathname === "/sw.js") return

    if (request.mode === "navigate") {
        event.respondWith(networkFirst(request))
    } else if (url.pathname.startsWith("/_expo/static/")) {
        event.respondWith(cacheFirst(request))
    } else {
        event.respondWith(staleWhileRevalidate(request))
    }
})
