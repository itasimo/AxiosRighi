import { riempi, testi } from "../testi"
import { Linking, NativeModules, Platform } from "react-native"
import AsyncStorage from "@react-native-async-storage/async-storage"
import Constants from "expo-constants"
import * as Application from "expo-application"
import * as Updates from "expo-updates"
import { isDev } from "../utils/platformEnv"
import { StorageService } from "./storage"
import {
    BUNDLED_LATEST_APK,
    UPDATE_MANIFEST_URL,
} from "../constants/updateConfig"

export interface BuildUpdateInfo {
    latestVersion: string
    currentVersion: string
    channel: string
    apkUrl: string
    releaseNotes: string
    /** If true the modal offers no "skip this version". */
    mandatory: boolean
}

// Versione dell APK realmente installato (non quella del bundle JS).
export const CURRENT_BUILD_VERSION = String(
    Application.nativeApplicationVersion ||
        (Constants.expoConfig || {}).version ||
        "0.0.0",
)
// versionCode Android (intero), piu affidabile della stringa versione.
export const CURRENT_BUILD_CODE =
    parseInt(String(Application.nativeBuildVersion || "0"), 10) || 0

// Chiave gia' usata per i log: autentica manifest e download APK
// (header X-Log-Key), cosi' nessun secret viaggia negli URL.
const LOG_REPORT_KEY = String(
    ((Constants.expoConfig || {}).extra || ({} as any)).logReportKey || "",
).trim()

/** Canale EAS della build installata ("preview", "production" o ""). */
export const BUILD_CHANNEL: string = String(
    (Updates as any).channel || "",
).trim()

// Le build fino alla 1.0.6 non dichiarano REQUEST_INSTALL_PACKAGES e non
// possono aprire l installer: per loro l APK si scarica dal browser.
// AxiosAppIcon esiste dalla 1.0.7, la prima build con il permesso.
const CAN_INSTALL_IN_APP = !!NativeModules.AxiosAppIcon

const skippedKey = (channel: string, version: string) =>
    "buildSkipped_" + channel + "_" + version

const LAUNCH_CHECK_KEY = "@build_update_last_check"
const LAUNCH_CHECK_EVERY_MS = 12 * 60 * 60 * 1000

const cleanVersion = (v: any) =>
    String(v || "")
        .trim()
        .replace(/^v/i, "")

function isVersionOlder(a: string, b: string): boolean {
    const pa = cleanVersion(a)
        .split(".")
        .map((n) => parseInt(n, 10) || 0)
    const pb = cleanVersion(b)
        .split(".")
        .map((n) => parseInt(n, 10) || 0)
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const x = pa[i] || 0
        const y = pb[i] || 0
        if (x !== y) return x < y
    }
    return false
}

// Remote manifest if configured (live), else the file bundled in the JS.
async function loadLatest(): Promise<any> {
    if (!UPDATE_MANIFEST_URL) return BUNDLED_LATEST_APK
    const sep = UPDATE_MANIFEST_URL.indexOf("?") >= 0 ? "&" : "?"
    // Il package distingue la build (es. com.axios.righi vs
    // com.axiositalia.re.family): il worker restituisce l'APK giusto.
    const pkg = encodeURIComponent(String(Application.applicationId || ""))
    const channel = encodeURIComponent(BUILD_CHANNEL || "production")
    const response = await fetch(
        UPDATE_MANIFEST_URL +
            sep +
            "t=" +
            Date.now() +
            "&package=" +
            pkg +
            "&channel=" +
            channel,
        {
            headers: {
                "cache-control": "no-cache",
                ...(LOG_REPORT_KEY ? { "X-Log-Key": LOG_REPORT_KEY } : {}),
            },
        },
    )
    if (!response.ok)
        throw new Error(
            riempi(testi.buildUpdate.http, { status: response.status }),
        )
    return response.json()
}

async function checkLatest(): Promise<BuildUpdateInfo | null> {
    const manifest = await loadLatest()
    const entry =
        BUILD_CHANNEL === "preview" && manifest && manifest.preview
            ? manifest.preview
            : manifest
    if (!entry || !entry.apkUrl) return null

    const latestVersion = cleanVersion(entry.version)
    const latestCode = parseInt(String(entry.versionCode || "0"), 10) || 0
    const newer =
        latestCode > 0 && CURRENT_BUILD_CODE > 0
            ? latestCode > CURRENT_BUILD_CODE
            : isVersionOlder(CURRENT_BUILD_VERSION, latestVersion)
    if (!newer) return null

    return {
        latestVersion: latestVersion || String(latestCode),
        currentVersion: CURRENT_BUILD_VERSION,
        channel: BUILD_CHANNEL,
        apkUrl: String(entry.apkUrl),
        releaseNotes: String(entry.releaseNotes || ""),
        mandatory: entry.mandatory === true,
    }
}

