// Shared by both workers:
// - server/worker.js (update worker, cross-origin /proxy for old PWA builds
//   and local development)
// - server/web.js (the PWA's own worker: same-origin /proxy, so the browser
//   sends no CORS preflight, and /api/tabellone)
//
// Every request that reaches a worker counts against the Workers Free plan
// (100k requests/day for the whole account), so these helpers exist to keep
// the number of requests per user as low as possible.

export const PROXY_HOSTS = [
    "axioscloud.it",
    "script.google.com",
    "script.googleusercontent.com",
    "iisfalcone-righi.edu.it",
]

export const b64encode = (text) => {
    const bytes = new TextEncoder().encode(text)
    let bin = ""
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
    return btoa(bin)
}

export const b64decode = (b64) => {
    const bin = atob(b64)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return new TextDecoder().decode(bytes)
}

const jsonResponse = (body, status, extraHeaders) =>
    new Response(JSON.stringify(body), {
        status,
        headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "no-store",
            ...(extraHeaders || {}),
        },
    })

/**
 * Performs the request described by /proxy?u=<target> (headers packed in
 * X-Proxy-Headers) and returns the upstream response with its status,
 * final URL and headers (Set-Cookie included) in x-proxy-* headers.
 * extraHeaders: added to every response (CORS headers for the update worker).
 */
export async function proxyUpstream(request, url, extraHeaders) {
    let target
    try {
        target = new URL(url.searchParams.get("u") || "")
    } catch {
        return jsonResponse({ error: "bad_target" }, 400, extraHeaders)
    }
    const host = target.hostname.toLowerCase()
    const hostOk = PROXY_HOSTS.some((h) => host === h || host.endsWith("." + h))
    if (target.protocol !== "https:" || !hostOk) {
        return jsonResponse({ error: "host_not_allowed" }, 403, extraHeaders)
    }

    const headers = new Headers()
    const packed = request.headers.get("X-Proxy-Headers")
    if (packed) {
        try {
            const original = JSON.parse(b64decode(packed))
            for (const [k, v] of Object.entries(original)) {
                const name = k.toLowerCase()
                if (name === "host" || name === "content-length") continue
                headers.set(k, String(v))
            }
        } catch {
            return jsonResponse({ error: "bad_headers" }, 400, extraHeaders)
        }
    }
    if (!headers.has("content-type") && request.headers.get("content-type")) {
        headers.set("content-type", request.headers.get("content-type"))
    }

    const method = request.method
    const hasBody = method !== "GET" && method !== "HEAD"
    let upstream
    try {
        upstream = await fetch(target.toString(), {
            method,
            headers,
            body: hasBody ? await request.arrayBuffer() : undefined,
            redirect:
                request.headers.get("X-Proxy-Redirect") === "manual"
                    ? "manual"
                    : "follow",
        })
    } catch (e) {
        return jsonResponse(
            { error: "upstream_failed", detail: String(e) },
            502,
            extraHeaders,
        )
    }

    const responseHeaders = {}
    for (const [k, v] of upstream.headers) {
        if (k.toLowerCase() !== "set-cookie") responseHeaders[k] = v
    }
    const setCookie =
        typeof upstream.headers.getSetCookie === "function"
            ? upstream.headers.getSetCookie()
            : typeof upstream.headers.getAll === "function"
              ? upstream.headers.getAll("set-cookie")
              : []
    if (setCookie.length) responseHeaders["set-cookie"] = setCookie

    const out = new Headers(extraHeaders || {})
    out.set("x-proxy-status", String(upstream.status))
    out.set("x-proxy-url", upstream.url || target.toString())
    out.set(
        "x-proxy-response-headers",
        b64encode(JSON.stringify(responseHeaders)),
    )
    const type = upstream.headers.get("content-type")
    if (type) out.set("content-type", type)
    out.set("cache-control", "no-store")
    return new Response(upstream.body, { status: 200, headers: out })
}

