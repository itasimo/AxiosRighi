// Materie: nomi e colori automatici. Funzioni pure (tests/subjects.test.mjs).

// Parole che cambiano tra registro e orario della scuola ("LC INGLESE",
// "inglese") senza cambiare la materia.
const IGNORED = new Set(
    (
        "LC LINGUA LINGUE CULTURA LETTERATURA STRANIERA SPORTIVE CATTOLICA " +
        "E ED DI DEL DELLA DELLE DELL IN"
    ).split(" "),
)
const SAME: Record<string, string> = {
    ST: "STORIA",
    ITALIANA: "ITALIANO",
    SC: "SCIENZE",
    ED: "EDUCAZIONE",
}

const keys = new Map<string, string>()
/** Lo stesso valore per i diversi modi di scrivere una materia. */
export function subjectKey(name: string): string {
    // Chiesto per ogni scheda a ogni disegno, e normalize() e' lenta su
    // Android.
    let key = keys.get(name)
    if (key === undefined) {
        key = computeKey(name)
        if (keys.size > 2000) keys.clear()
        keys.set(name, key)
    }
    return key
}

function computeKey(name: string): string {
    const plain = name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase()
        .trim()
    const key = plain
        // "ED. CIVICA" e' educazione, "DIRITTO ED ECONOMIA" no.
        .replace(/\b(ST|SC|ED)\./g, (_, w) => SAME[w] + " ")
        .replace(/[^A-Z]+/g, " ")
        .split(" ")
        .filter((w) => w && !IGNORED.has(w))
        .map((w) => (w === "ED" ? w : (SAME[w] ?? w)))
        .join(" ")
    return key || plain
}

/**
 * Sedici colori ben distinti anche sul nero, in ordine: ognuno e' il piu'
 * lontano (distanza OKLab) da quelli prima. In una classe le materie sono al
 * massimo una quindicina.
 */
export const SUBJECT_PALETTE = [
    "#3B82F6",
    "#EAB308",
    "#BE185D",
    "#16A34A",
    "#D946EF",
    "#22D3EE",
    "#FB7185",
    "#A16207",
    "#64748B",
    "#84CC16",
    "#94A3B8",
    "#A78BFA",
    "#8B5CF6",
    "#14B8A6",
    "#F97316",
    "#0D9488",
]

/**
 * Da' un colore alle materie che non l'hanno ancora, il meno usato. Chi ce
 * l'ha lo tiene: una materia nuova non cambia i colori delle altre.
 */
export function assignColors(
    subjects: string[],
    assigned: Record<string, string>,
): Record<string, string> {
    const next = { ...assigned }
    for (const key of [...new Set(subjects.map(subjectKey))].sort()) {
        if (!key || next[key]) continue
        const used = Object.values(next)
        const times = (c: string) => used.filter((u) => u === c).length
        next[key] = SUBJECT_PALETTE.reduce((best, c) =>
            times(c) < times(best) ? c : best,
        )
    }
    return next
}
