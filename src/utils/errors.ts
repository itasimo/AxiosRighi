// Un solo punto per capire che errore e' e come dirlo a uno studente. Il
// testo originale va soltanto nei log.

import { riempi, testi } from "../testi"
import { isMaintenance, reopensAt } from "./maintenance"

const text = (error: unknown) => String((error as any)?.message ?? error ?? "")

// "Load failed" e' Safari, "NetworkError" Firefox. Le pagine HTML al posto dei
// dati sono il login di un Wi-Fi pubblico o Axios fuori servizio.
const NETWORK =
    /network request failed|networkerror|failed to fetch|fetch failed|load failed|timeout|timed out|abort|non risponde|non ha confermato|offline|internet|ENOTFOUND|ECONN|HTTP (429|5\d\d)|<html|<!doctype|unexpected (token|character):? ?['"]?<|scaricamento interrotto/i

/** Rete assente o lenta, oppure Axios che non risponde. */
export const isNetworkError = (error: unknown): boolean =>
    NETWORK.test(text(error))

/** Axios ha risposto rifiutando la richiesta. */
export const isAxiosError = (error: unknown): boolean =>
    /Axios ha risposto/i.test(text(error))

/** Limiti previsti dell'account o della scuola: non sono guasti. */
export const isExpectedRefusal = (error: unknown): boolean =>
    /non è autorizzat|disponibile solo per il primo studente|non è disponibile sul portale|sessione non disponibile/i.test(
        text(error),
    )

/** Il testo di Axios, senza la premessa della libreria. */
export const axiosMessage = (error: unknown): string =>
    /^Axios ha risposto con un errore: "([\s\S]*)"$/.exec(text(error))?.[1] ??
    ""

/**
 * Al login: codice utente o password rifiutati. Ogni altra risposta (es.
 * manutenzione) non deve far credere che la password sia sbagliata.
 */
export const isCredentialError = (error: unknown): boolean => {
    const message = axiosMessage(error)
    return (
        /password|credenzial|utente|codice|account|accesso|bloccat|autorizzat/i.test(
            message,
        ) && !/manutenzione|più tardi|temporaneamente|servizio/i.test(message)
    )
}

const OFFLINE = testi.errors.nonRiescoACollegarmiAl

/** "Axios è in manutenzione", con l'ora di riapertura se la comunica. */
export function maintenanceText(): string {
    const at = reopensAt()
    if (at === null) return testi.errors.axiosEInManutenzione
    const date = new Date(at)
    const ora = date.toLocaleTimeString("it-IT", {
        hour: "2-digit",
        minute: "2-digit",
    })
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    if (date.toDateString() === new Date().toDateString())
        return riempi(testi.errors.axiosEInManutenzioneOggi, { ora })
    if (date.toDateString() === tomorrow.toDateString())
        return riempi(testi.errors.axiosEInManutenzioneDomani, { ora })
    const giorno = date.toLocaleDateString("it-IT", {
        day: "numeric",
        month: "long",
    })
    return riempi(testi.errors.axiosEInManutenzioneGiorno, { giorno, ora })
}

/** Frase da mostrare. `fallback`: cosa non e' riuscito, in parole semplici. */
export function friendlyError(
    error: unknown,
    fallback = testi.errors.qualcosaNonHaFunzionatoRiprova,
): string {
    const raw = text(error)
    // Gia' scritto per l'utente (vedi callOnce in apiService.ts).
    if (/^Il registro non ha confermato/.test(raw)) return raw
    if (isMaintenance(error)) return maintenanceText()
    if (isNetworkError(error)) return OFFLINE
    const axios = axiosMessage(error)
    if (axios) return /^codice /.test(axios) ? fallback : axios
    // Messaggi in italiano della libreria o dell'app; il resto e' tecnico.
    const italian =
        /^[A-ZÈÀ][^{}<>=;]{8,160}$/.test(raw) &&
        /\b(non|il|la|le|un|una|già|solo|per|di)\b/i.test(raw) &&
        !/\b(undefined|null|cannot|is not|property|HTTP|JSON|object)\b/i.test(
            raw,
        )
    return italian ? raw : fallback
}
