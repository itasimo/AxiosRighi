// Reset della password iniziato: resta anche se il sistema chiude l'app mentre
// si legge la mail. La password non viene mai salvata qui.
import AsyncStorage from "@react-native-async-storage/async-storage"

const KEY = "axios_reset_in_corso"
const MAX_AGE_MS = 60 * 60 * 1000

export interface ResetInProgress {
    username: string
    email: string
    at: number
    /** Quante mail sono state chieste. */
    requests?: number
}

export const ResetStore = {
    async load(): Promise<ResetInProgress | null> {
        try {
            const raw = await AsyncStorage.getItem(KEY)
            const saved: ResetInProgress | null = raw ? JSON.parse(raw) : null
            if (saved && Date.now() - saved.at < MAX_AGE_MS) return saved
            if (saved) await AsyncStorage.removeItem(KEY)
        } catch {}
        return null
    },
    async save(username: string, email: string) {
        const before = await this.load()
        const value: ResetInProgress = {
            username,
            email,
            at: Date.now(),
            requests: (before?.requests ?? 0) + 1,
        }
        await AsyncStorage.setItem(KEY, JSON.stringify(value)).catch(() => {})
    },
    async clear() {
        await AsyncStorage.removeItem(KEY).catch(() => {})
    },
}
