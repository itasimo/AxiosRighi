// Orchestrazione push lato JS: indipendente dal modulo nativo attivo
// (FCM o MCS). Dopo il login: token -> topic scuola -> PUSH_REGID_INSERT.
// Il push e' solo un trigger: i contenuti si riscaricano con le normali
// richieste, quindi qui si verifica solo che sia per l'utente collegato.
import AsyncStorage from "@react-native-async-storage/async-storage"
import * as Application from "expo-application"
import { Platform } from "react-native"
import { ApiService } from "../services/apiService"
import { Logger, onBeforeDevDump, VERBOSE } from "../services/diagnostics"
import {
    PUSH_CONFIG,
    PUSH_FS_APPLICATION_ID,
    PUSH_FS_PLATFORM,
    PUSH_OLD_TOPIC_SUFFIX,
    PUSH_TOPIC_SUFFIX,
} from "./config"
import { isPushNativeAvailable, NativePushModule } from "./nativePush"
import { PushPreferencesStore } from "./preferences"
import {
    decide,
    pushRules,
    type PushDecision,
    type PushPreferences,
} from "./rules"
import type { NormalizedNotification, NotificationOpenedEvent } from "./types"

const STORE_KEY = "axios_push_registration"

/** Log interno + logcat (tag ReactNativeJS). Mai token o sessione. */
function plog(msg: string, data?: any) {
    Logger.log("app", msg, data)
    console.info("[push] " + msg + (data ? " " + JSON.stringify(data) : ""))
}

type Registration = { token: string; fiId?: string; deviceId: string }

type Handler = (n: NormalizedNotification) => void
type OpenedHandler = (n: NotificationOpenedEvent) => void

let listenersAttached = false
let starting: Promise<void> | null = null
let active = false
const handlers = new Set<Handler>()
const openedHandlers = new Set<OpenedHandler>()

function deviceId(): string {
    try {
        return String(Application.getAndroidId() || "")
    } catch {
        return ""
    }
}

async function loadRegistration(): Promise<Registration | null> {
    try {
        const raw = await AsyncStorage.getItem(STORE_KEY)
        return raw ? (JSON.parse(raw) as Registration) : null
    } catch {
        return null
    }
}

const saveRegistration = (r: Registration) =>
    AsyncStorage.setItem(STORE_KEY, JSON.stringify(r)).catch(() => {})

const USER_ID_KEY = "axios_push_user_id"
let cachedUserId: string | undefined

/**
 * userId delle notifiche Axios = campo id del login (uguale a userId di
 * GET_STUDENTI, studente.id nella libreria), non idAlunno. Salvato in locale.
 */
async function axiosUserId(): Promise<string | undefined> {
    const fromLogin = (ApiService.getStudentInfo() as any)?.idUtente
    if (fromLogin != null && fromLogin !== "") {
        cachedUserId = String(fromLogin)
        await AsyncStorage.setItem(USER_ID_KEY, cachedUserId).catch(() => {})
        return cachedUserId
    }
    if (cachedUserId) return cachedUserId
    const fromProfile = (ApiService.peek("studente") as any)?.id
    let id =
        fromProfile != null && fromProfile !== "" ? String(fromProfile) : ""
    if (!id)
        id = (await AsyncStorage.getItem(USER_ID_KEY).catch(() => null)) ?? ""
    if (!id) {
        try {
            const st: any = await ApiService.getInstance().get("studente")
            if (st?.id != null && st.id !== "") id = String(st.id)
        } catch (e: any) {
            plog("push: userId non disponibile", {
                error: String(e?.message ?? e),
            })
        }
    }
    if (!id) return undefined
    cachedUserId = id
    await AsyncStorage.setItem(USER_ID_KEY, id).catch(() => {})
    return id
}

/** Passa al nativo scuola e utente collegati (filtro delle notifiche). */
async function syncRecipient(): Promise<void> {
    const cf = ApiService.getCodiceFiscale?.() ?? undefined
    const uid = await axiosUserId()
    if (VERBOSE)
        plog("push: destinatario", {
            customerId: cf ?? null,
            userId: uid ?? null,
        })
    await NativePushModule.setRecipient(cf, uid).catch(() => {})
}

// Build development: prima di ogni invio del log, il registro nativo.
onBeforeDevDump(() => drainNativeLog())

/** Copia nei log dell'app le notifiche ricevute dal nativo. */
async function drainNativeLog(): Promise<void> {
    const entries = await NativePushModule.drainLog()
    for (const e of entries) {
        plog(
            "push: " +
                String(
                    e?.outcome
                        ? "notifica " + e.outcome
                        : (e?.kind ?? "evento"),
                ),
            e,
        )
    }
}

/** Il push riguarda l'utente collegato? Campi assenti = si'. */
function isForCurrentUser(n: NormalizedNotification): boolean {
    const cf = ApiService.getCodiceFiscale?.()
    if (n.customerId && cf && n.customerId !== cf) return false
    const uid = cachedUserId
    if (n.userId && uid && String(n.userId) !== uid) return false
    return true
}

async function registerOnAxios(token: string): Promise<string | undefined> {
    const id = deviceId()
    const res: any = await ApiService.executeCommand(
        "SD",
        "APP_PROCESS_DIRECT",
        "PUSH_REGID_INSERT",
        {
            fsPlatform: PUSH_FS_PLATFORM,
            fsRegId: token,
            fsApplicationId: PUSH_FS_APPLICATION_ID,
            fsDeviceId: id,
        },
    )
    const fiId = res?.response?.result?.fiId
    return fiId === undefined || fiId === null ? undefined : String(fiId)
}

