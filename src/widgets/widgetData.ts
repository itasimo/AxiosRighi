import { ALL_SECTIONS } from "../constants/sections"
import { ApiService } from "../services/apiService"
import { TabelloneService } from "../services/tabelloneService"
import type {
    AndroidWidgetCardModel,
    WidgetTheme,
} from "./AndroidContentWidget"
import type { UniversalCardData } from "../components/UniversalCard"

// Data loading + mapping helpers shared by the widget sync service (app side)
// and the widget task handler (headless JS side). Kept in a separate module
// to avoid a circular import between those two files.

export interface WidgetPalette {
    background: AndroidWidgetCardModel["backgroundColor"]
    card: AndroidWidgetCardModel["backgroundColor"]
    border: AndroidWidgetCardModel["borderColor"]
    text: AndroidWidgetCardModel["textColor"]
    secondary: AndroidWidgetCardModel["secondaryTextColor"]
}

/* Colour palette for the widget, mirroring the app theme. */
export function widgetPalette(theme: WidgetTheme): WidgetPalette {
    if (theme === "light") {
        return {
            background: "#FFFFFF",
            card: "#F3F4F6",
            border: "#E5E7EB",
            text: "#111827",
            secondary: "#6B7280",
        }
    }
    return {
        background: "#121A29",
        card: "#0F172A",
        border: "#334155",
        text: "#F8FAFC",
        secondary: "#94A3B8",
    }
}

const CHIP_GREEN = "#10B981"
const CHIP_RED = "#EF4444"
const CHIP_BLUE = "#3B82F6"

export function parseGrade(votoStr: string): {
    score: number
    isValid: boolean
} {
    if (!votoStr) return { score: 0, isValid: false }
    const clean = String(votoStr).trim().replace(",", ".")
    const num = parseFloat(clean)
    if (!isNaN(num) && /^[0-9]+([.][0-9]+)?$/.test(clean)) {
        return { score: num, isValid: true }
    }
    if (clean.endsWith("+")) {
        const base = parseFloat(clean.substring(0, clean.length - 1))
        if (!isNaN(base)) return { score: base + 0.25, isValid: true }
    }
    if (clean.endsWith("-")) {
        const base = parseFloat(clean.substring(0, clean.length - 1))
        if (!isNaN(base)) return { score: base - 0.75, isValid: true }
    }
    return { score: 0, isValid: false }
}

// Determines whether a grade counts towards the average. Mirrors the
// logic used by the Voti page (isGradeEligibleForMedia).
// NB: peso puo arrivare come stringa ("0") o come numero (0).
export function isGradeEligibleForMedia(v: Record<string, unknown>): boolean {
    const rawPeso = v?.peso
    const pesoIsZero =
        rawPeso !== null &&
        rawPeso !== undefined &&
        String(rawPeso).trim() !== "" &&
        Number(rawPeso) === 0
    if (
        v.incide === "N" ||
        v.incide === false ||
        v.valido === "N" ||
        v.valido === false ||
        v.nonContribuisce === true ||
        pesoIsZero
    ) {
        return false
    }
    return parseGrade(String(v.voto ?? "")).isValid
}
export function itemToText(value: unknown): string {
    if (value === null || value === undefined) return ""
    if (typeof value !== "object") return String(value)
    if (Array.isArray(value)) {
        return value.map(itemToText).filter(Boolean).join(" · ")
    }
    const record = value as Record<string, unknown>
    const preferredKeys = [
        "materia",
        "titolo",
        "title",
        "nome",
        "descrizione",
        "description",
        "compito",
        "argomento",
        "nota",
        "data",
        "perGiorno",
        "voto",
        "stato",
    ]
    const preferred = preferredKeys
        .filter((key) => record[key] !== undefined && record[key] !== null)
        .map((key) => itemToText(record[key]))
    if (preferred.length) return [...new Set(preferred)].join(" · ")
    return Object.entries(record)
        .filter(([, field]) => typeof field !== "object" && field != null)
        .map(([key, field]) => key + ": " + String(field))
        .join(" · ")
}

export async function loadSectionItems(sectionKey: string): Promise<unknown> {
    switch (sectionKey) {
        case "Compiti":
            return ApiService.getCompiti()
        case "Verifiche":
            return ApiService.getVerifiche()
        case "Voti":
            return ApiService.getVoti()
        case "Comunicazioni":
            return ApiService.getComunicazioniMobile()
        case "Assenze":
            return ApiService.getAssenze()
        case "Note":
            return ApiService.getNote()
        case "Annotazioni":
            return ApiService.getAnnotazioni()
        case "Argomenti":
            return ApiService.getInstance().get("argomenti")
        case "Curriculum":
            return ApiService.getInstance().get("curriculum")
        case "Pagella":
            return ApiService.getInstance().get("pagella")
        case "Studente":
            return ApiService.getInstance().get("studente")
        case "Orario":
            return ApiService.getOrario()
        case "Permessi":
            return ApiService.getPermessi()
        case "Documenti":
            return ApiService.getDocumenti()
        case "Libri":
            return ApiService.getLibri()
        case "Pagoscuola":
            return ApiService.getPagoscuola()
        case "Tabellone":
            return TabelloneService.fetchTabellone()
        case "Home":
            return ApiService.getTimelineForDates([new Date()])
        default:
            return ApiService.getInstance().get(sectionKey.toLowerCase())
    }
}

