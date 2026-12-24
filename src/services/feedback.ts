// Quando l'app nota che qualcosa non e' andato come doveva SENZA un errore,
// lo dice subito e chiede se segnalarlo. Pochi segnali, tutti verificabili:
// una lista vuota, la rete lenta o una password sbagliata una volta sono
// normali e non contano.
//
// Raro ma immediato: un riquadro in basso appena succede, con cosa e' successo
// e cosa non torna; se in quel momento non si puo' mostrare si lascia perdere.
// Al massimo uno a settimana (lo stesso motivo ogni 60 giorni), e l'utente
// puo' spegnerlo per sempre dal riquadro stesso.
import { riempi, testi } from "../testi"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { AppState } from "react-native"
import { isAppBusy } from "./appBusy"
import { DataCache } from "./cache"
import { ErrorReporter, Logger, type Breadcrumb } from "./diagnostics"

const KEY = "axios_feedback"
const DAY = 24 * 60 * 60 * 1000
const ANY_EVERY_MS = 7 * DAY
const SAME_EVERY_MS = 60 * DAY
/** Si riprova per poco: piu' tardi l'utente non saprebbe di cosa si parla. */
const RETRY_MS = 1000
const MAX_TRIES = 12

export type FeedbackReason =
    | "permesso-assente"
    | "giustifica-ferma"
    | "voti-spariti"
    | "classe-senza-orario"
    | "file-non-aperto"
    | "reset-ripetuto"

export interface Anomaly {
    reason: FeedbackReason
    /** Per l'utente: cosa stava facendo e cosa non torna. */
    happened: string
    wrong: string
    /** Per il log: i fatti che servono a capire e correggere. Mai dati
     * personali (nomi, voti, motivi scritti dall'utente). */
    facts: Record<string, string | number | boolean | null>
}
export interface Shown extends Anomaly {
    /** Eventi e richieste fino al problema, prima che altri li spingano via. */
    breadcrumbs: Breadcrumb[]
    at: number
}

interface State {
    off?: boolean
    lastAt?: number
    shown?: Record<string, number>
    /** Documenti che non si sono aperti: nome -> quante volte. */
    seen?: Record<string, number>
    /** Assenze giustificate: id -> quando. */
    giustificate?: Record<string, number>
}

let lock: Promise<unknown> = Promise.resolve()
async function read(): Promise<State> {
    try {
        return JSON.parse((await AsyncStorage.getItem(KEY)) || "{}") || {}
    } catch {
        return {}
    }
}
/** Modifiche in fila: due insieme si cancellerebbero a vicenda. */
function update<T>(fn: (state: State) => T): Promise<T> {
    const run = lock.then(async () => {
        const state = await read()
        const result = fn(state)
        await AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {})
        return result
    })
    lock = run.catch(() => {})
    return run
}

type Listener = (anomaly: Shown | null) => void
const listeners = new Set<Listener>()
let current: Shown | null = null
/** Aumenta con ogni segnale o spegnimento: ferma i tentativi precedenti. */
let turn = 0
const emit = () => listeners.forEach((l) => l(current))

const canShow = () =>
    AppState.currentState === "active" &&
    !isAppBusy() &&
    !DataCache.getStatus().offline &&
    listeners.size > 0

