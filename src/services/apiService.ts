// Import the compiled API wrapper directly as specified in the directive
const { AxiosAPI, AxiosClient } = require("../../api/index.js")
import { AgendaEdits } from "./agendaEdits"
import { StorageService } from "./storage"
import { DataCache } from "./cache"
import { ErrorReporter, Logger, instrumentAxiosClient } from "./diagnostics"
import { axiosEncode } from "../push/axiosEncode"

// Log every Axios request/response (decoded) for error reports.
instrumentAxiosClient(AxiosClient)

let apiInstance: any = null
let webSessionInitialized = false
let cachedIdAlunno: string | null = null

// Credentials kept in memory so an expired session (or an app started
// offline) can log in again on its own.
let credentials: {
    codiceFiscale: string
    username: string
    password: string
} | null = null
let loginInFlight: Promise<any> | null = null

const TIMEOUT_MS = 20000

function withTimeout<T>(promise: Promise<T>, ms = TIMEOUT_MS): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(
            () => reject(new Error("Timeout: il registro non risponde")),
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

/** Axios answered with an error (bad credentials, expired session...). */
export function isAxiosError(e: unknown): boolean {
    return /Axios ha risposto/i.test(String((e as any)?.message ?? e))
}

async function relogin() {
    if (!credentials) throw new Error("Sessione non disponibile")
    if (!loginInFlight) {
        const { codiceFiscale, username, password } = credentials
        loginInFlight = ApiService.login(
            codiceFiscale,
            username,
            password,
        ).finally(() => (loginInFlight = null))
    }
    await loginInFlight
}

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
        if (isAxiosError(e) && credentials) await relogin()
        else await delay(600)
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

/** Cached, retried request: see DataCache.withCache. */
function cached<T>(key: string, fn: (api: any) => Promise<T>): Promise<T> {
    return tracked(key, () => DataCache.withCache(key, () => call(fn)))
}

async function ensureWebSession(api: any, forceRefresh = false) {
    const session = api?.web?.getSessionProps
    const healthy = !!(
        session &&
        session.sessionID &&
        session.axToken &&
        session.redirectUrl
    )
    if (!webSessionInitialized || !healthy || forceRefresh) {
        try {
            await api.web.toWEBSession(api.codiceFiscale, api.usersession)
            webSessionInitialized = true
        } catch (e) {
            console.warn("Error initializing web session:", e)
            webSessionInitialized = false
            throw e
        }
    }
}

/** Web-portal request: opens the web session, retries once with a new one. */
async function webRequest<T>(api: any, fn: () => Promise<T>): Promise<T> {
    try {
        await ensureWebSession(api)
        return await fn()
    } catch (e) {
        await ensureWebSession(api, true)
        return await fn()
    }
}

export const ApiService = {
    getInstance() {
        if (!apiInstance) {
            apiInstance = new AxiosAPI()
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
            throw e
        }
        if (response && response.studente && response.studente.QRCode) {
            try {
                const qrData = JSON.parse(response.studente.QRCode)
                api.qrCode = qrData.qr
            } catch {}
        }
        credentials = { codiceFiscale, username: codiceUtente, password }
        webSessionInitialized = false
        DataCache.set("profile", {
            studentInfo: api.studentInfo,
            qr: api.qrCode ?? null,
        })
        return response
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
        cachedIdAlunno = null
        await DataCache.clear()
        // Logs contain data of this account: don't keep them after logout.
        await ErrorReporter.deleteAll().catch(() => {})
        await AgendaEdits.clear().catch(() => {})
    },

    /** Codice fiscale della scuola della sessione attiva. */
    getCodiceFiscale(): string | null {
        return apiInstance?.codiceFiscale ?? null
    },

    /**
     * ExecuteCommand generico (POST cifrato). Usato dalle notifiche push
     * (PUSH_REGID_INSERT / PUSH_REGID_DELETE). Restituisce la risposta
     * decodificata; errorcode -1 lancia.
     */
    async executeCommand(
        application: string,
        service: string,
        module: string,
        data: Record<string, unknown>,
    ): Promise<any> {
        const api = this.getInstance()
        if (!api.isLoggedIn) await relogin()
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
        const res: any = await withTimeout(
            api.client.post(axiosEncode(request, 0)),
        )
        if (res?.errorcode == -1) {
            throw new Error(
                `Axios ha risposto con un errore: "${res.errormessage}"`,
            )
        }
        return res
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

    /** Last saved value of a cached getter (keys: voti, compiti, ...). */
    peek<T = any>(key: string): T | undefined {
        return DataCache.peek<T>(key)
    },

    async getCompiti() {
        return cached("compiti", async (api) => {
            const data = await api.get("compiti")
            return Array.isArray(data) ? data : []
        })
    },

    async getVerifiche() {
        return cached("verifiche", async (api) => {
            const data = await api.get("verifiche")
            return Array.isArray(data) ? data : []
        })
    },

    async getVoti() {
        return cached("voti", async (api) => {
            const data = await api.get("voti")
            return Array.isArray(data) ? data : []
        })
    },

    async getNote() {
        const raw: any = await cached("note", (api) => api.get("note"))
        const allNotes: any[] = []
        if (Array.isArray(raw)) {
            for (const q of raw) {
                if (q.note && Array.isArray(q.note)) {
                    allNotes.push(
                        ...q.note.map((n: any) => ({
                            ...n,
                            quadrimestre: q.quadrimestre,
                        })),
                    )
                } else if (q.nota) {
                    allNotes.push(q)
                }
            }
        }
        return allNotes.filter(
            (n) =>
                (n.tipoNota || "").toLowerCase().includes("disciplinar") ||
                n.tipo === "Disciplinare" ||
                (n.tipoNota &&
                    !n.tipoNota.toLowerCase().includes("annotazione")),
        )
    },

    async getAnnotazioni() {
        const raw: any = await cached("note", (api) => api.get("note"))
        const allNotes: any[] = []
        if (Array.isArray(raw)) {
            for (const q of raw) {
                if (q.note && Array.isArray(q.note)) {
                    allNotes.push(
                        ...q.note.map((n: any) => ({
                            ...n,
                            quadrimestre: q.quadrimestre,
                        })),
                    )
                } else if (q.nota) {
                    allNotes.push(q)
                }
            }
        }
        return allNotes.filter(
            (n) =>
                (n.tipoNota || "").toLowerCase().includes("annotazione") ||
                (n.tipo || "").toLowerCase().includes("annotazione"),
        )
    },

    async getComunicazioniMobile() {
        const data = await cached("comunicazioni", (api) =>
            api.get("comunicazioni"),
        )
        const list = Array.isArray(data) ? data : []
        const withAlunno = list.find((item: any) => item?.idAlunno)
        if (withAlunno) cachedIdAlunno = String(withAlunno.idAlunno)
        return list
    },

    async markComunicazioneLetta(item: any): Promise<void> {
        const id = item?.intId ?? item?.id
        const idAlunno = item?.idAlunno ?? cachedIdAlunno
        if (id == null || id === "" || !idAlunno) {
            throw new Error("Missing ids to confirm comunicazione as read")
        }
        await tracked("segna circolare letta", () =>
            call((api) => api.segnaComunicazioneLetta({ id, idAlunno })),
        )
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

    async getLibri() {
        return cached("libri", (api) =>
            webRequest(api, async () => {
                const data = await api.web.get("libri")
                return Array.isArray(data) ? data : []
            }),
        )
    },

    async getTimelineForDates(dates: Date[]): Promise<any[]> {
        const day = (d: Date) =>
            d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate()
        const key = "timeline:" + dates.map(day).join(",")
        const events = await DataCache.withCache(key, () =>
            call((api) => this.fetchTimeline(api, dates)),
        )
        DataCache.prune("timeline:", 14)
        return events
    },

    async fetchTimeline(api: any, dates: Date[]): Promise<any[]> {
        const fetchOne = (date: Date): Promise<any[]> =>
            webRequest(api, async () => {
                const res = await api.web.getTimeline(date)
                return res && Array.isArray(res.eventi) ? res.eventi : []
            })
        const results = await Promise.allSettled(dates.map(fetchOne))
        const ok = results.filter(
            (r): r is PromiseFulfilledResult<any[]> => r.status === "fulfilled",
        )
        // All failed: throw so the cache serves the last saved copy.
        if (ok.length === 0 && results.length > 0) {
            throw (results[0] as PromiseRejectedResult).reason
        }
        return ok.flatMap((r) => r.value)
    },

    async getOrario() {
        return cached("orario", async (api) => {
            const data = await api.get("orario")
            return Array.isArray(data) ? data : []
        })
    },

    async getAssenze(): Promise<any[]> {
        return cached("assenze", async (api) => {
            const data = await api.get("assenze")
            if (!Array.isArray(data)) return []
            const flat: any[] = []
            for (const q of data) {
                if (Array.isArray(q?.assenze)) {
                    for (const a of q.assenze) {
                        flat.push({ ...a, quadrimestre: q.quadrimestre })
                    }
                } else if (q?.data) {
                    flat.push(q)
                }
            }
            return flat
        })
    },

    async getPermessi() {
        const data: any = await cached("permessi", (api) => api.get("permessi"))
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

    async inserisciPermesso(request: {
        tipo: "E" | "U" | "A"
        data: string
        orario?: string
        ora?: string
        motivo?: string
    }) {
        Logger.log("action", "inserisci permesso", request)
        return await tracked("inserisci permesso", () =>
            call((api) => api.inserisciPermesso(request)),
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
            const rows = await this.getCurriculumMobile()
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
        return DataCache.withCache("orarioScuola", () =>
            withTimeout(this.fetchSchoolTimetable(key)),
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
            const num = String(key).trim().split(" ")[0]
            found = keys.find((k) => norm(k).startsWith(norm(num)))
        }
        if (!found) return []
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
        return DataCache.withCache("studente", async () => {
            const profile = await this.fetchStudenteProfile()
            if (!profile) throw new Error("Profilo non disponibile")
            return profile
        }).catch(() => null)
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

    // Giustifica un assenza con uno dei motivi previsti.
    async giustificaAssenza(id: string | number, motivo: string): Promise<any> {
        Logger.log("action", "giustifica assenza", { id, motivo })
        return await tracked("giustifica assenza", () =>
            call((api) => api.giustificaAssenza(id, motivo)),
        )
    },

    async getArgomenti(): Promise<any[]> {
        return cached("argomenti", async (api) => {
            const data = await api.get("argomenti")
            const flat: any[] = []
            if (Array.isArray(data)) {
                for (const day of data) {
                    if (Array.isArray(day)) flat.push(...day)
                    else if (day) flat.push(day)
                }
            }
            return flat
        })
    },
}
