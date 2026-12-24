#!/usr/bin/env node
// Impedisce di pubblicare un OTA che ha bisogno di codice nativo assente
// negli APK gia' installati (l'app andrebbe in crash, e aggiornare l'APK puo'
// richiedere all'utente opzioni sviluppatore e un giorno di attesa).
//
// Un OTA arriva solo agli APK con la stessa runtimeVersion. Per ogni runtime,
// ota-compat.json elenca il codice nativo su cui il JS puo' contare: le
// librerie con parte nativa (con la versione) e i metodi dei nostri moduli.
// Tutti gli OTA passano da questo controllo. Se il progetto ne ha di diversi:
//   - il JS non puo' farne a meno -> aumentare runtimeVersion (app.json e
//     strings.xml) e pubblicare un nuovo APK: gli APK vecchi non ricevono piu'
//     OTA e propongono di installare quello nuovo;
//   - e' un metodo nostro e il JS controlla che esista prima di usarlo ->
//     aggiungerlo a "facoltativi" del runtime.
// Icone, splash, permessi e correzioni interne del nativo non contano.
//
//   npm run ota:check                    runtime di app.json
//   npm run ota:check -- --runtime 1.0.6
//   npm run ota:check -- --registra      nuovo runtime (lo fa anche npm run apk)
const fs = require("fs")
const path = require("path")

const ROOT = path.resolve(__dirname, "..")
const FILE = path.join(ROOT, "ota-compat.json")
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8")

function currentRuntime() {
    const app = JSON.parse(read("app.json")).expo.runtimeVersion
    const native = /name="expo_runtime_version">([^<]*)</.exec(
        read("android/app/src/main/res/values/strings.xml"),
    )?.[1]
    if (app !== native)
        throw new Error(
            `runtimeVersion diversa: app.json ${app}, strings.xml ${native}`,
        )
    return app
}

function libraries() {
    const out = {}
    const base = path.join(ROOT, "node_modules")
    const add = (name) => {
        const dir = path.join(base, name)
        const isNative = ["build.gradle", "build.gradle.kts"].some((f) =>
            fs.existsSync(path.join(dir, "android", f)),
        )
        if (isNative || name === "react-native")
            out[name] = JSON.parse(
                fs.readFileSync(path.join(dir, "package.json"), "utf8"),
            ).version
    }
    for (const name of fs.readdirSync(base).sort()) {
        if (name.startsWith("@"))
            for (const sub of fs.readdirSync(path.join(base, name)).sort())
                add(name + "/" + sub)
        else if (!name.startsWith(".")) add(name)
    }
    return out
}

function methods() {
    const out = new Set()
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const file = path.join(dir, entry.name)
            if (entry.isDirectory()) walk(file)
            else if (entry.name.endsWith(".kt")) {
                const code = fs.readFileSync(file, "utf8")
                const module = /getName\(\)[^"]*"([^"]+)"/.exec(code)?.[1]
                for (const m of code.matchAll(
                    /@ReactMethod(?:\([^)]*\))?\s+fun\s+(\w+)\s*\(([^)]*)\)/g,
                )) {
                    // Anche il numero di parametri: se cambia, il JS nuovo
                    // chiama il metodo vecchio nel modo sbagliato.
                    const params = m[2].split(",").filter((p) => p.trim())
                    out.add(`${module}.${m[1]}/${params.length}`)
                }
            }
        }
    }
    walk(path.join(ROOT, "android/app/src"))
    return [...out].sort()
}

const load = () =>
    fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : {}

/** Registra il nativo di un runtime nuovo; quelli esistenti non cambiano. */
function register(runtime = currentRuntime()) {
    const all = load()
    if (all[runtime]) return false
    all[runtime] = {
        librerie: libraries(),
        metodi: methods(),
        facoltativi: [],
    }
    fs.writeFileSync(FILE, JSON.stringify(all, null, 4) + "\n")
    return true
}

/** Differenze che renderebbero rischioso un OTA verso quel runtime. */
function problems(runtime = currentRuntime()) {
    const known = load()[runtime]
    if (!known)
        return [
            `nessun APK registrato per il runtime ${runtime}: prima si compila e si pubblica l'APK (npm run apk)`,
        ]
    const out = []
    const now = libraries()
    for (const name of new Set([
        ...Object.keys(now),
        ...Object.keys(known.librerie),
    ])) {
        const was = known.librerie[name]
        if (now[name] && now[name] !== was)
            out.push(`${name} ${now[name]} (negli APK: ${was || "assente"})`)
    }
    const allowed = new Set([...known.metodi, ...known.facoltativi])
    for (const m of methods())
        if (!allowed.has(m)) out.push(`metodo nativo ${m} (assente negli APK)`)
    return out
}

/** Ferma il processo se l'OTA non e' sicuro. */
function assertCompatible(runtime = currentRuntime()) {
    const found = problems(runtime)
    if (found.length === 0) {
        console.log(`Nativo compatibile con gli APK del runtime ${runtime}.`)
        return
    }
    console.error(
        `\nOTA BLOCCATO: il codice nativo non e' quello degli APK del runtime ${runtime}:\n` +
            found.map((p) => "  - " + p).join("\n") +
            "\n\nServe un nuovo APK con una nuova runtimeVersion (o vedi scripts/native-compat.js).",
    )
    process.exit(1)
}

module.exports = { assertCompatible, currentRuntime, problems, register }

if (require.main === module) {
    const i = process.argv.indexOf("--runtime")
    const runtime = i >= 0 ? process.argv[i + 1] : currentRuntime()
    if (process.argv.includes("--registra"))
        console.log(
            register(runtime)
                ? `Registrato il runtime ${runtime}.`
                : `Il runtime ${runtime} e' gia' registrato.`,
        )
    else assertCompatible(runtime)
}
