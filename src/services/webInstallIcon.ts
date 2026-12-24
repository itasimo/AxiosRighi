// Web (PWA) only: icon and name used when the user installs the app.
//
// Nothing is saved: the choice lives in this page's memory. The service
// worker asks the page for the manifest and the icons when the browser
// reads them (at install time). Reloading the page goes back to the
// default. To change the icon later: remove the app and install it again.
import { testi } from "../testi"
import { Platform } from "react-native"

const SIZES = [512, 192, 180] as const

interface Appearance {
    version: number
    name: string
    icons: Record<string, Blob>
}

let current: Appearance | null = null
let baseManifest: any = null
let listening = false

const isWeb = Platform.OS === "web" && typeof window !== "undefined"

async function loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new window.Image()
        img.crossOrigin = "anonymous"
        img.onload = () => resolve(img)
        img.onerror = () =>
            reject(new Error(testi.webInstallIcon.immagineNonLeggibile))
        img.src = src
    })
}

/** Square PNG of `size`, image centre-cropped on a white background. */
async function renderIcon(img: HTMLImageElement, size: number): Promise<Blob> {
    const canvas = document.createElement("canvas")
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext("2d")!
    ctx.fillStyle = "#FFFFFF"
    ctx.fillRect(0, 0, size, size)
    const side = Math.min(img.naturalWidth, img.naturalHeight)
    const sx = (img.naturalWidth - side) / 2
    const sy = (img.naturalHeight - side) / 2
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size)
    return new Promise((resolve, reject) =>
        canvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error("toBlob"))),
            "image/png",
        ),
    )
}

function manifestFor(a: Appearance) {
    const base = baseManifest ?? {}
    return {
        ...base,
        name: a.name,
        short_name: a.name.slice(0, 12),
        icons: [
            {
                src: "/install-icon-192.png?v=" + a.version,
                sizes: "192x192",
                type: "image/png",
                purpose: "any",
            },
            {
                src: "/install-icon-512.png?v=" + a.version,
                sizes: "512x512",
                type: "image/png",
                purpose: "any",
            },
        ],
    }
}

/** Answers the service worker's requests (see public/sw.js). */
function listen() {
    if (listening || !("serviceWorker" in navigator)) return
    listening = true
    navigator.serviceWorker.addEventListener("message", (event: any) => {
        if (event.data?.type !== "install-appearance") return
        const port = event.ports?.[0]
        if (!port) return
        if (!current) return port.postMessage(null)
        const what = String(event.data.what)
        if (what === "manifest") return port.postMessage(manifestFor(current))
        const size = what.replace("icon-", "")
        port.postMessage(current.icons[size] ?? null)
    })
}

function setHead(a: Appearance | null) {
    const v = a ? "?v=" + a.version : ""
    document
        .querySelectorAll('link[rel="manifest"]')
        .forEach((l) => l.setAttribute("href", "/manifest.json" + v))
    document
        .querySelectorAll('link[rel="apple-touch-icon"]')
        .forEach((l, i) =>
            l.setAttribute(
                "href",
                a
                    ? "/install-icon-180.png" + v
                    : i === 0
                      ? "/apple-touch-icon.png"
                      : l.getAttribute("href") || "",
            ),
        )
    const title = document.querySelector(
        'meta[name="apple-mobile-web-app-title"]',
    )
    title?.setAttribute("content", a?.name ?? testi.comuni.axiosRighi)
}

export const WebInstallIcon = {
    isAvailable(): boolean {
        return isWeb && "serviceWorker" in navigator
    },

    /** Uses `imageUrl` and `name` for the next install (memory only). */
    async apply(imageUrl: string, name: string): Promise<void> {
        if (!this.isAvailable())
            throw new Error(testi.webInstallIcon.soloNellaVersioneWeb)
        listen()
        if (!baseManifest) {
            try {
                const res = await fetch("/manifest.json?base=1", {
                    cache: "no-store",
                })
                baseManifest = await res.json()
            } catch {
                baseManifest = {}
            }
        }
        const img = await loadImage(imageUrl)
        const icons: Record<string, Blob> = {}
        for (const size of SIZES) icons[size] = await renderIcon(img, size)
        current = {
            version: Date.now(),
            name: name.trim().slice(0, 30) || testi.comuni.axiosRighi,
            icons,
        }
        setHead(current)
    },

    reset() {
        current = null
        if (isWeb) setHead(null)
    },

    isApplied(): boolean {
        return current !== null
    },
}

// Answer the service worker from the start (null = use the defaults), so
// it never waits for a page that does not reply.
if (isWeb) listen()

// Local tests only (headless browser checks).
if (isWeb && window.location.hostname === "localhost") {
    ;(window as any).__webInstallIcon = WebInstallIcon
}
