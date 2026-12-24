// Aggiornamenti OTA (solo APK). Si scaricano subito ma si applicano quando
// nessuno sta usando l'app: riavviarla mentre si scrive farebbe perdere i
// testi e, durante il reset, perfino la nuova password.
import { AppState } from "react-native"
import * as Updates from "expo-updates"
import { isAppBusy } from "./appBusy"
import { Logger } from "./diagnostics"
import { isAndroidNative, isExpoGo } from "../utils/platformEnv"

/** Dopo tanto tempo in background nessuno si accorge di un riavvio. */
export const AWAY_MS = 5 * 60 * 1000

export const otaAvailable = () =>
    isAndroidNative && !isExpoGo && !__DEV__ && Updates.isEnabled

let running = false
let ready = false
let lastCheck = 0

/** true se c'e' un aggiornamento scaricato, da applicare. */
async function download(reason: string): Promise<boolean> {
    // Uno per volta, al massimo uno al minuto.
    if (ready) return true
    if (running || Date.now() - lastCheck < 60_000) return false
    running = true
    lastCheck = Date.now()
    try {
        const update = await Updates.checkForUpdateAsync()
        Logger.log("app", "ota: controllo (" + reason + ")", {
            available: update.isAvailable,
            current: Updates.updateId,
        })
        if (!update.isAvailable) return false
        await Updates.fetchUpdateAsync()
        ready = true
        Logger.log("app", "ota: scaricato")
        return true
    } catch (e: any) {
        Logger.log("app", "ota: errore", String(e?.message ?? e))
        return false
    } finally {
        running = false
    }
}

async function apply(reason: string) {
    if (isAppBusy()) return
    Logger.log("app", "ota: riavvio (" + reason + ")")
    await Updates.reloadAsync().catch(() => {})
}

/**
 * Da chiamare una volta. `untouched`: l'app e' ferma alla schermata di
 * accesso ancora vuota, quindi si puo' riavviare subito (e' il caso di chi ha
 * appena installato un APK piu' vecchio dell'ultimo OTA). Negli altri casi
 * l'aggiornamento parte al prossimo avvio o tornando dopo un po'.
 */
export function startOta(untouched: () => boolean): () => void {
    if (!otaAvailable()) return () => {}
    download("avvio").then((ok) => {
        if (ok && untouched()) apply("schermata di accesso")
    })
    let leftAt = 0
    const sub = AppState.addEventListener("change", (state) => {
        if (state === "background") leftAt = Date.now()
        if (state !== "active") return
        if (ready && leftAt && Date.now() - leftAt > AWAY_MS)
            apply("ritorno in app")
        else download("ritorno in app")
    })
    return () => sub.remove()
}

/** Controllo chiesto dall'utente: se c'e' un aggiornamento riavvia subito. */
export async function updateNow(): Promise<boolean> {
    if (!otaAvailable()) return false
    if (!ready) {
        const update = await Updates.checkForUpdateAsync()
        if (!update.isAvailable) return false
        await Updates.fetchUpdateAsync()
    }
    await Updates.reloadAsync()
    return true
}
