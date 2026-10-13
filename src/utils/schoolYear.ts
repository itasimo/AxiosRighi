export interface SchoolYearRange {
    start: Date
    end: Date
}

const normalizeNoon = (value: Date): Date => {
    const date = new Date(value)
    date.setHours(12, 0, 0, 0)
    return date
}

/**
 * Range of the school year (1 September - 30 June) containing the reference date.
 * If the reference date falls in July/August the previous school year is returned.
 */
export const getSchoolYearRange = (
    reference: Date = new Date(),
): SchoolYearRange => {
    const ref = normalizeNoon(reference)
    const year = ref.getMonth() >= 8 ? ref.getFullYear() : ref.getFullYear() - 1
    return {
        start: new Date(year, 8, 1, 12, 0, 0, 0),
        end: new Date(year + 1, 5, 30, 12, 0, 0, 0),
    }
}

/** Clamps a date inside the school year range of the given reference date. */
export const clampToSchoolYear = (
    value: Date,
    range: SchoolYearRange = getSchoolYearRange(),
): Date => {
    const date = normalizeNoon(value)
    const start = normalizeNoon(range.start)
    const end = normalizeNoon(range.end)
    if (date < start) return start
    if (date > end) return end
    return date
}
