// Ponte verso il modulo nativo push (AxiosPush module + eventi).
//
// Il modulo nativo e' uno solo: espone il trasporto scelto a build time
// (FCM o MCS) e dichiara la propria sorgente. Se l'APK non contiene il
// modulo, l'app funziona normalmente senza push.
import { NativeEventEmitter, NativeModules, Platform } from "react-native"
import type {
    NormalizedNotification,
    NotificationOpenedEvent,
    PushModule,
    PushModuleConfig,
    PushSource,
} from "./types"
import { normalizeNotification } from "./normalize"
const nativePush = NativeModules.AxiosPush
export const isPushNativeAvailable = (): boolean =>
    Platform.OS === "android" &&
    !!nativePush &&
    typeof nativePush.init === "function"
function emitter(): any {
    return new NativeEventEmitter(nativePush)
}
/**
Modulo push costruito sopra il modulo nativo. I metodi sono gli stessi

dell'interfaccia PushModule; la sorgente la dichiara il nativo.
*/
export const NativePushModule: PushModule & {
    source(): PushSource
    setRecipient(customerId?: string, userId?: string): Promise<void>
    canSetRules(): boolean
    setRules(rules: unknown): Promise<void>
    drainLog(): Promise<any[]>
} = {
    source(): PushSource {
        return nativePush?.source === "mcs" ? "mcs" : "fcm"
    },
    async init(config: PushModuleConfig): Promise<void> {
        if (!isPushNativeAvailable()) return
        await nativePush.init(JSON.stringify(config))
    },
    async getToken(): Promise<string> {
        if (!isPushNativeAvailable()) throw new Error("Push nativo assente")
        return String(await nativePush.getToken())
    },
    async deleteToken(): Promise<void> {
        if (!isPushNativeAvailable()) return
        await nativePush.deleteToken()
    },
    async subscribeTopic(topic: string): Promise<void> {
        if (!isPushNativeAvailable()) return
        await nativePush.subscribeTopic(topic)
    },
    async unsubscribeTopic(topic: string): Promise<void> {
        if (!isPushNativeAvailable()) return
        await nativePush.unsubscribeTopic(topic)
    },
    onTokenRefresh(cb: (token: string) => void): void {
        if (!isPushNativeAvailable()) return
        emitter().addListener("AxiosPushTokenRefresh", (e: any) =>
            cb(String(e?.token ?? e ?? "")),
        )
    },
    onNotification(cb: (n: NormalizedNotification) => void): void {
        if (!isPushNativeAvailable()) return
        emitter().addListener("AxiosPushNotification", (e: any) => {
            cb(normalizeNotification(e, this.source()))
        })
    },
    onNotificationOpened(cb: (n: NotificationOpenedEvent) => void): void {
        if (!isPushNativeAvailable()) return
        emitter().addListener("AxiosPushNotificationOpened", (e: any) => {
            const n = normalizeNotification(e, this.source())
            const openedAt = Number(e?.openedAt)
            cb({
                ...n,
                openedAt: Number.isFinite(openedAt) ? openedAt : Date.now(),
            })
        })
    },
    async stop(): Promise<void> {
        if (!isPushNativeAvailable()) return
        await nativePush.stop()
    },
    /** Studente collegato: il nativo scarta le notifiche per altri. */
    async setRecipient(customerId?: string, userId?: string): Promise<void> {
        // Assente negli APK fino alla 1.0.12 (lo stesso JS arriva via OTA).
        if (!isPushNativeAvailable() || !nativePush.setRecipient) return
        await nativePush.setRecipient(customerId ?? null, userId ?? null)
    },
    /** Regole delle notifiche: assenti negli APK fino alla 1.0.13. */
    canSetRules: () => isPushNativeAvailable() && !!nativePush.setRules,
    async setRules(rules: unknown): Promise<void> {
        if (!this.canSetRules()) return
        await nativePush.setRules(JSON.stringify(rules))
    },
    /** Ultime notifiche ricevute dal nativo (anche ad app chiusa). */
    async drainLog(): Promise<any[]> {
        if (!isPushNativeAvailable() || !nativePush.drainLog) return []
        try {
            const arr = JSON.parse(String(await nativePush.drainLog()))
            return Array.isArray(arr) ? arr : []
        } catch {
            return []
        }
    },
}
