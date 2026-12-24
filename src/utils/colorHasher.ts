import { DataCache } from "../services/cache"
import { assignColors, subjectKey } from "./subjects"

// Colore di ogni materia, uguale in tutta l'app: quello scelto
// dall'utente, oppure uno automatico ben distinto dagli altri
// (utils/subjects.ts). I nomi che non sono materie hanno un colore ricavato
// dal nome.

export function fnv1a32(str: string): number {
    let hash = 2166136261
    for (let i = 0; i < str.length; i++) {
        hash ^= str.charCodeAt(i)
        hash = Math.imul(hash, 16777619)
    }
    return hash >>> 0
}

/** Colori scelti dall'utente (Impostazioni): materia normalizzata -> colore. */
let chosen: Record<string, string> = {}
export const setSubjectColors = (colors?: Record<string, string> | null) => {
    chosen = colors ?? {}
}

const SOURCES = ["orarioScuola", "orario", "compiti", "verifiche", "voti"]
let sources: unknown[] = []
/** Materia normalizzata -> nome, dai dati salvati. */
let known = new Map<string, string>()

/** Si rilegge tutto solo quando arrivano dati nuovi. */
function readKnown(): Map<string, string> {
    const now = SOURCES.map((key) => DataCache.peek(key))
    if (now.every((data, i) => data === sources[i])) return known
    sources = now
    const [orarioScuola, orario, compiti, verifiche, voti] = now.map((data) =>
        Array.isArray(data) ? data : [],
    )
    const lessons = [...orarioScuola, ...orario].flatMap((day) =>
        Array.isArray(day?.orario) ? day.orario : [],
    )
    const found = new Map<string, string>()
    for (const item of [...lessons, ...compiti, ...verifiche, ...voti]) {
        const name = String(item?.materia ?? "").trim()
        if (name) found.set(subjectKey(name), name)
    }
    known = found
    return known
}

/** Materie viste finora in voti, compiti, verifiche e orario. */
export const knownSubjects = (): string[] =>
    [...readKnown().values()].sort((a, b) => a.localeCompare(b, "it"))

const AUTOMATIC = "coloriMaterie"
/** Colore automatico della materia; null se non e' una materia nota. */
function automaticColor(key: string): string | null {
    const saved = DataCache.peek<Record<string, string>>(AUTOMATIC) ?? {}
    if (saved[key]) return saved[key]
    if (!readKnown().has(key)) return null
    const colors = assignColors([...known.values()], saved)
    DataCache.set(AUTOMATIC, colors)
    return colors[key]
}

/** Bianco o nero, quello che si legge meglio sopra `color` (hex o hsl). */
export function textOn(color: string): string {
    const hsl = /^hsl\(([\d.]+), ([\d.]+)%, ([\d.]+)%\)$/.exec(color)
    let rgb: number[]
    if (hsl) {
        const [h, s, l] = [+hsl[1], +hsl[2] / 100, +hsl[3] / 100]
        const a = s * Math.min(l, 1 - l)
        rgb = [0, 8, 4].map((n) => {
            const k = (n + h / 30) % 12
            return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
        })
    } else {
        rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255)
    }
    const [r, g, b] = rgb.map((c) =>
        c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
    )
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
    return luminance > 0.179 ? "#000000" : "#FFFFFF"
}

export function getSubjectColor(
    subjectName: string,
    own: Record<string, string> = chosen,
): string {
    if (!subjectName) return "hsl(210, 80%, 52%)" // Default fallback blue

    const normalized = subjectKey(subjectName)
    if (own[normalized]) return own[normalized]
    const automatic = automaticColor(normalized)
    if (automatic) return automatic
    const hash = fnv1a32(normalized)

    // Golden ratio conjugate = 0.618033988749895
    const hue = ((hash * 0.618033988749895) % 1) * 360
    const saturation = 80
    const lightness = 52

    return `hsl(${hue.toFixed(1)}, ${saturation}%, ${lightness}%)`
}
