// updateChecker.ts - Android standalone auto-updater.
// Active ONLY when isAndroidNative is true. On Expo Go and on the Web every
// function is a silent no-op, so "npx expo start" never touches the Worker
// nor any native-only module.
// Native modules (expo-file-system, expo-intent-launcher) are imported with
// dynamic await import() so Metro never evaluates them eagerly.
import Constants from "expo-constants"
import { isAndroidNative } from "../utils/platformEnv"

const EXTRA: any = (Constants.expoConfig as any)?.extra ?? {}

// Cloudflare Worker base URL (no trailing slash).
export const UPDATE_WORKER_URL: string =
    EXTRA.updateWorkerUrl ?? "https://your-worker.workers.dev"

// Shared secret used for the X-App-Secret header.
export const APP_SECRET: string = EXTRA.updateAppSecret ?? "YOUR_APP_SECRET"

// Android package id, used for the unknown-sources settings deep-link.
const ANDROID_PACKAGE: string =
    (Constants.expoConfig as any)?.android?.package ?? "com.axios.righi"

// Local filename the APK is downloaded to.
const APK_FILENAME = "update.apk"

export interface UpdateInfo {
    hasUpdate: boolean
    latestVersion: string
    apkUrl: string
    releaseNotes: string
}

export interface DownloadProgress {
    ratio: number
    written: number
    total: number
}

export type ProgressCallback = (progress: DownloadProgress) => void

// Read the app version from the runtime manifest.
export function getCurrentVersion(): string {
    const fromExpoConfig = (Constants.expoConfig as any)?.version
    if (fromExpoConfig) return String(fromExpoConfig)
    const manifest2: any = (Constants as any).manifest2
    const fromManifest2 = manifest2?.extra?.expoClient?.version
    if (fromManifest2) return String(fromManifest2)
    const legacy: any = (Constants as any).manifest
    if (legacy?.version) return String(legacy.version)
    return "0.0.0"
}

// Semver-ish comparison: returns true when a is older than b.
export function isOlderVersion(a: string, b: string): boolean {
    const norm = (v: string) =>
        String(v)
            .trim()
            .replace(/^v/i, "")
            .split(".")
            .map((n) => parseInt(n.replace(/[^0-9]/g, ""), 10) || 0)
    const pa = norm(a)
    const pb = norm(b)
    const len = Math.max(pa.length, pb.length)
    for (let i = 0; i < len; i++) {
        const x = pa[i] ?? 0
        const y = pb[i] ?? 0
        if (x < y) return true
        if (x > y) return false
    }
    return false
}

// Ask the Cloudflare Worker whether a newer APK is available.
// Returns UpdateInfo when an update is available, otherwise null.
// Never throws - all failures degrade to null.
export async function checkForUpdate(): Promise<UpdateInfo | null> {
    if (!isAndroidNative) return null
    const currentVersion = getCurrentVersion()
    const url =
        UPDATE_WORKER_URL +
        "/api/check-update?currentVersion=" +
        encodeURIComponent(currentVersion) +
        "&secret=" +
        encodeURIComponent(APP_SECRET)
    try {
        const res = await fetch(url, {
            method: "GET",
            headers: {
                Accept: "application/json",
                "X-App-Secret": APP_SECRET,
            },
        })
        if (!res.ok) {
            console.warn("[updateChecker] HTTP " + res.status)
            return null
        }
        const data: any = await res.json()
        if (!data || typeof data !== "object") return null
        const info: UpdateInfo = {
            hasUpdate: !!data.hasUpdate,
            latestVersion: String(data.latestVersion ?? ""),
            apkUrl: String(data.apkUrl ?? ""),
            releaseNotes: String(data.releaseNotes ?? ""),
        }
        return info.hasUpdate ? info : null
    } catch (e) {
        console.warn("[updateChecker] check failed:", e)
        return null
    }
}

// Best-effort open of the Install unknown apps settings screen.
export async function requestInstallPermission(): Promise<void> {
    if (!isAndroidNative) return
    try {
        const IntentLauncher = await import("expo-intent-launcher")
        await IntentLauncher.startActivityAsync(
            "android.settings.MANAGE_UNKNOWN_APP_SOURCES",
            { data: "package:" + ANDROID_PACKAGE } as any,
        )
    } catch (e) {
        console.warn("[updateChecker] unknown-sources intent unavailable:", e)
    }
}

// Download the APK and hand it to the Android package installer.
export async function downloadAndInstallApk(
    apkUrl: string,
    onProgress?: ProgressCallback,
): Promise<void> {
    if (!isAndroidNative) {
        throw new Error("APK install is only available on Android standalone.")
    }
    const FileSystem = await import("expo-file-system")
    const IntentLauncher = await import("expo-intent-launcher")
    const baseDir: string =
        (FileSystem as any).documentDirectory ??
        (FileSystem as any).cacheDirectory ??
        ""
    if (!baseDir) {
        throw new Error("No writable directory available for the APK download.")
    }
    const apkPath = baseDir + APK_FILENAME
    try {
        await FileSystem.deleteAsync(apkPath, { idempotent: true })
    } catch {
        // ignore
    }
    const downloadResumable = FileSystem.createDownloadResumable(
        apkUrl,
        apkPath,
        { headers: { "X-App-Secret": APP_SECRET } },
        (p: any) => {
            if (!onProgress) return
            const total = p?.totalBytesExpectedToWrite ?? 0
            const written = p?.totalBytesWritten ?? 0
            const ratio =
                total > 0 ? Math.min(1, Math.max(0, written / total)) : 0
            onProgress({ ratio, written, total })
        },
    )
    const result: any = await downloadResumable.downloadAsync()
    const uri: string | undefined = result?.uri ?? apkPath
    if (!uri) {
        throw new Error("APK download failed: no local file URI.")
    }
    onProgress?.({ ratio: 1, written: 0, total: 0 })
    const contentUri = await FileSystem.getContentUriAsync(uri)
    await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
        data: contentUri,
        flags: 1,
        type: "application/vnd.android.package-archive",
    })
}

export default {
    checkForUpdate,
    downloadAndInstallApk,
    requestInstallPermission,
    getCurrentVersion,
    isOlderVersion,
    UPDATE_WORKER_URL,
    APP_SECRET,
}
