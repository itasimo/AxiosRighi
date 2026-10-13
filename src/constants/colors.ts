export const Colors = {
    dark: {
        background: "#000000",
        card: "#121212",
        cardAlt: "#1E1E1E",
        border: "#262626",
        textPrimary: "#FFFFFF",
        textSecondary: "#888888",
        tint: "#38BDF8",
        accent: "#0284C7",
        success: "#10B981",
        successBg: "#065F46",
        warning: "#F59E0B",
        warningBg: "#B45309",
        danger: "#EF4444",
        dangerBg: "#7F1D1D",
        info: "#38BDF8",
        infoBg: "#0369A1",
        tabBar: "#121212",
        tabBarBorder: "#262626",
        tabInactive: "#888888",
        tabActive: "#38BDF8",
        todayColumn: "#1B2A38",
    },
    light: {
        background: "#F3F4F6",
        card: "#FFFFFF",
        cardAlt: "#F9FAFB",
        border: "#E5E7EB",
        textPrimary: "#111827",
        textSecondary: "#6B7280",
        tint: "#0284C7",
        accent: "#0284C7",
        success: "#059669",
        successBg: "#D1FAE5",
        warning: "#D97706",
        warningBg: "#FEF3C7",
        danger: "#DC2626",
        dangerBg: "#FEE2E2",
        info: "#0284C7",
        infoBg: "#E0F2FE",
        tabBar: "#FFFFFF",
        tabBarBorder: "#E5E7EB",
        tabInactive: "#9CA3AF",
        tabActive: "#0284C7",
        todayColumn: "#E6EFF9",
    },
}

export type ThemeMode = "dark" | "light"

export interface AccentOption {
    key: string
    name: string
    color: string | null
}

export const ACCENT_PALETTE: AccentOption[] = [
    { key: "default", name: "Predefinito", color: null },
    { key: "celeste", name: "Celeste", color: "#38BDF8" },
    { key: "azzurro", name: "Azzurro", color: "#0284C7" },
    { key: "indaco", name: "Indaco", color: "#6366F1" },
    { key: "viola", name: "Viola", color: "#8B5CF6" },
    { key: "rosa", name: "Rosa", color: "#EC4899" },
    { key: "magenta", name: "Magenta", color: "#D946EF" },
    { key: "rosso", name: "Rosso", color: "#EF4444" },
    { key: "arancio", name: "Arancio", color: "#F97316" },
    { key: "ambra", name: "Ambra", color: "#D97706" },
    { key: "verde", name: "Verde", color: "#10B981" },
    { key: "menta", name: "Menta", color: "#14B8A6" },
]

let accentOverride: string | null = null

export const setAccentColor = (color?: string | null): void => {
    accentOverride = color ? color : null
}

export const getAccentColor = (): string | null => accentOverride

export const getColors = (theme: ThemeMode) => {
    const base = Colors[theme]
    if (!accentOverride || accentOverride === base.accent) return base
    return {
        ...base,
        accent: accentOverride,
        tint: accentOverride,
        tabActive: accentOverride,
    }
}
