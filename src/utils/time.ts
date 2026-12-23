/** Orario "hh:mm" mentre si scrive: le cifre impossibili (25:00, 08:75) non entrano. */
export const maskTime = (text: string): string => {
    let d = text.replace(/\D/g, "").slice(0, 4)
    if (/^[3-9]/.test(d)) d = `0${d}`.slice(0, 4) // 8 -> 08
    if (Number(d.slice(0, 2)) > 23) d = d.slice(0, 1)
    if (Number(d[2]) > 5) d = d.slice(0, 2)
    return d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d
}

/** Da 00:00 a 23:59. */
export const isValidTime = (value: string): boolean =>
    /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
