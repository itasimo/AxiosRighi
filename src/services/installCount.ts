// Conteggio anonimo delle installazioni: il server aumenta solo dei totali
// (tipo di app, versione), senza identificativi, date o dati del telefono.
// Parte una volta sola per installazione, piu' una quando cambia la versione.
import AsyncStorage from "@react-native-async-storage/async-storage"
import Constants from "expo-constants"
import { Platform } from "react-native"
import { CURRENT_BUILD_VERSION } from "./buildUpdate"
import { VERBOSE } from "./diagnostics"
import { WebInstall } from "./webApp"
import { isExpoGo } from "../utils/platformEnv"

const KEY = "axios_conteggio_versione"
/** Primo accesso non ancora inviato: alla riapertura sembrerebbe "esistente". */
const ORIGINE_KEY = "axios_conteggio_origine"
const extra = ((Constants.expoConfig || {}).extra || {}) as any
const URL_BASE = String(extra.logReportUrl || "").replace(/\/+$/, "")

function appType(): string {
    if (Platform.OS === "android") return VERBOSE ? "android-dev" : "android"
    const nav: any = typeof navigator === "undefined" ? {} : navigator
    // Gli iPad si presentano come Mac, ma con lo schermo touch.
    const ios =
        /iPhone|iPad|iPod/.test(nav.userAgent || "") ||
        (/Macintosh/.test(nav.userAgent || "") && nav.maxTouchPoints > 1)
    return ios ? "pwa-ios" : "pwa-altro"
}

const isLocal = () =>
    __DEV__ ||
    isExpoGo ||
    (Platform.OS === "web" &&
        /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname))

let running = false

/**
 * Da chiamare dopo un accesso riuscito. `origine`: "nuovo" dalla schermata di
 * login, "reset" se si e' usato il reset, "esistente" per chi era gia' dentro.
 * Se l'invio fallisce si riprova alla prossima apertura.
 */
export async function countInstall(origine: "nuovo" | "reset" | "esistente") {
    // Su iPhone l'app sulla Home non condivide i dati con Safari: contando
    // anche la scheda del browser la stessa persona varrebbe due.
    if (WebInstall.isIOS() && !WebInstall.isStandalone()) return
    if (running || !URL_BASE || isLocal()) return
    running = true
    try {
        // Il sito e' sempre all'ultima versione: conta solo il tipo.
        const versione =
            Platform.OS === "web"
                ? "web"
                : CURRENT_BUILD_VERSION.replace(/-.*$/, "")
        const da = await AsyncStorage.getItem(KEY)
        if (da === versione) return
        const prima = (await AsyncStorage.getItem(ORIGINE_KEY)) ?? origine
        if (!da) await AsyncStorage.setItem(ORIGINE_KEY, prima)
        const res = await fetch(URL_BASE + "/conteggio", {
            method: "POST",
            headers: {
                "content-type": "application/json",
                "x-log-key": String(extra.logReportKey || ""),
            },
            body: JSON.stringify(
                da
                    ? { app: appType(), versione, da }
                    : { app: appType(), versione, origine: prima },
            ),
        })
        if (!res.ok) return
        await AsyncStorage.setItem(KEY, versione)
        await AsyncStorage.removeItem(ORIGINE_KEY)
    } catch {
        // Senza rete: alla prossima apertura.
    } finally {
        running = false
    }
}
