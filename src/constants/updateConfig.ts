import Constants from "expo-constants"

// Where the app learns that a newer APK exists (needed when native code
// changes and an OTA update is not enough). Both are written by
// `npm run apk:publish`:
//
// 1. src/constants/latestApk.json - bundled in the JS, so it reaches the
//    installed apps with the next OTA update (`npm run ota`). No hosting.
// 2. app.json -> expo.extra.updateManifestUrl (optional) - public URL of
//    public/app-update.json (e.g. on the web deploy). If set, it is
//    fetched live and wins over the bundled file, no OTA needed.
//
// Format: { "version": "1.0.7", "versionCode": 8, "apkUrl": "https://...",
//           "releaseNotes": "...", "mandatory": false }
export interface LatestApkInfo {
    version: string
    versionCode: number
    apkUrl: string
    releaseNotes?: string
    mandatory?: boolean
}

const extra = ((Constants.expoConfig || {}).extra || {}) as any

export const UPDATE_MANIFEST_URL = String(extra.updateManifestUrl || "").trim()

/** Guida all'installazione, con le immagini dei messaggi di Android. */
export const INSTALL_PAGE_URL =
    "https://axios-righi.ita-simo013.workers.dev/installa"

export const BUNDLED_LATEST_APK: LatestApkInfo = require("./latestApk.json")
