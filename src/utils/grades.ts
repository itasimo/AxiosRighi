// Shared grade parsing and averages, used by Voti, Home and the widgets so
// they all show the same numbers.

/**
 * Converts an Axios grade string to a number.
 *   "7", "7,5", "7.25"     → 7, 7.5, 7.25
 *   "6+" / "6-"            → 6.25 / 5.75
 *   "6½", "6 1/2", "6 e mezzo" → 6.5
 *   "6/7", "6-7"           → 6.5 (between two grades)
 * "+", "++", "-", "G", "NC"… are not numeric and do not count.
 */
export function parseGrade(value: unknown): {
    score: number
    isValid: boolean
} {
    const invalid = { score: 0, isValid: false }
    if (value === null || value === undefined) return invalid
    const clean = String(value)
        .trim()
        .toLowerCase()
        .replace(/,/g, ".")
        .replace(/\s+/g, " ")
    if (!clean) return invalid
    const ok = (score: number) =>
        isFinite(score) && score >= 0 && score <= 10
            ? { score, isValid: true }
            : invalid

    let m = clean.match(/^(\d+(?:\.\d+)?)$/)
    if (m) return ok(parseFloat(m[1]))

    // Half grades: 6½, 6 1/2, 6 e mezzo, 6 e 1/2
    m = clean.match(/^(\d+) ?(?:½|1\/2|e mezzo|e 1\/2)$/)
    if (m) return ok(parseInt(m[1], 10) + 0.5)

    // In-between grades: 6/7, 6-7
    m = clean.match(/^(\d+) ?[/-] ?(\d+)$/)
    if (m) {
        const a = parseInt(m[1], 10)
        const b = parseInt(m[2], 10)
        if (b === a + 1) return ok(a + 0.5)
    }

    // 6+, 6++, 6-, 6--
    m = clean.match(/^(\d+(?:\.\d+)?) ?(\+{1,2}|-{1,2})$/)
    if (m) {
        const base = parseFloat(m[1])
        const step = m[2].length === 2 ? 0.5 : 0.25
        return ok(m[2][0] === "+" ? base + step : base - step)
    }

    return invalid
}

/**
 * Numeric score of a grade: the value decided by Axios when it sends one
 * (`valore`, mobile only), otherwise the text of the grade.
 */
export function gradeScore(v: any): { score: number; isValid: boolean } {
    if (typeof v?.valore === "number" && v.valore > 0) {
        return { score: v.valore, isValid: true }
    }
    return parseGrade(v?.voto)
}

/** Label of the period of a grade, as key (null when Axios does not say). */
const periodKey = (v: any): string | null => {
    const key = v?.idFrazione ?? v?.quadrimestre
    return key ? String(key) : null
}

export interface GradePeriod {
    key: string
    nome: string
}

const dayValue = (date: unknown): number => {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(date ?? ""))
    return m ? Number(m[3]) * 10000 + Number(m[2]) * 100 + Number(m[1]) : 0
}

/**
 * Periods that have grades, oldest first. The official app averages one
 * period at a time. `periodi`: names from ApiService.getPeriodi().
 */
export function gradePeriods(voti: any[], periodi: any[] = []): GradePeriod[] {
    const latest = new Map<string, number>()
    for (const v of voti) {
        const key = periodKey(v)
        if (!key) continue
        latest.set(key, Math.max(latest.get(key) ?? 0, dayValue(v.data)))
    }
    return [...latest.entries()]
        .sort((a, b) => a[1] - b[1])
        .map(([key], i) => {
            const raw =
                periodi.find((p) => String(p?.id) === key)?.nome ??
                (/\D/.test(key) ? key : "Periodo " + (i + 1))
            const nome = String(raw)
                .replace(/\(.*\)/, "")
                .trim()
                .toLowerCase()
            return { key, nome: nome.charAt(0).toUpperCase() + nome.slice(1) }
        })
}

/** Grades of one period; null = whole year. */
export function gradesOfPeriod(voti: any[], key: string | null): any[] {
    return key === null ? voti : voti.filter((v) => periodKey(v) === key)
}

/** Grades of the most recent period (all of them when it is unknown). */
export function currentPeriodGrades(voti: any[]): any[] {
    return gradesOfPeriod(voti, gradePeriods(voti).pop()?.key ?? null)
}

/** False when Axios gives no weights (past years, from the web portal). */
export const hasWeight = (v: any): boolean =>
    v?.peso !== null && v?.peso !== undefined

/** Weight in percent (100 = normal). Missing or unreadable → 100. */
export function gradeWeight(v: any): number {
    const raw = v?.peso
    if (raw === null || raw === undefined) return 100
    // Sent but empty: Axios leaves the grade out of the average.
    if (String(raw).trim() === "") return 0
    const n = parseFloat(String(raw).replace(",", ".").replace("%", ""))
    return isFinite(n) && n >= 0 ? n : 100
}

/** True if the grade counts towards the average. */
export function isGradeEligibleForMedia(v: any): boolean {
    if (
        v?.incide === "N" ||
        v?.incide === false ||
        v?.valido === "N" ||
        v?.valido === false ||
        v?.nonContribuisce === true
    ) {
        return false
    }
    if (gradeWeight(v) === 0 || v?.valore === 0) return false
    return gradeScore(v).isValid
}

export interface Average {
    /** Weighted average, or null when no grade counts. */
    value: number | null
    weightedSum: number
    totalWeight: number
    count: number
}

/** Weighted average (Σ voto·peso / Σ peso) of the grades that count. */
export function weightedAverage(voti: any[]): Average {
    let weightedSum = 0
    let totalWeight = 0
    let count = 0
    for (const v of voti) {
        if (!isGradeEligibleForMedia(v)) continue
        const w = gradeWeight(v)
        weightedSum += gradeScore(v).score * w
        totalWeight += w
        count++
    }
    return {
        value: totalWeight > 0 ? weightedSum / totalWeight : null,
        weightedSum,
        totalWeight,
        count,
    }
}

/**
 * General average as the school computes it for the report card: the
 * weighted average of each subject, then the plain mean of those.
 */
export function generalAverage(voti: any[]): number | null {
    const bySubject = new Map<string, any[]>()
    for (const v of voti) {
        const key = String(v?.materia ?? "")
        if (!bySubject.has(key)) bySubject.set(key, [])
        bySubject.get(key)!.push(v)
    }
    const subjectAverages: number[] = []
    for (const list of bySubject.values()) {
        const avg = weightedAverage(list).value
        if (avg !== null) subjectAverages.push(avg)
    }
    if (subjectAverages.length === 0) return null
    return subjectAverages.reduce((a, b) => a + b, 0) / subjectAverages.length
}

/** "6,75" style formatting used across the app. */
export function formatAverage(value: number | null, digits = 2): string {
    return value === null ? "N.D." : value.toFixed(digits).replace(".", ",")
}
