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

// Filtro per canale: una build preview vede solo release preview
// (prerelease o tag che contiene "preview"), una release solo le altre.
function matchesChannel(release, channel) {
    const tag = String(release.tag_name || release.name || "").toLowerCase()
    const isPreview = tag.indexOf("preview") >= 0 || release.prerelease === true
    if (channel === "preview") return isPreview
    return !isPreview
}

async function fetchLatestRelease(env, channel) {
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
    const release = releases.find((r) => matchesChannel(r, channel))
    if (!release) {
        throw new Error("No " + channel + " release found")
    }
    return release
}

function pickApkAsset(release, env) {
    const assets = Array.isArray(release.assets) ? release.assets : []
    if (assets.length === 0) return null
    const matcher = (env.APK_ASSET_MATCHER || ".apk").toLowerCase()
    return (
        assets.find((a) => String(a.name).toLowerCase().endsWith(matcher)) ||
        assets.find(
            (a) => String(a.name).toLowerCase().indexOf(matcher) >= 0,
        ) ||
        assets[0]
    )
}

async function handleCheckUpdate(request, env, url) {
    const provided = extractSecret(request, url)
    if (!env.APP_SECRET || !safeEqual(provided, env.APP_SECRET)) {
        return json({ error: "unauthorized" }, 401)
    }
    const currentVersion = url.searchParams.get("currentVersion") || "0.0.0"
    const rawChannel = (url.searchParams.get("channel") || "").toLowerCase()
    const channel = rawChannel === "preview" ? "preview" : "production"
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
    const asset = pickApkAsset(release, env)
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
    if (!env.APP_SECRET || !safeEqual(provided, env.APP_SECRET)) {
        return json({ error: "unauthorized" }, 401)
    }
    const assetId = url.searchParams.get("assetId")
    if (!assetId) return json({ error: "missing assetId" }, 400)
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

export default {
    async fetch(request, env) {
        const url = new URL(request.url)
        if (request.method === "OPTIONS") {
            return new Response(null, { status: 204, headers: JSON_HEADERS })
        }
        if (request.method !== "GET") {
            return json({ error: "method_not_allowed" }, 405)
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
