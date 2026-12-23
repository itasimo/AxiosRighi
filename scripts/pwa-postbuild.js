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
console.log("pwa-postbuild: PWA meta tags injected, build " + BUILD)
