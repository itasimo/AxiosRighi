// Sezione dell'app da aprire quando si tocca una notifica.
//
// Il formato di appActions di Axios non e' documentato: si cerca il tipo di
// contenuto in appActions, titolo, testo e dati del push. Quando sapremo il
// formato esatto (vedi i log "push: notifica ..."), qui si potra' anche
// passare l'id del voto/comunicazione da evidenziare.
import type { NormalizedNotification } from "./types"

const RULES: Array<[RegExp, string]> = [
    [/annotazion/i, "Annotazioni"],
    [/\bvot[oi]\b|valutazion|\bgrade/i, "Voti"],
    [/comunicazion|circolar|bachec/i, "Comunicazioni"],
    [/\bnot[ae]\b|disciplinar/i, "Note"],
    [/assenz|ritard|uscit[ae] anticipat|giustific/i, "Assenze"],
    [/compit|verific/i, "Compiti"],
    [/argoment/i, "Argomenti"],
    [/pagell|scrutin|documenti/i, "Documenti"],
    [/pagoscuola|pagament/i, "Pagoscuola"],
    [/permess/i, "Permessi"],
]

export function tabForNotification(n: NormalizedNotification): string | null {
    const appActions =
        typeof n.appActions === "string"
            ? n.appActions
            : JSON.stringify(n.appActions ?? "")
    // Prima appActions (piu' affidabile), poi titolo/testo, poi tutto il resto.
    const sources = [
        appActions,
        n.title + " " + n.body,
        Object.values(n.data ?? {}).join(" "),
    ]
    for (const text of sources) {
        for (const [re, tab] of RULES) if (re.test(text)) return tab
    }
    return null
}
