// Sezione dell'app da aprire quando si tocca una notifica.
//
// Axios indica la sezione in appActions.actions[0].appAction, con i valori
// fissi dell'app ufficiale. Solo se manca si cercano parole nel testo.
import type { NormalizedNotification } from "./types"

const ACTIONS: Record<string, string> = {
    ApriVoti: "Voti",
    ApriAssenze: "Assenze",
    ApriNote: "Note",
    ApriCompiti: "Compiti",
    ApriArgomenti: "Argomenti",
    ApriComunicazioni: "Comunicazioni",
    ApriAutorizzazioni: "Permessi",
    ApriPagella: "Pagella",
    ApriCurriculum: "Curriculum",
    ApriStudenti: "Studente",
    ApriUtente: "Studente",
}

const RULES: Array<[RegExp, string]> = [
    [/annotazion/i, "Annotazioni"],
    [/\bvot[oi]\b|valutazion|\bgrade/i, "Voti"],
    [/comunicazion|circolar|bachec/i, "Comunicazioni"],
    [/\bnot[ae]\b|disciplinar/i, "Note"],
    [/assenz|ritard|uscit[ae] anticipat|giustific/i, "Assenze"],
    [/compit|verific/i, "Compiti"],
    [/argoment/i, "Argomenti"],
    [/pagell|scrutin/i, "Pagella"],
    [/documenti/i, "Documenti"],
    [/pagoscuola|pagament/i, "Pagoscuola"],
    [/permess|autorizzazion/i, "Permessi"],
]

export function tabForNotification(n: NormalizedNotification): string | null {
    const text = n.title + " " + n.body
    const appActions =
        typeof n.appActions === "string"
            ? n.appActions
            : JSON.stringify(n.appActions ?? "")
    const action = /appAction\W+(Apri\w+)/.exec(appActions)?.[1]
    const tab = action ? ACTIONS[action] : undefined
    // Per Axios le annotazioni sono note: da noi hanno una sezione propria.
    if (tab === "Note" && /annotazion/i.test(text)) return "Annotazioni"
    if (tab) return tab
    for (const source of [text, Object.values(n.data ?? {}).join(" ")]) {
        for (const [re, name] of RULES) if (re.test(source)) return name
    }
    return null
}
