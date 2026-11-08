#!/usr/bin/env node
// Publishes the current JS as an OTA update to apps built with an OLDER
// runtime version (e.g. 1.0.6), typically to tell them a new APK exists.
//
//   npm run ota:to -- --runtime 1.0.6 --channel preview [--message "..."]
//
// EAS Update delivers an update only to builds with the same runtime
// version and channel. This temporarily sets runtimeVersion in app.json
// (and expo_runtime_version in strings.xml), runs `eas update`, then
// always restores both files.
//
// Only do this when the JS does not need native code missing from that
// build: here it is safe because every new native feature is optional
// (AxiosAppIcon is checked before use, old builds download the APK from
// the browser).
const fs = require("fs")
const path = require("path")
const { spawnSync } = require("child_process")

const ROOT = path.resolve(__dirname, "..")
const APP_JSON = path.join(ROOT, "app.json")
const STRINGS = path.join(ROOT, "android/app/src/main/res/values/strings.xml")

function arg(name) {
    const i = process.argv.indexOf("--" + name)
    return i >= 0 ? process.argv[i + 1] : undefined
}

const runtime = arg("runtime")
const channel = arg("channel") || "production"
const message =
    arg("message") || "Avviso nuova versione per runtime " + (runtime || "")
if (!runtime || !/^\d+\.\d+\.\d+$/.test(runtime)) {
    console.error("Uso: npm run ota:to -- --runtime 1.0.6 --channel preview")
    process.exit(1)
}

const originalApp = fs.readFileSync(APP_JSON, "utf8")
const originalStrings = fs.readFileSync(STRINGS, "utf8")
let status = 1
try {
    const app = JSON.parse(originalApp)
    app.expo.runtimeVersion = runtime
    fs.writeFileSync(APP_JSON, JSON.stringify(app, null, 4) + "\n")
    fs.writeFileSync(
        STRINGS,
        originalStrings.replace(
            /(<string name="expo_runtime_version">)[^<]*(<\/string>)/,
            "$1" + runtime + "$2",
        ),
    )
    console.log("OTA -> runtime " + runtime + ", canale " + channel + "\n")
    const easArgs = [
        "eas-cli",
        "update",
        "--channel",
        channel,
        "--platform",
        "android",
        "--message",
        message,
    ]
    // No `shell: true`: it joins the args unquoted and splits the message.
    // On Windows npx is a .cmd, so run it through cmd.exe; Node quotes
    // each argument that contains spaces.
    const isWin = process.platform === "win32"
    const result = spawnSync(
        isWin ? "cmd.exe" : "npx",
        isWin ? ["/d", "/c", "npx", ...easArgs] : easArgs,
        { cwd: ROOT, stdio: "inherit" },
    )
    status = result.status ?? 1
} finally {
    fs.writeFileSync(APP_JSON, originalApp)
    fs.writeFileSync(STRINGS, originalStrings)
    console.log("\nRipristinati app.json e strings.xml.")
}
process.exit(status)
