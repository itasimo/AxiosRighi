// Tipi di notifica: come si riconoscono, se si mostrano e con che testo.
//
// Ad app chiusa la notifica la mostra il nativo (PushRules.kt): qui si
// prepara la tabella che il nativo salva e applica, quindi testi e tipi si
// cambiano con un OTA. `decide` e' la stessa logica in TypeScript, per gli
// avvisi ad app aperta; tests/notifiche confronta le due versioni.
//
// Axios manda il tipo in appAction (valori fissi della sua app), ma spesso lo
// lascia vuoto: allora si guarda il titolo, poi il testo. Una notifica che non
// corrisponde a niente si mostra com'e'.

import testi from "../testi/it.json"
export type PushType =
    | "voti"
    | "compiti"
    | "argomenti"
    | "comunicazioni"
    | "assenze"
    | "note"
    | "permessi"
    | "pagella"
    | "altro"

export type PushPreferences = {
    /** Interruttore generale. */
    all: boolean
    types: Record<PushType, boolean>
}

export const PUSH_TYPES: { key: PushType; label: string; desc: string }[] = [
    {
        key: "voti",
        label: testi.comuni.voti,
        desc: testi.rules.nuoviVotiEValutazioni,
    },
    {
        key: "compiti",
        label: testi.comuni.compiti,
        desc: testi.rules.compitiEVerifiche,
    },
    {
        key: "comunicazioni",
        label: testi.comuni.comunicazioni,
        desc: testi.rules.circolariEAvvisi,
    },
    {
        key: "assenze",
        label: testi.comuni.assenze,
        desc: testi.rules.assenzeRitardiEUscite,
    },
    {
        key: "note",
        label: testi.rules.note,
        desc: testi.rules.noteDisciplinariEAnnotazioni,
    },
    {
        key: "permessi",
        label: testi.comuni.permessi,
        desc: testi.rules.permessiEAutorizzazioni,
    },
    {
        key: "pagella",
        label: testi.comuni.pagella,
        desc: testi.rules.pagelleEScrutini,
    },
    {
        key: "argomenti",
        label: testi.comuni.argomenti,
        desc: testi.rules.argomentiDelleLezioniPossonoEssere,
    },
    { key: "altro", label: testi.comuni.altro, desc: testi.rules.tuttoIlResto },
]

export const DEFAULT_PREFERENCES: PushPreferences = {
    all: true,
    types: {
        voti: true,
        compiti: true,
        argomenti: false,
        comunicazioni: true,
        assenze: true,
        note: true,
        permessi: true,
        pagella: true,
        altro: true,
    },
}

/** Pezzo di testo preso dalla notifica: primo gruppo di `re` nel campo `in`. */
type Var = { in: string; re: string; sentence?: boolean }
type Rule = {
    type: PushType
    /** Valori di appAction dell'app ufficiale. */
    actions: string[]
    /** Parole cercate nel titolo e, se nessun titolo corrisponde, nel testo. */
    words?: string
    vars?: Record<string, Var>
    /** Si usa il primo modello con tutti i {pezzi}; nessuno = testo di Axios. */
    title?: string[]
    body?: string[]
}

// Titolo di Axios: "RE - Compiti 4BLSA - STORIA".
const MATERIA: Record<string, Var> = {
    materia: { in: "title", re: "^RE - \\S+ \\S+ - (.+)$", sentence: true },
}

// Le espressioni valgono anche per Java: niente sintassi solo JavaScript.
// L'ordine conta: vince la prima regola che corrisponde.
const RULES: Rule[] = [
    {
        type: "compiti",
        actions: ["ApriCompiti"],
        words: "\\bcompit[oi]\\b",
        vars: MATERIA,
        title: [testi.rules.nuovoCompitoDi, testi.rules.nuovoCompito],
        body: [testi.rules.toccaPerVedereCosaC],
    },
    {
        type: "argomenti",
        actions: ["ApriArgomenti"],
        words: "\\bargoment[oi]\\b",
        vars: MATERIA,
        title: [testi.rules.nuovoArgomentoDi, testi.rules.nuovoArgomento],
        body: [testi.rules.toccaPerVedereCosaAvete],
    },
    // Da qui i testi restano quelli di Axios finche' non se ne vede uno vero.
    {
        type: "comunicazioni",
        actions: ["ApriComunicazioni"],
        words: "comunicazion|circolar|bachec",
    },
    {
        type: "voti",
        actions: ["ApriVoti"],
        words: "\\bvot[oi]\\b|valutazion",
    },
    {
        type: "note",
        actions: ["ApriNote"],
        words: "annotazion|\\bnot[ae]\\b|disciplinar",
    },
    {
        type: "permessi",
        actions: ["ApriAutorizzazioni"],
        words: "\\bpermess[oi]\\b|autorizzazion",
    },
    {
        type: "assenze",
        actions: ["ApriAssenze"],
        words: "\\bassenz[ae]\\b|\\bassente\\b|\\britard[oi]\\b|uscit[ae] anticipat|giustific",
    },
    {
        type: "pagella",
        actions: ["ApriPagella"],
        words: "pagell|scrutin",
    },
    {
        type: "altro",
        actions: [
            "ApriColloqui",
            "ApriMaterialeDidattico",
            "ApriCurriculum",
            "ApriStudenti",
            "ApriUtente",
            "ApriInformazioni",
        ],
    },
]

/** Tabella per il nativo. */
export function pushRules(prefs: PushPreferences) {
    return {
        all: prefs.all,
        other: prefs.types.altro,
        rules: RULES.map((r) => ({ ...r, show: prefs.types[r.type] })),
    }
}
export type PushRules = ReturnType<typeof pushRules>

export type PushDecision = {
    type: string
    show: boolean
    title: string
    body: string
}
type Input = { title: string; body: string; data?: Record<string, string> }

const field = (n: Input, name: string) =>
    name === "title"
        ? n.title
        : name === "body"
          ? n.body
          : (n.data?.[name] ?? "")

/** "STORIA" -> "Storia"; un nome gia' scritto in minuscolo resta com'e'. */
const sentence = (s: string) =>
    s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s

function fill(models: string[] | undefined, rule: Rule, n: Input) {
    for (const model of models ?? []) {
        let complete = true
        const text = model.replace(/\{(\w+)\}/g, (_, name) => {
            const v = rule.vars?.[name]
            const found = v
                ? (new RegExp(v.re, "i").exec(field(n, v.in))?.[1] ?? "").trim()
                : ""
            if (!found) complete = false
            return v?.sentence ? sentence(found) : found
        })
        if (complete) return text
    }
    return null
}

export function decide(table: PushRules, n: Input): PushDecision {
    const action = /Apri\w+/.exec(
        field(n, "appAction") + " " + field(n, "appActions"),
    )?.[0]
    const byWords = (text: string) =>
        table.rules.find((r) => r.words && new RegExp(r.words, "i").test(text))
    const rule =
        (action && table.rules.find((r) => r.actions.includes(action))) ||
        byWords(n.title) ||
        byWords(n.body)
    return {
        type: rule?.type ?? "altro",
        show: table.all && (rule ? rule.show : table.other),
        title: (rule && fill(rule.title, rule, n)) ?? n.title,
        body: (rule && fill(rule.body, rule, n)) ?? n.body,
    }
}
