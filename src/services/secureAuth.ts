import * as SecureStore from "expo-secure-store"
import { Platform } from "react-native"

const KEYS = {
    CODICE_FISCALE: "axios_codice_fiscale",
    USERNAME: "axios_secure_username",
    PASSWORD: "axios_secure_password",
}

// ------------------------------------------------------------------ web
// The PWA keeps the password so it opens straight on the Home, like the
// Android app. It is stored encrypted (AES-GCM) with a key the browser
// generates once and keeps in IndexedDB as non-extractable: scripts can
// use it but cannot read it, and the localStorage value alone is useless.
const WEB_DB = "axios-secure"
const WEB_STORE = "keys"
const WEB_PASSWORD = "axios_secure_password_enc"

function openKeyDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(WEB_DB, 1)
        req.onupgradeneeded = () => req.result.createObjectStore(WEB_STORE)
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
    })
}

async function webKey(create: boolean): Promise<CryptoKey | null> {
    const db = await openKeyDb()
    const get = (): Promise<CryptoKey | undefined> =>
        new Promise((resolve, reject) => {
            const r = db.transaction(WEB_STORE).objectStore(WEB_STORE).get("k")
            r.onsuccess = () => resolve(r.result)
            r.onerror = () => reject(r.error)
        })
    let key = await get()
    if (!key && create) {
        key = await crypto.subtle.generateKey(
            { name: "AES-GCM", length: 256 },
            false,
            ["encrypt", "decrypt"],
        )
        await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(WEB_STORE, "readwrite")
            tx.objectStore(WEB_STORE).put(key, "k")
            tx.oncomplete = () => resolve()
            tx.onerror = () => reject(tx.error)
        })
    }
    db.close()
    return key ?? null
}

const toB64 = (bytes: Uint8Array) => {
    let bin = ""
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
    return btoa(bin)
}
const fromB64 = (b64: string) =>
    Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))

async function encryptWeb(text: string): Promise<string> {
    const key = await webKey(true)
    if (!key) throw new Error("chiave non disponibile")
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const data = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        key,
        new TextEncoder().encode(text),
    )
    return toB64(iv) + "." + toB64(new Uint8Array(data))
}

async function decryptWeb(stored: string | null): Promise<string | null> {
    if (!stored) return null
    const [iv, data] = stored.split(".")
    const key = await webKey(false)
    if (!key || !iv || !data) return null
    const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: fromB64(iv) },
        key,
        fromB64(data),
    )
    return new TextDecoder().decode(plain)
}

/** Spazio del browser esaurito: via prima i log, poi si riprova. */
function saveWeb(key: string, value: string) {
    try {
        localStorage.setItem(key, value)
    } catch {
        Object.keys(localStorage)
            .filter((k) => k.startsWith("@axios_error_report"))
            .forEach((k) => localStorage.removeItem(k))
        localStorage.setItem(key, value)
    }
}

async function clearWebPassword() {
    localStorage.removeItem(WEB_PASSWORD)
    try {
        const db = await openKeyDb()
        await new Promise<void>((resolve) => {
            const tx = db.transaction(WEB_STORE, "readwrite")
            tx.objectStore(WEB_STORE).delete("k")
            tx.oncomplete = () => resolve()
            tx.onerror = () => resolve()
        })
        db.close()
    } catch {}
}

// Default school code (constant across student accounts)
export const DEFAULT_CODICE_FISCALE = "80127350157"

export interface Credentials {
    codiceFiscale: string
    username: string
    password?: string
}

// Nuova password inviata ad Axios ma non ancora confermata: se la risposta si
// perde o l'app si chiude, e' l'unica copia. Cifrata come quella definitiva.
const PENDING = "axios_secure_password_attesa"

export const PendingPassword = {
    async save(username: string, password: string): Promise<void> {
        const value = JSON.stringify({ username, password })
        try {
            if (Platform.OS === "web")
                localStorage.setItem(PENDING, await encryptWeb(value))
            else await SecureStore.setItemAsync(PENDING, value)
        } catch (e) {
            console.warn("password in attesa non salvata:", e)
        }
    },
    async load(): Promise<{ username: string; password: string } | null> {
        try {
            const raw =
                Platform.OS === "web"
                    ? await decryptWeb(localStorage.getItem(PENDING))
                    : await SecureStore.getItemAsync(PENDING)
            return raw ? JSON.parse(raw) : null
        } catch {
            return null
        }
    },
    async clear(): Promise<void> {
        try {
            if (Platform.OS === "web") localStorage.removeItem(PENDING)
            else await SecureStore.deleteItemAsync(PENDING)
        } catch {}
    },
}

export const SecureAuthService = {
    async saveCredentials(
        codiceFiscale: string,
        username: string,
        password: string,
    ): Promise<void> {
        try {
            if (Platform.OS === "web") {
                localStorage.setItem(KEYS.CODICE_FISCALE, codiceFiscale)
                localStorage.setItem(KEYS.USERNAME, username)
                // Old versions kept it only for the open tab.
                sessionStorage.removeItem(KEYS.PASSWORD)
                try {
                    saveWeb(WEB_PASSWORD, await encryptWeb(password))
                } catch (e) {
                    // No WebCrypto/IndexedDB: login needed at every opening.
                    console.warn("web password:", e)
                    sessionStorage.setItem(KEYS.PASSWORD, password)
                }
                return
            }
            await SecureStore.setItemAsync(KEYS.CODICE_FISCALE, codiceFiscale)
            await SecureStore.setItemAsync(KEYS.USERNAME, username)
            await SecureStore.setItemAsync(KEYS.PASSWORD, password)
        } catch (e) {
            console.warn("SecureStore error saving credentials:", e)
        }
    },

    async getCredentials(): Promise<{
        codiceFiscale: string
        username: string
        password: string | null
    }> {
        try {
            if (Platform.OS === "web") {
                return {
                    codiceFiscale:
                        localStorage.getItem(KEYS.CODICE_FISCALE) ||
                        DEFAULT_CODICE_FISCALE,
                    username: localStorage.getItem(KEYS.USERNAME) || "",
                    password:
                        (await decryptWeb(
                            localStorage.getItem(WEB_PASSWORD),
                        ).catch(() => null)) ||
                        sessionStorage.getItem(KEYS.PASSWORD) ||
                        null,
                }
            }
            const cf = await SecureStore.getItemAsync(KEYS.CODICE_FISCALE)
            const user = await SecureStore.getItemAsync(KEYS.USERNAME)
            const pass = await SecureStore.getItemAsync(KEYS.PASSWORD)
            return {
                codiceFiscale: cf || DEFAULT_CODICE_FISCALE,
                username: user || "",
                password: pass || null,
            }
        } catch {
            return {
                codiceFiscale: DEFAULT_CODICE_FISCALE,
                username: "",
                password: null,
            }
        }
    },

    async clearCredentials(): Promise<void> {
        await PendingPassword.clear()
        try {
            if (Platform.OS === "web") {
                localStorage.removeItem(KEYS.CODICE_FISCALE)
                localStorage.removeItem(KEYS.USERNAME)
                sessionStorage.removeItem(KEYS.PASSWORD)
                await clearWebPassword()
                return
            }
            await SecureStore.deleteItemAsync(KEYS.CODICE_FISCALE)
            await SecureStore.deleteItemAsync(KEYS.USERNAME)
            await SecureStore.deleteItemAsync(KEYS.PASSWORD)
        } catch (e) {
            console.warn("Error clearing secure credentials:", e)
        }
    },
}
