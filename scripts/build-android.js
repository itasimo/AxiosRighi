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
//   npm run apk:all -- -PupdatesChannel=development -PdevNumber=3
//       -> tutte e due le varianti (FCM e MCS), controllate e rinominate in
//          apk/, pronte da allegare a una release GitHub
//
// JAVA_HOME / ANDROID_HOME do not need to be set: common install folders
// are searched automatically. Output:
//   android/app/build/outputs/apk/release/app-release.apk
const fs = require("fs")
const path = require("path")
const { spawnSync } = require("child_process")
const { currentRuntime, register } = require("./native-compat")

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

// Le due varianti: cambiano package e modo di ricevere le notifiche.
const VARIANTS = {
    fcm: { label: "FCM", id: "com.axiositalia.re.family" },
    mcs: { label: "MCS", id: "com.axios.righi" },
}
const RELEASE = path.join(ANDROID, "app/build/outputs/apk/release")
const OUT = path.join(ROOT, "apk")

const props = process.argv
    .slice(2)
    .filter((a) => /^-P[A-Za-z]+=[\w.-]+$/.test(a))
const prop = (name) =>
    props.find((p) => p.startsWith(`-P${name}=`))?.split("=")[1]
const channel = prop("updatesChannel") || "production"
const transports = process.argv.includes("--all")
    ? ["fcm", "mcs"]
    : [prop("pushTransport") || "mcs"]

let runtime
try {
    runtime = currentRuntime()
} catch (e) {
    fail(e.message)
}
const version = JSON.parse(fs.readFileSync(path.join(ROOT, "app.json"), "utf8"))
    .expo.version

const startedAt = Date.now()

/** Legge un file dentro l'APK (il tar di Windows apre anche gli zip). */
function readFromApk(apk, entry) {
    const res = IS_WIN
        ? spawnSync(
              path.join(process.env.SystemRoot, "System32", "tar.exe"),
              ["-xOf", apk, entry],
              { encoding: "utf8" },
          )
        : spawnSync("unzip", ["-p", apk, entry], { encoding: "utf8" })
    if (res.status !== 0) fail(`${entry} non leggibile nell'APK.`)
    return res.stdout
}

/** Controlla l'APK appena compilato e lo copia in apk/ con un nome chiaro. */
function collect(transport) {
    const { label, id } = VARIANTS[transport]
    const meta = JSON.parse(
        fs.readFileSync(path.join(RELEASE, "output-metadata.json"), "utf8"),
    )
    const name = meta.elements[0].versionName
    const expected =
        channel === "development"
            ? `${version}-dev.${prop("devNumber") || "1"}`
            : version
    if (meta.applicationId !== id)
        fail(`Package sbagliato: ${meta.applicationId} invece di ${id}.`)
    if (name !== expected)
        fail(
            `Versione sbagliata: ${name} invece di ${expected}.`,
            "version (app.json) e versionName (build.gradle) devono coincidere.",
        )
    // L'app usa il codice piu' recente tra il proprio e gli OTA: con una data
    // vecchia userebbe un OTA precedente all'APK.
    const embedded = JSON.parse(
        readFromApk(
            path.join(RELEASE, meta.elements[0].outputFile),
            "assets/app.manifest",
        ),
    )
    if (embedded.commitTime < startedAt)
        fail(
            "Il codice nell'APK ha una data vecchia: " +
                new Date(embedded.commitTime).toISOString(),
        )
    fs.mkdirSync(OUT, { recursive: true })
    // Il package resta nel nome: il worker sceglie l'APK da li'.
    const suffix = channel === "preview" ? "-preview" : ""
    const file = path.join(
        OUT,
        `AxiosRighi-${name}${suffix}-${label}-${id}.apk`,
    )
    fs.copyFileSync(path.join(RELEASE, meta.elements[0].outputFile), file)
    const mb = Math.round(fs.statSync(file).size / 1e6)
    console.log(`\n  ✓ ${path.relative(ROOT, file)} (${mb} MB, ${channel})`)
}

const gradlew = path.join(ANDROID, IS_WIN ? "gradlew.bat" : "gradlew")
for (const transport of transports) {
    console.log(`\nBuild release ${transport} (qualche minuto)...`)
    const gradleArgs = [
        ":app:assembleRelease",
        "--console=plain",
        // -PpushTransport=mcs|fcm, -PupdatesChannel=production|preview
        ...props.filter((p) => !p.startsWith("-PpushTransport=")),
        "-PpushTransport=" + transport,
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
    collect(transport)
}
if (register(runtime))
    console.log(
        `\n  ✓ Runtime ${runtime} registrato in ota-compat.json (da committare).`,
    )
