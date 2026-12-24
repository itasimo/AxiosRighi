#!/usr/bin/env node
// Commit + OTA (app Android) + deploy della PWA, in un solo comando.
//
//   npm run release -- "Messaggio"            commit + OTA + PWA (production)
//   npm run release -- "Messaggio" --push     ...e git push
//   npm run release -- "Messaggio" --preview  OTA sul canale preview, no PWA
//   npm run release -- "Messaggio" --no-ota   senza OTA Android
//   npm run release -- "Messaggio" --no-web   senza deploy della PWA
//
// Prima controlla tipi e formattazione: se falliscono non committa e non
// pubblica niente. Il commit viene fatto prima dell'OTA, cosi' l'update su
// EAS e' collegato al commit giusto.
const { spawnSync } = require("child_process")
const { assertCompatible } = require("./native-compat")

const args = process.argv.slice(2)
const flags = new Set(args.filter((a) => a.startsWith("--")))
const message = args
    .filter((a) => !a.startsWith("--"))
    .join(" ")
    .trim()

if (!message) {
    console.error('Uso: npm run release -- "Messaggio del commit e dell\'OTA"')
    process.exit(1)
}

const channel = flags.has("--preview") ? "preview" : "production"
const isWin = process.platform === "win32"

// npm/npx need a shell on Windows (they are .cmd files); git does not, so
// the commit message is passed to it as-is.
function run(cmd, cmdArgs, { allowFail = false, capture = false } = {}) {
    console.log("\n> " + [cmd, ...cmdArgs].join(" "))
    const res = spawnSync(cmd, cmdArgs, {
        stdio: capture ? "pipe" : "inherit",
        shell: isWin && (cmd === "npm" || cmd === "npx"),
        encoding: "utf8",
    })
    if (res.status !== 0 && !allowFail) {
        console.error("\nInterrotto: il comando precedente e' fallito.")
        process.exit(res.status || 1)
    }
    return res
}

// 1. Controlli
run("npm", ["run", "typecheck"])
run("npm", ["run", "format:check"])

if (!flags.has("--no-ota")) assertCompatible()

// 2. Commit (saltato se non c'e' niente da committare)
run("git", ["add", "-A"])
const staged = run("git", ["diff", "--cached", "--quiet"], {
    allowFail: true,
    capture: true,
})
if (staged.status === 0) {
    console.log("\nNessuna modifica da committare: salto il commit.")
} else {
    run("git", ["commit", "-m", message])
}

if (flags.has("--push")) run("git", ["push"])

// 3. OTA
if (!flags.has("--no-ota")) {
    run("npx", [
        "eas-cli",
        "update",
        "--channel",
        channel,
        "--platform",
        "android",
        "--environment",
        channel,
        "--message",
        isWin ? JSON.stringify(message) : message,
        "--non-interactive",
    ])
}

// 4. PWA (versione web): build + deploy su Cloudflare
if (!flags.has("--no-web") && channel === "production") {
    run("npm", ["run", "web:deploy"])
}

console.log("\nFatto.")
