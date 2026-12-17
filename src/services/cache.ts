// Offline cache for registro data.
//
// Every ApiService getter goes through `withCache`: it tries the network
// first and saves the result; if the network fails it returns the last
// saved copy instead of an error. `peek` reads the in-memory copy
// synchronously so screens can render the old data instantly while the
// fresh request runs. The cache belongs to the logged-in account and is
// cleared on logout.
import AsyncStorage from "@react-native-async-storage/async-storage"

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
}

const memory = new Map<string, Entry>()
let warmed: Promise<void> | null = null
let status: ConnectionStatus = { offline: false, savedAt: null }
const listeners = new Set<(s: ConnectionStatus) => void>()

function setStatus(next: ConnectionStatus) {
    if (next.offline === status.offline && next.savedAt === status.savedAt) {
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

    /**
     * Network first; on failure falls back to the saved copy (and flags the
     * app as offline). Throws only when there is nothing saved.
     */
    async withCache<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
        await this.warm()
        try {
            const data = await fetcher()
            this.set(key, data)
            this.markOnline()
            return data
        } catch (e) {
            const entry = memory.get(key)
            if (entry === undefined) throw e
            console.warn("offline, using cache for " + key + ":", e)
            setStatus({ offline: true, savedAt: entry.savedAt })
            return entry.data as T
        }
    },
}
