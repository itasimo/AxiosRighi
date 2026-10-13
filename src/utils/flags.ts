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
        ? { text: "CONTA", color: colors.success }
        : { text: "NON CONTA", color: colors.textSecondary }
}

export const calcoloLabel = (value: unknown): string | null => {
    if (typeof value !== "boolean") return null
    return value ? "Concorre al calcolo" : "Non concorre al calcolo"
}
