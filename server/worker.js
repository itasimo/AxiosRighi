// @ts-nocheck
// Cloudflare Worker - Android APK update proxy.
// Endpoint: GET /api/check-update?currentVersion=1.0.0&channel=production&secret=YOUR_APP_SECRET
// Security: verifies shared APP_SECRET (query "secret" OR header X-App-Secret)
// and uses GITHUB_PAT to read a PRIVATE repo latest release. The APK asset is
// streamed back through /api/download-apk so the private asset is never exposed.
//
// Env (wrangler secret put ...):
// APP_SECRET - shared secret with the app
// GITHUB_PAT - fine-grained PAT, Contents: read on the repo
// GITHUB_OWNER - e.g. "Simone-dev"
// GITHUB_REPO - e.g. "AxiosRighi"
// Optional vars:
// APK_ASSET_MATCHER - substring used to pick the .apk asset (default ".apk")
//
// Error logs - POST /logs (body: the report JSON written by the app)
// Saves logs/<yyyy-mm>/<id>.json in a PRIVATE repo and opens an issue.
// LOGS_GITHUB_PAT (secret) - fine-grained PAT on the logs repo only:
//                            Contents read/write + Issues read/write
// LOG_KEY        (secret)  - same value as expo.extra.logReportKey (app);
//                            not a real secret, just filters random traffic
// LOGS_OWNER / LOGS_REPO (vars) - the private logs repo
// IP_LIMITER / LOG_LIMITER - rate-limit bindings (wrangler.toml)
// Feedback scritti dagli utenti: stesso percorso, con report.feedback.
//
// Web proxy - ANY /proxy?u=<url-encoded target> (used only by the PWA)
// Browsers cannot set Cookie / User-Agent, read Set-Cookie or stop on a
// redirect, and some servers send no CORS headers: the PWA sends those
// requests here instead. Only PROXY_HOSTS targets, only from ALLOWED_ORIGINS.
//   request:  X-Proxy-Headers  base64(JSON) of the original request headers
//             X-Proxy-Redirect "manual" | "follow"
//   response: always 200 (so the browser never follows a redirect) with
//             X-Proxy-Status, X-Proxy-Url and X-Proxy-Response-Headers
//             (base64 JSON, Set-Cookie included as an array)
// ALLOWED_ORIGINS (var) - comma separated origins of the PWA; "*.pages.dev"
//                         style wildcards allowed

import { handleTabellone, proxyUpstream } from "./proxyCore.js"
import { conta, salvaRiepilogo } from "./conteggio.js"

const JSON_HEADERS = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
}

function json(body, status) {
    return new Response(JSON.stringify(body), {
        status: status || 200,
        headers: JSON_HEADERS,
    })
}

function safeEqual(a, b) {
    if (typeof a !== "string" || typeof b !== "string") return false
    if (a.length !== b.length) return false
    let diff = 0
    for (let i = 0; i < a.length; i++) {
        diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
    }
    return diff === 0
}

function extractSecret(request, url) {
    const header = request.headers.get("X-App-Secret")
    if (header) return header
    return url.searchParams.get("secret") || ""
}

function cleanVersion(v) {
    return String(v || "")
        .trim()
        .replace(/^v/i, "")
}

function isOlder(a, b) {
    const pa = cleanVersion(a)
        .split(".")
        .map((n) => parseInt(n, 10) || 0)
    const pb = cleanVersion(b)
        .split(".")
        .map((n) => parseInt(n, 10) || 0)
    const len = Math.max(pa.length, pb.length)
    for (let i = 0; i < len; i++) {
        const x = pa[i] || 0
        const y = pb[i] || 0
        if (x < y) return true
        if (x > y) return false
    }
    return false
}

function githubHeaders(env) {
    return {
        Authorization: "Bearer " + env.GITHUB_PAT,
        Accept: "application/vnd.github+json",
        "User-Agent": "axios-righi-update-worker",
        "X-GitHub-Api-Version": "2022-11-28",
    }
}

