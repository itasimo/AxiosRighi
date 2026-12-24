// scripts/pwa-postbuild.js
// Injects PWA / iOS standalone meta tags into dist/index.html after export.
// Idempotent: safe to run multiple times. Assumes it runs from project root.
const fs = require("fs")
const path = require("path")

const root = process.cwd()
const dist = path.join(root, "dist")
const indexPath = path.join(dist, "index.html")
const Q = String.fromCharCode(34)
const NL = String.fromCharCode(10)

if (!fs.existsSync(indexPath)) {
    console.error("pwa-postbuild: dist/index.html not found.")
    process.exit(1)
}

function meta(name, content) {
    return "<meta name=" + Q + name + Q + " content=" + Q + content + Q + ">"
}
function link(rel, href, sizes) {
    let s = "<link rel=" + Q + rel + Q + " href=" + Q + href + Q
    if (sizes) {
        s += " sizes=" + Q + sizes + Q + " type=" + Q + "image/png" + Q
    }
    return s + ">"
}

// Build id: the app compares it with /version.json to update itself.
const BUILD = new Date().toISOString().replace(/[-:.TZ]/g, "")

// Codici di verifica di Google Search Console (proprieta "Prefisso URL",
// metodo "Tag HTML"): solo il valore di content="...". Non sono segreti.
const SITE_VERIFICATION = ["mwpCYs3nZjez8fKnBbACdZ23oDJyVNQsNeBcZEwsimE"]

const tags = [
    ...SITE_VERIFICATION.map(function (code) {
        return meta("google-site-verification", code)
    }),
    meta(
        "description",
        "App non ufficiale e open source per consultare il registro elettronico Axios dell'IIS Falcone-Righi.",
    ),
    meta("app-build", BUILD),
    meta("mobile-web-app-capable", "yes"),
    meta("apple-mobile-web-app-capable", "yes"),
    meta("apple-mobile-web-app-status-bar-style", "black-translucent"),
    meta("apple-mobile-web-app-title", "Axios Righi"),
    meta("theme-color", "#0F172A"),
    link("manifest", "/manifest.json"),
    link("apple-touch-icon", "/apple-touch-icon.png", "180x180"),
    link("apple-touch-icon", "/icon-192.png", "192x192"),
    link("apple-touch-icon", "/icon-512.png", "512x512"),
    link("icon", "/icon-192.png", "192x192"),
    link("icon", "/icon-512.png", "512x512"),
    // Safari ingrandisce la pagina quando si tocca un campo sotto i 16px.
    "<style>@supports (-webkit-touch-callout: none) { input, textarea { font-size: 16px !important } }</style>",
]

let html = fs.readFileSync(indexPath, "utf8")
const START = "<!-- pwa-meta-start -->"
const END = "<!-- pwa-meta-end -->"
const sIdx = html.indexOf(START)
const eIdx = html.indexOf(END)
if (sIdx >= 0 && eIdx > sIdx) {
    html = html.slice(0, sIdx) + html.slice(eIdx + END.length)
}
const block =
    START +
    NL +
    tags
        .map(function (t) {
            return " " + t
        })
        .join(NL) +
    NL +
    END
// La pagina arriva fino ai bordi e l'app conosce i margini della tacca.
if (!html.includes("viewport-fit=cover")) {
    html = html.replace(
        /(<meta name="viewport" content="[^"]*)"/,
        "$1, viewport-fit=cover" + Q,
    )
}
const closeHead = "</head>"
if (html.indexOf(closeHead) === -1) {
    console.error("pwa-postbuild: no closing head tag.")
    process.exit(1)
}
html = html.replace(closeHead, block + NL + " " + closeHead)

