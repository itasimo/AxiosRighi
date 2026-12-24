// Import the compiled API wrapper directly as specified in the directive
const { AxiosAPI, AxiosClient } = require("../../api/index.js")
import { riempi, testi } from "../testi"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { Platform } from "react-native"
import { AgendaEdits } from "./agendaEdits"
import { StorageService } from "./storage"
import { timelineEvent } from "../utils/timeline"
import {
    rememberRead,
    rememberReply,
    withRecentReplies,
} from "../utils/recentReplies"
import { DataCache, type Freshness } from "./cache"
import { ErrorReporter, Logger, instrumentAxiosClient } from "./diagnostics"
import { holdApp } from "./appBusy"
import { Feedback } from "./feedback"
import { LoginGuard } from "./loginGuard"
import { isAxiosError, isCredentialError } from "../utils/errors"
import { isMaintenance } from "../utils/maintenance"
import { axiosEncode } from "../push/axiosEncode"
import { SchoolYear } from "./schoolYear"
import { DEFAULT_CODICE_FISCALE } from "./secureAuth"
import {
    pagelleFromMobile,
    pagelleFromWeb,
    type Pagella,
} from "../utils/pagella"
import { fileNameFrom, signedFileAttributes } from "../utils/documentLinks"
import { schoolRules, type SchoolRules } from "../utils/schoolRules"

const PORTAL_URL =
    "https://registrofamiglie.axioscloud.it/Pages/SD/SD_Dashboard.aspx"

// Log every Axios request/response (decoded) for error reports.
instrumentAxiosClient(AxiosClient)

let apiInstance: any = null
let webSessionInitialized = false
// Anno impostato sulla sessione web attuale (null = mai impostato).
let webEnvYear: string | null = null
let cachedIdAlunno: string | null = null

// Credentials kept in memory so an expired session (or an app started
// offline) can log in again on its own.
let credentials: {
    codiceFiscale: string
    username: string
    password: string
} | null = null
let loginInFlight: Promise<any> | null = null

// Studente scelto negli account con piu' figli (null = il primo). Il portale
// web mostra sempre il primo: vedi ensureWebSession.
const ALUNNO_KEY = "axios_alunno_scelto"
let alunnoScelto: string | null = null
let alunnoCaricato = false

type SessionEvent = "ripristinata" | "rifiutata" | "password-scaduta"
const sessionListeners = new Set<(event: SessionEvent) => void>()
const notifySession = (event: SessionEvent) =>
    sessionListeners.forEach((l) => l(event))

const TIMEOUT_MS = 20000

function withTimeout<T>(promise: Promise<T>, ms = TIMEOUT_MS): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(
            () =>
                reject(
                    new Error(testi.apiService.timeoutIlRegistroNonRisponde),
                ),
            ms,
        )
        promise.then(
            (v) => {
                clearTimeout(timer)
                resolve(v)
            },
            (e) => {
                clearTimeout(timer)
                reject(e)
            },
        )
    })
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Accesso automatico con le credenziali in memoria. */
async function relogin() {
    if (!credentials) throw new Error(testi.apiService.sessioneNonDisponibile)
    if (!loginInFlight) {
        const { codiceFiscale, username, password } = credentials
        loginInFlight = (async () => {
            const allowed = await LoginGuard.automatic()
            if (allowed === "dopo")
                throw new Error(testi.comuni.ilRegistroNonRispondeRiprova)
            try {
                if (allowed === "no")
                    throw new Error(testi.apiService.axiosHaRispostoConUn)
                const result = await ApiService.login(
                    codiceFiscale,
                    username,
                    password,
                )
                lastReloginAt = Date.now()
                notifySession("ripristinata")
                if (result?.deveCambiarePassword)
                    notifySession("password-scaduta")
            } catch (e) {
                // Credenziali rifiutate (es. password cambiata altrove): non
                // si riprova, serve un nuovo accesso. Un altro errore di Axios
                // (manutenzione) lascia l'utente dentro con i dati salvati.
                if (isCredentialError(e)) {
                    credentials = null
                    notifySession("rifiutata")
                }
                throw e
            }
        })().finally(() => (loginInFlight = null))
    }
    await loginInFlight
}

let lastReloginAt = 0
const SESSION_ERROR = /sessione (non valida|scaduta)|utente non trovato/i

/**
 * Vale la pena rifare l'accesso? Sempre se la sessione e' scaduta; per gli
 * altri errori di Axios (es. sezione disattivata dalla scuola) non piu' di una
 * volta ogni dieci minuti.
 */
const shouldRelogin = (e: unknown) =>
    !!credentials &&
    isAxiosError(e) &&
    (SESSION_ERROR.test(String((e as any)?.message)) ||
        Date.now() - lastReloginAt > 10 * 60 * 1000)

/**
 * Runs a request with a timeout. Logs in first if needed; on failure it
 * retries once (after logging in again when Axios rejected the session).
 */
async function call<T>(fn: (api: any) => Promise<T>): Promise<T> {
    const api = ApiService.getInstance()
    if (!api.isLoggedIn) await relogin()
    try {
        return await withTimeout(fn(api))
    } catch (e) {
        if (shouldRelogin(e)) await relogin()
        else if (isAxiosError(e) || isMaintenance(e)) throw e
        else await delay(600)
        return await withTimeout(fn(ApiService.getInstance()))
    }
}

const NOT_SENT =
    /^(Il testo contiene|Opzione non valida|Le opzioni sono cambiate|Leggere le opzioni|Assenza |Comunicazione non valida|Questa comunicazione|Risposta gi|Data del permesso)/

export interface RichiestaPermesso {
    /** Una delle getOpzioni("permessi") */
    tipo: string
    data: string
    orario?: string
    ora?: string
    motivo?: string
}