/**
 * Notifica e installazione di nuove versioni dell APK (serve quando
 * cambia la parte nativa e un aggiornamento OTA non basta).
 */
export const BuildUpdateService = {
    isAvailable(): boolean {
        return Platform.OS === "android" && !isDev
    },

    async isVersionSkipped(version: string): Promise<boolean> {
        return (
            (await StorageService.getFlag(
                skippedKey(BUILD_CHANNEL, version),
            )) === true
        )
    },

    async skipVersion(version: string): Promise<void> {
        await StorageService.setFlag(skippedKey(BUILD_CHANNEL, version), true)
    },

    /**
     * Restituisce l aggiornamento disponibile o null. Con
     * ignoreSkipped (controllo manuale) ripropone anche le versioni saltate.
     * Lancia un errore solo se il controllo manuale fallisce.
     */
    async check(
        options: { ignoreSkipped?: boolean; throwOnError?: boolean } = {},
    ) {
        if (!this.isAvailable()) return null
        let info: BuildUpdateInfo | null = null
        try {
            info = await checkLatest()
        } catch (error) {
            console.warn("Build update check failed:", error)
            if (options.throwOnError)
                throw new Error(testi.buildUpdate.nonRiescoAControllareGli)
            return null
        }
        if (!info) return null
        if (
            !options.ignoreSkipped &&
            !info.mandatory &&
            (await this.isVersionSkipped(info.latestVersion))
        )
            return null
        return info
    },

    /**
     * Automatic check at startup: at most once every LAUNCH_CHECK_EVERY_MS,
     * because every check is a request to the worker (free plan, daily
     * limit shared by all users). The manual check in Settings is not
     * limited.
     */
    async checkOnLaunch(): Promise<BuildUpdateInfo | null> {
        try {
            const last = Number(
                (await AsyncStorage.getItem(LAUNCH_CHECK_KEY)) || 0,
            )
            if (Date.now() - last < LAUNCH_CHECK_EVERY_MS) return null
        } catch {}
        try {
            const info = await this.check({ throwOnError: true })
            // Con un aggiornamento da proporre si ricontrolla alla prossima
            // apertura: se ora viene ignorato non deve sparire per 12 ore.
            if (!info)
                await AsyncStorage.setItem(LAUNCH_CHECK_KEY, String(Date.now()))
            return info
        } catch {
            return null // Senza rete: si riprova alla prossima apertura.
        }
    },

    /** "Più tardi": non lo ripropone per 12 ore. */
    async later(): Promise<void> {
        await AsyncStorage.setItem(LAUNCH_CHECK_KEY, String(Date.now())).catch(
            () => {},
        )
    },

    /**
     * Scarica l APK (con avanzamento 0..1) e apre l installer di Android.
     * Al primo uso Android chiede di consentire l installazione da
     * questa app ("origini sconosciute").
     */
    async install(
        info: BuildUpdateInfo,
        onProgress?: (fraction: number) => void,
    ): Promise<void> {
        if (!CAN_INSTALL_IN_APP) {
            await Linking.openURL(info.apkUrl)
            return
        }
        const FileSystem = await import("expo-file-system/legacy")
        const IntentLauncher = await import("expo-intent-launcher")

        const base =
            FileSystem.cacheDirectory +
            "axios-righi-" +
            info.channel +
            "-" +
            info.latestVersion.replace(/[^0-9A-Za-z._-]/g, "_")
        const target = base + ".apk"
        const partial = base + ".part"

        // Solo un download completato viene rinominato in .apk: un file
        // interrotto non blocca piu l installazione.
        const existing = await FileSystem.getInfoAsync(target)
        if (!existing.exists || !existing.size) {
            await FileSystem.deleteAsync(partial, { idempotent: true })
            const download = FileSystem.createDownloadResumable(
                info.apkUrl,
                partial,
                LOG_REPORT_KEY
                    ? { headers: { "X-Log-Key": LOG_REPORT_KEY } }
                    : {},
                (p) => {
                    if (onProgress && p.totalBytesExpectedToWrite > 0)
                        onProgress(
                            p.totalBytesWritten / p.totalBytesExpectedToWrite,
                        )
                },
            )
            const result = await download.downloadAsync()
            if (!result || result.status < 200 || result.status >= 300) {
                await FileSystem.deleteAsync(partial, { idempotent: true })
                console.warn("download APK: HTTP " + result?.status)
                throw new Error(testi.buildUpdate.ilDownloadSiEInterrotto)
            }
            await FileSystem.moveAsync({ from: partial, to: target })
        }
        onProgress?.(1)

        const contentUri = await FileSystem.getContentUriAsync(target)
        await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
            data: contentUri,
            flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
            type: "application/vnd.android.package-archive",
        })
    },
}
