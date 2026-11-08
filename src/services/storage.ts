import AsyncStorage from "@react-native-async-storage/async-storage"
import {
    DEFAULT_SECTION_ORDER,
    ALL_SECTIONS,
    HOME_WIDGETS,
    DEFAULT_HOME_SECTIONS,
    ALWAYS_VISIBLE_SECTIONS,
} from "../constants/sections"

export interface UserSettings {
    sectionOrder: string[]
    visibleModules: { [key: string]: boolean }
    defaultLandingTab: string
    activeTheme: "dark" | "light" | "system"
    showTabLabels: boolean
    defaultCompitiView: "calendario" | "lista"
    homeSections: string[]
    homeWidgetCount: number
    homeShowHeader: boolean
    showQrFab: boolean
    accentColor: string | null
    homeAssenzeOnlyPending: boolean
    homeOrarioNextDay: boolean
    /** Nome app personalizzato (null = nome predefinito). */
    appName: string | null
    /** Icona della scorciatoia: chiave del catalogo, "custom" o null. */
    appIconKey: string | null
    /** File dell immagine caricata dall utente (appIconKey = "custom"). */
    appIconCustomUri: string | null
}

export interface CalendarSyncConfig {
    compiti: boolean
    verifiche: boolean
    orario: boolean
    lastSyncTimestamp?: number
}

const STORAGE_KEYS = {
    COMPITI_DONE: "@axios_compiti_done",
    USER_SETTINGS: "@axios_user_settings",
    CALENDAR_SYNC_CONFIG: "@axios_calendar_sync_config",
    COMUNICAZIONI_LETTE: "@axios_circolari_lette",
    COMUNICAZIONI_NON_LETTE: "@axios_circolari_non_lette",
    STUDENT_CLASS: "@axios_student_class",
}

const DEFAULT_SETTINGS: UserSettings = {
    sectionOrder: DEFAULT_SECTION_ORDER,
    visibleModules: ALL_SECTIONS.reduce(
        (acc, s) => {
            acc[s.key] = true
            return acc
        },
        {} as { [key: string]: boolean },
    ),
    defaultLandingTab: "Home",
    activeTheme: "dark",
    showTabLabels: true,
    defaultCompitiView: "calendario",
    homeSections: DEFAULT_HOME_SECTIONS,
    homeWidgetCount: 3,
    homeShowHeader: true,
    showQrFab: true,
    homeAssenzeOnlyPending: false,
    homeOrarioNextDay: false,
    accentColor: null,
    appName: null,
    appIconKey: null,
    appIconCustomUri: null,
}

const VALID_WIDGET_COUNTS = [2, 3, 5]

const normalizeVisibleModules = (stored: any): { [key: string]: boolean } => {
    const result: { [key: string]: boolean } = {}
    for (const s of ALL_SECTIONS) {
        const forced = ALWAYS_VISIBLE_SECTIONS.includes(s.key)
        const value =
            stored && typeof stored[s.key] === "boolean" ? stored[s.key] : true
        result[s.key] = forced ? true : value
    }
    return result
}

const normalizeHomeSections = (stored: any): string[] => {
    if (!Array.isArray(stored)) return [...DEFAULT_HOME_SECTIONS]
    const valid = new Set(HOME_WIDGETS.map((w) => w.key))
    const order: string[] = []
    for (const key of stored) {
        if (valid.has(key) && !order.includes(key)) order.push(key)
    }
    return order
}

const DEFAULT_SYNC_CONFIG: CalendarSyncConfig = {
    compiti: true,
    verifiche: true,
    orario: true,
    lastSyncTimestamp: undefined,
}