// Finche' il JS (circa 700 KB) non e' pronto si vede il logo, non una pagina
// bianca: React sostituisce il contenuto di #root quando parte.
const SPLASH =
    '<div id="root"><style>body{background:#0F172A}@keyframes avvio{to{transform:rotate(360deg)}}</style>' +
    '<div id="avvio" style="flex:1;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:system-ui,sans-serif;color:#CBD5E1;text-align:center;padding:24px">' +
    '<img src="/icon-192.png" alt="" width="96" height="96" style="border-radius:22px">' +
    '<div id="avvio-giro" style="width:26px;height:26px;margin-top:28px;border:3px solid #1E293B;border-top-color:#38BDF8;border-radius:50%;animation:avvio .9s linear infinite"></div>' +
    '<p id="avvio-testo" role="status" style="margin:18px 0 0;font-size:15px;line-height:1.5"></p></div></div>'
// Se il JS non si carica (deploy in corso, copia rovinata nella cache):
// svuota la cache e ricarica una volta; poi spiega e lascia riprovare.
const RECOVERY = `<script>(function () {
    var KEY = "avvio-riparato"
    function el(id) { return document.getElementById(id) }
    function text(t) { if (el("avvio-testo")) el("avvio-testo").textContent = t }
    function repair() {
        var s = document.querySelector('script[src*="/_expo/static/"]')
        return Promise.all([
            window.caches ? caches.keys().then(function (k) {
                return Promise.all(k.map(function (n) { return caches.delete(n) }))
            }) : 0,
            s && window.fetch ? fetch(s.src, { cache: "reload" }) : 0,
        ]).catch(function () {}).then(function () { location.reload() })
    }
    var done = false
    function failed() {
        if (done || !el("avvio")) return
        done = true
        var again = false
        try { again = !!sessionStorage.getItem(KEY); sessionStorage.setItem(KEY, "1") } catch (e) { again = true }
        if (!again) return repair()
        el("avvio-giro").style.display = "none"
        text("Non riesco ad aprire l'app. Controlla internet e riprova.")
        var b = document.createElement("button")
        b.textContent = "Riprova"
        b.style.cssText = "margin-top:16px;padding:13px 28px;border:0;border-radius:12px;background:#38BDF8;color:#082F49;font:700 16px system-ui"
        b.onclick = repair
        el("avvio").appendChild(b)
    }
    window.addEventListener("error", function (e) {
        var t = e.target
        if ((t && t.tagName === "SCRIPT") || (e.message && el("avvio"))) failed()
    }, true)
    setTimeout(function () { text("Ci vuole un po' più del solito: la connessione è lenta.") }, 8000)
    var wait = setInterval(function () {
        if (!el("avvio")) { clearInterval(wait); try { sessionStorage.removeItem(KEY) } catch (e) {} }
    }, 1000)
})()</script>`
if (!html.includes('id="avvio"')) {
    if (!html.includes('<div id="root"></div>')) {
        console.error("pwa-postbuild: #root non trovato.")
        process.exit(1)
    }
    html = html.replace('<div id="root"></div>', () => SPLASH + NL + RECOVERY)
}
fs.writeFileSync(indexPath, html)

