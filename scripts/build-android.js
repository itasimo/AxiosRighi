#!/usr/bin/env node
// Local Android release build (no EAS account needed).
//
//   npm run apk          -> builds the release APK (MCS, channel production)
//   npm run apk:check    -> only checks that JDK 17 and the Android SDK exist
//
// Gradle properties are passed through, e.g.:
//   npm run apk -- -PpushTransport=fcm                       (build FCM)
//   npm run apk -- -PupdatesChannel=preview                  (test build)
//   npm run apk -- -PpushTransport=fcm -PupdatesChannel=preview
//
// JAVA_HOME / ANDROID_HOME do not need to be set: common install folders
// are searched automatically. Output:
//   android/app/build/outputs/apk/release/app-release.apk
const fs = require("fs")
const path = require("path")
const { spawnSync } = require("child_process")

const ROOT = path.resolve(__dirname, "..")
const ANDROID = path.join(ROOT, "android")
const IS_WIN = process.platform === "win32"
const CHECK_ONLY = process.argv.includes("--check")

const exists = (p) => !!p && fs.existsSync(p)
const javaBin = (home) => path.join(home, "bin", IS_WIN ? "java.exe" : "java")

function childDirs(dir, prefix) {
    if (!exists(dir)) return []
    return fs
        .readdirSync(dir)
        .filter((name) => name.startsWith(prefix))
        .sort()
        .reverse()
        .map((name) => path.join(dir, name))
}

function findJdk() {
    const pf = process.env.ProgramFiles || "C:\\Program Files"
    const candidates = [
        process.env.JAVA_HOME,
        ...childDirs(path.join(pf, "Eclipse Adoptium"), "jdk-17"),
        ...childDirs(path.join(pf, "Microsoft"), "jdk-17"),
        path.join(pf, "Android", "Android Studio", "jbr"),
        "/Applications/Android Studio.app/Contents/jbr/Contents/Home",
        ...childDirs("/usr/lib/jvm", "java-17"),
    ]
    return candidates.find((home) => exists(home) && exists(javaBin(home)))
}

function sdkFromLocalProperties() {
    const file = path.join(ANDROID, "local.properties")
    if (!exists(file)) return null
    const match = /^sdk\.dir=(.+)$/m.exec(fs.readFileSync(file, "utf8"))
    return match
        ? match[1].trim().replace(/\\:/g, ":").replace(/\\\\/g, "\\")
        : null
}

function findSdk() {
    const home = process.env.LOCALAPPDATA || ""
    const candidates = [
        sdkFromLocalProperties(),
        process.env.ANDROID_HOME,
        process.env.ANDROID_SDK_ROOT,
        "C:\\Android",
        path.join(home, "Android", "Sdk"),
        path.join(process.env.HOME || "", "Android", "Sdk"),
        path.join(process.env.HOME || "", "Library", "Android", "sdk"),
    ]
    return candidates.find(
        (dir) => exists(dir) && exists(path.join(dir, "platforms")),
    )
}

function fail(message, hint) {
    console.error("\n  ✗ " + message)
    if (hint) console.error("    " + hint)
    process.exit(1)
}

const jdk = findJdk()
if (!jdk)
    fail(
        "JDK 17 non trovato.",
        "Installa: winget install EclipseAdoptium.Temurin.17.JDK",
    )
console.log("  ✓ JDK: " + jdk)

const sdk = findSdk()
if (!sdk)
    fail(
        "Android SDK non trovato.",
        "Installa Android Studio (SDK Platform 36 + Build-Tools 36) o imposta ANDROID_HOME.",
    )
console.log("  ✓ Android SDK: " + sdk)

// Gradle reads the SDK path from local.properties.
fs.writeFileSync(
    path.join(ANDROID, "local.properties"),
    "sdk.dir=" + sdk.replace(/\\/g, "\\\\").replace(/:/g, "\\:") + "\n",
)

if (CHECK_ONLY) {
    console.log("\nAmbiente pronto.")
    process.exit(0)
}

console.log("\nBuild release (qualche minuto)...")
const gradlew = path.join(ANDROID, IS_WIN ? "gradlew.bat" : "gradlew")
const gradleArgs = [
    ":app:assembleRelease",
    "--console=plain",
    // -PpushTransport=mcs|fcm, -PupdatesChannel=production|preview
    ...process.argv.slice(2).filter((a) => /^-P[A-Za-z]+=[\w.-]+$/.test(a)),
]
// .bat files need cmd.exe on Windows.
const result = spawnSync(
    IS_WIN ? "cmd.exe" : gradlew,
    IS_WIN ? ["/d", "/c", gradlew, ...gradleArgs] : gradleArgs,
    {
        cwd: ANDROID,
        stdio: "inherit",
        env: {
            ...process.env,
            JAVA_HOME: jdk,
            ANDROID_HOME: sdk,
            ANDROID_SDK_ROOT: sdk,
            NODE_ENV: "production",
            PATH: path.join(jdk, "bin") + path.delimiter + process.env.PATH,
        },
    },
)
if (result.status !== 0)
    fail("Build Gradle fallita (codice " + result.status + ").")

const apk = path.join(ANDROID, "app/build/outputs/apk/release/app-release.apk")
console.log("\n  ✓ APK pronto: " + path.relative(ROOT, apk))
