// Pagella: un solo formato per la risposta mobile grezza
// (GET_PAGELLA_MASTER_V3) e per quella web gia' letta dalla libreria.
// I campi mobile sono quelli usati dall'app ufficiale.
import { riempi, testi } from "../testi"
import { parseGrade } from "./grades"

export interface PagellaMateria {
    nome: string
    /** Voto come scritto da Axios ("" = nessun voto). */
    voto: string
    /** Voto numerico, null se non numerico (es. giudizi, "NC"). */
    valore: number | null
    /** Ore di assenza, null se la scuola non le mostra. */
    assenze: number | null
    giudizio: string
    recupero: string
    /** Voti parziali (scritto, orale, ...) quando presenti. */
    dettagli: { label: string; voto: string }[]
    /** Scheda carenza: solo le voci compilate. */
    carenza: { label: string; testo: string }[]
    /** Assente nelle pagelle web e in quelle salvate da versioni precedenti. */
    obiettivi?: { descrizione: string; livello: string }[]
}

export interface Pagella {
    id: string
    periodo: string
    stato: "disponibile" | "nonPubblicata" | "vuota"
    /** Data da cui sara' visibile, se la scuola l'ha indicata. */
    visibileDal: string | null
    media: number | null
    esito: string
    crediti: number | null
    giudizio: string
    materie: PagellaMateria[]
    /** Significato dei livelli degli obiettivi, se la scuola li usa. */
    livelli?: { nome: string; definizione: string }[]
    url: string | null
    /** null = non noto (portale web). */
    letta: boolean | null
    /** Identificativi per PAGELLA_READ (solo mobile). */
    ref: {
        idAlunno: string
        idFrazione: string
        codiceFrazione: string
    } | null
}

const str = (v: unknown): string =>
    v === null || v === undefined ? "" : String(v).trim()

