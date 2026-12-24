// Axios mette in coda letture e risposte alle circolari: per qualche secondo
// l'elenco torna ancora con lo stato di prima. Qui si ricorda cosa e' appena
// partito e lo si applica ai dati ricevuti.

/** Dopo, vale solo quello che dice il registro. */
const REPLY_MS = 2 * 60 * 1000

const read = new Set<string>()
const replies = new Map<
    string,
    { at: number; scelta: string | null; testo: string | null }
>()

const keyOf = (item: any) => `${item?.idAlunno ?? ""}|${item?.id ?? ""}`

export const rememberRead = (item: any) => {
    read.add(keyOf(item))
}

export const rememberReply = (
    item: any,
    reply: { scelta?: number; testo?: string },
    now = Date.now(),
) => {
    replies.set(keyOf(item), {
        at: now,
        scelta:
            reply.scelta === undefined
                ? null
                : (item?.risposta?.opzioniRisposta?.[reply.scelta] ?? null),
        testo: reply.testo ?? null,
    })
}

export const withRecentReplies = (list: any[], now = Date.now()): any[] =>
    list.map((item) => {
        const key = keyOf(item)
        const reply = replies.get(key)
        const pending = !!reply && now - reply.at < REPLY_MS
        if (!pending && (item?.letta === true || !read.has(key))) return item
        return {
            ...item,
            letta: item?.letta === true || read.has(key),
            risposta: pending
                ? {
                      ...item.risposta,
                      isRisposta: true,
                      scelta: reply.scelta,
                      rispostaTesto: reply.testo,
                  }
                : item.risposta,
        }
    })