// Filtro per canale: una build development vede solo le release con "dev"
// nel tag, una preview le altre prerelease (o "preview" nel tag), una
// production solo le release normali.
function matchesChannel(release, channel) {
    const tag = String(release.tag_name || release.name || "").toLowerCase()
    const isDev = tag.indexOf("dev") >= 0
    const isPreview =
        !isDev && (tag.indexOf("preview") >= 0 || release.prerelease === true)
    if (channel === "development") return isDev
    if (channel === "preview") return isPreview
    return !isDev && !isPreview
}

async function fetchReleases(env) {
    const owner = env.GITHUB_OWNER
    const repo = env.GITHUB_REPO
    const apiUrl =
        "https://api.github.com/repos/" +
        owner +
        "/" +
        repo +
        "/releases?per_page=30"
    const res = await fetch(apiUrl, { headers: githubHeaders(env) })
    if (!res.ok) {
        const txt = await res.text().catch(() => "")
        throw new Error("GitHub API " + res.status + ": " + txt.slice(0, 200))
    }
    const releases = await res.json()
    if (!Array.isArray(releases) || releases.length === 0) {
        throw new Error("No releases found")
    }
    return releases
}

async function fetchLatestRelease(env, channel) {
    const releases = await fetchReleases(env)
    const release = releases.find((r) => matchesChannel(r, channel))
    if (!release) {
        throw new Error("No " + channel + " release found")
    }
    return release
}

function pickApkAsset(release, env, pkg) {
    const assets = Array.isArray(release.assets) ? release.assets : []
    if (assets.length === 0) return null
    // Con piu' build (package diversi) nella stessa release, scegli l'APK
    // il cui nome contiene il package dell'app che chiede l'aggiornamento.
    if (pkg) {
        const p = String(pkg).toLowerCase()
        const byPkg = assets.find(
            (a) =>
                String(a.name).toLowerCase().endsWith(".apk") &&
                String(a.name).toLowerCase().includes(p),
        )
        // Mai l'APK di un altro package: si installerebbe una seconda app.
        return byPkg || null
    }
    const matcher = (env.APK_ASSET_MATCHER || ".apk").toLowerCase()
    return (
        assets.find((a) => String(a.name).toLowerCase().endsWith(matcher)) ||
        assets.find(
            (a) => String(a.name).toLowerCase().indexOf(matcher) >= 0,
        ) ||
        assets[0]
    )
}

// Una riga "[obbligatorio]" nelle note della release rende l'aggiornamento
// obbligatorio (nell'app non si puo' saltare).
const MANDATORY = /^\s*\[obbligatorio\]\s*$/im

// Manifest che l'app (buildUpdate.ts) sa leggere: { version, versionCode,
// apkUrl, releaseNotes, mandatory }. Package-aware: ogni build riceve
// l'APK del proprio package. Protetto con la chiave dei log (X-Log-Key),
// cosi' l'app non deve conoscere APP_SECRET e nessun secret finisce in URL.
async function handleLatestApk(request, env, url) {
    // Stessa chiave dei log (spedita dall'app): nessun secret nelle risposte.
    const key = request.headers.get("X-Log-Key") || url.searchParams.get("key")
    if (env.LOG_KEY && !safeEqual(key || "", env.LOG_KEY)) {
        return json({ error: "unauthorized" }, 401)
    }
    const pkg = url.searchParams.get("package") || ""
    const rawChannel = (url.searchParams.get("channel") || "").toLowerCase()
    const channel =
        rawChannel === "preview" || rawChannel === "development"
            ? rawChannel
            : "production"
    let release
    try {
        release = await fetchLatestRelease(env, channel)
    } catch (e) {
        return json(
            { error: "upstream_failure", detail: String(e.message || e) },
            502,
        )
    }
    const version = cleanVersion(release.tag_name || release.name || "0.0.0")
    const asset = pickApkAsset(release, env, pkg)
    if (!asset) {
        return json({
            version,
            versionCode: 0,
            apkUrl: "",
            releaseNotes: release.body || "",
            mandatory: false,
            error: "no_apk_asset",
        })
    }
    // Nessun secret in URL: l'app scarica mandando X-Log-Key (vedi download-apk).
    const apkUrl =
        url.origin +
        "/api/download-apk?v=" +
        encodeURIComponent(version) +
        "&assetId=" +
        encodeURIComponent(asset.id)
    // versionCode opzionale dal nome asset (es. "...-vc9.apk"), altrimenti 0.
    const vc = String(asset.name).match(/(?:vc|code)[-_]?(\d+)/i)
    return json({
        version,
        versionCode: vc ? parseInt(vc[1], 10) : 0,
        apkUrl,
        releaseNotes: (release.body || "").replace(MANDATORY, "").trim(),
        mandatory: MANDATORY.test(release.body || ""),
    })
}