/** Elenchi di opzioni della libreria (vedi api.getOpzioni). */
export type Opzioni = "motivi" | "permessi" | "studenti" | "anni" | "pagelle"

/**
 * Indice di un'opzione nell'elenco appena letto dalla libreria: le schermate
 * usano i testi, che possono arrivare dalla copia offline.
 */
export async function indiceOpzione(
    api: any,
    nome: Opzioni,
    testo: string,
): Promise<number> {
    const opzioni: string[] = await api.getOpzioni(nome)
    return opzioni.indexOf(testo)
}

/** Studente dell'account in base all'id (null = il primo). */
async function impostaAlunno(api: any, idAlunno: string | null) {
    if (idAlunno === null) return api.selezionaAlunno(null)
    // Stesso ordine di getOpzioni("studenti").
    const studenti: any[] = await api.get("studenti")
    await api.getOpzioni("studenti")
    await api.selezionaAlunno(
        studenti.findIndex((st) => String(st.idAlunno) === idAlunno),
    )
}

/**
 * Come call(), per i comandi che scrivono sul registro: ripete l'invio solo
 * se Axios ha rifiutato la sessione (quindi non ha eseguito nulla). Dopo un
 * timeout o un errore di rete il comando potrebbe essere gia' arrivato, e
 * ripeterlo lo invierebbe due volte.
 * changed: dati da rileggere dopo, anche se la risposta non e' arrivata.
 */
async function callOnce<T>(
    fn: (api: any) => Promise<T>,
    changed: string[] = [],
): Promise<T> {
    // Niente riavvii per aggiornamento finche' non c'e' la risposta.
    const release = holdApp()
    try {
        return await sendOnce(fn)
    } finally {
        release()
        DataCache.expire(changed)
    }
}

async function sendOnce<T>(fn: (api: any) => Promise<T>): Promise<T> {
    if (!ApiService.getInstance().isLoggedIn) await relogin()
    try {
        return await withTimeout(fn(ApiService.getInstance()))
    } catch (e) {
        const text = String((e as any)?.message ?? e)
        // Richiesta fermata dalla libreria: non e' partito nulla.
        if (NOT_SENT.test(text) || isMaintenance(e)) throw e
        if (!isAxiosError(e)) {
            throw new Error(testi.apiService.ilRegistroNonHaConfermato)
        }
        if (!SESSION_ERROR.test(text) || !credentials) throw e
        await relogin()
        return await withTimeout(fn(ApiService.getInstance()))
    }
}

/**
 * Logs the outcome and timing of an app-level operation and, if the error
 * reaches the user, saves an error report and asks to send it.
 */
async function tracked<T>(label: string, run: () => Promise<T>): Promise<T> {
    const t0 = Date.now()
    try {
        const result = await run()
        Logger.log("api", label + " ok " + (Date.now() - t0) + "ms")
        return result
    } catch (e) {
        Logger.log("api", label + " errore " + (Date.now() - t0) + "ms", {
            error: String((e as any)?.message ?? e),
        })
        ErrorReporter.report(e, { context: label, title: label })
        throw e
    }
}

// Quanto si riusa un dato gia' scaricato. Trascinare per aggiornare, una
// notifica o una modifica lo rileggono sempre (vedi DataCache). Sul web il
// portale passa dal worker, con un limite di richieste per tutti gli
// studenti: li' vale anche dopo aver riaperto la pagina.
const IS_WEB = Platform.OS === "web"
const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
/** Cambiano di rado: valgono anche tra un avvio e l'altro. */
const RARE: Record<string, number> = {
    orarioScuola: 6 * HOUR,
    curriculum: 6 * HOUR,
    studente: 6 * HOUR,
    studenti: 6 * HOUR,
    libri: 6 * HOUR,
    permessoGiustifica: 6 * HOUR,
    "opzioni:motivi": 6 * HOUR,
    "opzioni:permessi": 6 * HOUR,
    classe: 24 * HOUR,
}
const PORTAL: Record<string, number> = {
    comunicazioniArchivio: 5 * MINUTE,
    documenti: 5 * MINUTE,
    pagoscuola: 10 * MINUTE,
}

function freshness(key: string): Freshness {
    if (RARE[key]) return { maxAgeMs: RARE[key] }
    if (PORTAL[key]) return { maxAgeMs: PORTAL[key], live: !IS_WEB }
    return { maxAgeMs: 5 * MINUTE, live: true }
}

/** Cached, retried request: see DataCache.withCache. */
function cached<T>(key: string, fn: (api: any) => Promise<T>): Promise<T> {
    const cacheKey = SchoolYear.cacheKey(key)
    return tracked(cacheKey, () =>
        DataCache.withCache(cacheKey, () => call(fn), freshness(key)),
    )
}

// The web-portal login (toWEBSession) costs several requests through the
// worker. On the PWA the session is kept across page reloads and reused
// while it is still alive; if Axios has expired it, webRequest() notices the
// failure and opens a new one. Stored per account, removed on logout.
const WEB_SESSION_KEY = "axios_web_session"
const WEB_SESSION_MAX_IDLE_MS = 10 * MINUTE

function webSessionStore(): Storage | null {
    try {
        return IS_WEB && typeof localStorage !== "undefined"
            ? localStorage
            : null
    } catch {
        return null
    }
}

function webSessionOwner(of = credentials): string {
    if (!of) return ""
    const text = of.codiceFiscale + "|" + of.username
    let h = 0
    for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0
    return (h >>> 0).toString(36)
}

function saveWebSession(api: any) {
    const store = webSessionStore()
    const props = api?.web?.getSessionProps
    const owner = webSessionOwner()
    if (!store || !owner || !props?.sessionID) return
    try {
        store.setItem(
            WEB_SESSION_KEY,
            JSON.stringify({
                owner,
                at: Date.now(),
                sessionID: props.sessionID,
                axToken: props.axToken,
                redirectUrl: props.redirectUrl,
            }),
        )
    } catch {}
}

