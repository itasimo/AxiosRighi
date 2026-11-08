#!/usr/bin/env node
// Records "a new APK exists" so installed apps show the install dialog
// (see src/constants/updateConfig.ts). Version and versionCode are read
// from app.json. Writes:
//   src/constants/latestApk.json  bundled in the JS -> reaches the apps
//                                 with the next OTA update
//   public/app-update.json        same data, for the optional live URL
//                                 (expo.extra.updateManifestUrl)
//
// Usage, after the EAS build printed the APK link:
//   npm run apk:publish -- --apk-url https://expo.dev/artifacts/eas/XXXX.apk --notes "Novita..."
// Options:
//   --apk-url <url>   public direct link to the APK (required)
//   --notes <text>    release notes shown in the in-app dialog
//   --mandatory       users cannot skip this version
const fs = require("fs")
const path = require("path")

const ROOT = path.resolve(__dirname, "..")
const OUTPUTS = [
    path.join(ROOT, "src", "constants", "latestApk.json"),
    path.join(ROOT, "public", "app-update.json"),
]

function arg(name) {
    const i = process.argv.indexOf("--" + name)
    if (i < 0) return undefined
    const next = process.argv[i + 1]
    return next && !next.startsWith("--") ? next : true
}

const apkUrl = arg("apk-url")
if (typeof apkUrl !== "string" || !/^https:\/\//.test(apkUrl)) {
    console.error(
        "Serve --apk-url https://... (link diretto e pubblico all APK)",
    )
    process.exit(1)
}

const app = JSON.parse(
    fs.readFileSync(path.join(ROOT, "app.json"), "utf8"),
).expo
const entry = {
    version: String(app.version),
    versionCode: Number(app.android && app.android.versionCode) || 0,
    apkUrl,
    releaseNotes: typeof arg("notes") === "string" ? arg("notes") : "",
    mandatory: arg("mandatory") === true,
}
if (!entry.versionCode) {
    console.error("android.versionCode mancante in app.json")
    process.exit(1)
}

for (const file of OUTPUTS) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify(entry, null, 4) + "\n")
    console.log("Scritto " + path.relative(ROOT, file))
}
console.log(JSON.stringify(entry, null, 4))
console.log(
    "\nOra pubblica l OTA alle versioni vecchie (vedi README), es.:\n" +
        "  npm run ota:to -- --runtime 1.0.6 --channel preview",
)
