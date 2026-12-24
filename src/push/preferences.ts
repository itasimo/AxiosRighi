// Scelte dell'utente sulle notifiche. Valgono per il telefono, non per
// l'account: restano anche dopo l'uscita.
import AsyncStorage from "@react-native-async-storage/async-storage"
import { DEFAULT_PREFERENCES, type PushPreferences } from "./rules"

const KEY = "axios_push_preferenze"
let current: PushPreferences | null = null

export const PushPreferencesStore = {
    async load(): Promise<PushPreferences> {
        if (current) return current
        let saved: Partial<PushPreferences> = {}
        try {
            saved = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "{}")
        } catch {}
        // Un tipo aggiunto in seguito parte dal suo valore predefinito.
        current ??= {
            all: saved.all ?? DEFAULT_PREFERENCES.all,
            types: { ...DEFAULT_PREFERENCES.types, ...saved.types },
        }
        return current
    },
    /** Quelle gia' lette (o le predefinite), senza aspettare. */
    peek: (): PushPreferences => current ?? DEFAULT_PREFERENCES,
    async save(prefs: PushPreferences) {
        current = prefs
        await AsyncStorage.setItem(KEY, JSON.stringify(prefs))
    },
}
