// Web (PWA) only: service worker, automatic updates and install prompt.
//
// Updates work like the OTA of the Android app: every deploy writes
// /version.json and the build id into index.html. When the page loads or
// comes back to the foreground it compares the two and, if a newer build
// is online, reloads: only right after opening the page or after a few
// minutes away, and never while something is being typed or sent.
import { Platform } from "react-native"
import { isAppBusy } from "./appBusy"

const isWeb = Platform.OS === "web" && typeof window !== "undefined"

/** Build id of the running page (meta tag written by pwa-postbuild). */
function currentBuild(): string | null {
    if (!isWeb) return null
    const meta = document.querySelector('meta[name="app-build"]')
    return meta?.getAttribute("content") || null
}

let checking = false
let lastCheck = 0
let hiddenAt = 0
const openedAt = Date.now()
const AWAY_MS = 5 * 60 * 1000
const RELOADED_FOR = "axios-pwa-reloaded-for"

/** Nessuno sta usando la pagina: ricaricarla non fa perdere nulla. */
function canReload(online: string): boolean {
    if (isAppBusy()) return false
    // Una sola volta per versione: se la pagina resta vecchia (cache di rete
    // o del browser) ricaricherebbe all'infinito.
    try {
        if (sessionStorage.getItem(RELOADED_FOR) === online) return false
    } catch {}
    const justOpened = Date.now() - openedAt < 10_000
    const wasAway = hiddenAt > 0 && Date.now() - hiddenAt > AWAY_MS
    return justOpened || wasAway
}

async function checkForWebUpdate(reason: string) {
    const build = currentBuild()
    if (!build || checking || Date.now() - lastCheck < 30_000) return
    checking = true
    lastCheck = Date.now()
    try {
        const res = await fetch("/version.json?t=" + Date.now(), {
            cache: "no-store",
        })
        if (!res.ok) return
        const { build: online } = await res.json()
        if (online && online !== build && canReload(online)) {
            try {
                sessionStorage.setItem(RELOADED_FOR, online)
            } catch {}
            console.log(
                "web update (" + reason + "): " + build + " -> " + online,
            )
            // Make sure the new index.html is not served from a cache.
            const reg = await navigator.serviceWorker?.getRegistration?.()
            await reg?.update?.().catch(() => {})
            window.location.reload()
        }
    } catch {
        // offline: try again next time
    } finally {
        checking = false
    }
}

// ------------------------------------------------------------ install prompt

type InstallListener = (available: boolean) => void
let deferredPrompt: any = null
const installListeners = new Set<InstallListener>()

export const WebInstall = {
    /** True when running as an installed app (home screen). */
    isStandalone(): boolean {
        if (!isWeb) return false
        return (
            window.matchMedia?.("(display-mode: standalone)")?.matches ||
            (window.navigator as any).standalone === true
        )
    },
    isIOS(): boolean {
        if (!isWeb) return false
        const ua = navigator.userAgent
        return (
            /iPhone|iPad|iPod/i.test(ua) ||
            (/Macintosh/i.test(ua) && "ontouchend" in document)
        )
    },
    isIOSSafari(): boolean {
        return (
            this.isIOS() &&
            /Safari/i.test(navigator.userAgent) &&
            !/CriOS|FxiOS|EdgiOS/i.test(navigator.userAgent)
        )
    },
    /** Chrome/Edge/Android: the browser's own install dialog is ready. */
    canPrompt(): boolean {
        return deferredPrompt !== null
    },
    async prompt(): Promise<boolean> {
        if (!deferredPrompt) return false
        const p = deferredPrompt
        deferredPrompt = null
        installListeners.forEach((l) => l(false))
        p.prompt()
        const choice = await p.userChoice.catch(() => null)
        return choice?.outcome === "accepted"
    },
    subscribe(listener: InstallListener): () => void {
        installListeners.add(listener)
        return () => {
            installListeners.delete(listener)
        }
    },
}

let started = false

/** Call once at startup (index.ts). No-op outside the browser. */
export function startWebApp() {
    if (!isWeb || started) return
    started = true

    window.addEventListener("beforeinstallprompt", (e: any) => {
        e.preventDefault()
        deferredPrompt = e
        installListeners.forEach((l) => l(true))
    })
    window.addEventListener("appinstalled", () => {
        deferredPrompt = null
        installListeners.forEach((l) => l(false))
    })

    if (
        "serviceWorker" in navigator &&
        (location.protocol === "https:" || location.hostname === "localhost")
    ) {
        navigator.serviceWorker.register("/sw.js").catch((e) => {
            console.warn("service worker:", e)
        })
    }

    // Safari cancella i dati dei siti poco usati: chiede di conservarli.
    navigator.storage?.persist?.().catch(() => {})

    checkForWebUpdate("avvio")
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
            checkForWebUpdate("ritorno in app")
        } else {
            hiddenAt = Date.now()
        }
    })
}