async function handleCheckUpdate(request, env, url) {
    const provided = extractSecret(request, url)
    if (!env.APP_SECRET || !safeEqual(provided, env.APP_SECRET)) {
        return json({ error: "unauthorized" }, 401)
    }
    const currentVersion = url.searchParams.get("currentVersion") || "0.0.0"
    const rawChannel = (url.searchParams.get("channel") || "").toLowerCase()
    const channel =
        rawChannel === "preview" || rawChannel === "development"
            ? rawChannel
            : "production"
    let release
    try {
        release = await fetchLatestRelease(env, channel)
    } catch (e) {
        return json(
            { error: "upstream_failure", detail: String(e.message || e) },
            502,
        )
    }
    const latestVersion = cleanVersion(
        release.tag_name || release.name || "0.0.0",
    )
    const hasUpdate = isOlder(currentVersion, latestVersion)
    const asset = pickApkAsset(release, env, url.searchParams.get("package"))
    if (!asset) {
        return json({
            hasUpdate: false,
            latestVersion,
            channel,
            apkUrl: "",
            releaseNotes: release.body || "",
            error: "no_apk_asset",
        })
    }
    const origin = url.origin
    const apkUrl =
        origin +
        "/api/download-apk?v=" +
        encodeURIComponent(latestVersion) +
        "&assetId=" +
        encodeURIComponent(asset.id)
    return json({
        hasUpdate,
        latestVersion,
        channel,
        apkUrl,
        releaseNotes: release.body || "",
    })
}

async function handleDownloadApk(request, env, url) {
    const provided = extractSecret(request, url)
    const logKey =
        request.headers.get("X-Log-Key") || url.searchParams.get("key")
    const okSecret = env.APP_SECRET && safeEqual(provided, env.APP_SECRET)
    const okLogKey = env.LOG_KEY && safeEqual(logKey || "", env.LOG_KEY)
    if (!okSecret && !okLogKey) {
        return json({ error: "unauthorized" }, 401)
    }
    const assetId = url.searchParams.get("assetId")
    // Solo cifre: con "../" si leggerebbero altre pagine dell'API di GitHub
    // con il token del server.
    if (!/^\d{1,20}$/.test(assetId || ""))
        return json({ error: "invalid assetId" }, 400)
    const owner = env.GITHUB_OWNER
    const repo = env.GITHUB_REPO
    const assetApiUrl =
        "https://api.github.com/repos/" +
        owner +
        "/" +
        repo +
        "/releases/assets/" +
        assetId
    const ghRes = await fetch(assetApiUrl, {
        headers: Object.assign({}, githubHeaders(env), {
            Accept: "application/octet-stream",
        }),
        redirect: "follow",
    })
    if (!ghRes.ok || !ghRes.body) {
        return json({ error: "asset_unavailable", status: ghRes.status }, 502)
    }
    const headers = new Headers()
    headers.set("content-type", "application/vnd.android.package-archive")
    headers.set("cache-control", "no-store")
    const len = ghRes.headers.get("content-length")
    if (len) headers.set("content-length", len)
    return new Response(ghRes.body, { status: 200, headers })
}

// ------------------------------------------------------------ error logs

const MAX_LOG_BYTES = 1024 * 1024
const LOG_SECRET_KEY =
    /pass(word)?|pwd|session|guid|token|pin$|^pin|codice.?fiscale|^cf$|cookie|authori[sz]ation|secret|vendor|usersession|jsonrequest|qrcode|^qr$|nascita|indirizzo|residenza|telefono|cellulare|e-?mail|idalunno/i
