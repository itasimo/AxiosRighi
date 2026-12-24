// Service worker of the PWA.
// - the app page ("/"): network first, so a new deploy is picked up at
//   once; the cached copy is used only offline.
// - /_expo/static/* (file names contain a hash): cache first.
// - other files of the site (icons, fonts, manifest): cache, refreshed in
//   the background.
// Requests to other hosts (the worker proxy, Axios...) are never cached.
const CACHE = "axios-righi-web-v3"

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
        // Solo la pagina dell'app: /installa salvata al suo posto lascerebbe
        // chi e' senza rete sulle istruzioni.
        const { pathname } = new URL(request.url)
        if (response.ok && (pathname === "/" || pathname === "/index.html")) {
            await cache.put("/index.html", response.clone())
            dropOldFiles(cache, response.clone()).catch(() => {})
        }
        return response
    } catch {
        const cached = await cache.match("/index.html")
        return cached || Response.error()
    }
}

/** Dopo un aggiornamento toglie i file JS delle versioni precedenti. */
async function dropOldFiles(cache, page) {
    const html = await page.text()
    const entry = html.match(/\/_expo\/static\/js\/web\/[^"']+\.js/)
    if (!entry || (await cache.match(entry[0]))) return
    for (const request of await cache.keys()) {
        const { pathname } = new URL(request.url)
        if (pathname.startsWith("/_expo/static/") && !html.includes(pathname))
            await cache.delete(request)
    }
}

// Per un file che non c'e' (deploy in corso) il sito risponde 200 con la
// pagina dell'app: salvarla al posto del JS lascerebbe lo schermo bianco.
const isPage = (response) =>
    (response.headers.get("content-type") || "").includes("text/html")

async function cacheFirst(request) {
    const cache = await caches.open(CACHE)
    const cached = await cache.match(request)
    if (cached && !isPage(cached)) return cached
    let response = await fetch(request)
    if (isPage(response)) {
        response = await fetch(request.url, { cache: "reload" })
        if (isPage(response)) return new Response("", { status: 404 })
    }
    if (response.ok) cache.put(request, response.clone())
    return response
}

async function staleWhileRevalidate(request) {
    const cache = await caches.open(CACHE)
    const cached = await cache.match(request)
    const network = fetch(request)
        .then((response) => {
            if (response.ok && !isPage(response))
                cache.put(request, response.clone())
            return response
        })
        .catch(() => cached)
    return cached || network
}

// Icon and name chosen for the install (src/services/webInstallIcon.ts):
// kept only in the page's memory, so they are asked to the open page.
async function askPage(what) {
    const clients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
    })
    for (const client of clients) {
        const reply = await new Promise((resolve) => {
            const channel = new MessageChannel()
            channel.port1.onmessage = (e) => resolve(e.data)
            client.postMessage({ type: "install-appearance", what }, [
                channel.port2,
            ])
            setTimeout(() => resolve(null), 1500)
        })
        if (reply) return reply
    }
    return null
}

const DEFAULT_ICON = {
    512: "/icon-512.png",
    192: "/icon-192.png",
    180: "/apple-touch-icon.png",
}

async function installManifest(request) {
    const custom = await askPage("manifest")
    if (custom) {
        return new Response(JSON.stringify(custom), {
            headers: {
                "content-type": "application/manifest+json",
                "cache-control": "no-store",
            },
        })
    }
    return fetch(request, { cache: "no-store" })
}

async function installIcon(size) {
    const blob = await askPage("icon-" + size)
    if (blob) {
        return new Response(blob, {
            headers: { "content-type": "image/png", "cache-control": "no-store" },
        })
    }
    return fetch(DEFAULT_ICON[size] || "/icon-512.png")
}

self.addEventListener("fetch", (event) => {
    const request = event.request
    if (request.method !== "GET") return
    const url = new URL(request.url)
    if (url.origin !== self.location.origin) return
    if (url.pathname === "/version.json" || url.pathname === "/sw.js") return
    // Icone e manifest scelti in /installa: sempre dalla rete, mai una copia.
    if (url.pathname.startsWith("/icone/")) return

    if (url.pathname === "/manifest.json" && !url.searchParams.has("base")) {
        event.respondWith(installManifest(request))
        return
    }
    const icon = url.pathname.match(/^\/install-icon-(\d+)\.png$/)
    if (icon) {
        event.respondWith(installIcon(icon[1]))
        return
    }

    if (request.mode === "navigate") {
        event.respondWith(networkFirst(request))
    } else if (url.pathname.startsWith("/_expo/static/")) {
        event.respondWith(cacheFirst(request))
    } else {
        event.respondWith(staleWhileRevalidate(request))
    }
})