function fieldText(record: Record<string, unknown>, ...keys: string[]): string {
    for (const key of keys) {
        const value = record[key]
        if (
            value === null ||
            value === undefined ||
            typeof value === "object"
        ) {
            continue
        }
        const text = String(value).trim()
        if (text) return text
    }
    return ""
}

export function sectionAccent(
    sectionKey: string,
): AndroidWidgetCardModel["accentColor"] {
    switch (sectionKey) {
        case "Compiti":
        case "Verifiche":
            return "#38BDF8"
        case "Voti":
            return "#10B981"
        case "Comunicazioni":
            return "#A78BFA"
        case "Assenze":
            return "#F59E0B"
        case "Note":
            return "#EF4444"
        case "Annotazioni":
            return "#F97316"
        default:
            return "#38BDF8"
    }
}

export function parseDateMs(value?: string): number {
    if (!value) return 0
    const str = String(value).trim()
    const datePart = str.split(" ")[0].split("T")[0]
    const sep = datePart.indexOf("/") >= 0 ? "/" : "-"
    const parts = datePart.split(sep)
    if (parts.length === 3) {
        let d: number, m: number, y: number
        if (parts[0].length === 4) {
            y = parseInt(parts[0], 10)
            m = parseInt(parts[1], 10)
            d = parseInt(parts[2], 10)
        } else {
            d = parseInt(parts[0], 10)
            m = parseInt(parts[1], 10)
            y = parseInt(parts[2], 10)
            if (y < 100) y += 2000
        }
        if (!isNaN(d) && !isNaN(m) && !isNaN(y) && m >= 1 && m <= 12) {
            return new Date(y, m - 1, d).getTime()
        }
    }
    const parsed = new Date(str).getTime()
    return isNaN(parsed) ? 0 : parsed
}
function mapSectionCard(
    sectionKey: string,
    value: unknown,
    theme: WidgetTheme,
): AndroidWidgetCardModel {
    const palette = widgetPalette(theme)
    const record =
        typeof value === "object" && value !== null && !Array.isArray(value)
            ? (value as Record<string, unknown>)
            : {}
    const accentColor = sectionAccent(sectionKey)
    const common: Pick<UniversalCardData, "subject" | "date" | "content"> = {
        subject:
            fieldText(record, "materia", "subject", "mittente", "nome") ||
            ALL_SECTIONS.find((section) => section.key === sectionKey)?.label ||
            sectionKey,
        date: fieldText(
            record,
            "perGiorno",
            "data",
            "date",
            "dataPubblicazione",
        ),
        content: itemToText(value),
    }
    const base = {
        accentColor,
        backgroundColor: palette.background,
        textColor: palette.text,
        secondaryTextColor: palette.secondary,
        borderColor: palette.border,
    }

    switch (sectionKey) {
        case "Compiti":
        case "Verifiche": {
            const verifica = fieldText(record, "verifica")
            return {
                ...common,
                title: verifica ? "VERIFICA: " + verifica : undefined,
                content:
                    fieldText(
                        record,
                        "compito",
                        "descrizione",
                        "note",
                        "argomento",
                    ) || common.content,
                ...(verifica
                    ? {
                          badgeText: "VERIFICA",
                          badgeColor: "#EF4444",
                          badgeTextColor: "#FFFFFF",
                      }
                    : {}),
                ...base,
            }
        }
        case "Voti": {
            const voto = fieldText(record, "voto")
            const parsed = parseGrade(voto)
            const eligible = isGradeEligibleForMedia(record)
            const chipColor = !eligible
                ? CHIP_BLUE
                : parsed.score >= 6
                  ? CHIP_GREEN
                  : CHIP_RED
            return {
                ...common,
                title: voto
                    ? fieldText(record, "tipo") || "Voto"
                    : fieldText(record, "titolo", "title"),
                content:
                    fieldText(record, "argomento", "descrizione", "commento") ||
                    common.content,
                ...(voto
                    ? {
                          titleChipText: voto,
                          titleChipColor: chipColor,
                          titleChipTextColor: "#FFFFFF",
                      }
                    : {}),
                ...base,
            }
        }
        case "Comunicazioni":
            return {
                ...common,
                subject:
                    fieldText(record, "mittente", "destinatario", "tipo") ||
                    "Comunicazione",
                title:
                    fieldText(record, "oggetto", "titolo", "title") ||
                    common.subject,
                content:
                    fieldText(record, "testo", "descrizione", "messaggio") ||
                    common.content,
                ...base,
            }
        default:
            return {
                ...common,
                title: fieldText(record, "titolo", "title", "argomento"),
                ...base,
            }
    }
}

export function sectionCards(
    sectionKey: string,
    value: unknown,
    theme: WidgetTheme = "dark",
): AndroidWidgetCardModel[] {
    const rawItems = Array.isArray(value) ? value : [value]
    const cards = rawItems
        .map((item) => mapSectionCard(sectionKey, item, theme))
        .filter((card) => card.content || card.title || card.badgeText)
    // Per i voti: i piu recenti in alto.
    if (sectionKey === "Voti") {
        cards.sort((a, b) => parseDateMs(b.date) - parseDateMs(a.date))
    }
    return cards.slice(0, 30)
}