const CODICE_FISCALE = /\b[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]\b/gi

// Second redaction pass, in case an old app version sent something.
function redactLog(value, depth) {
    depth = depth || 0
    if (value === null || value === undefined) return value
    if (typeof value === "string")
        return value.replace(CODICE_FISCALE, "[redatto]")
    if (typeof value !== "object" || depth > 12) return value
    if (Array.isArray(value)) return value.map((v) => redactLog(v, depth + 1))
    const out = {}
    for (const k of Object.keys(value)) {
        out[k] = LOG_SECRET_KEY.test(k)
            ? "[redatto]"
            : redactLog(value[k], depth + 1)
    }
    return out
}

const PASSWORD_KEY = /pass(word)?|pwd/i

/** Solo le password: usato per i log delle build di sviluppo. */
function redactPasswords(value, depth) {
    depth = depth || 0
    if (value === null || value === undefined) return value
    if (typeof value === "string")
        return value.replace(/(pass(?:word)?|pwd)=[^&\s"]*/gi, "$1=[redatto]")
    if (typeof value !== "object" || depth > 12) return value
    if (Array.isArray(value))
        return value.map((v) => redactPasswords(v, depth + 1))
    const out = {}
    for (const k of Object.keys(value)) {
        out[k] = PASSWORD_KEY.test(k)
            ? "[redatto]"
            : redactPasswords(value[k], depth + 1)
    }
    return out
}

function toBase64(text) {
    const bytes = new TextEncoder().encode(text)
    let binary = ""
    for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
    }
    return btoa(binary)
}

function logsHeaders(env) {
    return {
        Authorization: "Bearer " + env.LOGS_GITHUB_PAT,
        Accept: "application/vnd.github+json",
        "User-Agent": "axios-righi-update-worker",
        "X-GitHub-Api-Version": "2022-11-28",
        "content-type": "application/json",
    }
}

/** "web" for the PWA, "android" for the APK (older logs: android). */
function logPlatform(report) {
    const e = report.environment || {}
    return e.platform || (e.device && e.device.os === "web" ? "web" : "android")
}

// "@nome" in un testo scritto da altri avviserebbe quell'utente di GitHub.
const noMentions = (text) => String(text).replace(/@/g, "@\u200b")

/** Testo scritto dall'utente, come citazione. */
const quoted = (text) =>
    noMentions(text)
        .slice(0, 2000)
        .replace(/[<>]/g, (c) => (c === "<" ? "&lt;" : "&gt;"))
        .split(/\r?\n/)
        .map((line) => "> " + line)
        .join("\n")

const cell = (value) =>
    noMentions(value)
        .slice(0, 300)
        .replace(/[|`<>]/g, " ")
        .replace(/\s+/g, " ")

/** Fatti raccolti dall'app: atteso, ricevuto e dettagli. */
function anomalyTable(anomaly) {
    if (!anomaly || typeof anomaly !== "object") return []
    return [
        "",
        "| Cosa è andato storto | |",
        "|---|---|",
        ...Object.entries(anomaly)
            .slice(0, 20)
            .map(
                ([name, value]) =>
                    "| " + cell(name) + " | " + cell(value) + " |",
            ),
    ]
}

function issueBody(report, filePath, env) {
    const e = report.environment || {}
    const app = e.app || {}
    const upd = e.update || {}
    const dev = e.device || {}
    const web = e.web || {}
    const isWeb = logPlatform(report) === "web"
    const fileUrl =
        "https://github.com/" +
        env.LOGS_OWNER +
        "/" +
        env.LOGS_REPO +
        "/blob/main/" +
        filePath
    const last = (report.breadcrumbs || [])
        .slice(-25)
        .map((b) => {
            const t =
                b.t > 0 && b.t < 4e12
                    ? new Date(b.t).toISOString().slice(11, 23)
                    : "?"
            return (
                "| " +
                t +
                " | " +
                b.cat +
                " | " +
                noMentions(b.msg).replace(/\|/g, "/").replace(/\s+/g, " ") +
                " |"
            )
        })
        .join("\n")
    const feedback = typeof report.feedback === "string"
    return [
        ...(feedback ? [quoted(report.feedback || "(nessun testo)"), ""] : []),
        (feedback ? "**Cosa ha notato l'app:** `" : "**Errore:** `") +
            String(report.message).slice(0, 500).replace(/`/g, "'") +
            "`",
        "**Contesto:** " + (report.context || "-"),
        ...anomalyTable(report.anomaly),
        "",
        "| | |",
        "|---|---|",
        "| Quando | " + new Date(report.createdAt).toISOString() + " |",
        ...(isWeb
            ? [
                  "| Piattaforma | **PWA (web)** su " +
                      (web.os || "?") +
                      (web.standalone ? " · installata" : " · nel browser") +
                      " |",
                  "| Versione | " +
                      (app.version || "?") +
                      " · build web " +
                      (web.build || "?") +
                      " |",
                  "| Origine | " + (web.url || "?") + " |",
                  "| Dispositivo | " +
                      (web.os || "?") +
                      " · " +
                      (web.browser || "?") +
                      " |",
                  "| User agent | `" +
                      String(web.userAgent || "?").replace(/`/g, "'") +
                      "` |",
              ]
            : [
                  "| Piattaforma | **App Android** |",
                  "| Package | `" + (app.id || "?") + "` |",
                  "| App | " +
                      (app.version || "?") +
                      " (" +
                      (app.build || "?") +
                      ") |",
                  "| Update | " +
                      (upd.id || "embedded") +
                      " · " +
                      (upd.channel || "?") +
                      " · runtime " +
                      (upd.runtime || "?") +
                      " |",
                  "| Dispositivo | " +
                      [dev.manufacturer, dev.model].filter(Boolean).join(" ") +
                      " · Android " +
                      (dev.release || dev.osVersion || "?") +
                      " |",
              ]),
        "| ID log | `" + report.id + "` |",
        "",
        "**Log completo:** [" + filePath + "](" + fileUrl + ")",
        "",
        "<details><summary>Ultimi 25 eventi</summary>",
        "",
        "| ora (UTC) | tipo | evento |",
        "|---|---|---|",
        last,
        "",
        "</details>",
        "",
        report.stack
            ? "<details><summary>Stack</summary>\n\n```\n" +
              String(report.stack).slice(0, 4000) +
              "\n```\n</details>"
            : "",
    ].join("\n")
}

async function findIssueForLog(env, id) {
    const q = encodeURIComponent(
        "repo:" +
            env.LOGS_OWNER +
            "/" +
            env.LOGS_REPO +
            ' "' +
            id +
            '" in:body',
    )
    const res = await fetch("https://api.github.com/search/issues?q=" + q, {
        headers: logsHeaders(env),
    })
    if (!res.ok) return null
    const data = await res.json()
    return data && data.items && data.items[0] ? data.items[0].number : null
}

// Hosts the PWA may reach through /proxy (suffix match).
const DEFAULT_ORIGINS =
    "http://localhost:8081,http://localhost:8765,http://localhost:19006"

function originAllowed(origin, env) {
    if (!origin) return false
    const list = (env.ALLOWED_ORIGINS || "") + "," + DEFAULT_ORIGINS
    return list
        .split(",")
        .map((o) => o.trim())
        .filter(Boolean)
        .some((rule) => {
            if (rule === origin) return true
            // "https://*.example.pages.dev" -> any subdomain
            const star = rule.indexOf("*.")
            if (star === -1) return false
            const prefix = rule.slice(0, star)
            const suffix = rule.slice(star + 1)
            return origin.startsWith(prefix) && origin.endsWith(suffix)
        })
}

function corsHeaders(request, env) {
    const origin = request.headers.get("Origin") || ""
    if (!originAllowed(origin, env)) return {}
    return {
        "access-control-allow-origin": origin,
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers":
            "content-type, x-proxy-headers, x-proxy-redirect, x-log-key",
        "access-control-expose-headers":
            "x-proxy-status, x-proxy-url, x-proxy-response-headers",
        "access-control-max-age": "86400",
        vary: "Origin",
    }
}

function withCors(response, request, env) {
    const headers = new Headers(response.headers)
    for (const [k, v] of Object.entries(corsHeaders(request, env))) {
        headers.set(k, v)
    }
    return new Response(response.body, { status: response.status, headers })
}

async function handleProxy(request, env, url) {
    const origin = request.headers.get("Origin") || ""
    if (!originAllowed(origin, env)) {
        return json({ error: "origin_not_allowed" }, 403)
    }
    return proxyUpstream(request, url, corsHeaders(request, env))
}

/** Troppe richieste da un indirizzo (il limite non salva l'indirizzo). */
async function limited(request, env) {
    if (!env.IP_LIMITER) return false
    const key = request.headers.get("CF-Connecting-IP") || "?"
    return !(await env.IP_LIMITER.limit({ key })).success
}

async function handleLogs(request, env) {
    if (!env.LOGS_GITHUB_PAT || !env.LOGS_OWNER || !env.LOGS_REPO) {
        return json({ error: "logs_not_configured" }, 503)
    }
    if (
        env.LOG_KEY &&
        !safeEqual(request.headers.get("X-Log-Key") || "", env.LOG_KEY)
    ) {
        return json({ error: "unauthorized" }, 401)
    }
    if (await limited(request, env)) return json({ error: "rate_limited" }, 429)
    const declared = parseInt(request.headers.get("content-length") || "0", 10)
    if (declared > MAX_LOG_BYTES) return json({ error: "too_large" }, 413)
    const text = await request.text()
    if (text.length > MAX_LOG_BYTES) return json({ error: "too_large" }, 413)

    let report
    try {
        report = JSON.parse(text)
    } catch (e) {
        return json({ error: "invalid_json" }, 400)
    }
    if (
        !report ||
        typeof report.id !== "string" ||
        !/^[a-z0-9-]{8,64}$/.test(report.id) ||
        typeof report.message !== "string" ||
        // Data valida: finisce nel nome del file.
        !(report.createdAt > 1.6e12 && report.createdAt < 4e12)
    ) {
        return json({ error: "invalid_report" }, 400)
    }
    // Tetto totale, dopo i controlli: GitHub accetta 80 scritture al minuto.
    // L'app riprova piu' tardi.
    if (
        env.LOG_LIMITER &&
        !(await env.LOG_LIMITER.limit({ key: "log" })).success
    )
        return json({ error: "rate_limited" }, 429)
    // Build di sviluppo (canale development, usate solo da chi ha dato il
    // consenso): log completi, senza oscuramento tranne le password, salvati
    // solo come file (uno per giorno e cartella), senza aprire issue.
    const isDev = report.dev === true
    report = isDev ? redactPasswords(report) : redactLog(report)

    const month = new Date(report.createdAt).toISOString().slice(0, 7)
    const day = new Date(report.createdAt).toISOString().slice(0, 10)
    const filePath = isDev
        ? "logs-dev/" + day + "/" + report.id + ".json"
        : "logs/" + month + "/" + report.id + ".json"
    const base =
        "https://api.github.com/repos/" + env.LOGS_OWNER + "/" + env.LOGS_REPO

    // 1. The full log as a file. 422 = already there (a retry): fine.
    const put = await fetch(base + "/contents/" + filePath, {
        method: "PUT",
        headers: logsHeaders(env),
        body: JSON.stringify({
            message: "log " + report.id,
            content: toBase64(JSON.stringify(report, null, 1)),
        }),
    })
    const alreadyStored = put.status === 422
    if (!put.ok && !alreadyStored) {
        const detail = await put.text().catch(() => "")
        return json(
            {
                error: "github_contents",
                status: put.status,
                detail: detail.slice(0, 200),
            },
            502,
        )
    }

    const isFeedback = typeof report.feedback === "string"
    if (isDev && !isFeedback) return json({ ok: true, file: filePath }, 201)

    // 2. One issue per log (a retry after a timeout must not duplicate it).
    if (alreadyStored) {
        const existing = await findIssueForLog(env, report.id)
        if (existing)
            return json({ ok: true, issue: existing, duplicate: true })
    }
    const title = noMentions(
        (isFeedback ? "[feedback]" : "[errore]") +
            (logPlatform(report) === "web" ? "[web] " : " ") +
            (report.title && report.title !== report.message
                ? report.title + ": "
                : "") +
            report.message,
    ).slice(0, 120)
    const issue = await fetch(base + "/issues", {
        method: "POST",
        headers: logsHeaders(env),
        body: JSON.stringify({
            title,
            body: issueBody(report, filePath, env).slice(0, 60000),
            labels: [
                isFeedback ? "feedback" : "log",
                logPlatform(report) === "web" ? "web" : "android",
            ],
        }),
    })
    if (!issue.ok) {
        const detail = await issue.text().catch(() => "")
        return json(
            {
                error: "github_issue",
                status: issue.status,
                detail: detail.slice(0, 200),
            },
            502,
        )
    }
    const created = await issue.json()
    return json({ ok: true, issue: created.number }, 201)
}

// Versioni pubblicate (senza "-dev.N"), rilette ogni 10 minuti.
let versioniNote = null // { set, at }
async function versioniPubblicate(env) {
    if (!versioniNote || Date.now() - versioniNote.at > 10 * 60 * 1000) {
        const releases = await fetchReleases(env)
        versioniNote = {
            set: new Set(
                releases.map((r) => cleanVersion(r.tag_name).split("-")[0]),
            ),
            at: Date.now(),
        }
    }
    return versioniNote.set
}

async function handleConteggio(request, env) {
    if (!env.DB) return json({ error: "not_configured" }, 503)
    if (
        env.LOG_KEY &&
        !safeEqual(request.headers.get("X-Log-Key") || "", env.LOG_KEY)
    ) {
        return json({ error: "unauthorized" }, 401)
    }
    if (await limited(request, env)) return json({ error: "rate_limited" }, 429)
    const text = await request.text()
    if (text.length > 300) return json({ error: "too_large" }, 413)
    let dati
    try {
        dati = JSON.parse(text)
    } catch (e) {
        return json({ error: "invalid_json" }, 400)
    }
    let versioni
    try {
        versioni = await versioniPubblicate(env)
    } catch (e) {
        return json({ error: "upstream_failure" }, 502) // l'app riprova
    }
    const status = await conta(dati, env.DB, versioni)
    return status === 204
        ? new Response(null, { status })
        : json({ error: "invalid" }, status)
}

export default {
    async scheduled(_event, env) {
        await salvaRiepilogo(env, logsHeaders(env), toBase64)
    },
    async fetch(request, env) {
        const url = new URL(request.url)
        if (request.method === "OPTIONS") {
            return new Response(null, {
                status: 204,
                headers: { ...JSON_HEADERS, ...corsHeaders(request, env) },
            })
        }
        if (url.pathname === "/proxy") {
            return handleProxy(request, env, url)
        }
        if (request.method === "POST" && url.pathname === "/logs") {
            // CORS so the PWA can send error logs too.
            return withCors(await handleLogs(request, env), request, env)
        }
        if (request.method === "POST" && url.pathname === "/conteggio") {
            return withCors(await handleConteggio(request, env), request, env)
        }
        if (request.method !== "GET") {
            return json({ error: "method_not_allowed" }, 405)
        }
        if (url.pathname === "/api/tabellone") {
            // Normally served same-origin by the PWA's worker (server/web.js);
            // here for local development.
            if (!originAllowed(request.headers.get("Origin") || "", env)) {
                return json({ error: "origin_not_allowed" }, 403)
            }
            return handleTabellone(corsHeaders(request, env))
        }
        if (url.pathname === "/api/latest-apk") {
            return handleLatestApk(request, env, url)
        }
        if (url.pathname === "/api/check-update") {
            return handleCheckUpdate(request, env, url)
        }
        if (url.pathname === "/api/download-apk") {
            return handleDownloadApk(request, env, url)
        }
        if (url.pathname === "/" || url.pathname === "/health") {
            return json({ ok: true, service: "axios-righi-update-worker" })
        }
        return json({ error: "not_found" }, 404)
    },
}
