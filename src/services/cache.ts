// Offline cache for registro data.
//
// Every ApiService getter goes through `withCache`: it downloads the data
// once and reuses it while it is recent (see `Freshness`); if the network
// fails it returns the last saved copy instead of an error. `peek` reads the in-memory copy
// synchronously so screens can render the old data instantly while the
// fresh request runs. The cache belongs to the logged-in account and is
// cleared on logout.
import AsyncStorage from "@react-native-async-storage/async-storage"
import { isMaintenance } from "../utils/maintenance"

const PREFIX = "@axios_cache:"

interface Entry {
    data: any
    savedAt: number
}

export interface ConnectionStatus {
    /** True when the last request failed and cached data was shown. */
    offline: boolean
    /** When the shown data was saved (only meaningful when offline). */
    savedAt: number | null
    /** Offline perche' Axios e' in manutenzione. */
    maintenance?: boolean
}

const memory = new Map<string, Entry>()
// Same key requested twice at the same time (e.g. two screens mounting):
// one network request, shared.
const inflight = new Map<string, Promise<any>>()
let warmed: Promise<void> | null = null
// Aumenta quando la cache si svuota: una risposta arrivata dopo il logout e'
// dell'account precedente e non va salvata.
let generation = 0
// While the user is pulling to refresh, `maxAgeMs` is lowered to this, so
// an explicit refresh always goes to the network (but not in a burst).
const USER_REFRESH_MIN_AGE_MS = 10 * 1000
const USER_REFRESH_WINDOW_MS = 15 * 1000
let userRefreshUntil = 0
// I dati "live" scaricati prima di questo momento (avvio, ritorno in app,
// notifica) non valgono piu' come recenti.
let liveSince = Date.now()
const expiredAt = new Map<string, number>()
let revision = 0

/** Quanto a lungo un dato si riusa senza richiederlo. */
export interface Freshness {
    maxAgeMs: number
    /** Riusato solo finche' l'app resta aperta: poi si riscarica. */
    live?: boolean
}
let status: ConnectionStatus = { offline: false, savedAt: null }
const listeners = new Set<(s: ConnectionStatus) => void>()

function setStatus(next: ConnectionStatus) {
    if (
        next.offline === status.offline &&
        next.savedAt === status.savedAt &&
        !!next.maintenance === !!status.maintenance
    ) {
        return
    }
    status = next
    listeners.forEach((l) => l(status))
}

export const DataCache = {
    /** Loads every saved entry into memory. Safe to call many times. */
    warm(): Promise<void> {
        if (!warmed) {
            warmed = (async () => {
                try {
                    const keys = (await AsyncStorage.getAllKeys()).filter((k) =>
                        k.startsWith(PREFIX),
                    )
                    const pairs = await AsyncStorage.multiGet(keys)
                    for (const [k, v] of pairs) {
                        if (!v) continue
                        try {
                            memory.set(k.slice(PREFIX.length), JSON.parse(v))
                        } catch {}
                    }
                } catch (e) {
                    console.warn("cache warm:", e)
                }
            })()
        }
        return warmed
    },

    peek<T = any>(key: string): T | undefined {
        return memory.get(key)?.data
    },

    savedAt(key: string): number | null {
        return memory.get(key)?.savedAt ?? null
    },

    set(key: string, data: any) {
        const entry = { data, savedAt: Date.now() }
        memory.set(key, entry)
        AsyncStorage.setItem(PREFIX + key, JSON.stringify(entry)).catch((e) =>
            console.warn("cache set:", e),
        )
    },

    /** Cambia ogni volta che arrivano dati dal registro. */
    revision(): number {
        return revision
    },

    /** Dopo una modifica: la prossima lettura arriva dal registro. */
    expire(keys: string[]) {
        for (const key of keys) {
            expiredAt.set(key, Date.now())
            inflight.delete(key)
        }
    },

    /** App riaperta o notifica arrivata: tutti i dati "live" da rileggere. */
    expireLive() {
        liveSince = Date.now()
        inflight.clear()
    },

    /** Keeps only the `keep` most recent entries whose key starts with prefix. */
    prune(prefix: string, keep: number) {
        const old = [...memory.entries()]
            .filter(([k]) => k.startsWith(prefix))
            .sort((a, b) => b[1].savedAt - a[1].savedAt)
            .slice(keep)
            .map(([k]) => k)
        if (old.length === 0) return
        old.forEach((k) => memory.delete(k))
        AsyncStorage.multiRemove(old.map((k) => PREFIX + k)).catch(() => {})
    },

    /** Every cached value (used by the global search). */
    all(): Record<string, any> {
        const out: Record<string, any> = {}
        memory.forEach((v, k) => (out[k] = v.data))
        return out
    },

    async clear() {
        generation++
        revision++
        inflight.clear()
        expiredAt.clear()
        memory.clear()
        setStatus({ offline: false, savedAt: null })
        try {
            const keys = (await AsyncStorage.getAllKeys()).filter((k) =>
                k.startsWith(PREFIX),
            )
            await AsyncStorage.multiRemove(keys)
        } catch (e) {
            console.warn("cache clear:", e)
        }
    },

    getStatus(): ConnectionStatus {
        return status
    },

    subscribe(listener: (s: ConnectionStatus) => void): () => void {
        listeners.add(listener)
        return () => listeners.delete(listener)
    },

    markOnline() {
        setStatus({ offline: false, savedAt: null })
    },

    /** Called by pull-to-refresh: the next loads skip `maxAgeMs`. */
    userRefresh() {
        userRefreshUntil = Date.now() + USER_REFRESH_WINDOW_MS
    },

    /**
     * Network first; on failure falls back to the saved copy (and flags the
     * app as offline). Throws only when there is nothing saved.
     * options: while the saved copy is recent it is returned without any
     * network request.
     */
    async withCache<T>(
        key: string,
        fetcher: () => Promise<T>,
        options?: Freshness,
    ): Promise<T> {
        await this.warm()
        let maxAge = options?.maxAgeMs ?? 0
        if (maxAge > 0 && Date.now() < userRefreshUntil) {
            maxAge = Math.min(maxAge, USER_REFRESH_MIN_AGE_MS)
        }
        if (maxAge > 0) {
            const entry = memory.get(key)
            const after = Math.max(
                expiredAt.get(key) ?? 0,
                options?.live ? liveSince : 0,
            )
            if (
                entry &&
                entry.savedAt > after &&
                Date.now() - entry.savedAt < maxAge
            ) {
                return entry.data as T
            }
        }
        const running = inflight.get(key)
        if (running) return running as Promise<T>
        const started = generation
        const startedAt = Date.now()
        const request = (async () => {
            try {
                const data = await fetcher()
                if (started !== generation) return data
                this.set(key, data)
                revision++
                // Chiesto prima di una modifica: potrebbe essere vecchio.
                const after = Math.max(expiredAt.get(key) ?? 0, liveSince)
                if (startedAt < after) expiredAt.set(key, Date.now())
                this.markOnline()
                return data
            } catch (e) {
                const entry = memory.get(key)
                if (entry === undefined) throw e
                console.warn("offline, using cache for " + key + ":", e)
                setStatus({
                    offline: true,
                    savedAt: entry.savedAt,
                    maintenance: isMaintenance(e),
                })
                return entry.data as T
            }
        })()
        inflight.set(key, request)
        try {
            return await request
        } finally {
            if (inflight.get(key) === request) inflight.delete(key)
        }
    },
}