/** Axios usa #CR# come a capo nei giudizi. */
const text = (v: unknown): string => str(v).replace(/#CR#/g, "\n").trim()

const list = (v: unknown): any[] => (Array.isArray(v) ? v : [])

/** Axios scrive un segnaposto con asterischi se la data non e' decisa. */
const visibleFrom = (v: unknown): string | null => {
    const date = str(v)
    return /^\d{2}\/\d{2}\/\d{4}$/.test(date) ? date : null
}

const VOTI_LETTERE = [
    "ZERO",
    "UNO",
    "DUE",
    "TRE",
    "QUATTRO",
    "CINQUE",
    "SEI",
    "SETTE",
    "OTTO",
    "NOVE",
    "DIECI",
]

/** "0" e "" = nessun voto; anche in lettere e in centesimi (>= 60). */
function grade(v: unknown): { voto: string; valore: number | null } {
    const raw = str(v)
    if (!raw || raw === "0") return { voto: "", valore: null }
    const word = VOTI_LETTERE.indexOf(raw.toUpperCase())
    if (word > 0) return { voto: String(word), valore: word }
    const parsed = parseGrade(raw)
    if (parsed.isValid) return { voto: raw, valore: parsed.score }
    const n = Number(raw.replace(",", "."))
    return { voto: raw, valore: isFinite(n) && n > 10 && n <= 100 ? n : null }
}

export const isSufficiente = (valore: number): boolean =>
    valore <= 10 ? valore >= 6 : valore >= 60

function average(materie: PagellaMateria[]): number | null {
    const values = materie
        .map((m) => m.valore)
        .filter((v): v is number => v !== null)
    if (values.length === 0) return null
    return values.reduce((a, b) => a + b, 0) / values.length
}

export function totaleAssenze(materie: PagellaMateria[]): number | null {
    const values = materie
        .map((m) => m.assenze)
        .filter((v): v is number => v !== null)
    return values.length ? values.reduce((a, b) => a + b, 0) : null
}

const hours = (v: unknown): number => {
    const n = parseInt(str(v), 10)
    return isFinite(n) ? n : 0
}

function credits(v: unknown): number | null {
    const n = Number(str(v).replace(",", "."))
    return str(v) && isFinite(n) && n > 0 ? n : null
}

const CARENZA_MOBILE: [string, string][] = [
    ["rilevate", testi.pagella.carenze],
    ["obiettivi", testi.pagella.obiettivi],
    ["attivita", testi.pagella.attivita],
    ["metodo", testi.pagella.metodo],
    ["motivo", testi.comuni.motivo],
    ["modalitaRecupero", testi.pagella.modalitaDiRecupero],
    ["verifica", testi.comuni.verifica],
    ["dataVerifica", testi.pagella.dataVerifica],
    ["verificaArgomenti", testi.pagella.argomentiDellaVerifica],
    ["verificaGiudizio", testi.pagella.giudizioDellaVerifica],
]

const CARENZA_WEB: [string, string][] = [
    ["argomenti", testi.pagella.carenze],
    ["motivo", testi.comuni.motivo],
    ["modRecupero", testi.pagella.modalitaDiRecupero],
    ["tipoVerifica", testi.comuni.verifica],
    ["dataVerifica", testi.pagella.dataVerifica],
    ["argVerifica", testi.pagella.argomentiDellaVerifica],
    ["giudizioVerifica", testi.pagella.giudizioDellaVerifica],
    ["esitoRecupero", testi.pagella.esitoDelRecupero],
]

const carenza = (data: any, fields: [string, string][]) =>
    fields
        .map(([key, label]) => ({ label, testo: text(data?.[key]) }))
        .filter((x) => x.testo)

const NON_PUBBLICATA = {
    stato: "nonPubblicata" as const,
    media: null,
    esito: "",
    crediti: null,
    giudizio: "",
    materie: [],
    url: null,
}

/** Risposta grezza di GET_PAGELLA_MASTER_V3 (o GET_PAGELLA_MASTER). */
export function pagelleFromMobile(raw: unknown): Pagella[] {
    return list(raw).map((q, i) => {
        const idFrazione = str(q?.idFrazione)
        const base = {
            id: idFrazione || String(i),
            periodo:
                str(q?.descFrazione) ||
                riempi(testi.pagella.periodo, { valore: i + 1 }),
            visibileDal: visibleFrom(q?.dataVisualizzazione),
            letta: str(q?.letta).toUpperCase() === "S",
            ref: idFrazione
                ? {
                      idAlunno: str(q?.idAlunno),
                      idFrazione,
                      codiceFrazione: str(q?.codiceFrazione),
                  }
                : null,
        }
        // Come l'app ufficiale: finche' la scuola non la pubblica non si
        // mostra (ne' si salva) nulla, anche se la risposta contiene voti.
        if (str(q?.visibile).toLowerCase() === "false") {
            return { ...base, ...NON_PUBBLICATA }
        }
        const showAssenze =
            q?.flagAssenzeVisibili === undefined ||
            str(q.flagAssenzeVisibili).toLowerCase() === "on"
        const materie = list(q?.materie).map((m): PagellaMateria => ({
            nome: str(m?.descMat),
            ...grade(m?.mediaVoti),
            // tipoMat 4: l'app ufficiale non mostra le assenze.
            assenze:
                showAssenze && str(m?.tipoMat) !== "4"
                    ? hours(m?.assenze)
                    : null,
            giudizio: text(m?.giudizio),
            recupero: text(m?.tipoRecupero),
            dettagli: list(m?.detail)
                .map((d) => ({ label: str(d?.label), voto: str(d?.voto) }))
                .filter((d) => d.voto),
            carenza: carenza(m?.schedaCarenza, CARENZA_MOBILE),
            obiettivi: list(m?.obiettivi)
                .map((o) => ({
                    descrizione: text(o?.descrizione),
                    livello: text(o?.livelloDescrizione),
                }))
                .filter((o) => o.descrizione || o.livello),
        }))
        const url = str(q?.URL)
        return {
            ...base,
            stato: materie.length ? "disponibile" : "vuota",
            media: average(materie),
            esito: str(q?.esito),
            crediti: credits(q?.crediti),
            giudizio: text(q?.giudizio),
            materie,
            livelli: list(q?.livelli)
                .map((l) => ({
                    nome: text(l?.descrizione),
                    definizione: text(l?.definizione),
                }))
                .filter((l) => l.nome && l.definizione),
            url: /^https?:\/\//i.test(url) ? url : null,
        }
    })
}

/** Pagelle del portale web (anni passati), gia' lette dalla libreria. */
export function pagelleFromWeb(parsed: unknown): Pagella[] {
    return list(parsed).map((q, i) => {
        const base = {
            id: str(q?.quadrimestre) || String(i),
            periodo:
                str(q?.quadrimestre) ||
                riempi(testi.pagella.periodo, { valore: i + 1 }),
            visibileDal: visibleFrom(q?.dataVisualizzazione),
            letta: null,
            ref: null,
        }
        // Sul web "visibile" non e' indicato: ci sono materie = pubblicata.
        const materie = list(q?.materie).map((m): PagellaMateria => ({
            nome: str(m?.materia),
            ...grade(m?.voto),
            assenze: hours(m?.assenze),
            giudizio: text(m?.giudizio),
            recupero: text(m?.modRecupero),
            dettagli: [],
            carenza: carenza(m?.debito, CARENZA_WEB),
        }))
        if (materie.length === 0) {
            return {
                ...base,
                ...NON_PUBBLICATA,
                stato: base.visibileDal ? "nonPubblicata" : "vuota",
            }
        }
        return {
            ...base,
            stato: "disponibile",
            media: average(materie),
            esito: str(q?.esito),
            crediti: credits(q?.crediti),
            giudizio: text(q?.giudizio),
            materie,
            url: null,
        }
    })
}