function attachListeners() {
    if (listenersAttached) return
    listenersAttached = true
    NativePushModule.onTokenRefresh((token) => {
        if (!token || !ApiService.isLoggedIn()) return
        plog("push: token aggiornato", VERBOSE ? { token } : undefined)
        registerOnAxios(token)
            .then((fiId) =>
                saveRegistration({ token, fiId, deviceId: deviceId() }),
            )
            .catch((e) =>
                plog("push: registrazione token fallita", {
                    error: String(e?.message ?? e),
                }),
            )
    })
    NativePushModule.onNotification((n) => {
        if (!isForCurrentUser(n)) return
        plog(
            "push: ricevuto (" + n.source + ")",
            VERBOSE ? n : { id: n.id, topic: n.topic },
        )
        handlers.forEach((h) => h(n))
    })
    NativePushModule.onNotificationOpened((n) => {
        if (VERBOSE) plog("push: notifica toccata", n)
        if (!isForCurrentUser(n)) return
        openedHandlers.forEach((h) => h(n))
    })
}

export const PushService = {
    /** Notifiche disponibili in questa build (solo Android con modulo nativo). */
    isAvailable(): boolean {
        return Platform.OS === "android" && isPushNativeAvailable()
    },

    /** "fcm" o "mcs", a seconda della build. */
    source() {
        return this.isAvailable() ? NativePushModule.source() : null
    },

    /** L'APK installato sa applicare le scelte sulle notifiche? */
    canChoose(): boolean {
        return this.isAvailable() && NativePushModule.canSetRules()
    },

    /** Passa al nativo scelte e testi: a ogni avvio, perche' cambiano via OTA. */
    async syncRules(): Promise<void> {
        const prefs = await PushPreferencesStore.load()
        await NativePushModule.setRules(pushRules(prefs))
    },

    async setPreferences(prefs: PushPreferences): Promise<void> {
        await PushPreferencesStore.save(prefs)
        await this.syncRules()
        plog("push: preferenze", prefs)
    },

    /** Tipo, testo e se mostrarla: come il nativo, per l'app aperta. */
    describe(n: NormalizedNotification): PushDecision {
        return decide(pushRules(PushPreferencesStore.peek()), n)
    },

    /** Un push e' arrivato (a app aperta): di solito si riscarica il contenuto. */
    onNotification(cb: Handler): () => void {
        handlers.add(cb)
        return () => handlers.delete(cb)
    },

    onNotificationOpened(cb: OpenedHandler): () => void {
        openedHandlers.add(cb)
        return () => openedHandlers.delete(cb)
    },

    /** Da richiamare quando i dati dello studente sono pronti / all'apertura. */
    async refresh(): Promise<void> {
        if (!this.isAvailable() || !ApiService.isLoggedIn()) return
        await syncRecipient()
        await drainNativeLog()
    },

    /** Da chiamare dopo un login riuscito. Non lancia mai. */
    start(): Promise<void> {
        if (!this.isAvailable() || !ApiService.isLoggedIn()) {
            return Promise.resolve()
        }
        if (starting) return starting
        starting = (async () => {
            try {
                attachListeners()
                await NativePushModule.init(PUSH_CONFIG)
                await syncRecipient()
                await drainNativeLog()
                const token = await NativePushModule.getToken()
                if (VERBOSE) plog("push: token", { token })
                const api = ApiService.getInstance()
                const cf = api?.codiceFiscale
                if (cf) {
                    // Topic scuola; HMS non usato, quindi sempre.
                    await NativePushModule.subscribeTopic(
                        cf + PUSH_TOPIC_SUFFIX,
                    ).catch((e: any) =>
                        plog("push: topic fallito", {
                            error: String(e?.message ?? e),
                        }),
                    )
                    await NativePushModule.unsubscribeTopic(
                        cf + PUSH_OLD_TOPIC_SUFFIX,
                    ).catch(() => {})
                }
                // La sessione cambia a ogni login: si registra ogni volta
                // (Axios deduplica per fsDeviceId).
                const fiId = await registerOnAxios(token)
                await saveRegistration({ token, fiId, deviceId: deviceId() })
                active = true
                plog("push: PUSH_REGID_INSERT ok", { fiId: fiId ?? null })
                plog("push: attivo (" + NativePushModule.source() + ")")
            } catch (e: any) {
                plog("push: avvio fallito", {
                    error: String(e?.message ?? e),
                })
            } finally {
                starting = null
            }
        })()
        return starting
    },

    /** Avvio mancato (app aperta senza rete): riprova dopo un nuovo login. */
    ensureStarted(): Promise<void> {
        return active ? Promise.resolve() : this.start()
    },

    /** Da chiamare PRIMA di ApiService.logout() (serve la sessione). */
    async stop(): Promise<void> {
        if (!this.isAvailable()) return
        active = false
        const reg = await loadRegistration()
        try {
            if (reg?.token && ApiService.isLoggedIn()) {
                await ApiService.executeCommand(
                    "SD",
                    "APP_PROCESS_DIRECT",
                    "PUSH_REGID_DELETE",
                    {
                        fsPlatform: PUSH_FS_PLATFORM,
                        fsRegId: reg.token,
                        fsApplicationId: PUSH_FS_APPLICATION_ID,
                        fsDeviceId: reg.deviceId || deviceId(),
                    },
                )
            }
        } catch (e: any) {
            plog("push: de-registrazione fallita", {
                error: String(e?.message ?? e),
            })
        }
        cachedUserId = undefined
        await AsyncStorage.removeItem(USER_ID_KEY).catch(() => {})
        try {
            await NativePushModule.deleteToken()
            await NativePushModule.stop()
        } catch {}
        await AsyncStorage.removeItem(STORE_KEY).catch(() => {})
    },
}
