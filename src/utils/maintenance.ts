// Axios chiuso per manutenzione: a ogni richiesta risponde HTTP 503 con una
// pagina di avviso e l'ora di riapertura (Retry-After). Qui la risposta
// diventa un errore riconoscibile, invece di un "JSON non valido".
const AXIOS = /(^|\.)axioscloud\.it$/i
const SERVICES = /^ws[a-z0-9-]*\.axioscloud\.it$/i
const NOTICE = /manutenzione|orari chiusura/i
/** Per questo tempo non si richiede: la risposta sarebbe la stessa. */
const REMEMBER_MS = 30 * 1000

const closed = new Map<string, number>()
let reopens: number | null = null

/** "HTTP 503": per il resto dell'app e' un errore di rete, non un guasto. */
export const isMaintenance = (error: unknown): boolean =>
    /^Axios in manutenzione \(HTTP 503\)/.test(
        String((error as any)?.message ?? error ?? ""),
    )

/** Quando Axios ha detto che riapre; null se non lo dice o e' gia' passato. */
export const reopensAt = (now = Date.now()): number | null =>
    reopens !== null && reopens > now ? reopens : null

function maintenanceError(): Error {
    // `status`: la libreria non ripete la richiesta.
    return Object.assign(new Error("Axios in manutenzione (HTTP 503)"), {
        status: 503,
    })
}

function readRetryAfter(value: string | null): number | null {
    if (!value) return null
    const at = /^\d+$/.test(value.trim())
        ? Date.now() + Number(value) * 1000
        : Date.parse(value)
    // Al minuto: i secondi sono il ritardo della risposta.
    return Number.isFinite(at) ? Math.round(at / 60_000) * 60_000 : null
}

async function isNotice(res: Response): Promise<boolean> {
    if (res.status !== 503) return false
    const text = await res
        .clone()
        .text()
        .catch(() => "")
    if (!NOTICE.test(text)) return false
    reopens = readRetryAfter(res.headers.get("retry-after"))
    return true
}

let installed = false

/** Da chiamare dopo installWebProxy: usa il suo fetch. */
export function watchMaintenance() {
    if (installed || typeof globalThis.fetch !== "function") return
    installed = true
    const original = globalThis.fetch.bind(globalThis)

    globalThis.fetch = (async (input: any, init?: any) => {
        const url = typeof input === "string" ? input : String(input?.url ?? "")
        const host = /^https:\/\/([^/?#:]+)/i.exec(url)?.[1] ?? ""
        if (!AXIOS.test(host)) return original(input, init)
        if (Date.now() - (closed.get(host) ?? 0) < REMEMBER_MS)
            throw maintenanceError()

        let notice = false
        try {
            const res = await original(input, init)
            notice = await isNotice(res)
            if (!notice) {
                closed.delete(host)
                return res
            }
        } catch (e: any) {
            // Nel browser l'avviso non si puo' leggere (niente CORS) e sembra
            // un errore di rete: si chiede la pagina al proxy, senza dati.
            const web = typeof document !== "undefined"
            if (!web || e?.name === "AbortError" || !SERVICES.test(host))
                throw e
            if (typeof navigator !== "undefined" && navigator.onLine === false)
                throw e
            notice = await original(
                "https://" + host + "/webservice/AxiosCloud_Ws_Rest.svc/",
            ).then(isNotice, () => false)
            if (!notice) throw e
        }
        closed.set(host, Date.now())
        throw maintenanceError()
    }) as typeof fetch
}
