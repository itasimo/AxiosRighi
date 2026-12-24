// Web (PWA) only: sends requests to Axios, the school site and the tabellone
// script through the worker's /proxy endpoint. In a browser these requests
// would fail: the library sets Cookie / User-Agent (forbidden headers),
// reads Set-Cookie (hidden from scripts), stops on redirects with
// redirect:"manual" (opaque in browsers) and some servers send no CORS
// headers. The worker does the real request and sends everything back.
import { Platform } from "react-native"
import Constants from "expo-constants"

const PROXY_HOSTS = [
    "axioscloud.it",
    "script.google.com",
    "script.googleusercontent.com",
    "iisfalcone-righi.edu.it",
]

// Axios mobile web services (wsalu..., the bulk of the traffic) send CORS
// headers themselves: they are called directly and use the proxy only if a
// direct call fails (e.g. if Axios ever drops CORS). This keeps the worker
// well inside the free plan.
const DIRECT_FIRST = /^ws[a-z0-9-]*\.axioscloud\.it$/i
// Direct calls are given up only after several failures in a row while the
// device is online, and only for a while: a single network blip must not
// send every Axios call through the worker for the rest of the session.
const DIRECT_FAILURES_BEFORE_PROXY = 3
const DIRECT_RETRY_AFTER_MS = 10 * 60 * 1000
let directFailures = 0
let directBrokenUntil = 0

const extra: any = Constants.expoConfig?.extra ?? {}
const WORKER_URL: string = String(
    extra.webProxyUrl || extra.logReportUrl || "",
).replace(/\/+$/, "")

/**
 * Base URL of /proxy and /api/tabellone. The published PWA is served by its
 * own worker (server/web.js), so they are same-origin: no CORS preflight,
 * half the worker requests. In local development (localhost) there is no
 * such worker and the update worker is used instead.
 */
export function webApiBase(): string {
    if (typeof location === "undefined") return WORKER_URL
    const local = /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(location.hostname)
    return location.protocol === "https:" && !local ? "" : WORKER_URL
}

const isOffline = () =>
    typeof navigator !== "undefined" && navigator.onLine === false

const needsProxy = (url: string) => {
    try {
        const host = new URL(url).hostname.toLowerCase()
        return PROXY_HOSTS.some((h) => host === h || host.endsWith("." + h))
    } catch {
        return false
    }
}

const b64encode = (text: string) => {
    const bytes = new TextEncoder().encode(text)
    let bin = ""
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
    return btoa(bin)
}
const b64decode = (b64: string) => {
    const bin = atob(b64)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return new TextDecoder().decode(bytes)
}

function headersToObject(h: any): Record<string, string> {
    const out: Record<string, string> = {}
    if (!h) return out
    if (typeof h.forEach === "function" && !Array.isArray(h)) {
        h.forEach((v: string, k: string) => (out[k] = v))
    } else if (Array.isArray(h)) {
        for (const [k, v] of h) out[k] = v
    } else {
        for (const k of Object.keys(h)) out[k] = String(h[k])
    }
    return out
}

/** Headers object that, unlike the browser's, can return Set-Cookie. */
function responseHeaders(map: Record<string, string | string[]>) {
    const lower = new Map<string, string>()
    for (const [k, v] of Object.entries(map)) {
        lower.set(k.toLowerCase(), Array.isArray(v) ? v.join(", ") : v)
    }
    return {
        get: (name: string) => lower.get(String(name).toLowerCase()) ?? null,
        has: (name: string) => lower.has(String(name).toLowerCase()),
        forEach: (cb: (v: string, k: string) => void) =>
            lower.forEach((v, k) => cb(v, k)),
        entries: () => lower.entries(),
        keys: () => lower.keys(),
        values: () => lower.values(),
        [Symbol.iterator]: () => lower.entries(),
        getSetCookie: () => {
            const v = map["set-cookie"]
            return Array.isArray(v) ? v : v ? [v] : []
        },
        raw: () => {
            const raw: Record<string, string[]> = {}
            lower.forEach((v, k) => (raw[k] = [v]))
            const sc = map["set-cookie"]
            if (sc) raw["set-cookie"] = Array.isArray(sc) ? sc : [sc]
            return raw
        },
    }
}

