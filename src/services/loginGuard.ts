// Accessi automatici (avvio, sessione scaduta, widget): con una password
// cambiata altrove ripeterebbero il tentativo sbagliato senza fine, e Axios
// potrebbe bloccare l'account. L'accesso fatto a mano e' sempre permesso.
import AsyncStorage from "@react-native-async-storage/async-storage"
import { isAxiosError, isCredentialError } from "../utils/errors"

const KEY = "axios_accessi_rifiutati"
const MAX_UNCLEAR = 5
const RETRY_MS = 60 * 60 * 1000

interface Refused {
    /** Codice utente o password rifiutati: serve l'utente. */
    certain: boolean
    count: number
    at: number
}

async function load(): Promise<Refused | null> {
    try {
        return JSON.parse((await AsyncStorage.getItem(KEY)) || "null")
    } catch {
        return null
    }
}

export const LoginGuard = {
    /** "no": credenziali rifiutate. "dopo": troppi errori, riprovare tra poco. */
    async automatic(): Promise<"si" | "dopo" | "no"> {
        const refused = await load()
        if (!refused) return "si"
        if (refused.certain) return "no"
        return refused.count >= MAX_UNCLEAR &&
            Date.now() - refused.at < RETRY_MS
            ? "dopo"
            : "si"
    },
    async succeeded() {
        await AsyncStorage.removeItem(KEY).catch(() => {})
    },
    async failed(error: unknown) {
        if (!isAxiosError(error)) return
        const next: Refused = {
            certain: isCredentialError(error),
            count: ((await load())?.count ?? 0) + 1,
            at: Date.now(),
        }
        await AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {})
    },
}