function touchWebSession() {
    const store = webSessionStore()
    if (!store) return
    try {
        const saved = JSON.parse(store.getItem(WEB_SESSION_KEY) || "null")
        if (!saved) return
        saved.at = Date.now()
        store.setItem(WEB_SESSION_KEY, JSON.stringify(saved))
    } catch {}
}

function forgetWebSession() {
    try {
        webSessionStore()?.removeItem(WEB_SESSION_KEY)
    } catch {}
}

/** Puts a saved, still recent session of this account back into the library. */
function restoreWebSession(api: any): boolean {
    const store = webSessionStore()
    if (!store || !api?.web) return false
    try {
        const saved = JSON.parse(store.getItem(WEB_SESSION_KEY) || "null")
        if (
            !saved ||
            saved.owner !== webSessionOwner() ||
            Date.now() - Number(saved.at || 0) > WEB_SESSION_MAX_IDLE_MS ||
            !saved.sessionID ||
            !saved.axToken ||
            !saved.redirectUrl
        ) {
            return false
        }
        api.web.sessionID = saved.sessionID
        api.web.axToken = saved.axToken
        api.web.redirectUrl = saved.redirectUrl
        webEnvYear = null
        return true
    } catch {
        return false
    }
}

async function ensureWebSession(api: any, forceRefresh = false) {
    if (alunnoScelto) {
        throw new Error(testi.apiService.sezioneDisponibileSoloPerIl)
    }
    const session = api?.web?.getSessionProps
    const healthy = !!(
        session &&
        session.sessionID &&
        session.axToken &&
        session.redirectUrl
    )
    if (!webSessionInitialized && !forceRefresh && restoreWebSession(api)) {
        webSessionInitialized = true
        return
    }
    if (!webSessionInitialized || !healthy || forceRefresh) {
        try {
            await api.web.toWEBSession(api.codiceFiscale, api.usersession)
            webEnvYear = null
            webSessionInitialized = true
            saveWebSession(api)
        } catch (e) {
            console.warn("Error initializing web session:", e)
            webSessionInitialized = false
            forgetWebSession()
            throw e
        }
    }
}

/** Imposta sulla sessione web l'anno scolastico scelto (vedi schoolYear.ts). */
async function syncWebEnvironment(api: any) {
    const target = SchoolYear.webEnvironment()
    if (!target || webEnvYear === target) return
    await api.web.setEnvironment(await indiceOpzione(api, "anni", target))
    webEnvYear = target
    if (!pastYear()) SchoolYear.backToCurrent()
    Logger.log("api", "anno scolastico web: " + target)
}

/** Web-portal request: opens the web session, retries once with a new one. */
async function webRequest<T>(api: any, fn: () => Promise<T>): Promise<T> {
    try {
        await ensureWebSession(api)
        await syncWebEnvironment(api)
        const result = await fn()
        touchWebSession()
        return result
    } catch (e) {
        await ensureWebSession(api, true)
        await syncWebEnvironment(api)
        return await fn()
    }
}

// --- Anni passati: solo richieste web, adattate al formato mobile ---
const pastYear = () => SchoolYear.isPast()

const webGet = (api: any, action: string) =>
    webRequest(api, () => api.web.get(action))

const asList = (data: any): any[] => (Array.isArray(data) ? data : [])

const isAnnotazione = (n: any): boolean =>
    String(n?.tipoNota ?? "")
        .toLowerCase()
        .includes("annotazione")

/** Web: la data e' [giorno, ora]; mobile: solo il giorno. */
const withDay = (list: any[]) =>
    list.map((x) => ({
        ...x,
        perGiorno: Array.isArray(x?.perGiorno) ? x.perGiorno[0] : x?.perGiorno,
    }))

function flattenAssenze(data: any): any[] {
    const groups = Array.isArray(data) ? data : data ? [data] : []
    const flat: any[] = []
    for (const q of groups) {
        if (Array.isArray(q?.assenze)) {
            for (const a of q.assenze) {
                flat.push({ ...a, quadrimestre: q.quadrimestre })
            }
        } else if (q?.data) {
            flat.push(q)
        }
    }
    return flat
}

function flattenArgomenti(data: any): any[] {
    const flat: any[] = []
    for (const day of asList(data)) {
        if (Array.isArray(day)) flat.push(...day)
        else if (day) flat.push(day)
    }
    return flat
}

/** Dei voti spariti si e' certi solo se mancano anche alla seconda lettura. */
async function confirmVotiSpariti(
    before: number,
    fetchVoti: () => Promise<any[]>,
) {
    await new Promise((r) => setTimeout(r, 4000))
    const again = await fetchVoti().catch(() => null)
    if (!again || again.length > 0 || DataCache.getStatus().offline) return
    Feedback.signal({
        reason: "voti-spariti",
        happened: riempi(testi.apiService.finoAPocoFaNell, { before }),
        wrong: testi.apiService.oraIlRegistroNonNe,
        facts: { atteso: before, ricevuto: 0, letture: 2 },
    })
}

/** Classi dello stesso anno, per capire come le scrive la scuola. */
const similarKeys = (keys: string[], key: string) =>
    keys
        .filter((k) => k.trim()[0] === key.trim()[0])
        .slice(0, 20)
        .join(", ")

/**
 * Compiti e verifiche (e altre coppie) usano la stessa richiesta: se una e'
 * gia' in corso si aspetta la sua risposta invece di rifarla.
 */
