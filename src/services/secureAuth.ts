import * as SecureStore from "expo-secure-store"
import { Platform } from "react-native"

const KEYS = {
    CODICE_FISCALE: "axios_codice_fiscale",
    USERNAME: "axios_secure_username",
    PASSWORD: "axios_secure_password",
}

// Default school code (constant across student accounts)
export const DEFAULT_CODICE_FISCALE = "80127350157"

export interface Credentials {
    codiceFiscale: string
    username: string
    password?: string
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
                sessionStorage.setItem(KEYS.PASSWORD, password)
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
                    password: sessionStorage.getItem(KEYS.PASSWORD) || null,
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
        try {
            if (Platform.OS === "web") {
                localStorage.removeItem(KEYS.CODICE_FISCALE)
                localStorage.removeItem(KEYS.USERNAME)
                sessionStorage.removeItem(KEYS.PASSWORD)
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