export const Feedback = {
    /** Segnala un'anomalia appena successa. */
    async signal(anomaly: Anomaly) {
        const { reason } = anomaly
        Logger.log("app", "anomalia: " + reason, anomaly.facts)
        // C'e' gia' una richiesta sullo schermo (questa o quella di un errore).
        if (current || ErrorReporter.isPrompting()) return
        const mine = ++turn
        const found = {
            ...anomaly,
            breadcrumbs: Logger.snapshot(),
            at: Date.now(),
        }
        for (let i = 0; !canShow(); i++) {
            if (i >= MAX_TRIES) return
            await new Promise((r) => setTimeout(r, RETRY_MS))
            if (mine !== turn) return
        }
        const ok = await update((s) => {
            const now = Date.now()
            if (s.off || now - (s.lastAt ?? 0) < ANY_EVERY_MS) return false
            if (now - (s.shown?.[reason] ?? 0) < SAME_EVERY_MS) return false
            s.lastAt = now
            s.shown = { ...s.shown, [reason]: now }
            return true
        }).catch(() => false)
        if (!ok || mine !== turn || ErrorReporter.isPrompting()) return
        Logger.log("app", "feedback: chiesto (" + reason + ")")
        current = found
        emit()
    },

    /** Un documento non si e' aperto: conta solo se succede due volte. */
    async fileFallito(name: string, error: string) {
        const twice = await update((s) => {
            const n = (s.seen?.[name] ?? 0) + 1
            const entries = Object.entries(s.seen ?? {}).slice(-50)
            s.seen = { ...Object.fromEntries(entries), [name]: n }
            if (n < 2) return false
            delete s.seen[name]
            return true
        }).catch(() => false)
        if (!twice) return
        await this.signal({
            reason: "file-non-aperto",
            happened: riempi(testi.feedback.haiProvatoDueVolteAd, { name }),
            wrong: testi.feedback.ilRegistroHaRispostoMa,
            facts: {
                atteso: testi.feedback.ilFileSiApre,
                ricevuto: error.slice(0, 300),
                estensione: /\.(\w{1,5})$/.exec(name)?.[1] ?? "nessuna",
            },
        })
    },
    async fileAperto(name: string) {
        if ((await read()).seen?.[name] === undefined) return
        await update((s) => {
            if (s.seen) delete s.seen[name]
        })
    },

    /** Assenza appena giustificata: si ricontrolla dal giorno dopo. */
    async giustificata(id: string) {
        await update((s) => {
            s.giustificate = { ...s.giustificate, [id]: Date.now() }
        })
    },
    /** `daGiustificare`: id ancora aperti, appena letti dal registro. */
    async checkGiustificate(daGiustificare: string[]) {
        const state = await read()
        if (!state.giustificate || DataCache.getStatus().offline) return
        const stuck = await update((s) => {
            /** Da quanto tempo e' ferma la piu' vecchia. */
            let found = 0
            for (const [id, at] of Object.entries(s.giustificate ?? {})) {
                const open = daGiustificare.includes(id)
                if (open && Date.now() - at < DAY) continue
                if (open) found = Math.max(found, Date.now() - at)
                delete s.giustificate![id]
            }
            return found
        })
        if (!stuck) return
        await this.signal({
            reason: "giustifica-ferma",
            happened: testi.feedback.haiGiustificatoUnAssenzaDall,
            wrong: testi.feedback.dopoPiuDiUnGiorno,
            facts: {
                atteso: testi.feedback.assenzaGiustificata,
                ricevuto: testi.feedback.ancoraDaGiustificare,
                oreDallInvio: Math.round(stuck / 3_600_000),
                daGiustificare: daGiustificare.length,
            },
        })
    },

    subscribe(listener: Listener): () => void {
        listeners.add(listener)
        listener(current)
        return () => {
            listeners.delete(listener)
        }
    },

    dismiss() {
        current = null
        emit()
    },

    async isEnabled(): Promise<boolean> {
        return !(await read()).off
    },
    async setEnabled(value: boolean) {
        await update((s) => {
            s.off = !value
        })
        if (!value) {
            turn++
            this.dismiss()
        }
    },

    /** Invia il log, con il messaggio se c'e'. `anomaly` null = Impostazioni. */
    async send(anomaly: Shown | null, message: string) {
        const sent = await ErrorReporter.report(
            new Error(
                anomaly
                    ? anomaly.happened.replace(/«.*»/, "un documento") +
                          " " +
                          anomaly.wrong
                    : testi.feedback.messaggioDalleImpostazioni,
            ),
            {
                context: "feedback" + (anomaly ? ":" + anomaly.reason : ""),
                title: testi.feedback.feedback,
                feedback: message.trim().slice(0, 2000),
                anomaly: anomaly && {
                    motivo: anomaly.reason,
                    quando: new Date(anomaly.at).toISOString(),
                    ...anomaly.facts,
                },
                events: anomaly?.breadcrumbs,
            },
        )
        if (!sent) throw new Error("segnalazione non salvata")
    },

    /** Al logout: i segnali riguardavano l'altro account. */
    async forgetAccount() {
        turn++
        this.dismiss()
        await update((s) => {
            delete s.seen
            delete s.giustificate
        })
    },
}