// iOS prima del 16.4 non conosce i lookbehind nelle regex: ne basta uno e
// l'intero file non parte. Quello di Expo ha un equivalente senza.
const jsDir = path.join(dist, "_expo/static/js/web")
fs.readdirSync(jsDir).forEach(function (f) {
    if (!f.endsWith(".js")) return
    const file = path.join(jsDir, f)
    const code = fs.readFileSync(file, "utf8")
    const fixed = code.split("/\\r(?!\\n)|(?<!\\r)\\n/g").join("/\\r\\n?|\\n/g")
    if (/\(\?<[=!]/.test(fixed)) {
        console.error("pwa-postbuild: lookbehind non supportato in " + f)
        process.exit(1)
    }
    if (fixed !== code) fs.writeFileSync(file, fixed)
})

const publicDir = path.join(root, "public")
if (fs.existsSync(publicDir)) {
    fs.readdirSync(publicDir).forEach(function (f) {
        const src = path.join(publicDir, f)
        if (fs.statSync(src).isFile()) fs.copyFileSync(src, path.join(dist, f))
    })
}
fs.writeFileSync(
    path.join(dist, "version.json"),
    JSON.stringify({ build: BUILD }) + NL,
)

// Link dell'ultima release dentro /installa: molti telefoni dietro lo stesso
// indirizzo (la scuola) non possono chiederla a GitHub.
async function writeRelease() {
    const file = path.join(dist, "installa.html")
    const page = fs.readFileSync(file, "utf8")
    const slot = /\/\*RELEASE\*\/[\s\S]*?\/\*FINE\*\//
    if (!slot.test(page)) throw new Error("installa.html senza /*RELEASE*/")
    const res = await fetch(
        "https://api.github.com/repos/itasimo/AxiosRighi/releases/latest",
        { signal: AbortSignal.timeout(15000) },
    )
    if (!res.ok) throw new Error("GitHub HTTP " + res.status)
    const rel = await res.json()
    const find = function (pkg) {
        const a = rel.assets.find((x) => x.name.includes(pkg + ".apk"))
        if (!a) throw new Error("APK mancante nella release: " + pkg)
        return { url: a.browser_download_url, size: a.size }
    }
    const data = {
        version: rel.tag_name.replace(/^v/, ""),
        fcm: find("com.axiositalia.re.family"),
        mcs: find("com.axios.righi"),
    }
    fs.writeFileSync(
        file,
        page.replace(slot, () => "/*RELEASE*/ " + JSON.stringify(data)),
    )
    return data.version
}

/**
 * Icone a scelta di /installa (iPhone): file e manifest veri, uno per icona,
 * dal catalogo dell'app. Safari li legge quando si aggiunge alla Home.
 */
async function writeIcons() {
    const sharp = require("sharp")
    const catalog = fs.readFileSync(
        path.join(root, "src/constants/appIdentity.ts"),
        "utf8",
    )
    const testi = require(path.join(root, "src/testi/it.json"))
    const icons = [
        ...catalog.matchAll(/key: "(\w+)",\s*label: testi\.(\w+)\.(\w+),/g),
    ].map((m) => [m[1], testi[m[2]][m[3]]])
    if (!icons.length) throw new Error("catalogo delle icone non letto")
    const out = path.join(dist, "icone")
    fs.mkdirSync(out, { recursive: true })
    const base = JSON.parse(
        fs.readFileSync(path.join(dist, "manifest.json"), "utf8"),
    )
    const writeManifest = (key) =>
        fs.writeFileSync(path.join(out, key + ".json"), JSON.stringify(base))
    base.icons.forEach((icon) => (icon.src += "?v=" + BUILD))
    writeManifest("original")
    for (const [key] of icons) {
        for (const size of [180, 192, 512])
            await sharp(path.join(root, "assets/icons", key + ".png"))
                .resize(size, size)
                .flatten({ background: "#FFFFFF" })
                .png()
                .toFile(path.join(out, key + "-" + size + ".png"))
        base.icons = [192, 512].map((size) => ({
            src: "/icone/" + key + "-" + size + ".png?v=" + BUILD,
            sizes: size + "x" + size,
            type: "image/png",
            purpose: "any",
        }))
        writeManifest(key)
    }
    const file = path.join(dist, "installa.html")
    const page = fs.readFileSync(file, "utf8")
    const slot = /\/\*ICONE\*\/[\s\S]*?\/\*FINE ICONE\*\//
    if (!slot.test(page)) throw new Error("installa.html senza /*ICONE*/")
    const list = JSON.stringify([["original", "Originale"], ...icons])
    const build = /\/\*BUILD\*\/[\s\S]*?\/\*FINE BUILD\*\//
    if (!build.test(page)) throw new Error("installa.html senza /*BUILD*/")
    fs.writeFileSync(
        file,
        page
            .replace(slot, () => list)
            .replace(build, () => JSON.stringify(BUILD)),
    )
}

writeIcons()
    .then(writeRelease)
    .then(
        function (version) {
            console.log(
                "pwa-postbuild: build " +
                    BUILD +
                    ", /installa propone " +
                    version,
            )
        },
        function (e) {
            // Meglio fermare il deploy che proporre a tutti un APK vecchio.
            console.error("pwa-postbuild: /installa non pronta: " + e.message)
            process.exit(1)
        },
    )