// ---------------------------------------------------------------------------
// Tabellone (sostituzioni / avvisi / agenda): a public Google Apps Script
// web-app, identical for every student. The browser would need two proxied
// requests (exec page for the token + callback); here the worker does both
// and returns the raw callback text, which the app parses as before. The
// result is shared between all users for TABELLONE_TTL_MS.

const TABELLONE_BASE =
    "https://script.google.com/macros/s/AKfycbyOOHcTuJ1W5BmGXx3P4g2kBXulVFALwMehEC_TxGUdlNWXh0SD1Lck10Pwz5p4Ke0XDA"
const TABELLONE_BODY =
    "request=" +
    encodeURIComponent('["getInformazioni","[true]",null,[0],null,null,1,0]')
const TABELLONE_UA =
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36"
const TABELLONE_TTL_MS = 2 * 60 * 1000

function decodeJsEscapes(value) {
    return value
        .replace(/\\x([0-9a-fA-F]{2})/g, (_, hex) =>
            String.fromCharCode(parseInt(hex, 16)),
        )
        .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) =>
            String.fromCharCode(parseInt(hex, 16)),
        )
        .split("\\/")
        .join("/")
}

function extractSessionToken(html) {
    const raw = String(html || "")
    const initAt = raw.indexOf("goog.script.init(")
    if (initAt < 0) return ""
    const match = raw
        .slice(initAt)
        .match(
            /^goog\.script\.init\("(?:[^"\\]|\\.)*"\s*,\s*"((?:[^"\\]|\\.)*)"/,
        )
    return match ? decodeJsEscapes(match[1]).trim() : ""
}

// Per-isolate copy: workers.dev has no shared edge cache, but under load the
// same isolate serves many requests, so most of them never reach Google.
let tabelloneMemo = null // { text, at }
let tabelloneInFlight = null

async function loadTabellone() {
    let token = ""
    try {
        const page = await fetch(TABELLONE_BASE + "/exec?_=" + Date.now(), {
            headers: {
                accept: "text/html,application/xhtml+xml",
                "cache-control": "no-cache",
                "user-agent": TABELLONE_UA,
            },
        })
        if (page.ok) token = extractSessionToken(await page.text())
    } catch {
        // the web-app is public: try the callback without a token
    }
    const res = await fetch(
        TABELLONE_BASE +
            "/callback?nocache_id=" +
            Date.now() +
            (token ? "&token=" + encodeURIComponent(token) : ""),
        {
            method: "POST",
            headers: {
                accept: "*/*",
                "cache-control": "no-cache",
                "content-type":
                    "application/x-www-form-urlencoded;charset=UTF-8",
                origin: "https://script.google.com",
                referer: TABELLONE_BASE + "/exec",
                "user-agent": TABELLONE_UA,
                "x-same-domain": "1",
            },
            body: TABELLONE_BODY,
        },
    )
    const text = await res.text()
    if (!res.ok || text.indexOf("op.exec") < 0) {
        throw new Error("tabellone HTTP " + res.status)
    }
    return text
}

export async function handleTabellone(extraHeaders) {
    const now = Date.now()
    if (!tabelloneMemo || now - tabelloneMemo.at > TABELLONE_TTL_MS) {
        try {
            if (!tabelloneInFlight) {
                tabelloneInFlight = loadTabellone().finally(() => {
                    tabelloneInFlight = null
                })
            }
            tabelloneMemo = { text: await tabelloneInFlight, at: Date.now() }
        } catch (e) {
            // Google down: an older copy is better than an error.
            if (!tabelloneMemo) {
                return jsonResponse(
                    { error: "tabellone_failed", detail: String(e) },
                    502,
                    extraHeaders,
                )
            }
        }
    }
    return new Response(tabelloneMemo.text, {
        status: 200,
        headers: {
            ...(extraHeaders || {}),
            "content-type": "text/plain; charset=utf-8",
            "cache-control": "no-store",
            "x-tabellone-age": String(
                Math.round((Date.now() - tabelloneMemo.at) / 1000),
            ),
        },
    })
}
