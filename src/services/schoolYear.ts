// Anno scolastico visualizzato. Gli anni passati esistono solo sul portale
// web di Axios: si imposta l'"ambiente di lavoro" della sessione web
// (api.web.setEnvironment) e le sezioni si leggono dalle richieste web.
// Le richieste mobile restano sempre sull'anno corrente.
//
// Per ora solo nelle build development (SCHOOL_YEAR_SWITCH_ENABLED).
import AsyncStorage from "@react-native-async-storage/async-storage"
import { Logger, VERBOSE } from "./diagnostics"
import {
    clampToSchoolYear,
    getSchoolYearRange,
    type SchoolYearRange,
} from "../utils/schoolYear"

export const SCHOOL_YEAR_SWITCH_ENABLED = VERBOSE

// L'ambiente potrebbe restare salvato lato Axios: una volta cambiato, alla
// sessione web dopo si reimposta esplicitamente l'anno voluto.
const TOUCHED_KEY = "axios_school_year_touched"

type Listener = (year: string | null) => void

let selected: string | null = null
let knownCurrent: string | null = null
let touched = false
const listeners = new Set<Listener>()

AsyncStorage.getItem(TOUCHED_KEY)
    .then((v) => {
        if (v === "1") touched = true
    })
    .catch(() => {})

/** "2026/2027" da settembre, altrimenti l'anno iniziato quello prima. */
export function schoolYearForDate(now = new Date()): string {
    const y = now.getFullYear()
    return now.getMonth() >= 8 ? `${y}/${y + 1}` : `${y - 1}/${y}`
}

export function isValidSchoolYear(year: unknown): year is string {
    const m = /^(\d{4})\/(\d{4})$/.exec(String(year ?? ""))
    return !!m && Number(m[2]) === Number(m[1]) + 1
}

export const SchoolYear = {
    enabled: SCHOOL_YEAR_SWITCH_ENABLED,

    /** Anno corrente secondo il curriculum, o secondo la data. */
    current(): string {
        return knownCurrent ?? schoolYearForDate()
    },

    setKnownCurrent(year: string | null) {
        if (isValidSchoolYear(year)) knownCurrent = year
    },

    /** Anno passato selezionato, null = anno corrente. */
    selected(): string | null {
        return selected
    },

    isPast(): boolean {
        return selected !== null
    },

    /** Anno da impostare sulla sessione web, o null se non serve. */
    webEnvironment(): string | null {
        if (selected) return selected
        return touched ? this.current() : null
    },

    /** Portale di nuovo sull'anno corrente: non serve piu' reimpostarlo. */
    backToCurrent() {
        touched = false
        AsyncStorage.removeItem(TOUCHED_KEY).catch(() => {})
    },

    select(year: string | null) {
        const next =
            !this.enabled || !isValidSchoolYear(year) || year === this.current()
                ? null
                : year
        if (next === selected) return
        selected = next
        if (next && !touched) {
            touched = true
            AsyncStorage.setItem(TOUCHED_KEY, "1").catch(() => {})
        }
        Logger.log("settings", "anno scolastico: " + (next ?? "corrente"))
        listeners.forEach((l) => l(selected))
    },

    subscribe(l: Listener): () => void {
        listeners.add(l)
        return () => listeners.delete(l)
    },

    /** Chiave di cache separata per ogni anno passato. */
    cacheKey(key: string): string {
        return selected ? key + "@" + selected : key
    },

    reset() {
        selected = null
        knownCurrent = null
        listeners.forEach((l) => l(null))
    },
}

/** 1 settembre - 30 giugno dell'anno visualizzato. */
export function viewedSchoolYearRange(): SchoolYearRange {
    const y = SchoolYear.selected()
    return y
        ? getSchoolYearRange(new Date(Number(y.slice(0, 4)), 9, 1, 12))
        : getSchoolYearRange()
}

/**
 * "Oggi" nell'anno visualizzato: stesso giorno spostato in quell'anno
 * scolastico, dentro 1 settembre - 30 giugno.
 */
export function viewedToday(): Date {
    const now = new Date()
    if (!SchoolYear.isPast()) return now
    const range = viewedSchoolYearRange()
    const shift =
        range.start.getFullYear() - getSchoolYearRange(now).start.getFullYear()
    const d = new Date(now)
    d.setFullYear(now.getFullYear() + shift)
    return clampToSchoolYear(d, range)
}
