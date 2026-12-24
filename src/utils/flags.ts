import { testi } from "../testi"
import { getColors, ThemeMode } from "../constants/colors"

export interface CardIndicator {
    text: string
    color: string
}

export const calcoloIndicator = (
    value: unknown,
    theme: ThemeMode,
): CardIndicator | undefined => {
    if (typeof value !== "boolean") return undefined
    const colors = getColors(theme)
    return value
        ? { text: testi.comuni.conta, color: colors.success }
        : { text: testi.comuni.nonConta, color: colors.textSecondary }
}