export const StorageService = {
    // --- Compiti Done IDs ---
    async getCompitiDone(): Promise<string[]> {
        try {
            const data = await AsyncStorage.getItem(STORAGE_KEYS.COMPITI_DONE)
            return data ? JSON.parse(data) : []
        } catch {
            return []
        }
    },

    async setCompitiDone(ids: string[]): Promise<void> {
        await AsyncStorage.setItem(
            STORAGE_KEYS.COMPITI_DONE,
            JSON.stringify(ids),
        )
    },

    async toggleCompitoDone(id: string): Promise<boolean> {
        const current = await this.getCompitiDone()
        const exists = current.includes(id)
        const updated = exists
            ? current.filter((item) => item !== id)
            : [...current, id]
        await this.setCompitiDone(updated)
        return !exists
    },

    async isCompitoDone(id: string): Promise<boolean> {
        const current = await this.getCompitiDone()
        return current.includes(id)
    },

    // --- User Settings ---
    async getUserSettings(): Promise<UserSettings> {
        try {
            const data = await AsyncStorage.getItem(STORAGE_KEYS.USER_SETTINGS)
            const parsed = data ? JSON.parse(data) : {}
            const validKeys = new Set(ALL_SECTIONS.map((s) => s.key))
            // Drop removed/unknown sections, then append any section missing from the stored order
            let order: string[] = (
                parsed.sectionOrder || DEFAULT_SECTION_ORDER
            ).filter((key: string) => validKeys.has(key))
            for (const s of DEFAULT_SECTION_ORDER) {
                if (!order.includes(s)) order.push(s)
            }
            if (order.length === 0) order = [...DEFAULT_SECTION_ORDER]
            const visibleModules = normalizeVisibleModules(
                parsed.visibleModules,
            )
            const landingTab =
                validKeys.has(parsed.defaultLandingTab) &&
                visibleModules[parsed.defaultLandingTab] !== false
                    ? parsed.defaultLandingTab
                    : DEFAULT_SETTINGS.defaultLandingTab
            const homeSections = normalizeHomeSections(parsed.homeSections)
            const homeWidgetCount = VALID_WIDGET_COUNTS.includes(
                parsed.homeWidgetCount,
            )
                ? parsed.homeWidgetCount
                : DEFAULT_SETTINGS.homeWidgetCount
            return {
                ...DEFAULT_SETTINGS,
                ...parsed,
                sectionOrder: order,
                visibleModules,
                defaultLandingTab: landingTab,
                homeSections,
                homeWidgetCount,
                homeShowHeader:
                    typeof parsed.homeShowHeader === "boolean"
                        ? parsed.homeShowHeader
                        : DEFAULT_SETTINGS.homeShowHeader,
                showQrFab:
                    typeof parsed.showQrFab === "boolean"
                        ? parsed.showQrFab
                        : DEFAULT_SETTINGS.showQrFab,
                homeAssenzeOnlyPending:
                    typeof parsed.homeAssenzeOnlyPending === "boolean"
                        ? parsed.homeAssenzeOnlyPending
                        : DEFAULT_SETTINGS.homeAssenzeOnlyPending,
                homeOrarioNextDay:
                    typeof parsed.homeOrarioNextDay === "boolean"
                        ? parsed.homeOrarioNextDay
                        : DEFAULT_SETTINGS.homeOrarioNextDay,
                accentColor:
                    typeof parsed.accentColor === "string"
                        ? parsed.accentColor
                        : null,
                appName:
                    typeof parsed.appName === "string" && parsed.appName.trim()
                        ? String(parsed.appName).trim()
                        : null,
                appIconKey:
                    typeof parsed.appIconKey === "string"
                        ? parsed.appIconKey
                        : null,
                appIconCustomUri:
                    typeof parsed.appIconCustomUri === "string"
                        ? parsed.appIconCustomUri
                        : null,
            }
        } catch {
            return DEFAULT_SETTINGS
        }
    },

    async saveUserSettings(
        settings: Partial<UserSettings>,
    ): Promise<UserSettings> {
        const current = await this.getUserSettings()
        const updated = { ...current, ...settings }
        await AsyncStorage.setItem(
            STORAGE_KEYS.USER_SETTINGS,
            JSON.stringify(updated),
        )
        return updated
    },

    async resetUserSettings(): Promise<UserSettings> {
        const clean: UserSettings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS))
        await AsyncStorage.setItem(
            STORAGE_KEYS.USER_SETTINGS,
            JSON.stringify(clean),
        )
        return clean
    },

    // --- Flag generici (es. versione build saltata) ---
    async getFlag(key: string): Promise<any> {
        try {
            const data = await AsyncStorage.getItem("@axios_flag_" + key)
            return data ? JSON.parse(data) : null
        } catch {
            return null
        }
    },

    async setFlag(key: string, value: any): Promise<void> {
        try {
            await AsyncStorage.setItem(
                "@axios_flag_" + key,
                JSON.stringify(value),
            )
        } catch (error) {
            console.warn("Could not persist flag", key, error)
        }
    },

    // --- Comunicazioni lette ---
    async getComunicazioniLette(): Promise<string[]> {
        try {
            const data = await AsyncStorage.getItem(
                STORAGE_KEYS.COMUNICAZIONI_LETTE,
            )
            const parsed = data ? JSON.parse(data) : []
            return Array.isArray(parsed) ? parsed.map(String) : []
        } catch {
            return []
        }
    },

    async addComunicazioneLetta(key: string): Promise<void> {
        if (!key) return
        const current = await this.getComunicazioniLette()
        if (current.includes(key)) return
        await AsyncStorage.setItem(
            STORAGE_KEYS.COMUNICAZIONI_LETTE,
            JSON.stringify([...current, key]),
        )
    },

    async getComunicazioniNonLette(): Promise<string[]> {
        try {
            const data = await AsyncStorage.getItem(
                STORAGE_KEYS.COMUNICAZIONI_NON_LETTE,
            )
            const parsed = data ? JSON.parse(data) : []
            return Array.isArray(parsed) ? parsed.map(String) : []
        } catch {
            return []
        }
    },

    async addComunicazioniNonLette(keys: string[]): Promise<void> {
        const valid = keys.filter((k) => !!k)
        if (valid.length === 0) return
        const current = await this.getComunicazioniNonLette()
        const merged = [...new Set([...current, ...valid])]
        await AsyncStorage.setItem(
            STORAGE_KEYS.COMUNICAZIONI_NON_LETTE,
            JSON.stringify(merged),
        )
    },

    // --- Calendar Sync Config ---
    async getCalendarSyncConfig(): Promise<CalendarSyncConfig> {
        try {
            const data = await AsyncStorage.getItem(
                STORAGE_KEYS.CALENDAR_SYNC_CONFIG,
            )
            return data
                ? { ...DEFAULT_SYNC_CONFIG, ...JSON.parse(data) }
                : DEFAULT_SYNC_CONFIG
        } catch {
            return DEFAULT_SYNC_CONFIG
        }
    },

    async saveCalendarSyncConfig(
        config: Partial<CalendarSyncConfig>,
    ): Promise<CalendarSyncConfig> {
        const current = await this.getCalendarSyncConfig()
        const updated = { ...current, ...config }
        await AsyncStorage.setItem(
            STORAGE_KEYS.CALENDAR_SYNC_CONFIG,
            JSON.stringify(updated),
        )
        return updated
    },

    // --- Classe frequentante (dal curriculum) ---
    async getStudentClass(): Promise<string | null> {
        try {
            return await AsyncStorage.getItem(STORAGE_KEYS.STUDENT_CLASS)
        } catch {
            return null
        }
    },

    async setStudentClass(code: string | null): Promise<void> {
        try {
            if (code) {
                await AsyncStorage.setItem(STORAGE_KEYS.STUDENT_CLASS, code)
            } else {
                await AsyncStorage.removeItem(STORAGE_KEYS.STUDENT_CLASS)
            }
        } catch {
            // ignore
        }
    },
}