function shareRequests(client: any) {
    const get = client.get.bind(client)
    const running = new Map<string, Promise<any>>()
    client.get = (...args: any[]) => {
        const key = JSON.stringify(args)
        const same = running.get(key)
        if (same) return same
        const request = get(...args).finally(() => running.delete(key))
        running.set(key, request)
        return request
    }
    // Dopo una modifica non si riusa una lettura partita prima.
    const post = client.post.bind(client)
    client.post = (...args: any[]) => {
        running.clear()
        return post(...args).finally(() => running.clear())
    }
}

export const ApiService = {
    getInstance() {
        if (!apiInstance) {
            apiInstance = new AxiosAPI()
            shareRequests(apiInstance.client)
        }
        return apiInstance
    },

    async login(codiceFiscale: string, codiceUtente: string, password: string) {
        const api = this.getInstance()
        const t0 = Date.now()
        let response: any
        try {
            response = await withTimeout(
                api.login(codiceFiscale, codiceUtente, password),
            )
            Logger.log("api", "login ok " + (Date.now() - t0) + "ms")
        } catch (e) {
            // Not reported: wrong credentials are not a bug.
            Logger.log("api", "login errore " + (Date.now() - t0) + "ms", {
                error: String((e as any)?.message ?? e),
            })
            await LoginGuard.failed(e)
            throw e
        }
        await LoginGuard.succeeded()
        if (response && response.studente && response.studente.QRCode) {
            try {
                const qrData = JSON.parse(response.studente.QRCode)
                api.qrCode = qrData.qr
            } catch {}
        }
        credentials = { codiceFiscale, username: codiceUtente, password }
        webSessionInitialized = false
        // Accesso con un altro utente senza passare dal logout: i dati
        // salvati non sono suoi.
        const owner = webSessionOwner()
        const previous = DataCache.peek("profile")?.owner
        if (previous && previous !== owner) {
            await DataCache.clear()
            await AgendaEdits.clear().catch(() => {})
            await AsyncStorage.removeItem(ALUNNO_KEY).catch(() => {})
            alunnoScelto = null
            cachedIdAlunno = null
            SchoolYear.reset()
        } else if (!alunnoCaricato) {
            alunnoScelto = await AsyncStorage.getItem(ALUNNO_KEY).catch(
                () => null,
            )
        }
        alunnoCaricato = true
        if (api.alunnoId !== alunnoScelto) {
            try {
                await impostaAlunno(api, alunnoScelto)
            } catch (e) {
                // Studente non piu' nell'account: si torna al primo.
                if (!/^Opzione non valida/.test(String((e as any)?.message))) {
                    throw e
                }
                await AsyncStorage.removeItem(ALUNNO_KEY).catch(() => {})
                alunnoScelto = null
                await impostaAlunno(api, null)
            }
        }
        DataCache.set("profile", {
            owner,
            studentInfo: api.studentInfo,
            qr: api.qrCode ?? null,
        })
        return response
    },

    /**
     * Password dimenticata: Axios ne invia una temporanea per email. Mai
     * ripetuta da sola: ogni invio annulla la password precedente.
     */
    async resetPassword(username: string, email: string): Promise<void> {
        await withTimeout(
            this.getInstance().resetPassword(
                DEFAULT_CODICE_FISCALE,
                username,
                email,
            ),
            40000,
        )
    },

    /** Cambia la password dell'utente appena entrato; poi va rifatto il login. */
    async cambiaPassword(attuale: string, nuova: string): Promise<void> {
        await withTimeout(
            this.getInstance().cambiaPassword(attuale, nuova),
            40000,
        )
    },

    /** Accesso in sottofondo: l'esito arriva da onSession. Non lancia mai. */
    async ensureSession(): Promise<boolean> {
        if (!this.isLoggedIn())
            await relogin().catch((e) => console.warn("accesso:", e))
        return this.isLoggedIn()
    },

    /** I dati salvati sono di questo utente (e non di chi c'era prima)? */
    hasSavedData(codiceFiscale: string, username: string): boolean {
        const profile = DataCache.peek("profile")
        const owner = webSessionOwner({ codiceFiscale, username, password: "" })
        return !!profile && (!profile.owner || profile.owner === owner)
    },

    /** Remembers credentials without logging in (app started offline). */
    setCredentials(codiceFiscale: string, username: string, password: string) {
        credentials = { codiceFiscale, username, password }
    },

    /** Forgets session, credentials and every cached value. */
    async logout() {
        apiInstance = null
        credentials = null
        webSessionInitialized = false
        forgetWebSession()
        cachedIdAlunno = null
        alunnoScelto = null
        await AsyncStorage.removeItem(ALUNNO_KEY).catch(() => {})
        webEnvYear = null
        SchoolYear.reset()
        await DataCache.clear()
        // Import dinamico: documents.ts usa ApiService.
        await import("./documents").then((d) => d.clearDocuments())
        // Logs contain data of this account: don't keep them after logout.
        await ErrorReporter.deleteAll().catch(() => {})
        await AgendaEdits.clear().catch(() => {})
        await StorageService.clearAccountData().catch(() => {})
        await Feedback.forgetAccount().catch(() => {})
        await LoginGuard.succeeded()
    },

    /** Sessione ripristinata da sola, o credenziali rifiutate da Axios. */
    onSession(listener: (event: SessionEvent) => void): () => void {
        sessionListeners.add(listener)
        return () => {
            sessionListeners.delete(listener)
        }
    },

    /** Studenti dell'account (quasi sempre uno). */
    async getStudenti(): Promise<any[]> {
        const data = await cached("studenti", (api) => api.get("studenti"))
        return Array.isArray(data) ? data : []
    },

    getStudenteScelto(): string | null {
        return alunnoScelto
    },

    /** Cambia studente: i dati salvati erano dell'altro. null = il primo. */
    async selezionaStudente(idAlunno: string | null): Promise<void> {
        await call((api) => impostaAlunno(api, idAlunno))
        alunnoScelto = idAlunno
        cachedIdAlunno = null
        if (idAlunno) await AsyncStorage.setItem(ALUNNO_KEY, idAlunno)
        else await AsyncStorage.removeItem(ALUNNO_KEY)
        const profile = DataCache.peek("profile")
        await DataCache.clear()
        if (profile) DataCache.set("profile", profile)
    },

    /** Codice fiscale della scuola della sessione attiva. */
    getCodiceFiscale(): string | null {
        return apiInstance?.codiceFiscale ?? null
    },

    /**
     * ExecuteCommand generico (POST cifrato). Usato dalle notifiche push
     * (PUSH_REGID_INSERT / PUSH_REGID_DELETE). Restituisce la risposta
     * decodificata; un errorcode diverso da 0 lancia.
     */
    async executeCommand(
        application: string,
        service: string,
        module: string,
        data: Record<string, unknown>,
    ): Promise<any> {
        return callOnce(async (api) => {
            const request = {
                sCodiceFiscale: api.codiceFiscale,
                sSessionGuid: api.usersession,
                sCommandJSON: {
                    sApplication: application,
                    sService: service,
                    sModule: module,
                    data,
                },
                sVendorToken: api.client.vendorToken,
            }
            const res: any = await api.client.post(axiosEncode(request, 0))
            const code = res?.errorcode
            if (code != null && code !== "" && Number(code) !== 0) {
                throw new Error(
                    riempi(testi.apiService.axiosHaRispostoConUn2, {
                        errormessage: res.errormessage || code,
                    }),
                )
            }
            return res
        })
    },

    getQRCode() {
        const qr = apiInstance?.qrCode ?? DataCache.peek("profile")?.qr ?? null
        return qr ? `{"qr":"${qr}"}` : null
    },

    isLoggedIn(): boolean {
        return !!(apiInstance && apiInstance.isLoggedIn)
    },

    getStudentInfo() {
        return (
            apiInstance?.studentInfo ??
            DataCache.peek("profile")?.studentInfo ??
            null
        )
    },

    /** Dati cosi' come li da' la libreria (widget). */
    async getRaw(name: string): Promise<any> {
        return cached("widget:" + name, (api) => api.get(name))
    },

    /** Come peek, con le letture e le risposte appena inviate. */
    peekComunicazioni(): any[] {
        const list = DataCache.peek("comunicazioni")
        return Array.isArray(list) ? withRecentReplies(list) : []
    },

    /** Last saved value of a cached getter (keys: voti, compiti, ...). */
    peek<T = any>(key: string): T | undefined {
        return DataCache.peek<T>(key)
    },

    async getCompiti() {
        if (pastYear()) {
            return cached("compiti", async (api) =>
                withDay(asList(await webGet(api, "compiti"))),
            )
        }
        return cached("compiti", async (api) => {
            const data = await api.get("compiti")
            return Array.isArray(data) ? data : []
        })
    },

    async getVerifiche() {
        if (pastYear()) {
            return cached("verifiche", async (api) =>
                withDay(asList(await webGet(api, "verifiche"))),
            )
        }
        return cached("verifiche", async (api) => {
            const data = await api.get("verifiche")
            return Array.isArray(data) ? data : []
        })
    },

    async getVoti() {
        if (pastYear()) {
            return cached("voti", async (api) =>
                asList(await webGet(api, "voti")).map((v: any) => ({
                    ...v,
                    professore: v?.professore ?? v?.info?.professore ?? "",
                    vistoDa: v?.info?.vistoDa ?? null,
                    vistoIl: v?.info?.vistoIl ?? null,
                })),
            )
        }
        const before = asList(this.peek("voti")).length
        const fetchVoti = () =>
            cached("voti", async (api) => {
                const data = await api.get("voti")
                return Array.isArray(data) ? data : []
            })
        const now = await fetchVoti()
        // A inizio anno e d'estate il registro riparte da zero; a gennaio e
        // febbraio le scuole nascondono i voti per gli scrutini.
        if (
            now.length === 0 &&
            before >= 5 &&
            [2, 3, 4, 10, 11].includes(new Date().getMonth())
        )
            confirmVotiSpariti(before, () => {
                DataCache.expire(["voti"])
                return fetchVoti()
            })
        return now
    },

    /** Note e annotazioni insieme, con il quadrimestre di ognuna. */
    async getNoteEAnnotazioni(): Promise<any[]> {
        const raw = asList(
            await cached("note", (api) =>
                pastYear() ? webGet(api, "note") : api.get("note"),
            ),
        )
        return raw.flatMap((q: any) =>
            asList(q?.note).map((n: any) => ({
                ...n,
                quadrimestre: q.quadrimestre,
            })),
        )
    },

    async getNote() {
        // Tutto cio' che non e' un'annotazione, anche se il tipo manca.
        return (await this.getNoteEAnnotazioni()).filter(
            (n) => !isAnnotazione(n),
        )
    },

    async getAnnotazioni() {
        return (await this.getNoteEAnnotazioni()).filter(isAnnotazione)
    },

    async getComunicazioniMobile() {
        // Solo anno corrente: per gli anni passati resta l'archivio web.
        if (pastYear()) return []
        const data = await cached("comunicazioni", (api) =>
            api.get("comunicazioni"),
        )
        const list = Array.isArray(data) ? data : []
        const withAlunno = list.find((item: any) => item?.idAlunno)
        if (withAlunno) cachedIdAlunno = String(withAlunno.idAlunno)
        return withRecentReplies(list)
    },

    async markComunicazioneLetta(item: any): Promise<void> {
        rememberRead(item)
        // Archivio web (intId): il portale la segna gia' letta quando la carica.
        if (item?.intId != null && item.intId !== "") return
        const id = item?.id
        const idAlunno = item?.idAlunno ?? cachedIdAlunno
        if (id == null || id === "" || !idAlunno) {
            throw new Error("Missing ids to confirm comunicazione as read")
        }
        await tracked("segna circolare letta", () =>
            call((api) => api.segnaComunicazioneLetta({ id, idAlunno })),
        )
    },

    /**
     * Risposta a una circolare: la libreria controlla che sia valida.
     * scelta: indice in item.risposta.opzioniRisposta.
     */
    async rispondiComunicazione(
        item: any,
        risposta: { scelta?: number; testo?: string },
    ): Promise<void> {
        Logger.log("action", "risposta circolare", { id: item?.id })
        await tracked("rispondi circolare", () =>
            callOnce(
                (api) => api.rispondiComunicazione(item, risposta),
                ["comunicazioni"],
            ),
        )
        rememberReply(item, risposta)
    },

    /** PIN del registro: come nell'app ufficiale si confronta sul telefono. */
    pinCorretto(pin: string): boolean {
        const atteso = apiInstance?.pin?.RE
        return !!atteso && String(atteso) === pin.trim()
    },

    async getComunicazioniWebArchive() {
        return cached("comunicazioniArchivio", (api) =>
            webRequest(api, async () => {
                const data = await api.web.get("comunicazioni")
                return Array.isArray(data) ? data : []
            }),
        )
    },

    async getDocumenti() {
        return cached("documenti", (api) =>
            webRequest(api, async () => {
                const data = await api.web.get("documenti")
                return Array.isArray(data) ? data : []
            }),
        )
    },

    async getPagoscuola() {
        return cached("pagoscuola", (api) =>
            webRequest(api, async () => {
                const data = await api.web.get("pagoscuola")
                return data
            }),
        )
    },

    /** Link per pagare un avviso: chiesto a ScuolaPay solo al momento. */
    async getLinkPagamento(pagamento: string, email: string): Promise<string> {
        return tracked("link pagamento", () =>
            call((api) =>
                webRequest(api, () =>
                    api.web.getPagoscuolaUrl(pagamento, email),
                ),
            ),
        )
    },

    async getLibri() {
        return cached("libri", (api) =>
            webRequest(api, async () => {
                const data = await api.web.get("libri")
                return Array.isArray(data) ? data : []
            }),
        )
    },

    async getTimelineForDates(dates: Date[]): Promise<any[]> {
        if (pastYear()) return []
        const day = (d: Date) =>
            d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate()
        const key = "timeline:" + dates.map(day).join(",")
        const events = await DataCache.withCache(
            key,
            () => call((api) => this.fetchTimeline(api, dates)),
            freshness(key),
        )
        DataCache.prune("timeline:", 14)
        return events
    },

    async fetchTimeline(api: any, dates: Date[]): Promise<any[]> {
        const two = (n: number) => String(n).padStart(2, "0")
        const days = await Promise.all(
            dates.map((d) =>
                api.getTimeline(
                    `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`,
                ),
            ),
        )
        return days.flatMap((day) => asList(day?.eventi).map(timelineEvent))
    },

    async getOrario() {
        // Il formato web dell'orario e' diverso: non disponibile per ora.
        if (pastYear()) return []
        return cached("orario", async (api) => {
            const data = await api.get("orario")
            return Array.isArray(data) ? data : []
        })
    },

    async getAssenze(): Promise<any[]> {
        if (pastYear()) {
            return cached("assenze", async (api) =>
                flattenAssenze(await webGet(api, "assenze")),
            )
        }
        return cached("assenze", async (api) => {
            const data = await api.get("assenze")
            if (!Array.isArray(data)) return []
            return flattenAssenze(data)
        })
    },

    async getPermessi() {
        const data: any = pastYear()
            ? null
            : await cached("permessi", (api) => api.get("permessi"))
        const empty = {
            richiesteDaAutorizzare: [],
            richiesteNonAutorizzate: [],
            permessiDaAutorizzare: [],
            permessiAutorizzati: [],
        }
        if (!data || typeof data !== "object") return empty
        return {
            richiesteDaAutorizzare: Array.isArray(data.richiesteDaAutorizzare)
                ? data.richiesteDaAutorizzare
                : [],
            richiesteNonAutorizzate: Array.isArray(data.richiesteNonAutorizzate)
                ? data.richiesteNonAutorizzate
                : [],
            permessiDaAutorizzare: Array.isArray(data.permessiDaAutorizzare)
                ? data.permessiDaAutorizzare
                : [],
            permessiAutorizzati: Array.isArray(data.permessiAutorizzati)
                ? data.permessiAutorizzati
                : [],
        }
    },

    async getCurriculum() {
        return cached("curriculum", async (api) => {
            try {
                await ensureWebSession(api)
                const data = await api.web.get("curriculum")
                if (Array.isArray(data) && data.length > 0) return data
            } catch (e) {
                console.warn("curriculum web fallback:", e)
            }
            const data = await api.get("curriculum")
            return Array.isArray(data) ? data : []
        })
    },

    async inserisciPermesso(request: RichiestaPermesso) {
        Logger.log("action", "inserisci permesso", request)
        return await tracked("inserisci permesso", async () => {
            const tipo = await call((api) =>
                indiceOpzione(api, "permessi", request.tipo),
            )
            return callOnce(
                (api) => api.inserisciPermesso({ ...request, tipo }),
                ["permessi", "assenze"],
            )
        })
    },

    async modificaPermesso(id: string, request: RichiestaPermesso) {
        Logger.log("action", "modifica permesso", { id, ...request })
        return await tracked("modifica permesso", async () => {
            const tipo = await call((api) =>
                indiceOpzione(api, "permessi", request.tipo),
            )
            return callOnce(
                (api) => api.modificaPermesso(id, { ...request, tipo }),
                ["permessi", "assenze"],
            )
        })
    },

    async eliminaPermesso(id: string) {
        Logger.log("action", "elimina permesso", { id })
        return await tracked("elimina permesso", () =>
            callOnce((api) => api.eliminaPermesso(id), ["permessi", "assenze"]),
        )
    },

    async autorizzaPermesso(id: string) {
        Logger.log("action", "autorizza permesso", { id })
        return await tracked("autorizza permesso", () =>
            callOnce(
                (api) => api.autorizzaPermesso(id),
                ["permessi", "assenze"],
            ),
        )
    },

    // --- Classe frequentante dal curriculum (endpoint MOBILE, piu veloce) ---
    async getCurriculumMobile() {
        const data: any = await tracked("curriculum", () =>
            call((api) => api.get("curriculum")),
        )
        return Array.isArray(data) ? data : []
    },

    // "5" + "BLSA" -> "5B LSA"
    classToTimetableKey(classe: string, sezione: string): string {
        const c = String(classe || "").trim()
        const s = String(sezione || "").trim()
        if (!c || !s) return ""
        if (s.indexOf(" ") >= 0) return (c + s).replace(/\s+/g, " ").trim()
        const letter = s.slice(0, 1)
        const indirizzo = s.slice(1)
        return indirizzo ? c + letter + " " + indirizzo : c + s
    },

    // Ricava la classe corrente (anno piu avanzato) e la salva nello storage.
    async resolveAndStoreStudentClass(): Promise<string | null> {
        try {
            const rows = await DataCache.withCache(
                "classe",
                () => this.getCurriculumMobile(),
                freshness("classe"),
            )
            if (!Array.isArray(rows) || rows.length === 0) return null
            const yearOf = (r: any): number => {
                const a = Array.isArray(r && r.annoScolastico)
                    ? r.annoScolastico
                    : []
                return parseInt(String(a[0] || "").slice(0, 4), 10) || 0
            }
            let current = rows[0]
            for (const r of rows) {
                if (yearOf(r) > yearOf(current)) current = r
            }
            const key = this.classToTimetableKey(
                current && current.classe,
                current && current.sezione,
            )
            if (!key) return null
            await StorageService.setStudentClass(key)
            return key
        } catch (e) {
            console.warn("resolveAndStoreStudentClass:", e)
            return null
        }
    },

    // Orario dalla pagina pubblica della scuola, in base alla classe salvata.
    async getOrarioFromSchool() {
        const key = await StorageService.getStudentClass()
        if (!key) return []
        return DataCache.withCache(
            "orarioScuola",
            () => withTimeout(this.fetchSchoolTimetable(key)),
            freshness("orarioScuola"),
        )
    },

    async fetchSchoolTimetable(key: string) {
        const res = await fetch(
            "https://www.iisfalcone-righi.edu.it/portale/orario/orarioStudenti.json",
            { cache: "no-store" } as any,
        )
        if (!res.ok) throw new Error("Orario HTTP " + res.status)
        const json: any = await res.json()
        const keys = Object.keys(json).filter((k) => k !== "validita")
        const norm = (v: string) =>
            String(v || "")
                .replace(/\s+/g, "")
                .toUpperCase()
        let found = keys.find((k) => norm(k) === norm(key))
        if (!found) {
            // Indirizzo scritto in un altro modo: va bene solo se la classe
            // e' una sola, altrimenti sarebbe l'orario di qualcun altro.
            const num = norm(String(key).trim().split(" ")[0])
            const similar = keys.filter((k) => norm(k).startsWith(num))
            if (similar.length === 1) found = similar[0]
        }
        if (!found) {
            // A inizio anno l'orario della scuola non e' ancora completo.
            const month = new Date().getMonth()
            if (keys.length > 0 && (month >= 10 || month <= 4))
                Feedback.signal({
                    reason: "classe-senza-orario",
                    happened: riempi(testi.apiService.hoCercatoLOrarioDella, {
                        key,
                    }),
                    wrong: testi.apiService.nellOrarioPubblicatoDallaScuola,
                    facts: {
                        atteso: key,
                        ricevuto: testi.apiService.classeNonTrovata,
                        classiPubblicate: keys.length,
                        simili: similarKeys(keys, key),
                    },
                })
            return []
        }
        return ApiService.transformSchoolTimetable(json[found])
    },

    transformSchoolTimetable(dayMap: any) {
        const GIORNI: { [k: string]: string } = {
            LUN: "Lunedi",
            MAR: "Martedi",
            MER: "Mercoledi",
            GIO: "Giovedi",
            VEN: "Venerdi",
            SAB: "Sabato",
        }
        if (!dayMap || typeof dayMap !== "object") return []
        return Object.keys(dayMap).map((g) => ({
            giorno: GIORNI[g] || g,
            orario: Object.keys(dayMap[g])
                .sort((a, b) =>
                    a.localeCompare(b, undefined, { numeric: true }),
                )
                .map((ora) => ({
                    ora,
                    materia: dayMap[g][ora],
                    docente: "",
                    aula: "",
                })),
        }))
    },

    // Profilo studente: dati MOBILE + WEB anagrafico uniti.
    async getStudenteProfile() {
        return DataCache.withCache(
            "studente",
            async () => {
                const profile = await this.fetchStudenteProfile()
                if (!profile)
                    throw new Error(testi.apiService.profiloNonDisponibile)
                return profile
            },
            freshness("studente"),
        ).catch(() => null)
    },

    async fetchStudenteProfile() {
        const api = this.getInstance()
        if (!api.isLoggedIn) await relogin()
        let mobile: any = null
        try {
            mobile = await api.get("studente")
        } catch (e) {
            console.warn("studente mobile:", e)
        }
        let anagrafico: any = null
        try {
            await ensureWebSession(api)
            anagrafico = await api.web.get("anagrafico")
        } catch (e) {
            console.warn("anagrafico web:", e)
            try {
                await ensureWebSession(api, true)
                anagrafico = await api.web.get("anagrafico")
            } catch (e2) {
                console.warn("anagrafico web retry:", e2)
            }
        }
        if (!mobile && !anagrafico) return null
        return { ...(mobile || {}), ...(anagrafico || {}) }
    },

    /** Cosa la scuola permette di fare a questo account. */
    async getRegole(): Promise<SchoolRules> {
        return schoolRules(
            await cached("permessoGiustifica", (api) => api.get("studente")),
        )
    },

    /** Testi tra cui scegliere, solo quelli attivi per la scuola. */
    async getOpzioni(nome: "motivi" | "permessi"): Promise<string[]> {
        return cached("opzioni:" + nome, (api) => api.getOpzioni(nome))
    },

    /** motivo: una delle getOpzioni("motivi"), null se la scuola non lo chiede. */
    async giustificaAssenza(assenza: any, motivo: string | null): Promise<any> {
        Logger.log("action", "giustifica assenza", {
            id: assenza?.id,
            tipo: assenza?.tipo,
            motivo,
        })
        return await tracked("giustifica assenza", async () => {
            // L'elenco va letto comunque: la libreria ricontrolla la scelta.
            const indice = await call(async (api) => {
                const i = await indiceOpzione(api, "motivi", motivo ?? "")
                return motivo === null ? undefined : i
            })
            return callOnce(
                (api) => api.giustificaAssenza(assenza, indice),
                ["assenze"],
            )
        })
    },

    async getArgomenti(): Promise<any[]> {
        if (pastYear()) {
            return cached("argomenti", async (api) =>
                flattenArgomenti(await webGet(api, "argomenti")).map(
                    (a: any) => ({
                        ...a,
                        ore: Array.isArray(a?.ore) ? a.ore : [],
                    }),
                ),
            )
        }
        return cached("argomenti", async (api) =>
            flattenArgomenti(await api.get("argomenti")),
        )
    },

    async getPagelle(): Promise<Pagella[]> {
        if (pastYear()) {
            return cached("pagella", async (api) =>
                pagelleFromWeb(await webGet(api, "pagella")),
            )
        }
        return cached("pagella", async (api) => {
            const session = {
                CodiceFiscale: api.codiceFiscale,
                SessionGuid: api.usersession,
                VendorToken: api.client.vendorToken,
            }
            // Risposta grezza: la libreria non restituisce voti parziali,
            // recupero e obiettivi. La versione precedente resta come riserva.
            try {
                const alunnoId =
                    cachedIdAlunno ?? (await api.get("studente"))?.idAlunno
                return pagelleFromMobile(
                    await api.client.get(
                        "GET_PAGELLA_MASTER_V3",
                        session,
                        "FAM",
                        alunnoId ? { alunnoId } : {},
                    ),
                )
            } catch (e) {
                console.warn("pagella V3:", e)
                return pagelleFromMobile(
                    await api.client.get("GET_PAGELLA_MASTER", session, "FAM"),
                )
            }
        })
    },

    /** Scarica un file del portale usando la sessione web. */
    async downloadFile(
        getUrl: (api: any) => Promise<string>,
    ): Promise<{ bytes: ArrayBuffer; name: string; type: string | null }> {
        return tracked("scarica documento", () =>
            call((api) =>
                webRequest(api, async () => {
                    const url = await getUrl(api)
                    const { sessionID, redirectUrl } = api.web.getSessionProps
                    const res = await fetch(url, {
                        headers: {
                            cookie: "ASP.NET_SessionId=" + sessionID,
                            referer: redirectUrl,
                        },
                    })
                    const type = res.headers.get("content-type")
                    // Gli errori arrivano come pagina HTML con stato 200.
                    if (!res.ok || /text\/html/i.test(type ?? "")) {
                        throw new Error(testi.apiService.ilFileNonEDisponibile)
                    }
                    return {
                        bytes: await res.arrayBuffer(),
                        name: fileNameFrom(
                            res.headers.get("content-disposition"),
                        ),
                        type: type?.split(";")[0].trim() || null,
                    }
                }),
            ),
        )
    },

    /**
     * Nuovo link per un allegato scaduto. Non ricarica le circolari:
     * leggerle dal portale le segnerebbe come lette.
     */
    async renewFileLink(url: string): Promise<string> {
        const attributes = signedFileAttributes(url)
        if (!attributes) return url
        return tracked("rinnova link allegato", () =>
            call((api) =>
                webRequest(api, async () => {
                    const link = await api.web.webclient.handleFileDownload(
                        attributes,
                        PORTAL_URL,
                        { suppressErrorLogging: true },
                    )
                    if (!link)
                        throw new Error(testi.apiService.ilFileNonEDisponibile)
                    return link as string
                }),
            ),
        )
    },

    /** Conferma alla scuola la lettura (come l'app ufficiale). */
    async segnaPagellaLetta(pagella: Pagella): Promise<void> {
        const ref = pagella.ref
        if (!ref?.idAlunno || pagella.stato !== "disponibile") {
            throw new Error("Pagella senza identificativi")
        }
        await tracked("segna pagella letta", () =>
            this.executeCommand("FAM", "APP_PROCESS_QUEUE", "PAGELLA_READ", {
                ...ref,
            }),
        )
    },

    /** Anni scolastici disponibili (dal curriculum), il piu' recente prima. */
    async getSchoolYears(): Promise<string[]> {
        const years = await call<string[]>((api) =>
            api.getOpzioni("anni"),
        ).catch((): string[] => [])
        if (years[0]) SchoolYear.setKnownCurrent(years[0])
        return years
    },
}