let installed = false

export function installWebProxy() {
    if (installed || Platform.OS !== "web") return
    if (!WORKER_URL && webApiBase() !== "") return
    if (typeof globalThis.fetch !== "function") return
    installed = true
    const original = globalThis.fetch.bind(globalThis)

    globalThis.fetch = (async (input: any, init?: any) => {
        const url = typeof input === "string" ? input : String(input?.url ?? "")
        const method = String(
            init?.method || input?.method || "GET",
        ).toUpperCase()
        // Il login contiene la password: sempre e solo diretto ad Axios.
        if (!needsProxy(url) || /\/Login2\?/i.test(url))
            return original(input, init)
        if (
            Date.now() >= directBrokenUntil &&
            DIRECT_FIRST.test(new URL(url).hostname)
        ) {
            try {
                const direct = await original(input, init)
                directFailures = 0
                return direct
            } catch (e: any) {
                // Aborted by the caller or no network at all: the proxy
                // would not help, don't spend a worker request on it.
                if (e?.name === "AbortError" || isOffline()) throw e
                directFailures++
                if (directFailures >= DIRECT_FAILURES_BEFORE_PROXY) {
                    directFailures = 0
                    directBrokenUntil = Date.now() + DIRECT_RETRY_AFTER_MS
                }
                // Un comando (permesso, risposta...) puo' essere arrivato anche
                // se la risposta si e' persa: rimandarlo lo farebbe due volte.
                // Anche il reset, che e' una GET: il secondo annullerebbe la
                // password appena inviata.
                if (method !== "GET" || /\/resetPassword\?/i.test(url)) throw e
                console.warn(
                    "Axios diretto non raggiungibile, provo il proxy:",
                    e,
                )
            }
        }

        const headers = {
            ...headersToObject(input?.headers),
            ...headersToObject(init?.headers),
        }
        const res = await original(
            webApiBase() + "/proxy?u=" + encodeURIComponent(url),
            {
                method,
                body: init?.body,
                headers: {
                    "X-Proxy-Headers": b64encode(JSON.stringify(headers)),
                    "X-Proxy-Redirect":
                        init?.redirect === "manual" ? "manual" : "follow",
                    ...(headers["content-type"] || headers["Content-Type"]
                        ? {
                              "content-type":
                                  headers["content-type"] ||
                                  headers["Content-Type"],
                          }
                        : {}),
                },
                signal: init?.signal,
                cache: "no-store",
            },
        )
        const statusHeader = res.headers.get("x-proxy-status")
        if (!statusHeader) {
            // Limite giornaliero del proxy o proxy guasto: per l'app e' come
            // non avere rete (dati salvati, nessuna segnalazione d'errore).
            if (res.status === 429 || res.status >= 500)
                throw new TypeError(
                    "Network request failed (proxy HTTP " + res.status + ")",
                )
            return res
        }

        const status = parseInt(statusHeader, 10) || 200
        let upstreamHeaders: Record<string, string | string[]> = {}
        try {
            upstreamHeaders = JSON.parse(
                b64decode(res.headers.get("x-proxy-response-headers") || ""),
            )
        } catch {}
        const nullBody = status === 204 || status === 205 || status === 304
        const body = nullBody ? null : await res.arrayBuffer()
        const response = new Response(body, {
            // Response only accepts 200-599; keep the real code below.
            status: status >= 200 && status <= 599 ? status : 200,
        })
        Object.defineProperty(response, "headers", {
            value: responseHeaders(upstreamHeaders),
        })
        Object.defineProperty(response, "url", {
            value: res.headers.get("x-proxy-url") || url,
        })
        Object.defineProperty(response, "redirected", {
            value: (res.headers.get("x-proxy-url") || url) !== url,
        })
        return response
    }) as typeof fetch
}
