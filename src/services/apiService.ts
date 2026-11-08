// Import the compiled API wrapper directly as specified in the directive
const { AxiosAPI } = require("../../api/index.js")
import { StorageService } from "./storage"

let apiInstance: any = null
let webSessionInitialized = false
let cachedIdAlunno: string | null = null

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

export const ApiService = {
    getInstance() {
        if (!apiInstance) {
            apiInstance = new AxiosAPI()
        }
        return apiInstance
    },

    async login(codiceFiscale: string, codiceUtente: string, password: string) {
        const api = this.getInstance()
        const response = await api.login(codiceFiscale, codiceUtente, password)
        if (response && response.studente && response.studente.QRCode) {
            const qrData = JSON.parse(response.studente.QRCode)
            apiInstance.qrCode = qrData.qr
        }
        webSessionInitialized = false
        return response
    },

    getQRCode() {
        return apiInstance?.qrCode ? `{"qr":"${apiInstance.qrCode}"}` : null
    },

    isLoggedIn(): boolean {
        return !!(apiInstance && apiInstance.isLoggedIn)
    },

    getStudentInfo() {
        return apiInstance ? apiInstance.studentInfo : null
    },

    async getCompiti() {
        const api = this.getInstance()
        const data = await api.get("compiti")
        return Array.isArray(data) ? data : []
    },

    async getVerifiche() {
        const api = this.getInstance()
        const data = await api.get("verifiche")
        return Array.isArray(data) ? data : []
    },

    async getVoti() {
        const api = this.getInstance()
        const data = await api.get("voti")
        return Array.isArray(data) ? data : []
    },

    async getNote() {
        const api = this.getInstance()
        const raw = await api.get("note")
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
        const api = this.getInstance()
        const raw = await api.get("note")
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
        const api = this.getInstance()
        const data = await api.get("comunicazioni")
        const list = Array.isArray(data) ? data : []
        const withAlunno = list.find((item: any) => item?.idAlunno)
        if (withAlunno) cachedIdAlunno = String(withAlunno.idAlunno)
        return list
    },

    async markComunicazioneLetta(item: any): Promise<void> {
        const api = this.getInstance()
        const id = item?.intId ?? item?.id
        const idAlunno = item?.idAlunno ?? cachedIdAlunno
        if (id == null || id === "" || !idAlunno) {
            throw new Error("Missing ids to confirm comunicazione as read")
        }
        await api.segnaComunicazioneLetta({ id, idAlunno })
    },

    async getComunicazioniWebArchive() {
        const api = this.getInstance()
        try {
            await ensureWebSession(api)
            const data = await api.web.get("comunicazioni")
            return Array.isArray(data) ? data : []
        } catch (e) {
            await ensureWebSession(api, true)
            const data = await api.web.get("comunicazioni")
            return Array.isArray(data) ? data : []
        }
    },

    async getDocumenti() {
        const api = this.getInstance()
        try {
            await ensureWebSession(api)
            const data = await api.web.get("documenti")
            return Array.isArray(data) ? data : []
        } catch (e) {
            await ensureWebSession(api, true)
            const data = await api.web.get("documenti")
            return Array.isArray(data) ? data : []
        }
    },

    async getPagoscuola() {
        const api = this.getInstance()
        try {
            await ensureWebSession(api)
            return await api.web.get("pagoscuola")
        } catch (e) {
            await ensureWebSession(api, true)
            return await api.web.get("pagoscuola")
        }
    },

    async getLibri() {
        const api = this.getInstance()
        try {
            await ensureWebSession(api)
            const data = await api.web.get("libri")
            return Array.isArray(data) ? data : []
        } catch (e) {
            await ensureWebSession(api, true)
            const data = await api.web.get("libri")
            return Array.isArray(data) ? data : []
        }
    },

    async getTimelineForDates(dates: Date[]): Promise<any[]> {
        const api = this.getInstance()
        const fetchOne = async (date: Date): Promise<any[]> => {
            const attempt = async () => {
                await ensureWebSession(api)
                const res = await api.web.getTimeline(date)
                return res && Array.isArray(res.eventi) ? res.eventi : []
            }
            try {
                return await attempt()
            } catch (e) {
                try {
                    await ensureWebSession(api, true)
                    return await attempt()
                } catch (e2) {
                    console.warn("Error loading timeline:", e2)
                    return []
                }
            }
        }
        const results = await Promise.all(dates.map(fetchOne))
        return results.flat()
    },

    async getOrario() {
        const api = this.getInstance()
        const data = await api.get("orario")
        return Array.isArray(data) ? data : []
    },

    async getAssenze() {
        const api = this.getInstance()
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
    },

    async getPermessi() {
        const api = this.getInstance()
        const data = await api.get("permessi")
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
        const api = this.getInstance()
        try {
            await ensureWebSession(api)
            const data = await api.web.get("curriculum")
            if (Array.isArray(data) && data.length > 0) return data
        } catch (e) {
            console.warn("curriculum web fallback:", e)
        }
        const data = await api.get("curriculum")
        return Array.isArray(data) ? data : []
    },

    async inserisciPermesso(request: {
        tipo: "E" | "U" | "A"
        data: string
        orario?: string
        ora?: string
        motivo?: string
    }) {
        const api = this.getInstance()
        return await api.inserisciPermesso(request)
    },

    // --- Classe frequentante dal curriculum (endpoint MOBILE, piu veloce) ---
    async getCurriculumMobile() {
        const api = this.getInstance()
        const data = await api.get("curriculum")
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
        const api = this.getInstance()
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
        const api = this.getInstance()
        return await api.giustficaAssenza(id, motivo)
    },

    async getArgomenti() {
        const api = this.getInstance()
        const data = await api.get("argomenti")
        const flat: any[] = []
        if (Array.isArray(data)) {
            for (const day of data) {
                if (Array.isArray(day)) flat.push(...day)
                else if (day) flat.push(day)
            }
        }
        return flat
    },
}
